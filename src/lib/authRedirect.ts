import axios from "axios";
import Cookies from "js-cookie";
import { jwtDecode } from "jwt-decode";
import { auth } from "./api";
import { INVITATIONS_SEEN_KEY, fetchPendingInvitations } from "./agentInvitations";
import { hardNavigate } from "./appNavigation";
import { readStoredAuthToken } from "./authSync";
import { NOMAD_POST_LOGIN_PATH, callcentreHome, clearProduct, companyWorkspacePath, handNomadProfileToPortal, isCallcentreProduct, isNomadAccountHint } from "./product";

interface TokenPayload {
  userId?: string;
  typeUser?: string | null;
  exp?: number;
}

const SESSION_COOKIE_OPTS = { path: '/', sameSite: 'Lax' as const };

/** Remove persisted userId from localStorage and cookies (both path variants). */
export function clearSessionUserId(): void {
  localStorage.removeItem('userId');
  Cookies.remove('userId', SESSION_COOKIE_OPTS);
  Cookies.remove('userId');
}

/** Clear all auth session data (token, userId, profile caches). */
export function clearAuthSession(): void {
  localStorage.removeItem('token');
  localStorage.removeItem('harx_remember');
  document.cookie = 'harx_session=; path=/; max-age=0; SameSite=Lax';
  clearSessionUserId();
  localStorage.removeItem('userType');
  localStorage.removeItem('companyId');
  localStorage.removeItem('companyName');
  localStorage.removeItem('companyLogo');
  localStorage.removeItem('userFullName');
  localStorage.removeItem('userEmail');
  localStorage.removeItem('companyOnboardingProgress');
  localStorage.removeItem('selectedGigId');
  localStorage.removeItem('pendingUserType');
  localStorage.removeItem('callCenterStaff');
  localStorage.removeItem('employerCompanyId');
  localStorage.removeItem('mustChangePassword');
  clearProduct();
}

/** Persist userId cookie from JWT / localStorage so company MFE auth gates pass. */
export function syncSessionUserIdCookie(token?: string | null): string | null {
  const userId = getSessionUserId(token);
  if (userId) {
    Cookies.set('userId', userId, SESSION_COOKIE_OPTS);
    localStorage.setItem('userId', userId);
  }
  return userId;
}

/** Valid JWT in localStorage (full login session). */
export function isSessionActive(token?: string | null): boolean {
  const stored = token ?? readStoredAuthToken();
  if (!stored) return false;

  try {
    const decoded = jwtDecode<TokenPayload>(stored);
    if (decoded.exp && decoded.exp * 1000 < Date.now()) return false;
    return Boolean(decoded.userId);
  } catch {
    return false;
  }
}

/**
 * Navbar session: valid JWT OR lingering userId (cookie/localStorage).
 * Reps can stay usable via userId/profileData after JWT expiry; the landing
 * header must follow the same rule or it keeps showing Sign In.
 */
export function hasUiSession(token?: string | null): boolean {
  if (isSessionActive(token)) return true;
  return Boolean(getSessionUserId(token));
}

export function getSessionUserId(token?: string | null): string | null {
  const stored = token ?? readStoredAuthToken();
  if (stored) {
    try {
      const decoded = jwtDecode<TokenPayload>(stored);
      if (decoded.userId) return decoded.userId;
    } catch {
      /* ignore */
    }
  }
  return Cookies.get("userId") ?? localStorage.getItem("userId") ?? null;
}

export function getSessionToken(): string {
  return readStoredAuthToken() ?? "";
}

const REP_ONBOARDING_STATE_KEY = "rep_onboarding_state";
const PROFILE_DATA_KEY = "profileData";

type RepPhaseStatus = { status?: string };
type RepProfileSnapshot = {
  isBasicProfileCompleted?: boolean;
  status?: string;
  generatedSummary?: string;
  professionalSummary?: { profileDescription?: string };
  experience?: unknown[];
  experiences?: unknown[];
  personalInfo?: { firstName?: string; first_name?: string };
  gigs?: Array<{ status?: string } | null>;
  onboardingProgress?: {
    currentPhase?: number;
    phases?: Record<string, RepPhaseStatus>;
  };
};

