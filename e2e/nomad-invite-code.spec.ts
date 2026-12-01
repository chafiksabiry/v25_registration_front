import { expect, test, type Page } from '@playwright/test';

// Opération « 1 mois offert » (recette, 01/12/2026) : champ « Code d'invitation (facultatif) » de /nomad/inscription.
// Réponses simulées de l'orchestrateur (http://company.test, voir playwright.config.ts) : /api/nomad/launch-offer/status et /codes/:code.
type Codes = Record<string, unknown>;

async function mockOffer(page: Page, { open = true, codes = {} as Codes } = {}) {
  const calls: string[] = [];
  await page.route(/^http:\/\/(reg|company)\.test\//, (route) => {
    const url = new URL(route.request().url());
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (url.pathname === '/api/nomad/launch-offer/status') return json({ offer: '2026-12', open, endsAt: '2026-12-31T22:59:00.000Z' });
    const m = url.pathname.match(/^\/api\/nomad\/launch-offer\/codes\/([^/]+)$/);
    if (m) {
      calls.push(decodeURIComponent(m[1]));
      return json(codes[decodeURIComponent(m[1])] ?? { valid: false, code: m[1], reason: 'unknown', errorCode: 'LAUNCH_CODE_UNKNOWN' });
    }
    return json({});
  });
  await page.route(/(railway\.app|harx\.ai\/api|googletagmanager|mouseflow|zohopublic|clarity\.ms|salesiq)/, (route) => route.abort());
  await page.addInitScript(() => {
    try { localStorage.setItem('harxSiteLang', 'fr'); localStorage.setItem('harxLangExplicit', '1'); } catch { /* */ }
  });
  return calls;
}

const field = (page: Page) => page.locator('#invite-code');
const nameInput = (page: Page) => page.locator('input.input-premium-glow').first();
const continueBtn = (page: Page) => page.locator('button.btn-primary').filter({ hasText: /Continuer|Continue/ }).first();

test('opération fermée : aucun champ ni pastille', async ({ page }) => {
  await mockOffer(page, { open: false });
  await page.goto('/nomad/inscription?code=NOMADFB');
  await expect(nameInput(page)).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(800);
  await expect(field(page)).toHaveCount(0);
  await expect(page.getByTestId('launch-offer-pill')).toHaveCount(0);
});

test('?code= prérempli et vérifié : code canal accepté (T2) + pastille (T5)', async ({ page }) => {
  const calls = await mockOffer(page, { codes: { NOMADFB: { valid: true, code: 'NOMADFB', kind: 'channel', country: 'FR', channel: 'fr_facebook' } } });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/nomad/inscription?code=nomad-fb');
  await expect(field(page)).toHaveValue('NOMADFB', { timeout: 20_000 });
  await expect(page.locator('#invite-code-message')).toHaveText('Code accepté : votre premier mois est offert, sans carte bancaire.');
  await expect(page.getByTestId('launch-offer-pill').first()).toHaveText('1 mois offert · sans carte bancaire');
  expect(calls).toEqual(['NOMADFB']);
});

test('code parrain accepté (T3)', async ({ page }) => {
  await mockOffer(page, { codes: { NOMADSARA: { valid: true, code: 'NOMADSARA', kind: 'referral', country: null, channel: null, referrerFirstName: 'Sara' } } });
  await page.goto('/nomad/inscription?code=NOMADSARA');
  await expect(page.locator('#invite-code-message')).toHaveText('Code de Sara accepté : votre premier mois est offert, sans carte bancaire.', { timeout: 20_000 });
});

test('code inconnu (T4) : message, « Continuer sans code » vide le champ ; un code refusé ne bloque pas « Continuer »', async ({ page }) => {
  await mockOffer(page);
  await page.goto('/nomad/inscription');
  await expect(field(page)).toBeVisible({ timeout: 20_000 });
  await nameInput(page).fill('Sara Benali');
  await field(page).fill('NOMADFBB');
  await continueBtn(page).click();
  await expect(page.locator('#invite-code-message')).toContainText("Ce code n'existe pas. Vérifiez l'orthographe, ou continuez sans code.");
  await expect(continueBtn(page)).toBeEnabled();
  await page.getByRole('button', { name: 'Continuer sans code' }).click();
  await expect(field(page)).toHaveValue('');
  await expect(page.locator('#invite-code-message')).toHaveCount(0);

  await field(page).fill('NOMADFBB');
  await field(page).blur();
  await expect(page.locator('#invite-code-message')).toBeVisible();
  await continueBtn(page).click();
  await page.waitForURL((u) => u.searchParams.get('step') === 'email', { timeout: 10_000 });
});

test('codes complet et expiré (T4), textes ≥ 14 px', async ({ page }) => {
  await mockOffer(page, {
    codes: {
      NOMADUK: { valid: false, code: 'NOMADUK', reason: 'full' },
      NOMADOLD: { valid: false, code: 'NOMADOLD', reason: 'expired' },
    },
  });
  await page.goto('/nomad/inscription?code=NOMADUK');
  await expect(page.locator('#invite-code-message')).toContainText('Toutes les places de ce code sont prises. Vous pouvez continuer sans code.', { timeout: 20_000 });
  await field(page).fill('NOMADOLD');
  await field(page).blur();
  await expect(page.locator('#invite-code-message')).toContainText('Ce code a expiré le 31/12/2026. Vous pouvez continuer sans code.');
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="register-invite-code"] *')]
      .filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()))
      .map((e) => parseFloat(getComputedStyle(e).fontSize))
      .filter((f) => f < 14),
  );
  expect(small).toEqual([]);
});
