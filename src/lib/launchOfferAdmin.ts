import axios from 'axios';
import { launchOfferBase } from './launchOffer';

/**
 * Tableau d'administration (T18) de l'opération « 1 mois offert » HARX Nomad + parrainage (recette).
 * Routes serveur (v25_comporchestrator_back, PR #323), JWT admin du tableau de bord (`typeUser === 'admin'`, sinon 401) :
 *  - GET  /api/nomad/launch-offer/admin/summary?filter=all|open|closed
 *  - GET  /api/nomad/launch-offer/admin/referrers
 *  - GET  /api/nomad/launch-offer/admin/to-review
 *  - POST /api/nomad/launch-offer/admin/credits/:id/decision  { decision: 'grant' | 'reject' }
 *  - PUT  /api/nomad/launch-offer/admin/pools/:pool  { cap: entier ≥ places utilisées | null }  (plafond d'une réserve, 03/12/2026 :
 *    « Réglables dans l'admin » ; 409 POOL_CAP_BELOW_USED si inférieur aux places déjà utilisées)
 *  - recette seulement (serveur avec LAUNCH_OFFER_TEST_RESET=1, sinon 404) : GET /admin/redemptions,
 *    POST /admin/redemptions/:id/cancel-test (annuler un mois offert de test ; refusé avec une clé Stripe live)
 * Ce fichier ne contient que des fonctions pures (testées) et le client HTTP.
 */

export type LaunchFilter = 'all' | 'open' | 'closed';

export type LaunchTally = {
  signedUp: number;
  identityVerified: number;
  cardAdded: number;
  paying: number;
  stoppedWithoutCard: number;
};

export type LaunchCode = LaunchTally & {
  code: string;
  kind: 'channel' | 'referral';
  channel: string | null;
  country: string | null;
  referrerFirstName?: string | null;
  used: number;
  cap: number | null;
  open: boolean;
};

/**
 * `cap` : plafond EN VIGUEUR, réglable dans l'admin depuis le 03/12/2026 (null = sans plafond). `defaultCap` : valeur par défaut
 * de l'opération (FR FB 25, Parrainage FR 35, US 20, UK 15, CA 5).
 */
export type LaunchPool = { pool: string; label?: string; cap: number | null; used: number; defaultCap?: number | null; remaining?: number | null };

export type LaunchSummary = {
  offer: { offer?: string; open: boolean; endsAt?: string };
  /** `cap` null : au moins une réserve sans plafond. */
  totals: LaunchTally & { cap: number | null; used: number };
  pools: LaunchPool[];
  codes: LaunchCode[];
  channels: Array<LaunchTally & { channel: string; label?: string }>;
  countries: Array<LaunchTally & { country: string }>;
};

export type CreditStatus = 'granted' | 'pending' | 'skipped' | 'suspended' | 'reverted';

export type LaunchReferrer = {
  referrerUserId?: string | null;
  referrerCompanyId?: string | null;
  firstName?: string | null;
  code: string;
  referrals: number;
  /** Toujours null depuis le 03/12/2026 : plus de limite de filleuls par code (la récompense reste plafonnée à `maxMonths`). */
  maxReferrals?: number | null;
  paying: number;
  monthsEarned: number;
  maxMonths: number;
  credits: Array<{ id?: string; status: CreditStatus; reason?: string | null; amount?: number | null; currency?: string | null; at?: string | null }>;
};

export type ReviewItem = {
  kind: 'redemption' | 'credit';
  id: string;
  code: string | null;
  companyId: string | null;
  flags: Array<string | null>;
  at: string | null;
};

export type DecisionResult = { status: CreditStatus | string; reason?: string; amount?: number; currency?: string };

// ---------------------------------------------------------------------------------------------------------------------------
// Textes T18 (français, mot pour mot).

export const LAUNCH_ADMIN_TITLE = 'Opération « 1 mois offert »';

