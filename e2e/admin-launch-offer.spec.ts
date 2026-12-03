import { expect, test, type Page } from '@playwright/test';
import crypto from 'node:crypto';
import path from 'node:path';

/**
 * Administration, page « Mois offert » (T18) de l'opération « 1 mois offert » HARX Nomad + parrainage (recette).
 * Vraie page, réponses simulées de l'orchestrateur (company.test, voir playwright.config.ts) ; toute autre requête hors du site
 * local est bloquée.
 *
 * Lancement : [SCREENSHOT_DIR=<dossier>] npx playwright test e2e/admin-launch-offer.spec.ts
 */
const SHOTS = process.env.SCREENSHOT_DIR || '';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const b64url = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const adminToken = () => {
  const head = b64url({ alg: 'HS256', typ: 'JWT' });
  const body = b64url({ userId: 'a0a0a0a0a0a0a0a0a0a0a0a0', typeUser: 'admin', exp: Math.floor(new Date('2027-06-01').getTime() / 1000) });
  return `${head}.${body}.${crypto.createHmac('sha256', 'e2e').update(`${head}.${body}`).digest('base64url')}`;
};

const t = (signedUp: number, cardAdded: number, paying: number, stoppedWithoutCard: number) => ({
  signedUp, identityVerified: signedUp, cardAdded, paying, stoppedWithoutCard,
});

const referralCodes = [
  ['NOMADTHOMAS', 'Thomas', 5, t(5, 5, 4, 0)],
  ['NOMADSARA', 'Sara', 4, t(4, 2, 1, 1)],
  ['NOMADINES', 'Inès', 3, t(3, 1, 0, 0)],
  ['NOMADSARA2', 'Sara', 2, t(2, 1, 0, 0)],
  ['NOMADMEHDI', 'Mehdi', 3, t(3, 1, 0, 1)],
  ['NOMADJULIE', 'Julie', 1, t(1, 0, 0, 0)],
] as const;

const summary = (filter: string) => {
  const codes = [
    { code: 'NOMADFB', kind: 'channel', channel: 'fr_facebook', country: 'FR', used: 25, cap: 25, open: false, ...t(25, 11, 8, 3) },
    { code: 'NOMADUS', kind: 'channel', channel: 'us', country: 'US', used: 12, cap: 20, open: true, ...t(10, 5, 4, 1) },
    { code: 'NOMADUK', kind: 'channel', channel: 'uk', country: 'GB', used: 15, cap: 15, open: false, ...t(15, 6, 5, 1) },
    { code: 'NOMADCA', kind: 'channel', channel: 'ca', country: 'CA', used: 3, cap: 5, open: true, ...t(3, 1, 1, 0) },
    ...referralCodes.map(([code, firstName, used, tally]) => ({
      code, kind: 'referral', channel: null, country: null, referrerFirstName: firstName, used, cap: 5, open: used < 5, ...tally,
    })),
  ].filter((c) => (filter === 'open' ? c.open : filter === 'closed' ? !c.open : true));
  return {
    offer: { offer: '2026-12', open: true, endsAt: '2026-12-31T22:59:00.000Z' },
    totals: { cap: 100, used: 73, ...t(71, 33, 23, 7) },
    pools: [
      { pool: 'fr_facebook', label: 'Groupes Facebook FR', cap: 25, used: 25 },
      { pool: 'fr_referral', label: 'Parrainage FR', cap: 35, used: 16 },
      { pool: 'US', label: 'États-Unis', cap: 20, used: 12 },
      { pool: 'GB', label: 'Royaume-Uni', cap: 15, used: 15 },
      { pool: 'CA', label: 'Canada', cap: 5, used: 3 },
    ],
    codes,
    channels: [
      { channel: 'fr_facebook', label: 'Groupes Facebook FR', ...t(25, 11, 8, 3) },
      { channel: 'fr_referral', label: 'Parrainage FR', ...t(16, 9, 5, 2) },
      { channel: 'us', label: 'États-Unis', ...t(10, 5, 4, 1) },
      { channel: 'uk', label: 'Royaume-Uni', ...t(15, 6, 5, 1) },
      { channel: 'ca', label: 'Canada', ...t(3, 1, 1, 0) },
      { channel: 'us_referral', label: 'Parrainage US', ...t(2, 1, 0, 0) },
      { channel: 'uk_referral', label: 'Parrainage UK', ...t(0, 0, 0, 0) },
      { channel: 'ca_referral', label: 'Parrainage CA', ...t(0, 0, 0, 0) },
    ],
    countries: [
      { country: 'FR', ...t(41, 20, 13, 5) },
      { country: 'US', ...t(12, 6, 4, 1) },
      { country: 'GB', ...t(15, 6, 5, 1) },
      { country: 'CA', ...t(3, 1, 1, 0) },
    ],
  };
};

