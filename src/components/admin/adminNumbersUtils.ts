export type NumberSituation = 'missing' | 'orphan' | 'unpaid' | 'line_canceled' | 'misrouted' | 'shared';

export type AdminNumberRow = {
  number: string;
  supplier: 'twilio' | 'telnyx' | string;
  /** Le numéro existe chez le fournisseur, donc HARX le paie. */
  held: boolean;
  monthlyCostUsd: number | null;
  client: { userId: string | null; name: string | null } | null;
  /** Numéro de service HARX sans client (ex. appels d'essai). */
  usage?: string | null;
  /** Abonnement du client ; `numbers` = nombre de numéros couverts par ce même abonnement. */
  billing: { label: string; paid: boolean; numbers: number } | null;
  situations: NumberSituation[];
};

export type NumbersSummary = { checkedAt: string; held: number; twilio: number; telnyx: number; monthlyCostUsd: number; orphanCostUsd: number; unreadable?: string[] };

export const SITUATIONS: Record<NumberSituation, { label: string; tone: 'danger' | 'warning' | 'neutral'; todo: string }> = {
  missing: { label: 'Facturé sans numéro', tone: 'danger', todo: 'Redonner un numéro au client ou retirer la fiche.' },
  orphan: { label: 'Payé sans client', tone: 'warning', todo: 'Libérer le numéro ou l’attribuer à un client.' },
  unpaid: { label: 'Client en impayé', tone: 'warning', todo: 'Régler l’impayé avant de suspendre le numéro.' },
  line_canceled: { label: 'Ligne résiliée', tone: 'warning', todo: 'Libérer le numéro ou réactiver la ligne.' },
  misrouted: { label: 'Appels mal dirigés', tone: 'warning', todo: 'Rebrancher les appels reçus sur la production.' },
  shared: { label: 'Double usage', tone: 'neutral', todo: 'Séparer le numéro client du numéro d’appel d’essai.' },
};

export type NumberFilter = 'todo' | 'missing' | 'orphan' | 'unpaid' | 'other' | 'ok' | 'all';
export const NUMBER_FILTERS: Array<{ key: NumberFilter; label: string }> = [
  { key: 'todo', label: 'À traiter' },
  { key: 'missing', label: 'Facturés sans numéro' },
  { key: 'orphan', label: 'Payés sans client' },
  { key: 'unpaid', label: 'Impayés' },
  { key: 'other', label: 'Autres écarts' },
  { key: 'ok', label: 'Conformes' },
  { key: 'all', label: 'Tous' },
];

const inFilter = (n: AdminNumberRow, f: NumberFilter) => {
  const main = n.situations[0];
  if (f === 'all') return true;
  if (f === 'ok') return !main;
  if (f === 'todo') return Boolean(main);
  if (f === 'other') return Boolean(main) && !['missing', 'orphan', 'unpaid'].includes(main);
  return main === f;
};

export function matchesFilter(n: AdminNumberRow, f: NumberFilter, search = '') {
  if (!inFilter(n, f)) return false;
  const term = search.trim().toLowerCase();
  if (!term) return true;
  const digits = term.replace(/\D/g, '').replace(/^0/, '');
  return (n.client?.name || '').toLowerCase().includes(term) || (digits.length >= 3 && n.number.replace(/\D/g, '').includes(digits));
}

export function countByFilter(items: AdminNumberRow[]) {
  return Object.fromEntries(NUMBER_FILTERS.map(({ key }) => [key, items.filter((n) => inFilter(n, key)).length])) as Record<NumberFilter, number>;
}