export const FILTER_OPTIONS: Array<{ value: LaunchFilter; label: string }> = [
  { value: 'all', label: 'Toutes les opérations' },
  { value: 'open', label: 'Ouvertes' },
  { value: 'closed', label: 'Closes' },
];

export const CODE_COLUMNS = [
  'Code',
  'Canal',
  'Pays',
  'Places utilisées / plafond',
  'Inscrits',
  'Identité vérifiée',
  'Carte ajoutée',
  'Payants',
  'Arrêtés sans carte',
] as const;

export const TALLY_COLUMNS = ['Inscrits', 'Identité vérifiée', 'Carte ajoutée', 'Payants', 'Arrêtés sans carte'] as const;

export const REFERRER_COLUMNS = ['Parrain', 'Code', 'Filleuls', 'Filleuls payants', 'Mois gagnés'] as const;

/** Canaux T18 ; mêmes libellés que le serveur (CHANNEL_LABELS), utilisés si la réponse n'en donne pas. */
export const CHANNEL_LABELS: Record<string, string> = {
  fr_referral: 'Parrainage FR',
  fr_facebook: 'Groupes Facebook FR',
  us: 'États-Unis',
  uk: 'Royaume-Uni',
  ca: 'Canada',
  us_referral: 'Parrainage US',
  uk_referral: 'Parrainage UK',
  ca_referral: 'Parrainage CA',
};

export const CHANNEL_ORDER = ['fr_referral', 'fr_facebook', 'us', 'uk', 'ca', 'us_referral', 'uk_referral', 'ca_referral'];

export const COUNTRY_LABELS: Record<string, string> = { FR: 'France', US: 'États-Unis', GB: 'Royaume-Uni', CA: 'Canada' };

const CHANNEL_CODE_ORDER = ['NOMADFB', 'NOMADUS', 'NOMADUK', 'NOMADCA'];

export const channelLabel = (channel: string | null | undefined, fromServer?: string | null): string =>
  (fromServer && fromServer.trim()) || (channel ? CHANNEL_LABELS[channel] || channel : '—');

export const countryLabel = (country: string | null | undefined): string => (country ? COUNTRY_LABELS[country] || country : '—');

// ---------------------------------------------------------------------------------------------------------------------------
// Formatage.

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export const formatCount = (v: unknown): string => num(v).toLocaleString('fr-FR');

/** « x / y » ; plafond inconnu => « x ». */
export const formatRatio = (used: unknown, cap: unknown): string =>
  typeof cap === 'number' && Number.isFinite(cap) ? `${formatCount(used)} / ${formatCount(cap)}` : formatCount(used);

/** Part remplie, bornée à 0–100 (barre de progression). Plafond nul ou inconnu => 0. */
export function fillPercent(used: unknown, cap: unknown): number {
  const c = num(cap);
  if (c <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((num(used) / c) * 100)));
}

const parisParts = (iso: string | null | undefined) => {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return { day: get('day'), month: get('month'), year: get('year'), hour: get('hour'), minute: get('minute') };
};

/** JJ/MM/AAAA, heure de Paris ; date absente ou illisible => « — ». */
export function formatDateFr(iso: string | null | undefined): string {
  const p = parisParts(iso);
  return p ? `${p.day}/${p.month}/${p.year}` : '—';
}

/** JJ/MM/AAAA à HH:MM, heure de Paris. */
export function formatDateTimeFr(iso: string | null | undefined): string {
  const p = parisParts(iso);
  return p ? `${p.day}/${p.month}/${p.year} à ${p.hour}:${p.minute}` : '—';
}

