/**
 * Opération « 1 mois offert » HARX Nomad (recette, 01/12/2026) : champ « Code d'invitation (facultatif) » de l'inscription NOMAD.
 * Routes serveur (v25_comporchestrator_back, PR #323) : `/api/nomad/launch-offer/*`.
 *  - GET  /status          : `{ open }` ; opération fermée (ou route absente / injoignable) => le champ et la pastille sont masqués ;
 *  - GET  /codes/:code     : vérification en direct (publique, 10 essais / heure / IP, ne prend aucune place) ;
 *  - PUT  /saved-code      : code enregistré sur le compte une fois la session obtenue (JWT du titulaire, ne prend aucune place).
 * Un code refusé ou une erreur réseau ne bloque jamais l'inscription. Ce ne sont pas des codes promo Stripe.
 */

export type LaunchCheckReason = 'unknown' | 'full' | 'expired' | 'closed';

export type LaunchCodeCheck =
  | {
      valid: true;
      code: string;
      kind: 'channel' | 'referral';
      country: string | null;
      channel: string | null;
      referrerFirstName?: string | null;
      endsAt?: string;
      offerOpen?: boolean;
    }
  | { valid: false; code: string; reason: LaunchCheckReason; errorCode?: string; message?: string };

/** État du champ, pour l'affichage. `unverified` : vérification impossible (429, réseau) : aucun message, rien n'est bloqué. */
export type InviteState =
  | { status: 'empty' }
  | { status: 'checking'; code: string }
  | { status: 'unverified'; code: string }
  | { status: 'channel'; code: string }
  | { status: 'referral'; code: string; referrer: string }
  | { status: 'unknown' | 'full' | 'expired'; code: string; endsAt: string | null };

/** Fin de l'opération écrite en dur côté serveur (31/12/2026 23:59, Paris), utilisée si la réponse ne donne pas `endsAt`. */
export const LAUNCH_OFFER_ENDS_AT = '2026-12-31T22:59:00.000Z';

/** Mémoire du code pendant l'inscription (les étapes suivantes remplacent `?code=` dans l'adresse). */
export const INVITE_CODE_SESSION_KEY = 'harxNomadInviteCode';
/** Code accepté mais pas encore enregistré sur le compte (PUT refusé, ex. société pas encore créée) : à reprendre par la mise en route. */
export const INVITE_CODE_PENDING_KEY = 'harxNomadPendingInviteCode';

const MAX_LEN = 20;

/** Même règle que le serveur : casse ignorée, espaces / tirets / points / accents retirés (`nomad-Inès` -> `NOMADINES`). */
export function normalizeInviteCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, MAX_LEN);
}

/** `?code=XXX` de l'adresse d'inscription, normalisé ; '' sans paramètre. */
export function inviteCodeFromSearch(search: string | null | undefined): string {
  try {
    return normalizeInviteCode(new URLSearchParams(search || '').get('code'));
  } catch {
    return '';
  }
}

/** Réponse de GET /codes/:code => état du champ. Réponse illisible => `unverified` (jamais bloquant). */
export function stateFromCheck(code: string, body: unknown): InviteState {
  const b = (body ?? {}) as Partial<Record<string, unknown>>;
  if (b.valid === true) {
    const referrer = typeof b.referrerFirstName === 'string' ? b.referrerFirstName.trim() : '';
    if (b.kind === 'referral' && referrer) return { status: 'referral', code, referrer };
    return { status: 'channel', code };
  }
  if (b.valid === false) {
    const endsAt = typeof b.endsAt === 'string' ? b.endsAt : null;
    if (b.reason === 'unknown' || b.reason === 'full' || b.reason === 'expired') return { status: b.reason, code, endsAt };
    // `closed` : l'opération vient de fermer ; le champ sera masqué, aucun message.
    if (b.reason === 'closed') return { status: 'unverified', code };
  }
  return { status: 'unverified', code };
}

export const isAccepted = (s: InviteState): boolean => s.status === 'channel' || s.status === 'referral';
export const isRefused = (s: InviteState): boolean => s.status === 'unknown' || s.status === 'full' || s.status === 'expired';

/**
 * Code à enregistrer une fois le compte créé : accepté, ou non vérifié (le serveur revérifie et refuse un code inconnu).
 * Un code refusé n'est jamais envoyé.
 */
export function codeToSave(s: InviteState): string | null {
  if (s.status === 'channel' || s.status === 'referral' || s.status === 'unverified' || s.status === 'checking') return s.code || null;
  return null;
}

/**
 * Date d'expiration du texte T4 (heure de Paris) : JJ/MM/AAAA (FR, UK, CA, et toute langue hors anglais américain),
 * MM/DD/YYYY pour l'anglais américain.
 */
