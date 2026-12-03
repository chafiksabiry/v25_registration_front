import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';

/**
 * « Mois offerts (test) » sur /admin/launch-offer (recette seulement) : liste des activations et bouton « Annuler (test) ».
 * Routes serveur actives seulement avec LAUNCH_OFFER_TEST_RESET=1 (sinon 404 : section masquée) ; refus si clé Stripe live.
 */
const request = vi.hoisted(() => vi.fn());
vi.mock('axios', async (importOriginal) => {
  const actual = await importOriginal<typeof import('axios')>();
  return { ...actual, default: { ...actual.default, request, isAxiosError: actual.default.isAxiosError } };
});

const lib = await import('./launchOfferAdmin');
const { TestRedemptionsTable } = await import('../components/admin/AdminLaunchTestRedemptions');

const ROWS = [
  { id: 'r1', code: 'NOMADFB', companyId: 'c1', companyName: 'Studio Martin', firstName: 'Inès', country: 'FR', status: 'trialing', activatedAt: '2026-12-02T09:00:00.000Z' },
  { id: 'r2', code: 'NOMADSARA', companyId: 'c2', companyName: null, firstName: null, country: 'US', status: 'paid', activatedAt: '2026-12-03T15:30:00.000Z' },
];
const axiosError = (status: number, data: unknown) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } });

beforeEach(() => request.mockReset());

describe('client HTTP : routes de recette', () => {
  it('GET /admin/redemptions puis POST /admin/redemptions/:id/cancel-test', async () => {
    request.mockResolvedValueOnce({ data: { redemptions: ROWS } });
    await lib.launchOfferAdminApi.redemptions();
    expect(request.mock.calls[0][0]).toMatchObject({ method: 'get' });
    expect(String(request.mock.calls[0][0].url)).toMatch(/\/nomad\/launch-offer\/admin\/redemptions$/);
    request.mockResolvedValueOnce({ data: { cancelled: true, id: 'r1', subscriptionCanceled: true } });
    const out = await lib.launchOfferAdminApi.cancelTest('r1');
    expect(request.mock.calls[1][0]).toMatchObject({ method: 'post' });
    expect(String(request.mock.calls[1][0].url)).toMatch(/\/admin\/redemptions\/r1\/cancel-test$/);
    expect(out.cancelled).toBe(true);
  });
});

describe('section visible seulement si la route répond', () => {
  it('404 (variable absente sur le serveur), refus ou serveur injoignable : section masquée', async () => {
    request.mockRejectedValueOnce(axiosError(404, { code: 'NOT_FOUND' }));
    expect(await lib.loadTestRedemptions()).toEqual({ available: false, rows: [] });
    request.mockRejectedValueOnce(axiosError(401, { error: 'Unauthorized' }));
    expect((await lib.loadTestRedemptions()).available).toBe(false);
    request.mockRejectedValueOnce(new Error('Network Error'));
    expect((await lib.loadTestRedemptions()).available).toBe(false);
  });
  it('route active : activations affichées, les plus récentes d’abord', async () => {
    request.mockResolvedValueOnce({ data: { redemptions: ROWS } });
    const out = await lib.loadTestRedemptions();
    expect(out.available).toBe(true);
    expect(out.rows.map((r) => r.id)).toEqual(['r2', 'r1']);
  });
});

describe('textes FR', () => {
  it('statuts, société, confirmation et messages', () => {
    expect(lib.TEST_SECTION_TITLE).toBe('Mois offerts (test)');
    expect(lib.CANCEL_TEST_LABEL).toBe('Annuler (test)');
    expect(lib.redemptionStatusLabel('trialing').label).toBe('En mois offert');
    expect(lib.redemptionStatusLabel('paid').label).toBe('Payant');
    expect(lib.redemptionStatusLabel('stopped').label).toBe('Arrêté sans carte');
    expect(lib.companyLabel(ROWS[0])).toBe('Studio Martin');
    expect(lib.companyLabel(ROWS[1])).toBe('c2');
    expect(lib.cancelTestQuestion(ROWS[0])).toContain('Annuler le mois offert de test (code NOMADFB, société Studio Martin) ?');
    expect(lib.cancelTestMessage(ROWS[0], { cancelled: true, id: 'r1', subscriptionCanceled: true })).toBe(
      'Mois offert de test annulé (code NOMADFB) : place libérée, nouvelle activation possible. Abonnement Stripe d’essai arrêté.',
    );
    expect(lib.cancelTestErrorMessage(axiosError(403, { code: 'LAUNCH_TEST_RESET_LIVE_REFUSED' }))).toBe(
      'Refusé : le serveur utilise une clé Stripe live. L’annulation de test n’est possible qu’en mode test.',
    );
    expect(lib.cancelTestErrorMessage(axiosError(404, { code: 'LAUNCH_REDEMPTION_NOT_FOUND' }))).toBe('Ce mois offert n’existe plus : il a déjà été annulé.');
    expect(lib.cancelTestErrorMessage(axiosError(401, {}))).toBe('Accès refusé par le serveur : reconnectez-vous avec un compte administrateur.');
    expect(`${lib.TEST_SECTION_TITLE} ${lib.TEST_SECTION_DESC}`).not.toMatch(/Solo/);
  });
});

describe('tableau', () => {
  it('une ligne par activation, avec « Annuler (test) »', () => {
    const html = renderToStaticMarkup(createElement(TestRedemptionsTable, { rows: ROWS, busyId: null, onCancel: () => undefined }));
    expect(html).toContain('Studio Martin');
    expect(html).toContain('NOMADSARA');
    expect(html).toContain('En mois offert');
    expect(html).toContain('États-Unis');
    expect(html.match(/Annuler \(test\)/g)?.length).toBe(2);
    for (const c of lib.TEST_COLUMNS) expect(html).toContain(c);
  });
  it('aucune activation : message, aucun bouton', () => {
    const html = renderToStaticMarkup(createElement(TestRedemptionsTable, { rows: [], busyId: null, onCancel: () => undefined }));
    expect(html).toContain('Aucun mois offert activé.');
    expect(html).not.toContain('Annuler (test)');
  });
  it('textes ≥ 14 px : aucune classe de petite taille dans la section', () => {
    const src = readFileSync(new URL('../components/admin/AdminLaunchTestRedemptions.tsx', import.meta.url), 'utf8');
    expect(src).not.toMatch(/text-(xs|\[1[0-3]px\])/);
    const css = readFileSync(new URL('../components/admin/adminTheme.css', import.meta.url), 'utf8');
    for (const cls of ['.admin-lo-table th', '.admin-lo-btn', '.admin-lo-pill', '.admin-lo-desc', '.admin-lo-empty']) {
      const block = css.slice(css.indexOf(`${cls} {`), css.indexOf('}', css.indexOf(`${cls} {`)));
      const size = /font-size:\s*([\d.]+)rem/.exec(block)?.[1];
      expect(Number(size) * 16, cls).toBeGreaterThanOrEqual(14);
    }
  });
});
