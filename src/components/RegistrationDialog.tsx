import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { browserRegisterPrefill } from '../lib/registerPrefill';
import { Check, Lock, Mail, Phone, User, Eye, EyeOff, ArrowRight, ArrowLeft, ShieldCheck, KeyRound } from 'lucide-react';
import { auth } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { AuthBackdrop } from './layout/AuthBackdrop';
import { AuthSidePanel } from './layout/AuthSidePanel';
import { Header } from './LandingPage/Header';
import {
  REGISTER_FORM_STEPS,
  type RegisterFormStep,
  type RegisterNavState,
  readBrowserSearchStep,
  registerStepSearch,
  resolveRegisterPath,
} from '../lib/registerNavigation';
import { clearSessionUserId, isSessionActive, syncSessionUserIdCookie } from '../lib/authRedirect';
import { canGoBackInHistory } from '../hooks/useHistoryBack';
import { hardNavigate } from '../lib/appNavigation';
import { isCallcentreProduct, isNomadVisitor, isTravelerVisitor, readPendingPlan, telephonySignupDestination } from '../lib/product';
import { signupJourneyFor } from '../lib/signupJourney';
import { isCloudReceptionistAccountPath } from '../lib/cloudReceptionist';
import { OFFERS, activeMark } from '../config/offers';
import { OfferWordmark } from './Hub/OfferWordmark';
import { OFFER_RETURN_KEY, readNomadReturn, resolveRegisterBack } from '../lib/offerRegister';
import { Trans, useTranslation } from 'react-i18next';
import { LegalViewerModal } from './legal/LegalViewerModal';
import { trackSignUpConversion } from '../lib/tracking/conversions';
import { isMissingPhoneError, isValidOptionalPhone, phonePlaceholder } from '../lib/phoneField';
import { useInviteCode } from '../hooks/useInviteCode';
import { InviteCodeField, LaunchOfferPill } from './InviteCodeField';
import { isAccepted, isRefused, saveInviteCodeAfterSignup } from '../lib/launchOffer';

type Step = RegisterFormStep | 'success';

const REG_STEPS: Step[] = [...REGISTER_FORM_STEPS, 'success'];

function stepFromSearch(param: string | null): Step {
  if (param && REG_STEPS.includes(param as Step)) return param as Step;
  return 'name';
}

interface RegistrationDialogProps {
  defaultUserType?: 'company' | 'rep' | 'call-center';
  onSignIn: () => void;
  onGetStarted?: () => void;
  onNavigateToSection?: (sectionId: string) => void;
}

