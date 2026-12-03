import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';

/**
 * Décision du fondateur du 03/12/2026 sur les plafonds des réserves : « Réglables dans l'admin ». Section « Places restantes » de
 * /admin/launch-offer : plafond en vigueur, « Modifier » -> nombre (ou « Sans plafond ») -> confirmation ; refus du serveur affiché.
 * Route : PUT /api/nomad/launch-offer/admin/pools/:pool { cap: entier ≥ utilisées | null } (409 POOL_CAP_BELOW_USED).
 */
const request = vi.hoisted(() => vi.fn());
vi.mock('axios', async (importOriginal) => {
  const actual = await importOriginal<typeof import('axios')>();
  return { ...actual, default: { ...actual.default, request, isAxiosError: actual.default.isAxiosError } };
});

const lib = await import('./launchOfferAdmin');
const { PoolCardView } = await import('../components/admin/AdminLaunchPools');

const axiosError = (status: number, data: unknown) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } });
const noop = () => undefined;
const ROWS = lib.poolRows([
  { pool: 'CA', label: 'Canada', cap: 9, used: 2, defaultCap: 5 },
  { pool: 'US', label: 'États-Unis', cap: 20, used: 4, defaultCap: 20 },
  { pool: 'GB', label: 'Royaume-Uni', cap: null, used: 3, defaultCap: 15 },
]);
const row = (k: string) => ROWS.find((r) => r.key === k)!;
const view = (props: Partial<Parameters<typeof PoolCardView>[0]> & { row: ReturnType<typeof row> }) =>
  renderToStaticMarkup(
    createElement(PoolCardView, {
      mode: 'view', draft: '', unlimited: false, error: null, busy: false,
      onEdit: noop, onDraft: noop, onUnlimited: noop, onSubmit: noop, onConfirm: noop, onBack: noop, onCancel: noop,
      ...props,
    }),
  );

beforeEach(() => request.mockReset());

describe('client HTTP', () => {
  it('PUT /admin/pools/:pool avec { cap } (nombre ou null), jeton admin', async () => {
    request.mockResolvedValueOnce({ data: { pool: 'CA', cap: 9, used: 2, previousCap: 5 } });
    const out = await lib.launchOfferAdminApi.setPoolCap('CA', 9);
    expect(request.mock.calls[0][0]).toMatchObject({ method: 'put', data: { cap: 9 } });
    expect(String(request.mock.calls[0][0].url)).toMatch(/\/nomad\/launch-offer\/admin\/pools\/CA$/);
    expect(out.cap).toBe(9);
    request.mockResolvedValueOnce({ data: { pool: 'fr_facebook', cap: null } });
    await lib.launchOfferAdminApi.setPoolCap('fr_facebook', null);
    expect(request.mock.calls[1][0]).toMatchObject({ method: 'put', data: { cap: null } });
    expect(String(request.mock.calls[1][0].url)).toMatch(/\/admin\/pools\/fr_facebook$/);
  });
});

describe('règles de saisie (mêmes que le serveur)', () => {
  it('entier ≥ places utilisées, ou « Sans plafond »', () => {
    expect(lib.parseCapInput('12', false, 4)).toEqual({ ok: true, cap: 12 });
    expect(lib.parseCapInput(' 4 ', false, 4)).toEqual({ ok: true, cap: 4 });
    expect(lib.parseCapInput('', true, 4)).toEqual({ ok: true, cap: null });
    expect(lib.parseCapInput('abc', true, 4)).toEqual({ ok: true, cap: null });
    expect(lib.parseCapInput('3', false, 4)).toEqual({ ok: false, error: 'Le plafond doit être au moins 4 : 4 places sont déjà utilisées.' });
    expect(lib.parseCapInput('0', false, 1)).toEqual({ ok: false, error: 'Le plafond doit être au moins 1 : 1 place est déjà utilisée.' });
    for (const bad of ['', '2.5', '-1', 'abc', '1e3']) expect(lib.parseCapInput(bad, false, 0).ok, bad).toBe(false);
    expect(lib.parseCapInput('100001', false, 0).ok).toBe(false);
  });
});

describe('textes FR', () => {
  it('plafond, valeur par défaut, confirmation, succès', () => {
    expect(lib.capLabel(25)).toBe('Plafond : 25 places');
    expect(lib.capLabel(1)).toBe('Plafond : 1 place');
    expect(lib.capLabel(null)).toBe('Sans plafond');
    expect(lib.defaultCapNote(row('CA'))).toBe('par défaut : 5');
    expect(lib.defaultCapNote(row('US'))).toBe('');
    expect(lib.poolCapQuestion('Canada', 5, 9)).toBe('Changer le plafond « Canada » : 5 places → 9 places ? Le nouveau plafond s’applique tout de suite aux prochaines activations.');
    expect(lib.poolCapQuestion('Canada', 9, null)).toContain('9 places → sans plafond ?');
    expect(lib.poolCapSavedMessage('Canada', 9)).toBe('Plafond enregistré : « Canada » limité à 9 places.');
    expect(lib.poolCapSavedMessage('Canada', null)).toBe('Plafond enregistré : « Canada » est maintenant sans plafond.');
  });
  it('erreurs du serveur lisibles', () => {
    expect(lib.poolCapErrorMessage(axiosError(409, { code: 'POOL_CAP_BELOW_USED', used: 7 }))).toBe(
      'Plafond refusé : 7 places sont déjà utilisées dans cette réserve. Le plafond doit être au moins 7.',
    );
    expect(lib.poolCapErrorMessage(axiosError(400, { code: 'INVALID_CAP' }))).toBe('Plafond refusé : indiquez un nombre entier de places, ou « Sans plafond ».');
    expect(lib.poolCapErrorMessage(axiosError(404, { code: 'POOL_NOT_FOUND' }))).toBe('Réserve inconnue du serveur.');
    expect(lib.poolCapErrorMessage(axiosError(404, { error: 'Not found' }))).toBe('Le serveur ne permet pas encore de modifier les plafonds (mise à jour non déployée).');
    expect(lib.poolCapErrorMessage(axiosError(401, {}))).toBe('Accès refusé par le serveur : reconnectez-vous avec un compte administrateur.');
  });
  it('réserves : plafond par défaut transmis par le serveur', () => {
    expect(row('CA')).toMatchObject({ cap: 9, defaultCap: 5, remaining: 7 });
    expect(row('GB')).toMatchObject({ cap: null, defaultCap: 15, remaining: null });
  });
});

