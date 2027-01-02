import { afterEach, describe, expect, it, vi } from 'vitest';
import { CALLCENTRE_PATH, companyWorkspacePath, isTravelerVisitor, keepsFullSignup } from './product';

describe('companyWorkspacePath (arbitrage 12)', () => {
  it('envoie un compte Call Center vers /telephony, plus jamais vers /call-center', () => {
    expect(CALLCENTRE_PATH).toBe('/telephony');
    expect(companyWorkspacePath('call-center', false)).toBe('/telephony');
    expect(companyWorkspacePath('call-center', true)).toBe('/telephony');
  });

  it('garde /telephony pour un compte entreprise venu du produit Téléphonie', () => {
    expect(companyWorkspacePath('company', true)).toBe('/telephony');
  });

  it('garde /company pour un compte entreprise ordinaire', () => {
    expect(companyWorkspacePath('company', false)).toBe('/company');
    expect(companyWorkspacePath(undefined, false)).toBe('/company');
  });

  it('ne renvoie jamais /call-center', () => {
    for (const t of ['call-center', 'company', 'rep', null]) {
      for (const p of [true, false]) expect(companyWorkspacePath(t, p).startsWith('/call-center')).toBe(false);
    }
  });
});

describe('isTravelerVisitor : Traveler garde l’inscription complète, NOMAD et EXPAT l’e-mail seul', () => {
  it('suit l’offre retenue par le portail', () => {
    let pending: string | null = null;
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'harx_pending_offer' ? pending : null) });
    expect(isTravelerVisitor()).toBe(false);
    pending = 'nomad_expat';
    expect(isTravelerVisitor()).toBe(false);
    pending = 'nomad_traveler';
    expect(isTravelerVisitor()).toBe(true);
    vi.unstubAllGlobals();
  });
});

describe('keepsFullSignup : en production, NOMAD seul passe à l’e-mail seul', () => {
  const setup = (entries: Record<string, string>) => vi.stubGlobal('localStorage', { getItem: (k: string) => entries[k] ?? null });
  afterEach(() => vi.unstubAllGlobals());
  it('EXPAT et Traveler gardent l’inscription complète', () => {
    setup({ harx_cc_pending_plan: 'nomad_expat' });
    expect(keepsFullSignup()).toBe(true);
    setup({ harx_pending_offer: 'nomad_traveler' });
    expect(keepsFullSignup()).toBe(true);
  });
  it('NOMAD : e-mail seul', () => {
    setup({ harx_cc_pending_plan: 'nomad_solo' });
    expect(keepsFullSignup()).toBe(false);
    setup({});
    expect(keepsFullSignup()).toBe(false);
  });
});
