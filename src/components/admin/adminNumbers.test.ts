import { describe, expect, it } from 'vitest';
import { countByFilter, matchesFilter, type AdminNumberRow } from './adminNumbersUtils';
import { ADMIN_NAV_GROUPS, ADMIN_SECTIONS } from './adminSections';

const row = (over: Partial<AdminNumberRow>): AdminNumberRow => ({
  number: '+33100000001', supplier: 'twilio', held: true, monthlyCostUsd: 1, client: { userId: null, name: 'Société Test' }, billing: null, situations: [], ...over,
});

describe('contrôle des numéros', () => {
  it('compte chaque numéro une seule fois, sur sa première situation', () => {
    const items = [row({}), row({ situations: ['missing'], held: false }), row({ situations: ['orphan'], client: null }), row({ situations: ['unpaid', 'line_canceled', 'misrouted'] }), row({ situations: ['shared'] })];
    expect(countByFilter(items)).toEqual({ todo: 4, missing: 1, orphan: 1, unpaid: 1, other: 1, ok: 1, all: 5 });
  });
  it('cherche par nom ou par numéro national', () => {
    expect(matchesFilter(row({}), 'all', 'société')).toBe(true);
    expect(matchesFilter(row({}), 'all', '01 00 00 00 01')).toBe(true);
    expect(matchesFilter(row({}), 'all', 'autre')).toBe(false);
  });
  it('chaque page admin apparaît une seule fois dans le menu', () => {
    expect(ADMIN_NAV_GROUPS.flatMap((g) => g.items.map((i) => i.to)).sort()).toEqual(ADMIN_SECTIONS.map((s) => s.to).sort());
  });
});
