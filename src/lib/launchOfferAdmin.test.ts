import { describe, expect, it } from 'vitest';
import {
  CHANNEL_LABELS,
  CODE_COLUMNS,
  FILTER_OPTIONS,
  LAUNCH_ADMIN_TITLE,
  REFERRER_COLUMNS,
  adminErrorMessage,
  canDecide,
  channelRows,
  codeRows,
  codeState,
  codesCsv,
  countryRows,
  decisionMessage,
  fillPercent,
  flagLabel,
  formatCentsFr,
  formatDateFr,
  formatDateTimeFr,
  formatRatio,
  grantedCredits,
  headline,
  launchOfferAdminBase,
  parseFlags,
  poolRows,
  referrerPills,
  remainingLabel,
  reviewMeta,
  reviewTitle,
  sortReferrers,
  sumTally,
  type LaunchCode,
  type LaunchReferrer,
  type LaunchSummary,
} from './launchOfferAdmin';
import { ADMIN_NAV_GROUPS, resolveAdminTabTitle } from '../components/admin/adminSections';

const tally = (signedUp = 0, cardAdded = 0, paying = 0, stoppedWithoutCard = 0) => ({
  signedUp, identityVerified: signedUp, cardAdded, paying, stoppedWithoutCard,
});

const code = (over: Partial<LaunchCode>): LaunchCode => ({
  code: 'NOMADFB', kind: 'channel', channel: 'fr_facebook', country: 'FR', used: 0, cap: 25, open: true, ...tally(), ...over,
});

describe('textes T18 (français, mot pour mot)', () => {
  it('titre, colonnes, filtre, canaux', () => {
    expect(LAUNCH_ADMIN_TITLE).toBe('Opération « 1 mois offert »');
    expect([...CODE_COLUMNS]).toEqual([
      'Code', 'Canal', 'Pays', 'Places utilisées / plafond', 'Inscrits', 'Identité vérifiée', 'Carte ajoutée', 'Payants', 'Arrêtés sans carte',
    ]);
    expect([...REFERRER_COLUMNS]).toEqual(['Parrain', 'Code', 'Filleuls', 'Filleuls payants', 'Mois gagnés']);
    expect(FILTER_OPTIONS.map((o) => o.label)).toEqual(['Toutes les opérations', 'Ouvertes', 'Closes']);
    expect(FILTER_OPTIONS.map((o) => o.value)).toEqual(['all', 'open', 'closed']);
    expect(CHANNEL_LABELS).toMatchObject({
      fr_referral: 'Parrainage FR', fr_facebook: 'Groupes Facebook FR', us: 'États-Unis', uk: 'Royaume-Uni', ca: 'Canada',
      us_referral: 'Parrainage US', uk_referral: 'Parrainage UK', ca_referral: 'Parrainage CA',
    });
  });

  it('jamais « Solo »', () => {
    const all = JSON.stringify({ LAUNCH_ADMIN_TITLE, CODE_COLUMNS, REFERRER_COLUMNS, FILTER_OPTIONS, CHANNEL_LABELS });
    expect(all).not.toMatch(/solo/i);
  });
});

describe('menu admin', () => {
  it('groupe « Opérations » avec « Mois offert » et « Journal des appels », entre Plateforme et Tarification', () => {
    expect(ADMIN_NAV_GROUPS.map((g) => g.label)).toEqual(['Plateforme', 'Opérations', 'Tarification']);
    expect(ADMIN_NAV_GROUPS[1].items.map((s) => s.to)).toEqual(['/admin/launch-offer', '/admin/relances', '/admin/calls', '/admin/numbers']);
    expect(ADMIN_NAV_GROUPS[0].items.map((s) => s.to)).not.toContain('/admin/launch-offer');
    expect(ADMIN_NAV_GROUPS[2].items.map((s) => s.to)).not.toContain('/admin/launch-offer');
    expect(resolveAdminTabTitle('/admin/launch-offer')).toBe('Mois offert');
    expect(resolveAdminTabTitle('/admin/calls')).toBe('Journal des appels');
    expect(resolveAdminTabTitle('/admin/relances')).toBe('Inscriptions à finir');
  });

  it('adresse des routes admin sur l’orchestrateur', () => {
    expect(launchOfferAdminBase('https://x.test/api/nomad/launch-offer/')).toBe('https://x.test/api/nomad/launch-offer/admin');
  });
});