/** Mount prefix for the unified rep app (qiankun host = `/reps`). */
function getRepMountBase(): string {
  const creation =
    import.meta.env.VITE_REP_CREATION_PROFILE_URL || "/reps/profile-import";
  if (creation.endsWith("/profile-import")) {
    const base = creation.slice(0, -"/profile-import".length);
    return base || "/reps";
  }
  const orchestrator = import.meta.env.VITE_REP_ORCHESTRATOR_URL || "/reps";
  return String(orchestrator).replace(/\/$/, "") || "/reps";
}

function toRepAbsoluteUrl(appPath: string): string {
  const base = getRepMountBase();
  const path = appPath.startsWith("/") ? appPath : `/${appPath}`;
  return `${base}${path}`;
}

function isRepPhaseCompleted(
  phases: Record<string, RepPhaseStatus> | undefined,
  n: number
): boolean {
  return phases?.[`phase${n}`]?.status === "completed";
}

function hasRepProfileContent(profile: RepProfileSnapshot): boolean {
  if (profile.isBasicProfileCompleted === true) return true;
  if (typeof profile.generatedSummary === "string" && profile.generatedSummary.trim()) {
    return true;
  }
  const desc = profile.professionalSummary?.profileDescription;
  if (typeof desc === "string" && desc.trim()) return true;
  if (Array.isArray(profile.experience) && profile.experience.length > 0) return true;
  if (Array.isArray(profile.experiences) && profile.experiences.length > 0) return true;
  const firstName =
    profile.personalInfo?.firstName || profile.personalInfo?.first_name;
  return typeof firstName === "string" && Boolean(firstName.trim());
}

/**
 * Resume the current onboarding step after login.
 * Do not key solely on `isBasicProfileCompleted` — that flag is only set at
 * the end of the CV editor, so mid-funnel reps were always sent to Import CV.
 */
function computeRepRedirectFromProfile(profileData: RepProfileSnapshot): string {
  const phases = profileData.onboardingProgress?.phases;
  const currentPhase = Number(profileData.onboardingProgress?.currentPhase) || 1;
  const isPublished = profileData.status === "completed";
  const coreDone =
    isPublished ||
    [1, 2, 3, 4].every((n) => isRepPhaseCompleted(phases, n));
  const gigEngaged =
    Array.isArray(profileData.gigs) &&
    profileData.gigs.some(
      (g) => g && ["requested", "enrolled"].includes(String(g.status))
    );

  if (isPublished) return toRepAbsoluteUrl("/dashboard");
  if (coreDone && gigEngaged) return toRepAbsoluteUrl("/profile");
  if (coreDone || isRepPhaseCompleted(phases, 4)) {
    return toRepAbsoluteUrl("/marketplace");
  }
  if (
    isRepPhaseCompleted(phases, 3) ||
    currentPhase >= 4 ||
    phases?.phase4?.status === "in_progress"
  ) {
    return toRepAbsoluteUrl("/orchestrator/subscription");
  }
  if (
    isRepPhaseCompleted(phases, 2) ||
    currentPhase >= 3 ||
    phases?.phase3?.status === "in_progress"
  ) {
    return toRepAbsoluteUrl("/orchestrator/skills");
  }
  if (profileData.isBasicProfileCompleted === true) {
    return toRepAbsoluteUrl("/orchestrator/profile");
  }
  if (hasRepProfileContent(profileData)) {
    return toRepAbsoluteUrl("/profile-editor");
  }
  return (
    import.meta.env.VITE_REP_CREATION_PROFILE_URL ||
    toRepAbsoluteUrl("/profile-import")
  );
}

function syncRepOnboardingToLocalStorage(
  profileData: Record<string, unknown>,
  userId: string
): void {
  try {
    localStorage.setItem(PROFILE_DATA_KEY, JSON.stringify(profileData));
    localStorage.setItem("profileDataTimestamp", String(Date.now()));

    const phases = (profileData.onboardingProgress as { phases?: Record<string, { status?: string }> })
      ?.phases;
    const snapshot: Record<number, boolean> = {};
    for (let n = 1; n <= 5; n++) {
      snapshot[n] = phases?.[`phase${n}`]?.status === "completed";
    }
    localStorage.setItem("rep_phase_completion", JSON.stringify(snapshot));

    const nextPath = computeRepRedirectFromProfile(
      profileData as RepProfileSnapshot
    );

    localStorage.setItem(
      REP_ONBOARDING_STATE_KEY,
      JSON.stringify({
        userId,
        isBasicProfileCompleted: profileData.isBasicProfileCompleted === true,
        allPhasesDone: [1, 2, 3, 4].every((n) => snapshot[n]),
        isPublished: profileData.status === "completed",
        nextPath,
        updatedAt: Date.now(),
      })
    );
  } catch {
    /* ignore storage errors */
  }
}