/** Montant en centimes => « 19,99 € ». */
export function formatCentsFr(amount: number | null | undefined, currency: string | null | undefined): string {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return '—';
  try {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: (currency || 'EUR').toUpperCase() }).format(amount / 100);
  } catch {
    return `${(amount / 100).toFixed(2)} ${currency || ''}`.trim();
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// États.

export type CodeState = { label: string; tone: 'success' | 'warning' | 'neutral' };

/** Pastille d'état d'un code : ouvert, complet (plafond atteint) ou fermé (opération close, code désactivé ou expiré). */
export function codeState(row: Pick<LaunchCode, 'open' | 'used' | 'cap'>): CodeState {
  if (row.open) return { label: 'Ouvert', tone: 'success' };
  if (typeof row.cap === 'number' && row.cap > 0 && row.used >= row.cap) return { label: 'Complet', tone: 'warning' };
  return { label: 'Fermé', tone: 'neutral' };
}

export type CodeRow = LaunchTally & {
  key: string;
  code: string;
  /** Nombre de codes regroupés (codes parrains « NOMAD + prénom »), 1 pour un code de canal. */
  count: number;
  channel: string;
  country: string;
  used: number;
  cap: number | null;
  open: boolean;
};

const addTally = (a: LaunchTally, b: Partial<LaunchTally>): LaunchTally => ({
  signedUp: a.signedUp + num(b.signedUp),
  identityVerified: a.identityVerified + num(b.identityVerified),
  cardAdded: a.cardAdded + num(b.cardAdded),
  paying: a.paying + num(b.paying),
  stoppedWithoutCard: a.stoppedWithoutCard + num(b.stoppedWithoutCard),
});

export const EMPTY_TALLY: LaunchTally = { signedUp: 0, identityVerified: 0, cardAdded: 0, paying: 0, stoppedWithoutCard: 0 };

/**
 * Lignes du tableau « Par code » : codes de canal dans l'ordre NOMADFB, NOMADUS, NOMADUK, NOMADCA, puis les codes parrains
 * regroupés en une ligne « NOMAD + prénom » (le détail est dans « Parrains »).
 */
export function codeRows(codes: LaunchCode[] | null | undefined): CodeRow[] {
  const list = Array.isArray(codes) ? codes : [];
  const channelCodes = list
    .filter((c) => c.kind !== 'referral')
    .sort((a, b) => {
      const ia = CHANNEL_CODE_ORDER.indexOf(a.code);
      const ib = CHANNEL_CODE_ORDER.indexOf(b.code);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.code.localeCompare(b.code);
    })
    .map<CodeRow>((c) => ({
      ...addTally(EMPTY_TALLY, c),
      key: c.code,
      code: c.code,
      count: 1,
      channel: channelLabel(c.channel),
      country: countryLabel(c.country),
      used: num(c.used),
      cap: typeof c.cap === 'number' ? c.cap : null,
      open: c.open === true,
    }));
  const referral = list.filter((c) => c.kind === 'referral');
  if (!referral.length) return channelCodes;
  const tally = referral.reduce((acc, c) => addTally(acc, c), EMPTY_TALLY);
  return [
    ...channelCodes,
    {
      ...tally,
      key: 'referral',
      code: 'NOMAD + prénom',
      count: referral.length,
      channel: 'Parrainage',
      country: 'Tous pays',
      used: referral.reduce((a, c) => a + num(c.used), 0),
      cap: referral.reduce((a, c) => a + (typeof c.cap === 'number' ? c.cap : 0), 0) || null,
      open: referral.some((c) => c.open === true),
    },
  ];
}

/** Somme des colonnes de comptage des lignes affichées (ligne « Total »). */
export const sumTally = (rows: Array<Partial<LaunchTally>>): LaunchTally => rows.reduce<LaunchTally>((acc, r) => addTally(acc, r), EMPTY_TALLY);

/** Canaux dans l'ordre T18, libellés T18. */
export function channelRows(channels: LaunchSummary['channels'] | null | undefined) {
  const list = Array.isArray(channels) ? channels : [];
  return [...list]
    .sort((a, b) => {
      const ia = CHANNEL_ORDER.indexOf(a.channel);
      const ib = CHANNEL_ORDER.indexOf(b.channel);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    })
    .map((c) => ({ ...addTally(EMPTY_TALLY, c), key: c.channel, label: channelLabel(c.channel, c.label) }));
}

export function countryRows(countries: LaunchSummary['countries'] | null | undefined) {
  const list = Array.isArray(countries) ? countries : [];
  return list.map((c) => ({ ...addTally(EMPTY_TALLY, c), key: c.country, label: countryLabel(c.country) }));
}

/** Réserves de places : utilisées, plafond, restantes (jamais négatif). */
export function poolRows(pools: LaunchPool[] | null | undefined) {
  const list = Array.isArray(pools) ? pools : [];
  const order = ['fr_facebook', 'fr_referral', 'US', 'GB', 'CA'];
  return [...list]
    .sort((a, b) => {
      const ia = order.indexOf(a.pool);
      const ib = order.indexOf(b.pool);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    })
    .map((p) => ({
      key: p.pool,
      label: (p.label && p.label.trim()) || p.pool,
      used: num(p.used),
      cap: p.cap == null ? null : num(p.cap),
      remaining: p.cap == null ? null : Math.max(0, num(p.cap) - num(p.used)),
      defaultCap: typeof p.defaultCap === 'number' ? p.defaultCap : null,
    }));
}

export type PoolRow = ReturnType<typeof poolRows>[number];

// ---------------------------------------------------------------------------------------------------------------------------
// Plafonds des réserves réglables dans l'admin (décision du fondateur du 03/12/2026).

/** « Plafond : 25 places », « Plafond : 1 place », « Sans plafond ». */
export function capLabel(cap: number | null): string {
  if (cap == null) return 'Sans plafond';
  return `Plafond : ${cap === 1 ? '1 place' : `${formatCount(cap)} places`}`;
}

/** « par défaut : 25 » quand le plafond en vigueur diffère de la valeur par défaut, sinon chaîne vide. */
export function defaultCapNote(row: Pick<PoolRow, 'cap' | 'defaultCap'>): string {
  if (row.defaultCap == null || row.cap === row.defaultCap) return '';
  return `par défaut : ${formatCount(row.defaultCap)}`;
}

/** Saisie du formulaire : entier ≥ places utilisées, ou « Sans plafond » (null). Même règle que le serveur. */
export function parseCapInput(raw: string, unlimited: boolean, used: number): { ok: true; cap: number | null } | { ok: false; error: string } {
  if (unlimited) return { ok: true, cap: null };
  const s = String(raw ?? '').trim();
  if (!/^\d+$/.test(s)) return { ok: false, error: 'Indiquez un nombre entier de places, ou cochez « Sans plafond ».' };
  const cap = Number(s);
  if (cap > 100000) return { ok: false, error: 'Plafond trop grand : 100 000 places au maximum.' };
  if (cap < used) {
    return { ok: false, error: `Le plafond doit être au moins ${formatCount(used)} : ${used === 1 ? '1 place est déjà utilisée' : `${formatCount(used)} places sont déjà utilisées`}.` };
  }
  return { ok: true, cap };
}

const capWords = (cap: number | null) => (cap == null ? 'sans plafond' : cap === 1 ? '1 place' : `${formatCount(cap)} places`);

export function poolCapQuestion(label: string, from: number | null, to: number | null): string {
  return `Changer le plafond « ${label} » : ${capWords(from)} → ${capWords(to)} ? Le nouveau plafond s’applique tout de suite aux prochaines activations.`;
}

export function poolCapSavedMessage(label: string, cap: number | null): string {
  return cap == null ? `Plafond enregistré : « ${label} » est maintenant sans plafond.` : `Plafond enregistré : « ${label} » limité à ${capWords(cap)}.`;
}

export function poolCapErrorMessage(e: unknown): string {
  const status = axios.isAxiosError(e) ? e.response?.status : (e as { status?: number } | null)?.status;
  const data = (axios.isAxiosError(e) ? e.response?.data : undefined) as { code?: string; message?: string; used?: number } | undefined;
  if (data?.code === 'POOL_CAP_BELOW_USED') {
    return typeof data.used === 'number'
      ? `Plafond refusé : ${data.used === 1 ? '1 place est déjà utilisée' : `${formatCount(data.used)} places sont déjà utilisées`} dans cette réserve. Le plafond doit être au moins ${formatCount(data.used)}.`
      : 'Plafond refusé : il est inférieur aux places déjà utilisées dans cette réserve.';
  }
  if (data?.code === 'INVALID_CAP') return 'Plafond refusé : indiquez un nombre entier de places, ou « Sans plafond ».';
  if (data?.code === 'POOL_NOT_FOUND') return 'Réserve inconnue du serveur.';
  if (status === 404) return 'Le serveur ne permet pas encore de modifier les plafonds (mise à jour non déployée).';
  return adminErrorMessage(e);
}

/** « 1 place restante », « 12 places restantes », « Plus aucune place » ; réserve sans plafond (null) : « Sans plafond ». */
export function remainingLabel(remaining: number | null): string {
  if (remaining == null) return 'Sans plafond';
  if (remaining <= 0) return 'Plus aucune place';
  return remaining === 1 ? '1 place restante' : `${formatCount(remaining)} places restantes`;
}

/** Chiffres de la bannière et des cartes. */
export function headline(summary: LaunchSummary | null, referrers: LaunchReferrer[] = []) {
  const t = summary?.totals;
  const used = num(t?.used);
  // Plafond total absent (null) : au moins une réserve sans plafond, aucun « places non prises » calculé.
  const cap = t && t.cap === null ? null : num(t?.cap);
  const paying = num(t?.paying);
  const stopped = num(t?.stoppedWithoutCard);
  const ended = paying + stopped;
  const inTrial = Math.max(0, num(t?.signedUp) - paying - stopped);
  const suspended = referrers.reduce((a, r) => a + (r.credits || []).filter((c) => c.status === 'suspended').length, 0);
  return {
    used,
    cap,
    notTaken: cap == null ? null : Math.max(0, cap - used),
    inTrial,
    cardAdded: num(t?.cardAdded),
    paying,
    stopped,
    ended,
    conversion: ended > 0 ? Math.round((paying / ended) * 100) : null,
    monthsEarned: referrers.reduce((a, r) => a + num(r.monthsEarned), 0),
    referrerCount: referrers.length,
    activeReferrers: referrers.filter((r) => num(r.referrals) > 0).length,
    suspended,
  };
}

export const plural = (n: number, one: string, many: string): string => `${formatCount(n)} ${n > 1 ? many : one}`;

/** Parrains triés par nombre de filleuls (puis filleuls payants, puis code). */
export function sortReferrers(list: LaunchReferrer[] | null | undefined): LaunchReferrer[] {
  return [...(Array.isArray(list) ? list : [])].sort(
    (a, b) => num(b.referrals) - num(a.referrals) || num(b.paying) - num(a.paying) || String(a.code).localeCompare(String(b.code)),
  );
}

/** Pastilles de la colonne « Mois appliqués » d'un parrain. */
export function referrerPills(r: LaunchReferrer): Array<{ label: string; tone: 'success' | 'warning' | 'neutral' | 'danger' }> {
  const pills: Array<{ label: string; tone: 'success' | 'warning' | 'neutral' | 'danger' }> = [];
  const credits = r.credits || [];
  if (num(r.maxMonths) > 0 && num(r.monthsEarned) >= num(r.maxMonths)) pills.push({ label: 'Plafond atteint', tone: 'success' });
  const suspended = credits.filter((c) => c.status === 'suspended').length;
  if (suspended) pills.push({ label: suspended > 1 ? `${suspended} suspendus` : '1 suspendu', tone: 'warning' });
  const reverted = credits.filter((c) => c.status === 'reverted').length;
  if (reverted) pills.push({ label: reverted > 1 ? `${reverted} annulés` : '1 annulé', tone: 'danger' });
  return pills;
}

/** Mois déjà appliqués au solde Stripe du parrain : « 07/02 · 19,99 € ». */
export function grantedCredits(r: LaunchReferrer): string[] {
  return (r.credits || [])
    .filter((c) => c.status === 'granted')
    .map((c) => `${formatDateFr(c.at ?? null)} · ${formatCentsFr(c.amount ?? null, c.currency ?? null)}`);
}

// ---------------------------------------------------------------------------------------------------------------------------
// « À vérifier ».

export const FLAG_LABELS: Record<string, string> = {
  same_ip_as_referrer: 'Même adresse IP que le parrain',
  same_device: 'Même appareil que d’autres inscriptions',
  same_card: 'Même carte bancaire',
  same_identity_as_referrer: 'Même identité que le parrain',
};

/** Signaux d'un élément : `flags` d'un mois offert, ou motif `flags:a,b` d'un crédit parrain suspendu. */
export function parseFlags(flags: Array<string | null | undefined> | null | undefined): string[] {
  const out: string[] = [];
  for (const raw of Array.isArray(flags) ? flags : []) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const body = raw.startsWith('flags:') ? raw.slice('flags:'.length) : raw;
    for (const f of body.split(',')) {
      const v = f.trim();
      if (v && !out.includes(v)) out.push(v);
    }
  }
  return out;
}