describe('carte d’une réserve', () => {
  it('affichage : plafond actuel, valeur par défaut si différente, bouton « Modifier »', () => {
    const html = view({ row: row('CA') });
    expect(html).toContain('Canada');
    expect(html).toContain('2 / 9');
    expect(html).toContain('7 places restantes');
    expect(html).toContain('Plafond : 9 places');
    expect(html).toContain('(par défaut : 5)');
    expect(html).toContain('>Modifier<');
    const gb = view({ row: row('GB') });
    expect(gb).toContain('Sans plafond');
    expect(gb).toContain('(par défaut : 15)');
  });
  it('modification : champ nombre (min = places utilisées), case « Sans plafond », Enregistrer / Annuler', () => {
    const html = view({ row: row('US'), mode: 'edit', draft: '20' });
    expect(html).toMatch(/<input[^>]*type="number"[^>]*min="4"/);
    expect(html).toContain('value="20"');
    expect(html).toContain('Nouveau plafond');
    expect(html).toMatch(/type="checkbox"/);
    expect(html).toContain('Sans plafond');
    expect(html).toContain('Au moins 4 (places déjà utilisées).');
    expect(html).toContain('>Enregistrer<');
    expect(html).toContain('>Annuler<');
    expect(html).not.toContain('>Modifier<');
    const unlimited = view({ row: row('US'), mode: 'edit', draft: '20', unlimited: true });
    expect(unlimited).toMatch(/<input[^>]*type="number"[^>]*disabled=""/);
    expect(unlimited).toMatch(/type="checkbox"[^>]*checked=""/);
  });
  it('confirmation, puis refus du serveur affiché dans la carte', () => {
    const html = view({ row: row('US'), mode: 'confirm', pendingCap: 30 });
    expect(html).toContain('Changer le plafond « États-Unis » : 20 places → 30 places ?');
    expect(html).toContain('>Confirmer<');
    expect(html).toContain('>Retour<');
    const refused = view({ row: row('US'), mode: 'confirm', pendingCap: 2, error: lib.poolCapErrorMessage(axiosError(409, { code: 'POOL_CAP_BELOW_USED', used: 4 })) });
    expect(refused).toContain('role="alert"');
    expect(refused).toContain('Plafond refusé : 4 places sont déjà utilisées dans cette réserve. Le plafond doit être au moins 4.');
    const invalid = view({ row: row('US'), mode: 'edit', draft: '2', error: lib.parseCapInput('2', false, 4).ok ? null : 'Le plafond doit être au moins 4 : 4 places sont déjà utilisées.' });
    expect(invalid).toContain('aria-invalid="true"');
    expect(invalid).toContain('Le plafond doit être au moins 4');
  });
  it('enregistrement en cours : boutons désactivés', () => {
    const html = view({ row: row('US'), mode: 'confirm', pendingCap: 30, busy: true });
    expect(html).toContain('Enregistrement…');
    expect(html.match(/disabled=""/g)?.length).toBe(2);
  });
});

describe('page', () => {
  it('« Places restantes » utilise la carte réglable ; textes « complet » conservés', () => {
    const page = readFileSync(new URL('../components/admin/AdminLaunchOfferPage.tsx', import.meta.url), 'utf8');
    expect(page).toContain('<AdminLaunchPools pools={pools}');
    expect(page).toContain('Plafonds réglables');
    expect(lib.remainingLabel(0)).toBe('Plus aucune place');
  });
  it('textes ≥ 14 px, jamais « Solo »', () => {
    const src = readFileSync(new URL('../components/admin/AdminLaunchPools.tsx', import.meta.url), 'utf8');
    expect(src).not.toMatch(/text-(xs|\[1[0-3]px\])/);
    expect(src).not.toMatch(/Solo/);
    const css = readFileSync(new URL('../components/admin/adminTheme.css', import.meta.url), 'utf8');
    for (const cls of ['.admin-lo-cap', '.admin-lo-cap-label', '.admin-lo-cap-input', '.admin-lo-cap-check', '.admin-lo-cap-help', '.admin-lo-cap-question', '.admin-lo-btn', '.admin-lo-pill', '.admin-alert']) {
      const start = css.indexOf(`${cls} {`);
      expect(start, cls).toBeGreaterThan(-1);
      const block = css.slice(start, css.indexOf('}', start));
      const size = /font-size:\s*([\d.]+)rem/.exec(block)?.[1];
      expect(Number(size) * 16, cls).toBeGreaterThanOrEqual(14);
    }
  });
});
