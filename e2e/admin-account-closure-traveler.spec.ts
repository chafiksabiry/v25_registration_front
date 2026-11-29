import { expect, test, type Page } from '@playwright/test';
import crypto from 'node:crypto';
import path from 'node:path';

/**
 * Fiche admin, bloc « Accès et suppression du compte » : textes d'un compte NOMAD Traveler (pass de 21 jours) et d'un compte
 * NOMAD mensuel (textes inchangés). Vraie page, API simulée (reg.test) ; toute autre requête hors du site local est bloquée.
 *
 * Lancement : [SCREENSHOT_DIR=<dossier>] npx playwright test e2e/admin-account-closure-traveler.spec.ts
 */
const SHOTS = process.env.SCREENSHOT_DIR || '';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const b64url = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const adminToken = () => {
  const head = b64url({ alg: 'HS256', typ: 'JWT' });
  const body = b64url({ userId: 'a0a0a0a0a0a0a0a0a0a0a0a0', typeUser: 'admin', exp: Math.floor(Date.now() / 1000) + 3600 });
  return `${head}.${body}.${crypto.createHmac('sha256', 'e2e').update(`${head}.${body}`).digest('base64url')}`;
};

const detail = (traveler: boolean, ended = false) => ({
  user: { _id: 'b1b1b1b1b1b1b1b1b1b1b1b1', fullName: traveler ? 'Voyageur Test' : 'Nomade Test', email: traveler ? 'voyageur@example.com' : 'nomade@example.com', typeUser: 'call-center', product: 'callcentre', isVerified: true },
  onboarding: null,
  profile: null,
  financials: { phoneNumbers: ended ? [] : [{ phoneNumber: traveler ? '+447700900123' : '+33612345678' }] },
  platform: null,
  accountOffer: { offer: 'nomad', product: null, source: 'signup', ...(traveler ? { traveler: true, travelerEnded: ended } : {}) },
  nomadProfile: null,
  signupJourney: { recorded: false },
});

async function openDetail(page: Page, traveler: boolean, ended = false) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript((t) => localStorage.setItem('token', t), adminToken());
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') return route.continue();
    if (url.hostname === 'reg.test' || url.hostname === 'company.test') {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      const body = /\/admin\/users\/[0-9a-f]{24}$/.test(url.pathname) ? { success: true, data: detail(traveler, ended) } : {};
      return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    }
    return route.abort(); // scripts tiers (mesure d'audience, widget) : bloqués
  });
  await page.goto('/admin/users/b1b1b1b1b1b1b1b1b1b1b1b1');
  await expect(page.getByTestId('account-closure')).toBeVisible({ timeout: 30000 });
}

/** Taille de police minimale des textes visibles du bloc, et éléments dont le texte déborde. */
const measure = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const root = document.querySelector(sel) as HTMLElement;
    let min = Infinity;
    const small: string[] = [];
    const overflow: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = (n.textContent || '').trim();
      const el = n.parentElement as HTMLElement;
      if (!text || !el.offsetParent) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      min = Math.min(min, size);
      if (size < 14) small.push(`${size}px « ${text} »`);
    }
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('*'))) {
      if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible') overflow.push(el.tagName);
      const r = el.getBoundingClientRect();
      const p = root.getBoundingClientRect();
      if (r.width && (r.right > p.right + 1 || r.left < p.left - 1)) overflow.push(`${el.tagName} hors du bloc`);
    }
    return { min, small, overflow };
  }, selector);

test.use({ deviceScaleFactor: 2 });