const referrers = () => ({
  referrers: referralCodes.map(([code, firstName, used, tally]) => ({
    referrerUserId: `u-${code}`, firstName, code, referrals: used, maxReferrals: 5, paying: tally.paying,
    monthsEarned: code === 'NOMADTHOMAS' ? 3 : code === 'NOMADSARA' ? 1 : 0, maxMonths: 3,
    credits:
      code === 'NOMADTHOMAS'
        ? [
            { id: 'cr1', status: 'granted', amount: 1999, currency: 'EUR', at: '2026-12-20T10:00:00.000Z' },
            { id: 'cr2', status: 'granted', amount: 1999, currency: 'EUR', at: '2026-12-22T10:00:00.000Z' },
            { id: 'cr3', status: 'granted', amount: 1999, currency: 'EUR', at: '2026-12-26T10:00:00.000Z' },
            { id: 'cr4', status: 'suspended', amount: null, currency: null, at: '2026-12-27T10:00:00.000Z' },
          ]
        : code === 'NOMADSARA'
          ? [{ id: 'cr5', status: 'granted', amount: 1999, currency: 'EUR', at: '2026-12-21T10:00:00.000Z' }]
          : [],
  })),
});

const TEST_REDEMPTIONS = [
  { id: 'rd1', code: 'NOMADFB', companyId: '665f1c2a9b0e4d0012ab11aa', companyName: 'Studio Martin', firstName: 'Inès', country: 'FR', status: 'trialing', activatedAt: '2026-12-27T09:12:00.000Z' },
  { id: 'rd2', code: 'NOMADSARA', companyId: '665f1c2a9b0e4d0012ab22bb', companyName: 'Atelier Benali', firstName: 'Karim', country: 'FR', status: 'paid', activatedAt: '2026-12-20T16:40:00.000Z' },
  { id: 'rd3', code: 'NOMADUS', companyId: '665f1c2a9b0e4d0012ab33cc', companyName: 'Blue Desk LLC', firstName: 'Ann', country: 'US', status: 'stopped', activatedAt: '2026-12-02T14:05:00.000Z' },
];

async function open(page: Page, width: number, height: number, { testReset = false } = {}) {
  const state = { review: true, decisions: [] as Array<{ id: string; body: unknown }>, redemptions: [...TEST_REDEMPTIONS], cancels: [] as string[] };
  await page.setViewportSize({ width, height });
  await page.clock.setFixedTime(new Date('2026-12-28T10:00:00.000Z'));
  await page.addInitScript((tok) => localStorage.setItem('token', tok), adminToken());
  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') return route.continue();
    if (url.hostname === 'reg.test' || url.hostname === 'company.test') {
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      const json = (body: unknown, status = 200) =>
        route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const p = url.pathname;
      if (p.startsWith('/api/nomad/launch-offer/admin/') && !/^Bearer .+/.test(req.headers().authorization || '')) return json({ error: 'Unauthorized' }, 401);
      if (p === '/api/nomad/launch-offer/admin/summary') return json(summary(url.searchParams.get('filter') || 'all'));
      if (p === '/api/nomad/launch-offer/admin/referrers') return json(referrers());
      if (p === '/api/nomad/launch-offer/admin/to-review') {
        return json({
          items: [
            ...(state.review
              ? [{ kind: 'credit', id: 'cr4', code: 'NOMADTHOMAS', companyId: '665f1c2a9b0e4d0012ab34cd', flags: ['flags:same_card'], at: '2026-12-27T10:00:00.000Z' }]
              : []),
            { kind: 'redemption', id: 'rd9', code: 'NOMADFB', companyId: '665f1c2a9b0e4d0012ab99ef', flags: ['same_device'], at: '2026-12-12T15:20:00.000Z' },
            { kind: 'redemption', id: 'rd7', code: 'NOMADMEHDI', companyId: '665f1c2a9b0e4d0012ab77aa', flags: ['same_ip_as_referrer'], at: '2026-12-18T08:05:00.000Z' },
          ],
        });
      }
      // Recette : routes actives seulement avec LAUNCH_OFFER_TEST_RESET=1 côté serveur, sinon 404.
      if (p === '/api/nomad/launch-offer/admin/redemptions') return testReset ? json({ redemptions: state.redemptions }) : json({ error: 'Not found', code: 'NOT_FOUND' }, 404);
      const c = p.match(/^\/api\/nomad\/launch-offer\/admin\/redemptions\/([^/]+)\/cancel-test$/);
      if (c && req.method() === 'POST') {
        if (!testReset) return json({ error: 'Not found', code: 'NOT_FOUND' }, 404);
        const id = decodeURIComponent(c[1]);
        state.cancels.push(id);
        state.redemptions = state.redemptions.filter((r) => r.id !== id);
        return json({ cancelled: true, id, code: 'NOMADFB', subscriptionCanceled: true, reservesRemoved: 0 });
      }
      const m = p.match(/^\/api\/nomad\/launch-offer\/admin\/credits\/([^/]+)\/decision$/);
      if (m && req.method() === 'POST') {
        state.decisions.push({ id: decodeURIComponent(m[1]), body: req.postDataJSON() });
        state.review = false;
        return json({ status: 'skipped' });
      }
      return json({});
    }
    return route.abort(); // scripts tiers (mesure d'audience, widget) : bloqués
  });
  await page.goto('/admin/launch-offer');
  await expect(page.getByTestId('launch-offer-admin')).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId('codes-table')).toBeVisible();
  return state;
}