export const flagLabel = (flag: string): string => FLAG_LABELS[flag] || flag;

/** Seul un crédit parrain suspendu se décide ici ; un mois offert signalé est seulement montré. */
export const canDecide = (item: Pick<ReviewItem, 'kind'>): boolean => item.kind === 'credit';

export function reviewTitle(item: ReviewItem): string {
  return item.kind === 'credit' ? 'Mois parrain suspendu' : 'Mois offert signalé';
}

/** Ligne de détail : « Code NOMADSARA · société 665f… · 12/12/2026 à 10:40 ». */
export function reviewMeta(item: ReviewItem): string {
  const parts: string[] = [];
  if (item.code) parts.push(item.kind === 'credit' ? `Code parrain ${item.code}` : `Code ${item.code}`);
  if (item.companyId) parts.push(item.kind === 'credit' ? `société du filleul ${item.companyId}` : `société ${item.companyId}`);
  if (item.at) parts.push(formatDateTimeFr(item.at));
  return parts.join(' · ');
}

/** Message après une décision (réponse de POST /admin/credits/:id/decision). */
export function decisionMessage(decision: 'grant' | 'reject', result: DecisionResult | null | undefined): { text: string; tone: 'success' | 'warning' } {
  const status = result?.status;
  if (decision === 'reject') return { text: 'Mois parrain refusé : aucun crédit ne sera versé.', tone: 'success' };
  if (status === 'granted') {
    const amount = typeof result?.amount === 'number' ? ` (${formatCentsFr(result.amount, result.currency)})` : '';
    return { text: `Mois parrain accordé${amount} : crédité sur le solde Stripe du parrain.`, tone: 'success' };
  }
  if (status === 'skipped' && result?.reason === 'max_months') {
    return { text: 'Validé, mais le parrain a déjà 3 mois gagnés : aucun crédit versé.', tone: 'warning' };
  }
  if (status === 'skipped' && result?.reason === 'referrer_stopped') {
    return { text: 'Validé, mais le parrain n’a plus d’abonnement actif : aucun crédit versé.', tone: 'warning' };
  }
  if (status === 'pending') return { text: 'Validé : le crédit Stripe n’a pas encore abouti, il est réessayé automatiquement.', tone: 'warning' };
  return { text: 'Décision enregistrée.', tone: 'success' };
}

