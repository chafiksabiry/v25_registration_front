import React from 'react';
import { AlertCircle, CheckCircle2, Gift, Loader2, Ticket } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { InviteCodeController } from '../hooks/useInviteCode';
import { dateLocale, formatExpiry, isAccepted, isRefused } from '../lib/launchOffer';

/**
 * Opération « 1 mois offert » (recette) : champ « Code d'invitation (facultatif) » de l'étape « Créer un compte » de l'inscription
 * NOMAD (textes T1 à T4) et pastille T5. Maquette validée : aso/maquette-mois-offert, captures inscription-1a à 1f.
 * Un code refusé n'empêche jamais de continuer : « Continuer » reste actif et « Continuer sans code » vide le champ.
 * Tous les textes font au moins 14 px.
 */
export function InviteCodeField({ invite }: { invite: InviteCodeController }) {
  const { t, i18n } = useTranslation();
  const { state, value } = invite;
  const ok = isAccepted(state);
  const bad = isRefused(state);
  const helpId = 'invite-code-help';
  const msgId = 'invite-code-message';

  let message: React.ReactNode = null;
  if (state.status === 'channel') message = t('launchOffer.acceptedChannel');
  else if (state.status === 'referral') message = t('launchOffer.acceptedReferral', { parrain: state.referrer, interpolation: { escapeValue: false } });
  else if (state.status === 'unknown') message = t('launchOffer.errUnknown');
  else if (state.status === 'full') message = t('launchOffer.errFull');
  else if (state.status === 'expired') {
    const browser = typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language];
    message = t('launchOffer.errExpired', { date: formatExpiry(state.endsAt, dateLocale(i18n.language, browser)) });
  }

  return (
    <div data-testid="register-invite-code">
      <label htmlFor="invite-code" className="mb-2 block text-left text-[14px] font-bold leading-5 text-slate-200">
        {t('launchOffer.inviteLabel')} <span className="font-medium text-slate-400">{t('launchOffer.inviteOptional')}</span>
      </label>
      <div className="relative group">
        <Ticket className="absolute left-4 top-[1.1rem] h-5 w-5 text-slate-400 group-focus-within:text-harx-400 transition-colors" aria-hidden="true" />
        <input
          id="invite-code"
          type="text"
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          maxLength={24}
          value={value}
          onChange={(e) => invite.setValue(e.target.value)}
          onBlur={() => { if (value) void invite.verify(); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && value) void invite.verify(); }}
          aria-describedby={message ? msgId : helpId}
          aria-invalid={bad || undefined}
          className={`input-premium-glow !pl-12 text-[16px] font-bold uppercase tracking-[0.06em] ${
            ok ? '!border-emerald-400/80 !shadow-[0_0_0_3px_rgba(52,211,153,.18)]' : bad ? '!border-rose-400/85 !shadow-[0_0_0_3px_rgba(251,113,133,.18)]' : ''
          }`}
        />
        {state.status === 'checking' ? (
          <Loader2 className="absolute right-4 top-[1.1rem] h-5 w-5 animate-spin text-slate-400" aria-label={t('launchOffer.checking')} />
        ) : null}
      </div>
      {message ? (
        <div
          id={msgId}
          role={ok ? 'status' : 'alert'}
          className={`mt-2.5 flex items-start gap-2.5 rounded-[14px] border px-3.5 py-3 text-left text-[14px] leading-5 ${
            ok ? 'border-emerald-400/55 bg-emerald-500/[.12] text-emerald-100' : 'border-rose-400/60 bg-rose-500/[.12] text-rose-100'
          }`}
        >
          {ok ? <CheckCircle2 className="mt-px h-5 w-5 flex-none text-emerald-400" aria-hidden="true" /> : <AlertCircle className="mt-px h-5 w-5 flex-none text-rose-400" aria-hidden="true" />}
          <div>
            <p className={ok ? 'font-extrabold text-white' : ''}>{message}</p>
            {bad ? (
              <button
                type="button"
                onClick={invite.clear}
                className="mt-1 min-h-[44px] text-[14px] font-extrabold text-rose-300 underline underline-offset-2 hover:text-white"
              >
                {t('launchOffer.continueWithout')}
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <p id={helpId} className="mt-2 pl-1 text-left text-[14px] leading-5 text-slate-400">{t('launchOffer.inviteHelp')}</p>
      )}
    </div>
  );
}

/** Pastille T5 « 1 mois offert · sans carte bancaire » (panneau de gauche ; au-dessus du titre sous 1024 px). */
export function LaunchOfferPill({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <div
      data-testid="launch-offer-pill"
      className={`inline-flex items-center gap-2 rounded-full bg-[linear-gradient(90deg,#F7941E,#E6188D_55%,#ED1C24)] px-3.5 py-[7px] text-[14px] font-extrabold leading-[18px] text-white shadow-[0_6px_18px_rgba(230,24,141,.35)] ${className}`}
    >
      <Gift className="h-4 w-4 flex-none" aria-hidden="true" />
      {t('launchOffer.pill')}
    </div>
  );
}
