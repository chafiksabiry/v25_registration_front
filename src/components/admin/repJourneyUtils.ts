import type { SignupJourneySummary } from './signupJourneyUtils';

export type RepStepState = 'done' | 'current' | 'todo';
export type RepStep = { id: string; group: 'signup' | 'rep'; label: string; state: RepStepState; at?: string | null };

const REP_PHASES: Array<[number, string]> = [
  [1, 'Inscription & vérification'],
  [2, 'Profil REP'],
  [3, 'Évaluations'],
  [4, 'Abonnement'],
  [5, 'Marketplace / Gigs'],
];

type Phase = { status?: string; completedAt?: string | null };
type Progress = { phases?: Record<string, Phase | undefined> } | null | undefined;

function stepAt(journey: SignupJourneySummary | null | undefined, id: string): string | null {
  const s = journey?.recorded ? journey.steps?.find((x) => x.id === id) : undefined;
  return s?.reached ? (s.at as string | null) ?? null : null;
}

/**
 * Parcours REP complet pour la fiche admin : étapes de l'inscription (compte, e-mail, téléphone) puis les 5 phases REP.
 * La première étape non faite est « en cours » ; les suivantes sont « à faire ».
 */
export function buildRepJourney(input: {
  createdAt?: string | null;
  isVerified?: boolean;
  phone?: string | null;
  journey?: SignupJourneySummary | null;
  progress?: Progress;
}): { steps: RepStep[]; finished: boolean; current: RepStep | null } {
  const emailAt = stepAt(input.journey, 'email_verified');
  const phoneAt = stepAt(input.journey, 'phone_verified');
  const raw: Array<Omit<RepStep, 'state'> & { done: boolean }> = [
    { id: 'account_created', group: 'signup', label: 'Compte créé', done: Boolean(input.createdAt), at: input.createdAt ?? null },
    { id: 'email_verified', group: 'signup', label: 'E-mail vérifié', done: Boolean(emailAt || input.isVerified), at: emailAt },
    { id: 'phone_verified', group: 'signup', label: 'Téléphone vérifié', done: Boolean(phoneAt || input.phone), at: phoneAt },
    ...REP_PHASES.map(([n, label]) => {
      const p = input.progress?.phases?.[`phase${n}`];
      return { id: `phase${n}`, group: 'rep' as const, label: `Phase ${n} · ${label}`, done: p?.status === 'completed', at: p?.completedAt ?? null };
    }),
  ];
  let currentFound = false;
  const steps: RepStep[] = raw.map(({ done, ...s }) => {
    if (done) return { ...s, state: 'done' };
    if (!currentFound) { currentFound = true; return { ...s, state: 'current' }; }
    return { ...s, state: 'todo', at: null };
  });
  const current = steps.find((s) => s.state === 'current') ?? null;
  return { steps, finished: !current, current };
}