/** Message d'erreur lisible pour l'admin. */
export function adminErrorMessage(e: unknown): string {
  const status = axios.isAxiosError(e) ? e.response?.status : (e as { status?: number } | null)?.status;
  const code = axios.isAxiosError(e) ? (e.response?.data as { code?: string } | undefined)?.code : undefined;
  if (status === 401 || status === 403) return 'Accès refusé par le serveur : reconnectez-vous avec un compte administrateur.';
  if (code === 'CREDIT_NOT_FOUND') return 'Ce mois parrain n’est plus suspendu : il a déjà été traité.';
  if (status === 404) return 'Le serveur ne connaît pas encore cette page (opération non déployée sur ce serveur).';
  if (status && status >= 500) return 'Erreur du serveur. Réessayez dans un instant.';
  return 'Serveur injoignable. Vérifiez la connexion et réessayez.';
}

// ---------------------------------------------------------------------------------------------------------------------------
// « Mois offerts (test) » : recette seulement. Le serveur n'expose ces routes qu'avec LAUNCH_OFFER_TEST_RESET=1 ; sinon 404 et la
// section reste masquée.

export type TestRedemption = {
  id: string;
  code: string;
  companyId: string | null;
  companyName?: string | null;
  firstName?: string | null;
  country?: string | null;
  phoneNumber?: string | null;
  status: 'trialing' | 'paid' | 'stopped' | string;
  activatedAt: string | null;
  trialEndsAt?: string | null;
  cardAdded?: boolean;
};