describe('formatage', () => {
  it('ratios, barres', () => {
    expect(formatRatio(7, 25)).toBe('7 / 25');
    expect(formatRatio(3, null)).toBe('3');
    expect(formatRatio(1200, 2000)).toBe('1 200 / 2 000');
    expect(fillPercent(7, 25)).toBe(28);
    expect(fillPercent(30, 25)).toBe(100);
    expect(fillPercent(3, 0)).toBe(0);
    expect(fillPercent(3, null)).toBe(0);
  });

  it('dates à l’heure de Paris', () => {
    expect(formatDateFr('2026-12-31T22:59:00.000Z')).toBe('31/12/2026');
    expect(formatDateTimeFr('2026-12-31T22:59:00.000Z')).toBe('31/12/2026 à 23:59');
    expect(formatDateFr('2026-12-31T23:30:00.000Z')).toBe('01/01/2027');
    expect(formatDateFr(null)).toBe('—');
    expect(formatDateFr('pas une date')).toBe('—');
  });

  it('montants en centimes', () => {
    expect(formatCentsFr(1999, 'EUR')).toBe('19,99 €');
    expect(formatCentsFr(1999, 'usd')).toBe('19,99 $US');
    expect(formatCentsFr(null, 'EUR')).toBe('—');
  });

  it('places restantes', () => {
    expect(remainingLabel(0)).toBe('Plus aucune place');
    expect(remainingLabel(1)).toBe('1 place restante');
    expect(remainingLabel(18)).toBe('18 places restantes');
  });
});

describe('états des codes', () => {
  it('ouvert, complet, fermé', () => {
    expect(codeState({ open: true, used: 3, cap: 25 })).toEqual({ label: 'Ouvert', tone: 'success' });
    expect(codeState({ open: false, used: 25, cap: 25 })).toEqual({ label: 'Complet', tone: 'warning' });
    expect(codeState({ open: false, used: 12, cap: 20 })).toEqual({ label: 'Fermé', tone: 'neutral' });
    expect(codeState({ open: false, used: 0, cap: null })).toEqual({ label: 'Fermé', tone: 'neutral' });
  });

  it('codes de canal dans l’ordre, codes parrains regroupés', () => {
    const rows = codeRows([
      code({ code: 'NOMADCA', channel: 'ca', country: 'CA', cap: 5, used: 1, ...tally(1) }),
      code({ code: 'NOMADSARA', kind: 'referral', channel: null, country: null, cap: 5, used: 2, open: true, ...tally(2, 1, 1, 0) }),
      code({ code: 'NOMADFB', used: 7, ...tally(7, 2, 1, 0) }),
      code({ code: 'NOMADINES', kind: 'referral', channel: null, country: null, cap: 5, used: 5, open: false, ...tally(5, 3, 2, 1) }),
      code({ code: 'NOMADUS', channel: 'us', country: 'US', cap: 20, used: 4, ...tally(4) }),
    ]);
    expect(rows.map((r) => r.code)).toEqual(['NOMADFB', 'NOMADUS', 'NOMADCA', 'NOMAD + prénom']);
    expect(rows[0]).toMatchObject({ channel: 'Groupes Facebook FR', country: 'France', used: 7, cap: 25, count: 1 });
    expect(rows[1]).toMatchObject({ channel: 'États-Unis', country: 'États-Unis' });
    expect(rows[3]).toMatchObject({
      key: 'referral', count: 2, channel: 'Parrainage', country: 'Tous pays', used: 7, cap: 10, open: true,
      signedUp: 7, cardAdded: 4, paying: 3, stoppedWithoutCard: 1,
    });
    expect(sumTally(rows)).toMatchObject({ signedUp: 19, paying: 4, stoppedWithoutCard: 1 });
  });

  it('réponse vide ou illisible : aucune ligne', () => {
    expect(codeRows(undefined)).toEqual([]);
    expect(codeRows(null)).toEqual([]);
    expect(channelRows(undefined)).toEqual([]);
    expect(countryRows(undefined)).toEqual([]);
    expect(poolRows(undefined)).toEqual([]);
  });
});

describe('canaux, pays, réserves', () => {
  it('canaux dans l’ordre T18, libellé du serveur sinon le nôtre', () => {
    const rows = channelRows([
      { channel: 'ca', ...tally(1) },
      { channel: 'fr_facebook', label: 'Groupes Facebook FR', ...tally(7) },
      { channel: 'fr_referral', ...tally(3) },
    ]);
    expect(rows.map((r) => r.label)).toEqual(['Parrainage FR', 'Groupes Facebook FR', 'Canada']);
  });

  it('pays en clair', () => {
    expect(countryRows([{ country: 'GB', ...tally(2) }, { country: 'FR', ...tally(1) }]).map((r) => r.label)).toEqual(['Royaume-Uni', 'France']);
  });

  it('réserves : restantes jamais négatives', () => {
    const rows = poolRows([
      { pool: 'CA', label: 'Canada', cap: 5, used: 6 },
      { pool: 'fr_facebook', label: 'Groupes Facebook FR', cap: 25, used: 7 },
    ]);
    expect(rows.map((r) => r.key)).toEqual(['fr_facebook', 'CA']);
    expect(rows[0].remaining).toBe(18);
    expect(rows[1].remaining).toBe(0);
  });
});

