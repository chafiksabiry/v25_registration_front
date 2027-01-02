import { describe, expect, it, vi } from 'vitest';
import { CALLCENTRE_PATH, companyWorkspacePath, isTravelerVisitor } from './product';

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