export type CancelTestResult = { cancelled: boolean; id: string; code?: string; subscriptionCanceled?: boolean; reservesRemoved?: number };

export const TEST_SECTION_TITLE = 'Mois offerts (test)';
export const TEST_SECTION_DESC =
  'Recette seulement : annuler un mois offert de test libère sa place, permet à la même personne de réactiver, arrête l’abonnement Stripe d’essai et retire la réserve du numéro. Jamais en production.';
export const TEST_COLUMNS = ['Société', 'Code', 'Pays', 'Activé le', 'Statut'] as const;
export const CANCEL_TEST_LABEL = 'Annuler (test)';

export function redemptionStatusLabel(status: string | null | undefined): { label: string; tone: 'success' | 'warning' | 'neutral' } {
  if (status === 'paid') return { label: 'Payant', tone: 'success' };
  if (status === 'stopped') return { label: 'Arrêté sans carte', tone: 'neutral' };
  return { label: 'En mois offert', tone: 'warning' };
}

/** Société affichée : nom, sinon identifiant, sinon « — ». */
export const companyLabel = (r: Pick<TestRedemption, 'companyName' | 'companyId'>): string =>
  (r.companyName && r.companyName.trim()) || r.companyId || '—';

/** Activations, les plus récentes d'abord. */
export function sortTestRedemptions(list: TestRedemption[] | null | undefined): TestRedemption[] {
  return [...(Array.isArray(list) ? list : [])].sort((a, b) => String(b.activatedAt || '').localeCompare(String(a.activatedAt || '')));
}