export default function RegistrationDialog({
  defaultUserType,
  onSignIn,
  onGetStarted,
  onNavigateToSection,
}: RegistrationDialogProps) {
  const { setToken } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const navState = (location.state as RegisterNavState | null) ?? null;
  const registerPath = useMemo(() => resolveRegisterPath(location.pathname), [location.pathname]);
  const [searchParams] = useSearchParams();
  // NOMAD et EXPAT (décision du fondateur, 02/01/2027) : le nom n'est plus demandé, il est lu sur le document envoyé à la mise en route.
  // Un seul écran : l'e-mail. Mot de passe, téléphone et code sont demandés à l'activation, après le paiement.
  // TAAS, CLOUD, REPS et NOMAD Traveler gardent l'inscription complète.
  const noName = (defaultUserType === 'call-center' || (defaultUserType === undefined && isCallcentreProduct())) && isNomadVisitor() && !isTravelerVisitor();
  const firstStep: RegisterFormStep = noName ? 'email' : 'name';
  const urlStep = stepFromSearch(readBrowserSearchStep() || searchParams.get('step'));
  const step: Step = noName ? 'email' : urlStep;
  const [showProfilePrompt, setShowProfilePrompt] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  // Confirmation du mot de passe : saisie locale, jamais envoyée au serveur.
  const [confirmPassword, setConfirmPassword] = useState('');
  const [formData, setFormData] = useState(() => ({
    fullName: '',
    // Lien de l'e-mail d'activation (compte créé dans l'app mobile) : e-mail prérempli, validé (lib/registerPrefill.ts).
    email: browserRegisterPrefill().email ?? '',
    password: '',
    phone: '',
    termsAccepted: false,
    emailOTP: '',
    phoneOTP: '',
  }));
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [smsOtpAvailable, setSmsOtpAvailable] = useState(false);
  const [smsNotice, setSmsNotice] = useState<string | null>(null);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);
  const [isResendingEmail, setIsResendingEmail] = useState(false);
  const [registeredUserId, setRegisteredUserId] = useState<string | null>(null);
  const [existingAccount, setExistingAccount] = useState(false);
  const [legalPart, setLegalPart] = useState<number | null>(null);
  const { t, i18n } = useTranslation();
  // Exemple de numéro selon le pays du visiteur (plus de numéro américain pour tous).
  const phoneExample = useMemo(
    () => phonePlaceholder({ browser: typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language], siteLang: i18n.language }),
    [i18n.language]
  );
  // Le produit Téléphonie ne s'applique qu'au parcours centre d'appels, ou à l'inscription générique venue d'un lien Téléphonie :
  // un candidat REPS ou une entreprise TAAS ne doit jamais voir (ni être redirigé vers) Téléphonie à cause d'un reste en mémoire.
  const telephonyContext = defaultUserType === 'call-center' || (defaultUserType === undefined && isCallcentreProduct());
  // Mot de l'offre au-dessus du titre de chaque étape (TAAS, CLOUD ou NOMAD) : le même que la pastille active du bandeau.
  const activeOffer = OFFERS.find((o) => o.id === activeMark({ telephony: telephonyContext, nomad: telephonyContext && isNomadVisitor() }));
  const offerWord = activeOffer?.acronym ?? null;
  const offerId = activeOffer && ['taas', 'cloud', 'nomad'].includes(activeOffer.id) ? (activeOffer.id as 'taas' | 'cloud' | 'nomad') : null;
  // EXPAT est une offre à part : son logo, jamais celui de NOMAD.
  const expatOffer = offerId === 'nomad' && readPendingPlan() === 'nomad_expat';
  const legalAudience = defaultUserType === 'rep' ? 'rep' : defaultUserType === 'call-center' ? 'callcenter' : 'company';
  const syncedBrowserStep = useRef(false);
  // Opération « 1 mois offert » (recette) : code d'invitation facultatif, inscription NOMAD seulement, masqué si l'opération est fermée.
  const invite = useInviteCode(defaultUserType === 'call-center' && isNomadVisitor());
  const inviteAccepted = invite.open && isAccepted(invite.state);

  useEffect(() => {
    if (defaultUserType) {
      localStorage.setItem('pendingUserType', defaultUserType);
    }
  }, [defaultUserType]);

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [step]);

  useLayoutEffect(() => {
    if (syncedBrowserStep.current) return;
    const browserStep = readBrowserSearchStep();
    const routerStep = searchParams.get('step');
    if (!browserStep || browserStep === routerStep) return;
    if (!REG_STEPS.includes(browserStep as Step) || browserStep === 'success') return;
    syncedBrowserStep.current = true;
    navigate(
      { pathname: registerPath, search: registerStepSearch(browserStep as RegisterFormStep) },
      { replace: true, state: navState }
    );
  }, [navigate, navState, registerPath, searchParams]);

  useEffect(() => {
    if (!isSessionActive()) {
      clearSessionUserId();
      setRegisteredUserId(null);
    }
  }, []);

  // The verification step (email/SMS resend, "Vérifier et terminer") needs
  // registeredUserId + email/phone, which only ever lived in component
  // state — a reload or direct navigation to ?step=verification wiped them,
  // leaving a blank form where neither resend button could do anything.
  // Persist them right after a successful register() and restore on mount.
  useEffect(() => {
    if (step !== 'verification') return;
    if (registeredUserId && formData.email) return;
    try {
      const raw = sessionStorage.getItem('pendingRegistration');
      if (!raw) return;
      const saved = JSON.parse(raw) as { userId: string; email: string; phone: string };
      if (saved.userId) setRegisteredUserId(saved.userId);
      if (saved.email || saved.phone) {
        setFormData((current) => ({
          ...current,
          email: current.email || saved.email || '',
          phone: current.phone || saved.phone || '',
        }));
      }
    } catch {
      /* ignore */
    }
    // Only on mount into the verification step — not on every formData change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  /** Push a new history entry via React Router (not raw pushState). */
  const pushStep = (next: RegisterFormStep) => {
    navigate(
      { pathname: registerPath, search: registerStepSearch(next) },
      { state: navState }
    );
  };

  const validateEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const validatePassword = (password: string) => password.length >= 8 && /[A-Za-z]/.test(password) && /[0-9]/.test(password);
  // Téléphone facultatif à l'inscription (l'appel de test de la mise en route le redemande) ; s'il est saisi, il doit être plausible.
  // Téléphone obligatoire et vérifié par SMS à l'inscription (comme avant le 19/11 ; retour du fondateur 22/11 : double validation e-mail + SMS).
  const validatePhone = (phone: string) => phone.trim() !== '' && isValidOptionalPhone(phone);

  const getFirstIncompleteStep = (): RegisterFormStep | null => {
    if (!noName && formData.fullName.trim().length < 3) return 'name';
    if (!validateEmail(formData.email)) return 'email';
    if (!validatePassword(formData.password)) return 'password';
    if (!validatePhone(formData.phone)) return 'phone';
    return null;
  };

  const completeRegistration = async (
    storedUserId: string,
    token: string,
    newErrors: Record<string, string>
  ): Promise<boolean> => {
    try {
      const accountVerificationResult = await auth.verifyAccount(storedUserId, token);
      if (!accountVerificationResult.success) {
        newErrors.general = accountVerificationResult.message || t('register.errGeneralFailed', 'Account verification failed');
        return false;
      }

      setToken(token);
      syncSessionUserIdCookie(token);

      // Compte créé et session obtenue : code d'invitation enregistré sur le compte (ne prend aucune place). Jamais bloquant :
      // un refus ou une panne garde le code dans le navigateur pour la mise en route.
      if (invite.open) {
        await saveInviteCodeAfterSignup({
          api: invite.api,
          state: invite.stateForSave(),
          token,
          session: (() => { try { return sessionStorage; } catch { return undefined; } })(),
          local: (() => { try { return localStorage; } catch { return undefined; } })(),
        });
      }

      const pendingUserType = localStorage.getItem('pendingUserType');
      if (pendingUserType) {
        try {
          await auth.changeUserType(
            storedUserId,
            pendingUserType as 'company' | 'rep' | 'call-center'
          );
          localStorage.removeItem('pendingUserType');
        } catch (err) {
          console.error('Failed to change user type:', err);
        }
      }

      try {
        sessionStorage.removeItem('pendingRegistration');
      } catch {
        /* ignore */
      }
      trackSignUpConversion(pendingUserType ?? defaultUserType ?? 'unknown');
      navigate({ pathname: registerPath, search: '?step=success' });
      setShowProfilePrompt(true);
      // Call Centre product: the account is already signed in, go straight to its onboarding.
      // NOMAD (adresses NOMAD du 24/11/2026) : mise en route NOMAD /nomad/mise-en-route ; CLOUD inchangé (/telephony).
      if (telephonyContext) {
        const dest = telephonySignupDestination();
        setTimeout(() => hardNavigate(dest), 1500);
      } else {
        setTimeout(() => onSignIn(), 1500);
      }
      return true;
    } catch (err) {
      newErrors.general = err instanceof Error ? err.message : t('register.errGeneralFailed', 'Account verification failed');
      return false;
    }
  };

  const handleSendSmsOtp = async () => {
    if (!registeredUserId || !formData.phone) return;

    setIsLoading(true);
    setErrors({});
    setSmsNotice(null);
    // A resend invalidates whatever code is stored server-side — clear the
    // field so a stale, already-typed code can't be resubmitted by mistake.
    setFormData((current) => ({ ...current, phoneOTP: '' }));
    try {
      await auth.sendOTP(registeredUserId, formData.phone);
      setSmsOtpAvailable(true);
      setSmsNotice(t('register.smsNoticeSent', 'SMS code sent. Check your phone.'));
    } catch {
      setSmsOtpAvailable(false);
      setSmsNotice(t('register.smsNoticeUnavailable', 'SMS unavailable. Continue with email verification only.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendEmailOtp = async () => {
    if (!formData.email) return;

    setIsResendingEmail(true);
    setErrors({});
    setEmailNotice(null);
    // Same reasoning as the SMS resend: the old code is invalidated server-side.
    setFormData((current) => ({ ...current, emailOTP: '' }));
    try {
      await auth.resendVerification(formData.email);
      setEmailNotice(t('register.emailNoticeSent', 'Email code resent. Check your inbox.'));
    } catch {
      setEmailNotice(t('register.emailNoticeUnavailable', 'Could not resend the email code. Please try again.'));
    } finally {
      setIsResendingEmail(false);
    }
  };

  /** NOMAD, EXPAT : compte créé avec l'e-mail, session ouverte, puis mise en route aussitôt. */
  const createNomadAccount = async (newErrors: Record<string, string>) => {
    setIsLoading(true);
    setExistingAccount(false);
    let created: { token: string; userId: string };
    try {
      created = await auth.nomadSignup({
        email: formData.email.trim(),
        termsAccepted: true,
        signup: signupJourneyFor({ pathname: window.location.pathname, plan: readPendingPlan(), nomadVisitor: true, traveler: isTravelerVisitor(), lang: i18n.language }),
      });
    } catch (error) {
      const code = (error as { response?: { data?: { code?: string } } }).response?.data?.code;
      if (code === 'ACCOUNT_EXISTS') {
        newErrors.email = t('register.errEmailTaken', 'This email is already registered');
        setExistingAccount(true);
      } else if (code === 'RESUME_LINK_SENT') setEmailNotice(t('register.resumeLinkSent', 'You have already started with this email. We have sent you a link: open it to pick up where you left off.'));
      else if (code === 'INVALID_EMAIL') newErrors.email = t('register.errEmail', 'Please enter a valid email address');
      else if (code === 'RATE_LIMITED') newErrors.general = t('register.errTooMany', 'Too many attempts. Please try again in a few minutes.');
      else newErrors.general = t('register.errCreate', 'We can’t create the account right now. Please try again in a moment.');
      return;
    }
    setToken(created.token);
    syncSessionUserIdCookie(created.token);
    if (invite.open) {
      await saveInviteCodeAfterSignup({
        api: invite.api,
        state: invite.stateForSave(),
        token: created.token,
        session: (() => { try { return sessionStorage; } catch { return undefined; } })(),
        local: (() => { try { return localStorage; } catch { return undefined; } })(),
      });
    }
    try { localStorage.removeItem('pendingUserType'); sessionStorage.removeItem('pendingRegistration'); } catch { /* stockage indisponible */ }
    trackSignUpConversion('call-center');
    hardNavigate(telephonySignupDestination());
  };

  const handleNext = async () => {
    const newErrors: Record<string, string> = {};

    try {
      switch (step) {
        case 'name':
          if (formData.fullName.trim().length < 3) {
            newErrors.name = t('register.errName', 'Please enter your full name');
          } else {
            // Code d'invitation pas encore vérifié : vérification, et un refus s'affiche une fois avant de passer à l'e-mail.
            // Un code refusé déjà affiché ne retient jamais : « Continuer » passe à l'étape suivante (le code n'est pas enregistré).
            if (invite.open && invite.value && !isRefused(invite.state)) {
              setIsLoading(true);
              try {
                const checked = await invite.verify();
                if (isRefused(checked)) break;
              } finally {
                setIsLoading(false);
              }
            }
            pushStep('email');
          }
          break;

        case 'email':
          if (!validateEmail(formData.email)) {
            newErrors.email = t('register.errEmail', 'Please enter a valid email address');
          } else if (noName) {
            await createNomadAccount(newErrors);
          } else {
            setIsLoading(true);
            try {
              await auth.checkEmail(formData.email.trim());
              pushStep('password');
            } catch (error) {
              const apiMessage = (error as { response?: { data?: { message?: string } } }).response?.data?.message;
              if (apiMessage === 'Email already registered') {
                newErrors.email = t('register.errEmailTaken', 'This email is already registered');
              } else {
                newErrors.email =
                  apiMessage || t('register.errEmail', 'Please enter a valid email address');
              }
            } finally {
              setIsLoading(false);
            }
          }
          break;

        case 'password':
          if (!validatePassword(formData.password)) {
            newErrors.password = t('register.errPassword', 'Password must be at least 8 characters with letters and numbers');
          } else if (confirmPassword !== formData.password) {
            newErrors.confirmPassword = t('register.errPasswordMismatch', 'Passwords do not match');
          } else {
            pushStep('phone');
          }
          break;

        case 'phone':
          if (!validatePhone(formData.phone)) {
            newErrors.phone = t('register.errPhone', 'Please enter a valid phone number');
          } else {
            setIsLoading(true);
            try {
              await auth.checkPhone(formData.phone.trim());
              pushStep('terms');
            } catch (error) {
              const apiMessage = (error as { response?: { data?: { message?: string } } }).response?.data?.message;
              if (apiMessage === 'Phone already registered') {
                newErrors.phone = t('register.errPhoneTaken', 'This phone number is already registered');
              } else {
                newErrors.phone =
                  apiMessage || t('register.errPhone', 'Please enter a valid phone number');
              }
            } finally {
              setIsLoading(false);
            }
          }
          break;

        case 'terms':
          // Acceptation par le clic sur « Créer un compte » (phrase juste au-dessus du bouton) : plus de case à cocher bloquante.
          {
            const incompleteStep = getFirstIncompleteStep();
            if (incompleteStep) {
              newErrors.general = t('register.errGeneralMissing', 'Some registration details are missing. Please complete all steps.');
              pushStep(incompleteStep);
              break;
            }

            setIsLoading(true);

            let RegisterResult: any;
            try {
              const phone = formData.phone.trim();
              RegisterResult = await auth.register({
                fullName: formData.fullName,
                email: formData.email,
                password: formData.password,
                phone,
                // Parcours d'entrée (offre / produit de cette adresse d'inscription), pour le suivi des parcours dans l'administration.
                signup: signupJourneyFor({
                  pathname: window.location.pathname,
                  plan: readPendingPlan(),
                  nomadVisitor: isNomadVisitor(),
                  traveler: isTravelerVisitor(),
                  lang: i18n.language,
                }),
              });

              if (RegisterResult?.data?._id) {
                setRegisteredUserId(RegisterResult.data._id as string);
                try {
                  sessionStorage.setItem(
                    'pendingRegistration',
                    JSON.stringify({
                      userId: RegisterResult.data._id,
                      email: formData.email,
                      phone: formData.phone,
                    })
                  );
                } catch {
                  /* ignore */
                }
              }
            } catch (error) {
              const apiMessage = (error as { response?: { data?: { message?: string } } }).response?.data?.message;
              if (apiMessage === 'Email already registered') {
                newErrors.email = t('register.errEmailTaken', 'This email is already registered');
                pushStep('email');
                setErrors(newErrors);
                return;
              }
              if (apiMessage === 'Phone already registered') {
                newErrors.phone = t('register.errPhoneTaken', 'This phone number is already registered');
                pushStep('phone');
                setErrors(newErrors);
                return;
              }
              if (!formData.phone.trim() && isMissingPhoneError(apiMessage)) {
                // Le serveur exige encore un numéro : on revient à l'étape téléphone avec un message clair.
                newErrors.phone = t('register.errPhoneNeededServer', 'Please enter your phone number to finish creating your account.');
                pushStep('phone');
                setErrors(newErrors);
                return;
              }
              newErrors.general =
                apiMessage || t('register.errGeneralFailed', 'Registration failed, please try again');
              setErrors(newErrors);
              return;
            }

            // Persist the role chosen on ChoicePage immediately, BEFORE email/SMS
            // verification. This guarantees `typeUser` is set even if the user
            // abandons the flow before verifying — fixing accounts that ended
            // up with `typeUser: null` in DB.
            const pendingUserType = localStorage.getItem('pendingUserType');
            if (
              pendingUserType === 'company' ||
              pendingUserType === 'rep' ||
              pendingUserType === 'call-center'
            ) {
              try {
                await auth.changeUserType(RegisterResult.data._id, pendingUserType);
              } catch (err) {
                console.error('Failed to set typeUser right after register:', err);
              }
            }

            // Backend sends the verification email itself now (register()
            // no longer echoes the code back for us to re-send).
            setSmsOtpAvailable(false);
            setSmsNotice(null);
            try {
              await auth.sendOTP(RegisterResult.data._id, formData.phone);
              setSmsOtpAvailable(true);
            } catch {
              setSmsNotice(t('register.smsNoticeTempUnavailable', 'SMS verification is temporarily unavailable. Use the email code to complete registration.'));
            }

            pushStep('verification');
          }
          break;

        case 'verification': {
          if (!formData.emailOTP || formData.emailOTP.length !== 6) {
            newErrors.verification = t('register.errEmailCode', 'Please enter the 6-digit email verification code');
            break;
          }
          if (smsOtpAvailable && (!formData.phoneOTP || formData.phoneOTP.length !== 6)) {
            newErrors.verification = t('register.errBothCodes', 'Please enter both the email code and the SMS code');
            break;
          }

          setIsLoading(true);

          if (!registeredUserId) {
            newErrors.general = t('register.errSessionExpired', 'Registration session expired. Please start again.');
            pushStep('terms');
            break;
          }

          if (smsOtpAvailable) {
            const otpVerificationResult = await auth.verifyOTP(registeredUserId, formData.phoneOTP);
            if (otpVerificationResult.error) {
              const otpMessage = otpVerificationResult.message || '';
              newErrors.general = otpMessage.toLowerCase().includes('expired')
                ? t('register.errSmsExpired', 'SMS code expired. Use "Try SMS verification" to request a new code.')
                : t('register.errInvalidSms', 'Invalid SMS code. Please try again.');
              break;
            }
          }

          const emailVerificationResult = await auth.verifyEmail({
            email: formData.email,
            code: formData.emailOTP
          });
          if (emailVerificationResult.result?.error) {
            newErrors.general = t('register.errInvalidEmail', 'Invalid email verification code');
            break;
          }

          await completeRegistration(registeredUserId, emailVerificationResult.token, newErrors);
          break;
        }
        default: break;
      }
    } catch (err) {
      newErrors.general = err instanceof Error ? err.message : t('register.errUnexpected', 'An unexpected error occurred');
    } finally {
      setIsLoading(false);
      setErrors(newErrors);
    }
  };

  const goBack = () => {
    if (step === firstStep && navState?.scrollTo && onNavigateToSection) {
      onNavigateToSection(navState.scrollTo);
      return;
    }
    // Retour à la page d'origine de l'offre : jamais /auth/choice (page TAAS) depuis Nomad. TAAS et CLOUD : inchangé.
    let nomadReturn: string | null = null;
    try {
      nomadReturn = readNomadReturn(sessionStorage.getItem(OFFER_RETURN_KEY));
    } catch {
      /* stockage indisponible */
    }
    const nomadBack = defaultUserType === 'call-center' && isNomadVisitor();
    const action = resolveRegisterBack({
      canGoBack: canGoBackInHistory(),
      nomad: nomadBack,
      receptionist: isCloudReceptionistAccountPath(window.location.pathname),
      returnTo: navState?.returnTo,
      nomadReturn,
      pathname: window.location.pathname,
    });
    // Nomad : l'historique interne du module ne recule pas toujours (constaté depuis la connexion NOMAD) ; l'historique du
    // navigateur, lui, ramène bien à la page précédente (connexion, page Nomad).
    if (action.type === 'history') { if (nomadBack) window.history.back(); else navigate(-1); }
    else if (action.type === 'browser-back') window.history.back();
    else if (action.type === 'hard') hardNavigate(action.url);
    else navigate(action.to);
  };

  // Conditions acceptées en créant le compte : étape « Conditions », ou le même écran que l'e-mail (NOMAD, EXPAT).
  const legalConsent = (
    <>
                    <p className="text-sm text-slate-300 leading-relaxed pl-1">
                      <Trans
                        i18nKey="register.termsByClick"
                        defaults="By creating your account, you accept the <terms>Terms of Use</terms> and the <privacy>Privacy Policy</privacy>."
                        components={{
                          terms: (
                            <button
                              type="button"
                              onClick={() => setLegalPart(0)}
                              className="text-harx-400 underline underline-offset-2 hover:text-harx-300"
                            />
                          ),
                          privacy: (
                            <button
                              type="button"
                              onClick={() => setLegalPart(2)}
                              className="text-harx-400 underline underline-offset-2 hover:text-harx-300"
                            />
                          ),
                        }}
                      />
                    </p>
                    <LegalViewerModal
                      open={legalPart !== null}
                      audience={legalAudience}
                      initialPart={legalPart ?? 0}
                      onClose={() => setLegalPart(null)}
                    />
    </>
  );

  return (
    <div className="min-h-screen w-full flex flex-col bg-space-dark-950 text-white animate-fade-in relative overflow-auto">
      <Header
        onSignIn={onSignIn}
        onGetStarted={onGetStarted || (() => {})}
        onNavigateToSection={onNavigateToSection}
        telephony={telephonyContext}
      />
      <AuthBackdrop />

      <div className="flex-1 flex items-center justify-center p-4 py-20 [@media(min-width:1024px)_and_(max-height:1000px)]:!pt-24 [@media(min-width:1024px)_and_(max-height:1000px)]:!pb-6 relative z-10">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-5 auth-card bg-slate-900/60 backdrop-blur-2xl rounded-3xl shadow-2xl overflow-hidden relative z-10">

          {/* Left Side - Brand Section */}
          <div className="hidden lg:flex lg:col-span-2 flex-col justify-between p-10 xl:p-12 bg-gradient-to-b from-[#0a0a18] via-[#0d0d1f] to-[#0a0a18] text-white relative border-r border-white/10">
            <div className="absolute inset-0 bg-[length:32px_32px] opacity-[0.03]" style={{ backgroundImage: 'radial-gradient(circle, white 1px, transparent 1px)' }} />
            <AuthSidePanel journey kind={telephonyContext ? 'telephony' : defaultUserType === 'rep' ? 'rep' : defaultUserType === 'company' ? 'company' : 'neutral'} badge={inviteAccepted && step !== 'success' ? <LaunchOfferPill /> : null} />
          </div>

          {/* Right Side - Form Section */}
          <div className="lg:col-span-3 bg-slate-900/40 p-8 lg:p-14 [@media(min-width:1024px)_and_(max-height:1000px)]:!py-8 flex flex-col justify-center relative">
            <div className="max-w-md mx-auto w-full">
              {step !== 'success' && (
                <button onClick={goBack} className="flex min-h-[44px] items-center text-sm text-slate-450 hover:text-white mb-4 transition-colors">
                  <ArrowLeft className="h-4 w-4 mr-1.5" />
                  {t('register.back', 'Back')}
                </button>
              )}

              {/* Logo de l'offre (TAAS, CLOUD ou NOMAD), le même que sur la première page harx.ai, centré au-dessus des étapes (retour du fondateur 22/11). */}
              {offerId && step !== 'success' ? <div className="mb-6 flex justify-center text-white [&_svg]:h-10 [&_svg]:w-auto [&_svg]:max-w-full [&_svg]:overflow-visible" data-testid="register-offer-word"><OfferWordmark offer={expatOffer ? 'expat' : offerId} label={expatOffer ? 'EXPAT' : offerWord ?? ''} /></div> : null}

              {/* Indicateur d'avancement : une pastille par étape, reliées par une barre qui se remplit */}
              {step !== 'success' && !noName && (
                <div className="auth-stepper mb-8" data-testid="register-stepper" aria-label={t('register.progress', 'Progress')}>
                  {(['name', 'email', 'password', 'phone', 'terms', 'verification'] as const).filter((s) => !(noName && s === 'name')).map((s, idx, all) => {
                    const currentIdx = all.indexOf(step as (typeof all)[number]);
                    const StepIcon = { name: User, email: Mail, password: Lock, phone: Phone, terms: ShieldCheck, verification: KeyRound }[s];
                    const state = idx < currentIdx ? 'done' : idx === currentIdx ? 'active' : 'todo';
                    return (
                      <React.Fragment key={s}>
                        <span className="auth-stepper__dot" data-state={state} aria-current={state === 'active' ? 'step' : undefined}>
                          {state === 'done' ? <Check className="h-4 w-4" /> : <StepIcon className="h-4 w-4" />}
                        </span>
                        {idx < all.length - 1 && <span className="auth-stepper__bar" data-done={idx < currentIdx}><span /></span>}
                      </React.Fragment>
                    );
                  })}
                </div>
              )}

              <div className="text-center mb-8 lg:text-left">
                {/* Sous 1024 px, le panneau de gauche est masqué : pastille « 1 mois offert » au-dessus du titre. */}
                {inviteAccepted && step !== 'success' ? <LaunchOfferPill className="mb-[18px] lg:hidden" /> : null}
                <h2 className="text-3xl font-extrabold text-white mb-2">
                  {step === firstStep ? t('register.titleName', 'Create Account') :
                    step === 'email' ? t('register.titleEmail', 'Contact Details') :
                      step === 'password' ? t('register.titlePassword', 'Secure Account') :
                        step === 'phone' ? t('register.titlePhone', 'Phone Verification') :
                          step === 'terms' ? t('register.titleTerms', 'Final Step') :
                            step === 'verification' ? t('register.titleVerification', 'Verify Account') : t('register.titleSuccess', 'Success')}
                </h2>
                <p className="text-slate-400 text-sm">
                  {step === 'name' ? t('register.descName', "Let's get to know you.") :
                    step === 'email' ? noName ? t('register.descEmailOnly', 'Your email is all we need to get started.') : t('register.descEmail', 'Where should we send updates?') :
                      step === 'password' ? t('register.descPassword', 'Protect your account.') :
                        step === 'phone' ? t('register.descPhone', 'For account security.') :
                          step === 'terms' ? t('register.descTerms', 'Review our policies.') :
                            step === 'verification'
                              ? (smsOtpAvailable ? t('register.descVerificationBoth', 'Check your email and phone for codes.') : t('register.descVerificationEmail', 'Check your email for the verification code.'))
                              :
                              t('register.descSuccess', 'Account created successfully!')}
                </p>
              </div>

              {errors.general && (
                <div className="mb-6 p-4 rounded-xl bg-red-950/30 border border-red-900/50 flex items-start space-x-3 text-left">
                  <p className="text-sm text-red-400 font-medium">{errors.general}</p>
                </div>
              )}

              <div className="space-y-6 animate-fade-in relative min-h-[280px]">

                {step === 'name' && (
                  <div className="space-y-6">
                    <div className="relative group">
                      <User className="absolute left-4 top-3.5 h-5 w-5 text-slate-400 group-focus-within:text-harx-400 transition-colors" />
                      <input
                        type="text"
                        value={formData.fullName}
                        onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                        className="input-premium-glow"
                        placeholder={t('register.placeholderName', 'Full Name')}
                        autoFocus
                      />
                    </div>
                    {errors.name && <p className="text-red-400 text-sm pl-2">{errors.name}</p>}
                    {invite.open ? <InviteCodeField invite={invite} /> : null}
                  </div>
                )}

                {step === 'email' && (
                  <div className="space-y-6">
                    <div className="relative group">
                      <Mail className="absolute left-4 top-3.5 h-5 w-5 text-slate-400 group-focus-within:text-harx-400 transition-colors" />
                      <input
                        type="email"
                        value={formData.email}
                        onChange={(e) => { setFormData({ ...formData, email: e.target.value }); setExistingAccount(false); if (noName) setEmailNotice(null); }}
                        onKeyDown={(e) => { if (noName && e.key === 'Enter' && !isLoading) { e.preventDefault(); void handleNext(); } }}
                        className="input-premium-glow"
                        placeholder={t('register.placeholderEmail', 'Email')}
                        autoFocus
                      />
                    </div>
                    {errors.email && <p className="text-red-400 text-sm pl-2">{errors.email}</p>}
                    {noName && existingAccount ? (
                      <button type="button" onClick={onSignIn} className="inline-flex min-h-[44px] items-center pl-2 text-harx-400 font-semibold hover:text-harx-300 hover:underline">
                        {t('register.signIn', 'Sign in')}
                      </button>
                    ) : null}
                    {noName && emailNotice ? <p role="status" className="rounded-xl border border-green-900/50 bg-green-950/30 p-4 text-sm text-slate-200" data-testid="nomad-resume-sent">{emailNotice}</p> : null}
                    {noName && invite.open ? <InviteCodeField invite={invite} /> : null}
                    {noName ? legalConsent : null}
                  </div>
                )}

                {step === 'password' && (
                  <div className="space-y-6">
                    <div className="relative group">
                      <Lock className="absolute left-4 top-3.5 h-5 w-5 text-slate-400 group-focus-within:text-harx-400 transition-colors" />
                      <input
                        type={showPassword ? "text" : "password"}
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        className="input-premium-glow pr-12"
                        placeholder={t('register.placeholderPassword', 'Choose a strong password')}
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-4 top-3.5 text-slate-400 hover:text-slate-200 transition-colors focus:outline-none"
                      >
                        {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                      </button>
                    </div>
                    <p className="text-xs text-slate-500 pl-2">{t('register.passwordHint', 'Must be at least 8 characters with letters and numbers.')}</p>
                    {errors.password && <p className="text-red-400 text-sm pl-2">{errors.password}</p>}
                    <div className="relative group">
                      <Lock className="absolute left-4 top-3.5 h-5 w-5 text-slate-400 group-focus-within:text-harx-400 transition-colors" />
                      <input
                        type={showPassword ? "text" : "password"}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="input-premium-glow pr-12"
                        placeholder={t('register.placeholderConfirmPassword', 'Confirm your password')}
                        autoComplete="new-password"
                        aria-invalid={Boolean(errors.confirmPassword) || (confirmPassword.length > 0 && confirmPassword !== formData.password)}
                        data-testid="confirm-password"
                      />
                      {confirmPassword.length > 0 && confirmPassword === formData.password ? (
                        <Check className="absolute right-4 top-3.5 h-5 w-5 text-emerald-400" aria-hidden="true" />
                      ) : null}
                    </div>
                    {confirmPassword.length > 0 && confirmPassword !== formData.password && !errors.confirmPassword ? (
                      <p className="text-amber-300 text-xs pl-2">{t('register.errPasswordMismatch', 'Passwords do not match')}</p>
                    ) : null}
                    {confirmPassword.length > 0 && confirmPassword === formData.password ? (
                      <p className="text-emerald-400 text-xs pl-2">{t('register.passwordMatch', 'Passwords match')}</p>
                    ) : null}
                    {errors.confirmPassword && <p className="text-red-400 text-sm pl-2">{errors.confirmPassword}</p>}
                  </div>
                )}

                {step === 'phone' && (
                  <div className="space-y-6">
                    <div className="relative group">
                      <Phone className="absolute left-4 top-3.5 h-5 w-5 text-slate-400 group-focus-within:text-harx-400 transition-colors" />
                      <input
                        type="tel"
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        className="input-premium-glow"
                        placeholder={phoneExample}
                        autoComplete="tel"
                        autoFocus
                        data-testid="register-phone"
                      />
                    </div>
                    <p className="text-sm text-slate-300 pl-1" data-testid="register-phone-hint">
                      {t('register.phoneFormatHint', { example: phoneExample.replace(/ /g, '\u00a0'), defaultValue: 'Enter your number in international format, for example {{example}}.' })}
                    </p>
                    {errors.phone && <p className="text-red-400 text-sm pl-2">{errors.phone}</p>}
                  </div>
                )}

                {step === 'terms' && (
                  <div className="space-y-4">
                    <div className="bg-slate-950/40 p-5 rounded-xl border border-white/[0.06]">
                      <div className="flex items-start space-x-3">
                        <ShieldCheck className="h-6 w-6 text-harx-400 mt-0.5 flex-shrink-0" />
                        <p className="text-sm text-slate-300 leading-relaxed">
                          {t(
                            `register.termsIncludes.${offerId === 'nomad' && legalAudience === 'callcenter' ? 'nomad' : legalAudience}`,
                            'These terms include the conditions that apply to your role on HARX.'
                          )}{' '}
                          {t('register.termsSecurity', 'We prioritize your data security.')}
                        </p>
                      </div>
                    </div>

                    {legalConsent}
                  </div>
                )}

                {step === 'verification' && (
                  <div className="space-y-6">
                    {smsNotice && (
                      <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-900/50 text-sm text-amber-400">
                        {smsNotice}
                      </div>
                    )}
                    {emailNotice && (
                      <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-900/50 text-sm text-amber-400">
                        {emailNotice}
                      </div>
                    )}
                    <div className="space-y-4">
                      <label className="block text-sm font-medium text-slate-300">{t('register.emailCodeLabel', 'Email Code (sent to {{email}})', { email: formData.email })}</label>
                      <input
                        type="text"
                        maxLength={6}
                        value={formData.emailOTP}
                        onChange={(e) => setFormData({ ...formData, emailOTP: e.target.value.replace(/\D/g, '') })}
                        className="input-premium-glow text-center tracking-widest text-lg font-bold"
                        placeholder="000000"
                      />
                      <button
                        type="button"
                        onClick={handleResendEmailOtp}
                        disabled={isResendingEmail}
                        className="text-sm text-harx-400 hover:text-harx-300 font-medium hover:underline disabled:opacity-50 transition-colors"
                      >
                        {t('register.resendEmailCode', 'Resend email code')}
                      </button>
                    </div>
                    {smsOtpAvailable ? (
                      <div className="space-y-4">
                        <label className="block text-sm font-medium text-slate-300">{t('register.smsCodeLabel', 'SMS Code (sent to {{phone}})', { phone: formData.phone })}</label>
                        <input
                          type="text"
                          maxLength={6}
                          value={formData.phoneOTP}
                          onChange={(e) => setFormData({ ...formData, phoneOTP: e.target.value.replace(/\D/g, '') })}
                          className="input-premium-glow text-center tracking-widest text-lg font-bold"
                          placeholder="000000"
                        />
                        <button
                          type="button"
                          onClick={handleSendSmsOtp}
                          disabled={isLoading}
                          className="text-sm text-harx-400 hover:text-harx-300 font-medium hover:underline disabled:opacity-50 transition-colors"
                        >
                          {t('register.resendSmsCode', 'Resend SMS code')}
                        </button>
                      </div>
                    ) : formData.phone.trim() ? (
                      <button
                        type="button"
                        onClick={handleSendSmsOtp}
                        disabled={isLoading}
                        className="w-full text-sm text-harx-400 hover:text-harx-300 font-medium hover:underline disabled:opacity-50 transition-colors"
                      >
                        {t('register.trySms', 'Try SMS verification (optional)')}
                      </button>
                    ) : null}
                    {errors.verification && <p className="text-red-400 text-sm pl-2">{errors.verification}</p>}
                  </div>
                )}

                {step !== 'success' && (
                  <button
                    type="button"
                    onClick={handleNext}
                    disabled={isLoading}
                    className={`btn-primary flex items-center justify-center space-x-2 mt-8 ${isLoading ? 'opacity-80 cursor-wait' : ''}`}
                  >
                    {isLoading ? (
                      <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    ) : (
                      <>
                        <span>{step === 'terms' || (noName && step === 'email') ? t('register.btnCreateAccount', 'Create Account') : step === 'verification' ? t('register.btnVerifyComplete', 'Verify & Complete') : t('register.btnContinue', 'Continue')}</span>
                        <ArrowRight className="h-5 w-5" />
                      </>
                    )}
                  </button>
                )}

                {step === 'success' && (
                  <div className="flex flex-col items-center justify-center space-y-6 py-10 animate-fade-in">
                    <div className="w-20 h-20 bg-green-950/30 border border-green-900/50 rounded-full flex items-center justify-center mb-4">
                      <Check className="h-10 w-10 text-green-400" />
                    </div>
                    <h3 className="text-2xl font-bold text-white">{t('register.successTitle', 'Registration Successful!')}</h3>
                    <p className="text-slate-400">{t('register.redirectingLogin', 'Redirecting to login...')}</p>
                    <div className="w-full max-w-xs bg-slate-800 rounded-full h-1.5 overflow-hidden">
                      <div className="bg-green-500 h-full w-full animate-[shimmer_1s_infinite]"></div>
                    </div>
                  </div>
                )}

                {!isLoading && step === firstStep && (
                  <div className="mt-8 text-center border-t border-white/[0.06] pt-6">
                    <p className="text-slate-400 text-sm">
                      {t('register.alreadyHaveAccount', 'Already have an account?')} {' '}
                      <button onClick={onSignIn} className="inline-flex min-h-[44px] items-center text-harx-400 font-semibold hover:text-harx-300 hover:underline transition-colors">
                        {t('register.signIn', 'Sign in')}
                      </button>
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}