test('compte NOMAD Traveler : textes du pass dans le bloc et la confirmation de suppression', async ({ page }) => {
  await openDetail(page, true);
  const block = page.getByTestId('account-closure');
  for (const line of [
    'Pass Traveler non modifié : les 21 jours continuent de courir, sans aucun prélèvement.',
    'Numéro conservé jusqu’à la fin du pass ; les appels entrants vont au répondeur.',
    'Réactivation en un clic tant que le pass court.',
    'Pass Traveler clos tout de suite, jours restants non remboursés.',
    'Données personnelles supprimées, pièce d’identité comprise.',
    'Email libéré pour une nouvelle inscription.',
  ]) await expect(block).toContainText(line);
  await expect(block).toContainText(/Numéro \+44[\d\s]+ remis en stock\./);
  await expect(block).not.toContainText('Abonnement Stripe');
  const m = await measure(page, '[data-testid="account-closure"]');
  expect(m.small, m.small.join('\n')).toEqual([]);
  expect(m.overflow).toEqual([]);
  if (SHOTS) await block.screenshot({ path: path.join(SHOTS, 'bloc-traveler-1440.png') });

  await page.getByRole('button', { name: /Supprimer le compte…/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Pass Traveler clos tout de suite');
  await expect(dialog).toContainText('Jours restants non remboursés.');
  await expect(dialog).not.toContainText('Abonnement Stripe résilié immédiatement');
  await expect(dialog).toContainText('Données personnelles supprimées');
  const d1 = await measure(page, '[role="dialog"]');
  expect(d1.small, d1.small.join('\n')).toEqual([]);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'confirmation-traveler-1440.png') });
});

test('compte NOMAD mensuel : textes inchangés', async ({ page }) => {
  await openDetail(page, false);
  const block = page.getByTestId('account-closure');
  for (const line of [
    'Connexion bloquée tout de suite (portail et app NOMAD), sessions ouvertes fermées.',
    'Abonnement Stripe non modifié : il continue d’être facturé.',
    'Numéro conservé ; les appels entrants vont au répondeur.',
    'Réactivation en un clic, rien n’est perdu.',
    'Abonnement Stripe résilié immédiatement.',
    'Données personnelles supprimées.',
    'Email libéré pour une nouvelle inscription.',
  ]) await expect(block).toContainText(line);
  await expect(block).not.toContainText('Traveler');
  const m = await measure(page, '[data-testid="account-closure"]');
  expect(m.small, m.small.join('\n')).toEqual([]);
  expect(m.overflow).toEqual([]);
  if (SHOTS) await block.screenshot({ path: path.join(SHOTS, 'bloc-nomad-mensuel-1440.png') });

  await page.getByRole('button', { name: /Supprimer le compte…/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Abonnement Stripe résilié immédiatement');
  await expect(dialog).toContainText('Plus aucun prélèvement. Pas de remboursement automatique du mois en cours.');
  await expect(dialog).not.toContainText('Traveler');
  const d2 = await measure(page, '[role="dialog"]');
  expect(d2.small, d2.small.join('\n')).toEqual([]);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'confirmation-nomad-mensuel-1440.png') });
});

test('compte Traveler au pass terminé (bascule automatique) : textes « pass terminé », pas de numéro à rendre', async ({ page }) => {
  await openDetail(page, true, true);
  const block = page.getByTestId('account-closure');
  for (const line of [
    'Connexion bloquée tout de suite (portail et app NOMAD), sessions ouvertes fermées.',
    'Pass Traveler terminé : aucun prélèvement.',
    'Numéro déjà rendu à la fin du pass.',
    'Réactivation en un clic.',
    'Pass Traveler déjà terminé : rien à résilier.',
    'Données personnelles supprimées, pièce d’identité comprise.',
    'Email libéré pour une nouvelle inscription.',
  ]) await expect(block).toContainText(line);
  await expect(block).not.toContainText('remis en stock');
  await expect(block).not.toContainText('tant que le pass court');
  const m = await measure(page, '[data-testid="account-closure"]');
  expect(m.small, m.small.join('\n')).toEqual([]);
  expect(m.overflow).toEqual([]);
  if (SHOTS) await block.screenshot({ path: path.join(SHOTS, 'bloc-traveler-termine-1440.png') });

  await page.getByRole('button', { name: /Supprimer le compte…/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Pass Traveler déjà terminé');
  await expect(dialog).toContainText('Rien à résilier.');
  await expect(dialog).not.toContainText('remis en stock');
  await expect(dialog).not.toContainText('Jours restants non remboursés.');
  const d = await measure(page, '[role="dialog"]');
  expect(d.small, d.small.join('\n')).toEqual([]);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'confirmation-traveler-termine-1440.png') });
});