export function cancelTestQuestion(r: Pick<TestRedemption, 'code' | 'companyName' | 'companyId'>): string {
  return `Annuler le mois offert de test (code ${r.code}, société ${companyLabel(r)}) ? La place est libérée, l’abonnement Stripe d’essai est arrêté et la même personne pourra réactiver un mois offert. Recette seulement.`;
}

export function cancelTestMessage(r: Pick<TestRedemption, 'code'>, result: CancelTestResult | null | undefined): string {
  const sub = result?.subscriptionCanceled ? ' Abonnement Stripe d’essai arrêté.' : '';
  return `Mois offert de test annulé (code ${r.code}) : place libérée, nouvelle activation possible.${sub}`;
}

export function cancelTestErrorMessage(e: unknown): string {
  const status = axios.isAxiosError(e) ? e.response?.status : (e as { status?: number } | null)?.status;
  const code = axios.isAxiosError(e) ? (e.response?.data as { code?: string } | undefined)?.code : undefined;
  if (code === 'LAUNCH_TEST_RESET_LIVE_REFUSED') return 'Refusé : le serveur utilise une clé Stripe live. L’annulation de test n’est possible qu’en mode test.';
  if (code === 'LAUNCH_REDEMPTION_NOT_FOUND') return 'Ce mois offert n’existe plus : il a déjà été annulé.';
  if (code === 'LAUNCH_STRIPE_FAILED') return 'Stripe n’a pas répondu : rien n’a été supprimé. Réessayez dans un instant.';
  if (status === 404) return 'L’annulation de test n’est pas active sur ce serveur.';
  return adminErrorMessage(e);
}