describe('règles du 03/12/2026', () => {
  it('point 3 préparé : réserve sans plafond (cap null) -> « Sans plafond », aucune place restante calculée', () => {
    const rows = poolRows([{ pool: 'CA', label: 'Canada', cap: null, used: 9 }, { pool: 'US', label: 'États-Unis', cap: 20, used: 4 }]);
    expect(rows.find((r) => r.key === 'CA')).toMatchObject({ cap: null, remaining: null, used: 9 });
    expect(rows.find((r) => r.key === 'US')).toMatchObject({ cap: 20, remaining: 16 });
    expect(remainingLabel(null)).toBe('Sans plafond');
    const h = headline({ offer: { open: true }, totals: { cap: null, used: 12, ...tally(12) }, pools: [], codes: [], channels: [], countries: [] } as LaunchSummary);
    expect(h.cap).toBeNull();
    expect(h.notTaken).toBeNull();
  });

  it('point 2 : plus de « x / 5 » filleuls dans l’admin, texte des parrains sans limite', async () => {
    const { readFileSync } = await import('node:fs');
    const page = readFileSync(new URL('../components/admin/AdminLaunchOfferPage.tsx', import.meta.url), 'utf8');
    expect(page).not.toContain('5 filleuls au maximum');
    expect(page).not.toContain('r.maxReferrals');
    expect(page).toContain('Aucune limite de filleuls par code. Le parrain gagne 1 mois quand son filleul paie son premier mois, 3 mois au maximum.');
    expect(formatRatio(7, null)).toBe('7');
  });
});

describe('bannière et cartes', () => {
  const summary = {
    offer: { open: false, endsAt: '2026-12-31T22:59:00.000Z' },
    totals: { cap: 100, used: 84, ...tally(84, 31, 23, 7) },
    pools: [], codes: [], channels: [], countries: [],
  } as LaunchSummary;
  const refs: LaunchReferrer[] = [
    { code: 'NOMADTHOMAS', firstName: 'Thomas', referrals: 5, maxReferrals: null, paying: 4, monthsEarned: 3, maxMonths: 3, credits: [{ status: 'suspended' }] },
    { code: 'NOMADSARA', firstName: 'Sara', referrals: 4, maxReferrals: null, paying: 1, monthsEarned: 1, maxMonths: 3, credits: [] },
    { code: 'NOMADJULIE', firstName: 'Julie', referrals: 0, maxReferrals: null, paying: 0, monthsEarned: 0, maxMonths: 3, credits: [] },
  ];

  it('chiffres', () => {
    expect(headline(summary, refs)).toEqual({
      used: 84, cap: 100, notTaken: 16, inTrial: 54, cardAdded: 31, paying: 23, stopped: 7, ended: 30, conversion: 77,
      monthsEarned: 4, referrerCount: 3, activeReferrers: 2, suspended: 1,
    });
  });

  it('sans données : zéros, pas de taux', () => {
    expect(headline(null)).toMatchObject({ used: 0, cap: 0, ended: 0, conversion: null, monthsEarned: 0 });
  });
});

describe('parrains', () => {
  it('tri par filleuls, puis payants, puis code', () => {
    const list = sortReferrers([
      { code: 'B', referrals: 2, paying: 0 } as LaunchReferrer,
      { code: 'A', referrals: 2, paying: 0 } as LaunchReferrer,
      { code: 'C', referrals: 2, paying: 1 } as LaunchReferrer,
      { code: 'D', referrals: 5, paying: 0 } as LaunchReferrer,
    ]);
    expect(list.map((r) => r.code)).toEqual(['D', 'C', 'A', 'B']);
  });

  it('pastilles et mois appliqués', () => {
    const r: LaunchReferrer = {
      code: 'NOMADTHOMAS', referrals: 5, maxReferrals: null, paying: 4, monthsEarned: 3, maxMonths: 3,
      credits: [
        { status: 'granted', amount: 1999, currency: 'EUR', at: '2027-02-07T10:00:00.000Z' },
        { status: 'suspended' },
        { status: 'reverted' },
        { status: 'skipped' },
      ],
    };
    expect(referrerPills(r).map((p) => p.label)).toEqual(['Plafond atteint', '1 suspendu', '1 annulé']);
    expect(grantedCredits(r)).toEqual(['07/02/2027 · 19,99 €']);
    expect(referrerPills({ ...r, monthsEarned: 1, credits: [] })).toEqual([]);
  });
});