export function formatExpiry(iso: string | null | undefined, locale: string): string {
  const d = new Date(iso || LAUNCH_OFFER_ENDS_AT);
  const date = Number.isNaN(d.getTime()) ? new Date(LAUNCH_OFFER_ENDS_AT) : d;
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const us = /^en(-US)?$/i.test(locale.trim());
  return us ? `${get('month')}/${get('day')}/${get('year')}` : `${get('day')}/${get('month')}/${get('year')}`;
}

/**
 * Langue de format des dates pour un visiteur en anglais : la langue du navigateur décide entre US (MM/DD) et UK/CA (JJ/MM).
 * Hors anglais, la langue du site suffit.
 */
export function dateLocale(siteLang: string, browserLangs: readonly string[] = []): string {
  const lang = (siteLang || 'en').slice(0, 2).toLowerCase();
  if (lang !== 'en') return lang;
  const en = browserLangs.find((l) => /^en-/i.test(l));
  return en && !/^en-US$/i.test(en) ? en : 'en-US';
}

// ---------------------------------------------------------------------------------------------------------------------------
// Appels serveur (fetch injectable pour les tests).

type Fetcher = (input: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

export function launchOfferBase(env: Record<string, string | undefined> = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {}): string {
  // Même hôte que /api/subscriptions (publicPlansApi.companyPlans) ; recette par défaut.
  const host = env.VITE_COMPORCHESTRATOR_BACK_URL || env.VITE_COMPANY_ORCHESTRATOR_URL || 'https://v25comporchestratorback-recette.up.railway.app';
  return `${String(host).replace(/\/$/, '')}/api/nomad/launch-offer`;
}

const withTimeout = async <T>(p: Promise<T>, ms: number): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<T>((_, rej) => { timer = setTimeout(() => rej(new Error('timeout')), ms); })]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

export function createLaunchOfferApi(fetcher: Fetcher = (u, i) => fetch(u, i), base: string = launchOfferBase()) {
  return {
    /** Opération ouverte ? Toute erreur (route absente, réseau, réponse illisible) => false : le champ reste masqué. */
    async isOpen(): Promise<boolean> {
      try {
        const r = await withTimeout(fetcher(`${base}/status`, { headers: { Accept: 'application/json' } }), 8000);
        if (!r.ok) return false;
        const body = (await r.json()) as { open?: unknown };
        return body?.open === true;
      } catch {
        return false;
      }
    },
    /** Vérification d'un code (normalisé). 429 ou réseau => `unverified`. */
    async check(rawCode: string): Promise<InviteState> {
      const code = normalizeInviteCode(rawCode);
      if (!code) return { status: 'empty' };
      try {
        const r = await withTimeout(fetcher(`${base}/codes/${encodeURIComponent(code)}`, { headers: { Accept: 'application/json' } }), 8000);
        if (!r.ok) return { status: 'unverified', code };
        return stateFromCheck(code, await r.json());
      } catch {
        return { status: 'unverified', code };
      }
    },
    /** Enregistre le code sur le compte (JWT de la session). Ne lève jamais : `true` si le serveur l'a enregistré. */
    async saveCode(rawCode: string, token: string): Promise<boolean> {
      const code = normalizeInviteCode(rawCode);
      if (!code || !token) return false;
      try {
        const r = await withTimeout(
          fetcher(`${base}/saved-code`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ code }),
          }),
          8000,
        );
        return r.ok;
      } catch {
        return false;
      }
    },
  };
}

export type LaunchOfferApi = ReturnType<typeof createLaunchOfferApi>;

/** Lecture / écriture sûres du stockage du navigateur (navigation privée, stockage bloqué). */
export function readStored(storage: Pick<Storage, 'getItem'> | undefined, key: string): string {
  try {
    return normalizeInviteCode(storage?.getItem(key) ?? '');
  } catch {
    return '';
  }
}

export function writeStored(storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined, key: string, code: string): void {
  try {
    if (code) storage?.setItem(key, code);
    else storage?.removeItem(key);
  } catch {
    /* stockage indisponible */
  }
}

/**
 * Après la création du compte et l'obtention de la session : enregistre le code. Ne lève jamais et ne bloque pas l'inscription.
 * Enregistré => mémoires effacées ; refusé ou injoignable => code gardé (localStorage) pour la mise en route.
 */
export async function saveInviteCodeAfterSignup(opts: {
  api: Pick<LaunchOfferApi, 'saveCode'>;
  state: InviteState;
  token: string;
  session?: Pick<Storage, 'setItem' | 'removeItem'>;
  local?: Pick<Storage, 'setItem' | 'removeItem'>;
}): Promise<'saved' | 'pending' | 'none'> {
  const code = codeToSave(opts.state);
  writeStored(opts.session, INVITE_CODE_SESSION_KEY, '');
  if (!code) {
    writeStored(opts.local, INVITE_CODE_PENDING_KEY, '');
    return 'none';
  }
  const ok = await opts.api.saveCode(code, opts.token);
  writeStored(opts.local, INVITE_CODE_PENDING_KEY, ok ? '' : code);
  return ok ? 'saved' : 'pending';
}