/** Fallback only when the profile API is unreachable. */
function getRepRedirectFromLocalStorage(userId: string): string | null {
  try {
    const stateRaw = localStorage.getItem(REP_ONBOARDING_STATE_KEY);
    if (stateRaw) {
      const state = JSON.parse(stateRaw) as {
        userId?: string;
        nextPath?: string;
      };
      if (state.userId === userId && typeof state.nextPath === "string" && state.nextPath) {
        return state.nextPath;
      }
    }

    const profileRaw = localStorage.getItem(PROFILE_DATA_KEY);
    if (profileRaw) {
      return computeRepRedirectFromProfile(JSON.parse(profileRaw));
    }
  } catch {
    /* fall through */
  }
  return null;
}

/**
 * Post-sign-in destination (company → /company, rep → env URLs).
 * Never returns `/app2` (deprecated blank page).
 */
export async function getPostLoginRedirectUrl(
  userId: string,
  token: string
): Promise<string | null> {
  const dest = await computePostLoginRedirectUrl(userId, token);
  if (!dest) return dest;
  // A person invited by a call centre accepts or declines right after signing in.
  try {
    if (sessionStorage.getItem(INVITATIONS_SEEN_KEY) !== "1") {
      const pending = await fetchPendingInvitations(token);
      if (pending.length > 0) return `/auth/invitations?next=${encodeURIComponent(dest)}`;
    }
  } catch {
    /* storage unavailable: go straight to the destination */
  }
  return dest;
}

