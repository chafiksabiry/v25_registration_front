import { describe, expect, it, vi } from 'vitest';
import fr from '../locales/fr/translation.json';
import en from '../locales/en/translation.json';
import {
  INVITE_CODE_PENDING_KEY,
  INVITE_CODE_SESSION_KEY,
  codeToSave,
  createLaunchOfferApi,
  dateLocale,
  formatExpiry,
  inviteCodeFromSearch,
  isAccepted,
  isRefused,
  launchOfferBase,
  normalizeInviteCode,
  readStored,
  saveInviteCodeAfterSignup,
  stateFromCheck,
} from './launchOffer';

const res = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const memStorage = () => {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe('code d’invitation « 1 mois offert » : saisie', () => {
  it('normalise comme le serveur (casse, espaces, tirets, points, accents)', () => {
    expect(normalizeInviteCode('nomad-Inès')).toBe('NOMADINES');
    expect(normalizeInviteCode(' nomad.fb ')).toBe('NOMADFB');
    expect(normalizeInviteCode('NOMAD SARA 2')).toBe('NOMADSARA2');
    expect(normalizeInviteCode('<script>')).toBe('SCRIPT');
    expect(normalizeInviteCode(undefined)).toBe('');
    expect(normalizeInviteCode('A'.repeat(40))).toHaveLength(20);
  });

  it('préremplit depuis ?code= de l’adresse', () => {
    expect(inviteCodeFromSearch('?code=nomadfb')).toBe('NOMADFB');
    expect(inviteCodeFromSearch('?step=email&code=NOMAD-sara')).toBe('NOMADSARA');
    expect(inviteCodeFromSearch('?step=name')).toBe('');
    expect(inviteCodeFromSearch('')).toBe('');
  });
});

describe('vérification (GET /codes/:code) => état du champ', () => {
  it('code canal accepté (T2) et code parrain accepté avec prénom (T3)', () => {
    const ch = stateFromCheck('NOMADFB', { valid: true, code: 'NOMADFB', kind: 'channel', country: 'FR', channel: 'fr_facebook' });
    expect(ch).toEqual({ status: 'channel', code: 'NOMADFB' });
    const rf = stateFromCheck('NOMADSARA', { valid: true, code: 'NOMADSARA', kind: 'referral', country: null, channel: null, referrerFirstName: 'Sara' });
    expect(rf).toEqual({ status: 'referral', code: 'NOMADSARA', referrer: 'Sara' });
    expect(isAccepted(ch) && isAccepted(rf)).toBe(true);
  });

  it('code parrain sans prénom : texte du code canal', () => {
    expect(stateFromCheck('NOMADX1Y2', { valid: true, kind: 'referral', referrerFirstName: '' }).status).toBe('channel');
  });

  it('erreurs inconnu / complet / expiré (T4) ; fermé et réponse illisible ne bloquent rien', () => {
    for (const reason of ['unknown', 'full', 'expired'] as const) {
      const s = stateFromCheck('NOMADXYZ', { valid: false, code: 'NOMADXYZ', reason });
      expect(s.status).toBe(reason);
      expect(isRefused(s)).toBe(true);
    }
    expect(stateFromCheck('NOMADFB', { valid: false, reason: 'closed' }).status).toBe('unverified');
    expect(stateFromCheck('NOMADFB', '<html>').status).toBe('unverified');
  });
});

describe('date d’expiration du texte T4', () => {
  it('JJ/MM/AAAA en français et en anglais UK/CA, MM/DD/YYYY en anglais US (heure de Paris)', () => {
    expect(formatExpiry('2026-12-31T22:59:00.000Z', 'fr')).toBe('31/12/2026');
    expect(formatExpiry('2026-12-31T22:59:00.000Z', 'en-GB')).toBe('31/12/2026');
    expect(formatExpiry('2026-12-31T22:59:00.000Z', 'en-CA')).toBe('31/12/2026');
    expect(formatExpiry('2026-12-31T22:59:00.000Z', 'en-US')).toBe('12/31/2026');
    expect(formatExpiry(null, 'en')).toBe('12/31/2026');
  });

  it('langue de format selon la langue du site et du navigateur', () => {
    expect(dateLocale('fr', ['en-US'])).toBe('fr');
    expect(dateLocale('en', ['en-GB', 'fr-FR'])).toBe('en-GB');
    expect(dateLocale('en', ['en-US'])).toBe('en-US');
    expect(dateLocale('en', ['fr-FR'])).toBe('en-US');
  });
});

describe('appels serveur', () => {
  const base = 'https://api.test/api/nomad/launch-offer';

  it('base : orchestrateur (même hôte que /api/subscriptions), recette par défaut', () => {
    expect(launchOfferBase({ VITE_COMPORCHESTRATOR_BACK_URL: 'https://x.test/' })).toBe('https://x.test/api/nomad/launch-offer');
    expect(launchOfferBase({})).toBe('https://v25comporchestratorback-recette.up.railway.app/api/nomad/launch-offer');
  });

  it('GET /status : ouvert seulement si open === true ; fermé, 404 ou réseau => masqué', async () => {
    expect(await createLaunchOfferApi(async () => res(200, { offer: '2026-12', open: true }), base).isOpen()).toBe(true);
    expect(await createLaunchOfferApi(async () => res(200, { open: false }), base).isOpen()).toBe(false);
    expect(await createLaunchOfferApi(async () => res(404, {}), base).isOpen()).toBe(false);
    expect(await createLaunchOfferApi(async () => { throw new Error('net'); }, base).isOpen()).toBe(false);
  });

  it('GET /codes/:code : code normalisé dans l’adresse ; 429 => non vérifié', async () => {
    const f = vi.fn(async () => res(200, { valid: true, kind: 'channel', code: 'NOMADFB' }));
    expect((await createLaunchOfferApi(f, base).check('nomad-fb')).status).toBe('channel');
    expect(f).toHaveBeenCalledWith(`${base}/codes/NOMADFB`, expect.anything());
    expect((await createLaunchOfferApi(async () => res(429, {}), base).check('NOMADFB')).status).toBe('unverified');
    expect(await createLaunchOfferApi(f, base).check('  ')).toEqual({ status: 'empty' });
  });

  it('PUT /saved-code : jeton de la session, corps { code } ; jamais d’exception', async () => {
    const f = vi.fn(async () => res(200, { savedCode: 'NOMADFB' }));
    expect(await createLaunchOfferApi(f, base).saveCode('nomadfb', 'jwt')).toBe(true);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${base}/saved-code`);
    expect(init.method).toBe('PUT');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jwt');
    expect(JSON.parse(String(init.body))).toEqual({ code: 'NOMADFB' });
    expect(await createLaunchOfferApi(async () => res(403, {}), base).saveCode('NOMADFB', 'jwt')).toBe(false);
    expect(await createLaunchOfferApi(async () => { throw new Error('net'); }, base).saveCode('NOMADFB', 'jwt')).toBe(false);
  });
});

describe('enregistrement après la création du compte', () => {
  it('code accepté ou non vérifié : envoyé ; code refusé : jamais envoyé', () => {
    expect(codeToSave({ status: 'channel', code: 'NOMADFB' })).toBe('NOMADFB');
    expect(codeToSave({ status: 'unverified', code: 'NOMADFB' })).toBe('NOMADFB');
    expect(codeToSave({ status: 'unknown', code: 'NOMADFBB', endsAt: null })).toBeNull();
    expect(codeToSave({ status: 'empty' })).toBeNull();
  });

  it('enregistré => mémoires vidées ; refusé par le serveur => gardé pour la mise en route ; ne bloque jamais', async () => {
    const session = memStorage();
    const local = memStorage();
    session.setItem(INVITE_CODE_SESSION_KEY, 'NOMADFB');
    expect(await saveInviteCodeAfterSignup({ api: { saveCode: async () => true }, state: { status: 'channel', code: 'NOMADFB' }, token: 't', session, local })).toBe('saved');
    expect(session.m.size + local.m.size).toBe(0);

    expect(await saveInviteCodeAfterSignup({ api: { saveCode: async () => false }, state: { status: 'referral', code: 'NOMADSARA', referrer: 'Sara' }, token: 't', session, local })).toBe('pending');
    expect(readStored(local, INVITE_CODE_PENDING_KEY)).toBe('NOMADSARA');

    const saveCode = vi.fn(async () => true);
    expect(await saveInviteCodeAfterSignup({ api: { saveCode }, state: { status: 'expired', code: 'NOMADFB', endsAt: null }, token: 't', session, local })).toBe('none');
    expect(saveCode).not.toHaveBeenCalled();
    expect(local.m.size).toBe(0);
  });
});

describe('textes T1–T5 (versions finales, mot pour mot)', () => {
  const lo = (o: unknown) => (o as { launchOffer: Record<string, string> }).launchOffer;
  it('français', () => {
    const t = lo(fr);
    expect(`${t.inviteLabel} ${t.inviteOptional}`).toBe('Code d\'invitation (facultatif)');
    expect(t.inviteHelp).toBe('Exemple : NOMADFB ou NOMADSARA');
    expect(t.acceptedChannel).toBe('Code accepté : votre premier mois est offert, sans carte bancaire.');
    expect(t.acceptedReferral).toBe('Code de {{parrain}} accepté : votre premier mois est offert, sans carte bancaire.');
    expect(t.errUnknown).toBe('Ce code n\'existe pas. Vérifiez l\'orthographe, ou continuez sans code.');
    expect(t.errFull).toBe('Toutes les places de ce code sont prises. Vous pouvez continuer sans code.');
    expect(t.errExpired).toBe('Ce code a expiré le {{date}}. Vous pouvez continuer sans code.');
    expect(t.continueWithout).toBe('Continuer sans code');
    expect(t.pill).toBe('1 mois offert · sans carte bancaire');
  });
  it('anglais', () => {
    const t = lo(en);
    expect(`${t.inviteLabel} ${t.inviteOptional}`).toBe('Invitation code (optional)');
    expect(t.inviteHelp).toBe('Example: NOMADUS or NOMADSARA');
    expect(t.acceptedChannel).toBe('Code accepted: your first month is free, no card needed.');
    expect(t.acceptedReferral).toBe('{{parrain}}\'s code accepted: your first month is free, no card needed.');
    expect(t.errUnknown).toBe('This code doesn\'t exist. Check the spelling, or continue without a code.');
    expect(t.errFull).toBe('All spots for this code are taken. You can continue without a code.');
    expect(t.errExpired).toBe('This code expired on {{date}}. You can continue without a code.');
    expect(t.continueWithout).toBe('Continue without a code');
    expect(t.pill).toBe('1 month free · no card needed');
  });
  it('jamais « Solo » dans ces textes', () => {
    for (const t of [lo(fr), lo(en)]) for (const v of Object.values(t)) expect(v).not.toMatch(/solo/i);
  });
});