describe('« À vérifier »', () => {
  it('signaux d’un mois offert et motif d’un crédit suspendu', () => {
    expect(parseFlags(['same_device', 'same_card'])).toEqual(['same_device', 'same_card']);
    expect(parseFlags(['flags:same_card,same_ip_as_referrer'])).toEqual(['same_card', 'same_ip_as_referrer']);
    expect(parseFlags([null, '', 'flags:same_card', 'same_card'])).toEqual(['same_card']);
    expect(parseFlags(undefined)).toEqual([]);
    expect(flagLabel('same_card')).toBe('Même carte bancaire');
    expect(flagLabel('same_identity_as_referrer')).toBe('Même identité que le parrain');
    expect(flagLabel('autre_signal')).toBe('autre_signal');
  });

  it('décision seulement sur un crédit parrain', () => {
    expect(canDecide({ kind: 'credit' })).toBe(true);
    expect(canDecide({ kind: 'redemption' })).toBe(false);
  });

  it('titres et détail', () => {
    const credit = { kind: 'credit' as const, id: 'c1', code: 'NOMADTHOMAS', companyId: 'co42', flags: ['flags:same_card'], at: '2026-12-12T09:40:00.000Z' };
    expect(reviewTitle(credit)).toBe('Mois parrain suspendu');
    expect(reviewMeta(credit)).toBe('Code parrain NOMADTHOMAS · société du filleul co42 · 12/12/2026 à 10:40');
    const red = { ...credit, kind: 'redemption' as const, at: null };
    expect(reviewTitle(red)).toBe('Mois offert signalé');
    expect(reviewMeta(red)).toBe('Code NOMADTHOMAS · société co42');
  });

  it('message après décision', () => {
    expect(decisionMessage('reject', { status: 'skipped' }).text).toBe('Mois parrain refusé : aucun crédit ne sera versé.');
    expect(decisionMessage('grant', { status: 'granted', amount: 1999, currency: 'eur' })).toEqual({
      text: 'Mois parrain accordé (19,99 €) : crédité sur le solde Stripe du parrain.', tone: 'success',
    });
    expect(decisionMessage('grant', { status: 'skipped', reason: 'max_months' }).tone).toBe('warning');
    expect(decisionMessage('grant', { status: 'skipped', reason: 'referrer_stopped' }).text).toMatch(/plus d’abonnement actif/);
    expect(decisionMessage('grant', { status: 'pending' }).text).toMatch(/réessayé automatiquement/);
  });

  it('erreurs serveur', () => {
    const ax = (status: number, data: unknown = {}) => Object.assign(new Error('x'), { isAxiosError: true, response: { status, data } });
    expect(adminErrorMessage(ax(401))).toMatch(/compte administrateur/);
    expect(adminErrorMessage(ax(404, { code: 'CREDIT_NOT_FOUND' }))).toMatch(/déjà été traité/);
    expect(adminErrorMessage(ax(404))).toMatch(/non déployée/);
    expect(adminErrorMessage(ax(502))).toMatch(/Erreur du serveur/);
    expect(adminErrorMessage(new Error('réseau'))).toMatch(/injoignable/);
  });
});

describe('export CSV', () => {
  it('colonnes T18, séparateur « ; », BOM', () => {
    const csv = codesCsv(codeRows([
      code({ code: 'NOMADFB', used: 7, ...tally(7, 2, 1, 0) }),
      code({ code: 'NOMADSARA', kind: 'referral', channel: null, country: null, cap: 5, used: 2, ...tally(2) }),
      code({ code: 'NOMADINES', kind: 'referral', channel: null, country: null, cap: 5, used: 1, ...tally(1) }),
    ]));
    const lines = csv.replace(/^﻿/, '').trim().split('\r\n');
    expect(csv.startsWith('﻿')).toBe(true);
    expect(lines[0]).toBe('Code;Canal;Pays;Places utilisées / plafond;Inscrits;Identité vérifiée;Carte ajoutée;Payants;Arrêtés sans carte');
    expect(lines[1]).toBe('NOMADFB;Groupes Facebook FR;France;7 / 25;7;7;2;1;0');
    expect(lines[2]).toBe('NOMAD + prénom (2 codes);Parrainage;Tous pays;3 / 10;3;3;0;0;0');
  });
});