/** Textes visibles de la page sous 14 px, et débordement horizontal de la page. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-testid="launch-offer-admin"]') as HTMLElement;
    const small: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = (n.textContent || '').trim();
      const el = n.parentElement as HTMLElement;
      if (!text || !el.offsetParent) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 14) small.push(`${size}px « ${text} »`);
    }
    return { small, pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, text: root.innerText };
  });

/** Capture de toute la page : le contenu défile dans <main>, on agrandit donc la fenêtre à sa hauteur. */
async function fullShot(page: Page, file: string) {
  const vp = page.viewportSize()!;
  const height = await page.evaluate(() => {
    const main = document.querySelector('main.admin-main') as HTMLElement;
    return Math.ceil(main.getBoundingClientRect().top + main.scrollHeight);
  });
  await page.setViewportSize({ width: vp.width, height: Math.max(vp.height, height) });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, file) });
  await page.setViewportSize(vp);
}

test.use({ deviceScaleFactor: 2 });

test('1440 : synthèse, parrains, « À vérifier », textes T18 et 14 px minimum', async ({ page }) => {
  const state = await open(page, 1440, 900);
  const root = page.getByTestId('launch-offer-admin');
  await expect(root.getByRole('heading', { level: 1 })).toHaveText('Opération « 1 mois offert »');
  for (const col of ['Code', 'Canal', 'Pays', 'Places utilisées / plafond', 'Inscrits', 'Identité vérifiée', 'Carte ajoutée', 'Payants', 'Arrêtés sans carte']) {
    await expect(page.getByTestId('codes-table').locator('th', { hasText: col }).first()).toBeVisible();
  }
  for (const col of ['Parrain', 'Code', 'Filleuls', 'Filleuls payants', 'Mois gagnés']) {
    await expect(page.getByTestId('referrers-table').locator('th', { hasText: col }).first()).toBeVisible();
  }
  for (const label of ['Toutes les opérations', 'Ouvertes', 'Closes']) await expect(root.getByRole('button', { name: label })).toBeVisible();
  for (const ch of ['Parrainage FR', 'Groupes Facebook FR', 'États-Unis', 'Royaume-Uni', 'Canada', 'Parrainage US', 'Parrainage UK', 'Parrainage CA']) {
    await expect(page.getByTestId('channels-table')).toContainText(ch);
  }
  await expect(page.getByTestId('launch-hero')).toContainText('73 places utilisées sur 100');
  await expect(page.getByTestId('launch-hero')).toContainText('23 passés payants sur 30 mois offerts terminés (77 %)');
  await expect(page.getByTestId('codes-table')).toContainText('NOMAD + prénom ×6');
  await expect(page.getByTestId('pools')).toContainText('19 places restantes');
  await expect(page.getByTestId('referrers-table')).toContainText('Plafond atteint');
  await expect(page.getByTestId('review-list')).toContainText('Même carte bancaire');
  await expect(root).not.toContainText(/solo/i);
  // Serveur sans LAUNCH_OFFER_TEST_RESET=1 (404) : aucune section « Mois offerts (test) ».
  await expect(page.getByTestId('test-redemptions')).toHaveCount(0);

  const m = await measure(page);
  expect(m.small, m.small.join('\n')).toEqual([]);
  expect(m.pageOverflow).toBe(false);
  // À 1440, le tableau « Par code » tient sans défilement horizontal.
  expect(await page.getByTestId('codes-table').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  if (SHOTS) await fullShot(page, 'admin-mois-offert-fr-1440.png');

  // Filtre « Closes » : seuls les codes fermés ou complets.
  await root.getByRole('button', { name: 'Closes' }).click();
  await expect(page.getByTestId('codes-table')).not.toContainText('NOMADUS');
  await expect(page.getByTestId('codes-table')).toContainText('NOMADFB');
  await expect(page.getByTestId('codes-table')).toContainText('Complet');
  await root.getByRole('button', { name: 'Toutes les opérations' }).click();
  await expect(page.getByTestId('codes-table')).toContainText('NOMADUS');

  // Décision sur le crédit parrain suspendu : « Refuser ».
  page.on('dialog', (d) => d.accept());
  const credit = page.getByTestId('review-item').filter({ hasText: 'Mois parrain suspendu' });
  await expect(credit.getByRole('button', { name: 'Valider' })).toBeVisible();
  await expect(page.getByTestId('review-item').filter({ hasText: 'Mois offert signalé' }).first().getByRole('button')).toHaveCount(0);
  await credit.getByRole('button', { name: 'Refuser' }).click();
  await expect(root.getByRole('status')).toHaveText('Mois parrain refusé : aucun crédit ne sera versé.');
  await expect(page.getByTestId('review-item').filter({ hasText: 'Mois parrain suspendu' })).toHaveCount(0);
  expect(state.decisions).toEqual([{ id: 'cr4', body: { decision: 'reject' } }]);
});

test('390 : pas de débordement de page, 14 px minimum', async ({ page }) => {
  await open(page, 390, 844);
  const m = await measure(page);
  expect(m.small, m.small.join('\n')).toEqual([]);
  expect(m.pageOverflow).toBe(false);
  if (SHOTS) await fullShot(page, 'admin-mois-offert-fr-390.png');
});

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`${width} : « Mois offerts (test) » (recette, LAUNCH_OFFER_TEST_RESET=1) : liste, confirmation puis annulation`, async ({ page }) => {
    const state = await open(page, width, height, { testReset: true });
    const section = page.getByTestId('test-redemptions');
    await expect(section).toBeVisible();
    await expect(section.getByRole('heading', { name: 'Mois offerts (test)' })).toBeVisible();
    await expect(page.getByTestId('test-redemption-row')).toHaveCount(3);
    await expect(section).toContainText('Studio Martin');
    await expect(section).toContainText('En mois offert');
    await expect(section).not.toContainText(/solo/i);
    const m = await measure(page);
    expect(m.small, m.small.join('\n')).toEqual([]);
    expect(m.pageOverflow).toBe(false);
    if (SHOTS) {
      await section.scrollIntoViewIfNeeded();
      await section.screenshot({ path: path.join(SHOTS, `admin-mois-offerts-test-fr-${width}.png`) });
    }
    const questions: string[] = [];
    page.on('dialog', (d) => { questions.push(d.message()); void d.accept(); });
    await page.getByTestId('test-redemption-row').filter({ hasText: 'Studio Martin' }).getByRole('button', { name: 'Annuler (test)' }).click();
    await expect(section.getByRole('status')).toContainText('Mois offert de test annulé (code NOMADFB)');
    await expect(page.getByTestId('test-redemption-row')).toHaveCount(2);
    expect(questions[0]).toContain('Annuler le mois offert de test (code NOMADFB, société Studio Martin) ?');
    expect(state.cancels).toEqual(['rd1']);
    if (SHOTS) await section.screenshot({ path: path.join(SHOTS, `admin-mois-offerts-test-annule-fr-${width}.png`) });
  });
}