/** Liste des activations de test ; la section n'existe que si la route répond (sinon `available: false`, section masquée). */
export async function loadTestRedemptions(): Promise<{ available: boolean; rows: TestRedemption[] }> {
  try {
    const out = await launchOfferAdminApi.redemptions();
    if (!out || !Array.isArray(out.redemptions)) return { available: false, rows: [] };
    return { available: true, rows: sortTestRedemptions(out.redemptions) };
  } catch {
    return { available: false, rows: [] };
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// Export CSV (tableau « Par code », colonnes T18), séparateur « ; » pour un tableur français.

const csvCell = (v: unknown): string => {
  const s = String(v ?? '');
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function codesCsv(rows: CodeRow[]): string {
  const lines = [CODE_COLUMNS.map(csvCell).join(';')];
  for (const r of rows) {
    lines.push(
      [
        r.count > 1 ? `${r.code} (${r.count} codes)` : r.code,
        r.channel,
        r.country,
        r.cap == null ? String(r.used) : `${r.used} / ${r.cap}`,
        r.signedUp,
        r.identityVerified,
        r.cardAdded,
        r.paying,
        r.stoppedWithoutCard,
      ].map(csvCell).join(';'),
    );
  }
  return `﻿${lines.join('\r\n')}\r\n`;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Client HTTP (jeton admin de la session ouverte, comme la revue des pièces d'identité).

export const launchOfferAdminBase = (base: string = launchOfferBase()): string => `${base.replace(/\/$/, '')}/admin`;

async function call<T>(method: 'get' | 'post' | 'put', path: string, data?: unknown, params?: Record<string, string>): Promise<T> {
  let token: string | null = null;
  try {
    token = localStorage.getItem('token');
  } catch {
    token = null;
  }
  const response = await axios.request<T>({
    method,
    url: `${launchOfferAdminBase()}${path}`,
    data,
    params,
    timeout: 20000,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  return response.data;
}

export const launchOfferAdminApi = {
  summary: (filter: LaunchFilter = 'all') => call<LaunchSummary>('get', '/summary', undefined, { filter }),
  referrers: () => call<{ referrers: LaunchReferrer[] }>('get', '/referrers'),
  toReview: () => call<{ items: ReviewItem[] }>('get', '/to-review'),
  decide: (creditId: string, decision: 'grant' | 'reject') =>
    call<DecisionResult>('post', `/credits/${encodeURIComponent(creditId)}/decision`, { decision }),
  /** Plafond d'une réserve : entier ≥ places utilisées, ou null = sans plafond. */
  setPoolCap: (pool: string, cap: number | null) => call<LaunchPool & { previousCap?: number | null }>('put', `/pools/${encodeURIComponent(pool)}`, { cap }),
  /** Recette seulement (LAUNCH_OFFER_TEST_RESET=1 côté serveur, sinon 404). */
  redemptions: () => call<{ redemptions: TestRedemption[] }>('get', '/redemptions'),
  cancelTest: (redemptionId: string) => call<CancelTestResult>('post', `/redemptions/${encodeURIComponent(redemptionId)}/cancel-test`),
};