async function computePostLoginRedirectUrl(
  userId: string,
  token: string
): Promise<string | null> {
  try {
    const checkUserType = await auth.checkUserType(userId);
    // Compte NOMAD sans type enregistré (compte créé dans l'app avant le 16/12/2026) : parcours NOMAD, jamais l'espace entreprise
    // (/company) ni le parcours CLOUD. NOMAD, CLOUD et entreprise sont des chemins distincts.
    if (checkUserType.userType == null && checkUserType.offer === "nomad") {
      localStorage.setItem("userType", "call-center");
      handNomadProfileToPortal();
      return NOMAD_POST_LOGIN_PATH;
    }
    if (checkUserType.userType == null) return null;

    if (checkUserType.userType === "admin") {
      return "/admin";
    }

    // Call centers land on the /telephony application.
    if (
      checkUserType.userType === "company" ||
      checkUserType.userType === "call-center"
    ) {
      // Accounts that came from the standalone Call Centre product land there.
      // Le produit est porté par le compte (il survit à la déconnexion), avec repli sur le lien d'arrivée.
      // Compte NOMAD (offre lue par le serveur) : poste NOMAD quelle que soit la page de connexion, jamais l'espace entreprise.
      const nomadAccount = checkUserType.offer === "nomad";
      const callcentre = nomadAccount || checkUserType.product === "callcentre" || isCallcentreProduct();
      if (isCallcentreProduct() && checkUserType.product !== "callcentre") {
        // Compte créé avant que le produit soit porté par le compte : on le rattache pour les prochaines connexions.
        auth.setProduct("callcentre", token).catch(() => undefined);
      }
      // Compte Call Center : application /telephony (l'ancienne /call-center est retirée, arbitrage 12).
      // Visiteur ou compte NOMAD (porte /nomad/connexion, parcours Nomad Solo, bouton « Tableau de bord ») : poste NOMAD /nomad/poste (adresses NOMAD du 24/11/2026) ;
      // le portail renvoie vers /nomad/mise-en-route tant que la mise en route n'est pas finie. Les autres comptes gardent
      // /telephony (le portail y redirige lui-même les comptes NOMAD).
      const dest = nomadAccount || (callcentre && isNomadAccountHint()) ? NOMAD_POST_LOGIN_PATH : companyWorkspacePath(checkUserType.userType, callcentre);
      // Porte NOMAD : le portail ouvre le parcours Nomad (profil « solo »), même dans un navigateur neuf.
      if (callcentre) handNomadProfileToPortal();
      try {
        localStorage.setItem("userType", checkUserType.userType);
        const { data: onboardingProgress } = await axios.get(
          `${import.meta.env.VITE_COMPANY_API_URL}/onboarding/companies/${userId}/onboardingProgress`
        );
        if (
          onboardingProgress.currentPhase !== 4 ||
          !onboardingProgress.phases?.find((p: { id: number }) => p.id === 4)?.completed
        ) {
          return dest;
        }
        return dest;
      } catch (e: unknown) {
        const status =
          e &&
          typeof e === "object" &&
          "response" in e &&
          (e as { response?: { status?: number } }).response?.status;
        if (status === 404) return dest;
        throw e;
      }
    }

    // Invited company teammate: company workspace and company permissions, not the REP app.
    if (checkUserType.userType === "company-member") {
      localStorage.setItem("userType", "company");
      localStorage.removeItem("callCenterStaff");
      const companyId = checkUserType.employerCompanyId;
      if (companyId) {
        localStorage.setItem("companyId", companyId);
        localStorage.setItem("employerCompanyId", companyId);
        Cookies.set("companyId", companyId, SESSION_COOKIE_OPTS);
      }
      // Product carried by the account, falling back to the arrival link (?product=callcentre).
      const callcentreMember = checkUserType.product === "callcentre" || isCallcentreProduct();
      if (checkUserType.mustChangePassword) {
        localStorage.setItem("mustChangePassword", "1");
        // Telephony shows its own forced-password screen.
        return callcentreMember ? callcentreHome() : "/company/#/dashboard/account-settings?changePassword=1";
      }
      localStorage.removeItem("mustChangePassword");
      return callcentreMember ? callcentreHome() : "/company/#/dashboard/main";
    }

    // Always prefer live profile so login resumes the real onboarding step
    // (stale localStorage used to force /profile-import).
    try {
      // Call-center staff (provisioned by employer): skip marketplace onboarding.
      if (
        checkUserType.employerCompanyId ||
        checkUserType.mustChangePassword
      ) {
        localStorage.setItem('userType', 'rep');
        localStorage.setItem('callCenterStaff', '1');
        if (checkUserType.employerCompanyId) {
          localStorage.setItem('employerCompanyId', checkUserType.employerCompanyId);
        }
        if (checkUserType.mustChangePassword) {
          localStorage.setItem('mustChangePassword', '1');
          // Compte Téléphonie (ex. secrétaire invitée) : le mot de passe temporaire se change dans le portail Téléphonie,
          // pas dans l'espace des agents REPS, qui reste réservé aux agents du marketplace.
          if (checkUserType.product === 'callcentre' || isCallcentreProduct()) {
            if (checkUserType.product !== 'callcentre') auth.setProduct('callcentre', token).catch(() => undefined);
            return callcentreHome();
          }
          return toRepAbsoluteUrl('/account-settings?changePassword=1');
        }
        return checkUserType.product === 'callcentre' || isCallcentreProduct() ? callcentreHome() : toRepAbsoluteUrl('/dashboard');
      }

      const { data: profileData } = await axios.get(
        `${import.meta.env.VITE_REP_API_URL}/profiles/${userId}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      syncRepOnboardingToLocalStorage(profileData, userId);
      return computeRepRedirectFromProfile(profileData);
    } catch {
      if (localStorage.getItem('callCenterStaff') === '1') {
        return toRepAbsoluteUrl('/dashboard');
      }
      return (
        getRepRedirectFromLocalStorage(userId) ||
        import.meta.env.VITE_REP_CREATION_PROFILE_URL ||
        toRepAbsoluteUrl("/profile-import")
      );
    }
  } catch {
    return null;
  }
}

/** Redirect authenticated users away from guest-only pages. */
export async function redirectIfAuthenticated(token?: string | null): Promise<boolean> {
  if (!isSessionActive(token)) return false;

  const userId = syncSessionUserIdCookie(token) ?? getSessionUserId(token);

  // A JWT alone (e.g. password-recovery verify step) is not a full login session.
  // Without the userId cookie the company/rep apps reject the user → redirect loop.
  if (!userId) {
    const recoveryInProgress = sessionStorage.getItem("passwordRecoveryFlow");
    if (recoveryInProgress || readStoredAuthToken()) {
      clearAuthSession();
    }
    return false;
  }

  const dest = await getPostLoginRedirectUrl(userId, getSessionToken());
  hardNavigate(dest || "/company");
  return true;
}
