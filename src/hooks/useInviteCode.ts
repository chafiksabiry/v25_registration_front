import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  INVITE_CODE_SESSION_KEY,
  createLaunchOfferApi,
  inviteCodeFromSearch,
  normalizeInviteCode,
  readStored,
  writeStored,
  type InviteState,
} from '../lib/launchOffer';

const session = (): Storage | undefined => {
  try {
    return typeof window === 'undefined' ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
};

/**
 * Champ « Code d'invitation (facultatif) » de l'inscription NOMAD (opération « 1 mois offert », recette).
 * `enabled` : inscription NOMAD seulement. Le champ n'apparaît que si GET /status répond `open: true`.
 * Valeur initiale : `?code=` de l'adresse, sinon le code mémorisé pendant l'inscription (les étapes suivantes changent l'adresse).
 * La vérification (10 essais / heure / IP) part à la sortie du champ, au clic sur « Continuer » et au préremplissage ; chaque
 * réponse est gardée pour ne jamais redemander le même code.
 */
export function useInviteCode(enabled: boolean) {
  const api = useMemo(() => createLaunchOfferApi(), []);
  const [open, setOpen] = useState(false);
  const [value, setValueState] = useState(() => {
    if (!enabled || typeof window === 'undefined') return '';
    const fromUrl = inviteCodeFromSearch(window.location.search);
    if (fromUrl) writeStored(session(), INVITE_CODE_SESSION_KEY, fromUrl);
    return fromUrl || readStored(session(), INVITE_CODE_SESSION_KEY);
  });
  const [state, setState] = useState<InviteState>({ status: 'empty' });
  const cache = useRef(new Map<string, InviteState>());
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    void api.isOpen().then((o) => { if (alive) setOpen(o); });
    return () => { alive = false; };
  }, [api, enabled]);

  const verify = useCallback(async (): Promise<InviteState> => {
    const code = normalizeInviteCode(valueRef.current);
    if (!code) {
      const empty: InviteState = { status: 'empty' };
      setState(empty);
      return empty;
    }
    const known = cache.current.get(code);
    if (known) {
      setState(known);
      return known;
    }
    setState({ status: 'checking', code });
    const result = await api.check(code);
    if (result.status !== 'unverified') cache.current.set(code, result);
    // Réponse d'un code déjà remplacé dans le champ : ignorée.
    if (normalizeInviteCode(valueRef.current) === code) setState(result);
    return result;
  }, [api]);

  // Lien `?code=XXX` (ou retour sur l'étape) : vérification dès que l'opération est confirmée ouverte.
  const autoChecked = useRef(false);
  useEffect(() => {
    if (!open || autoChecked.current || !valueRef.current) return;
    autoChecked.current = true;
    void verify();
  }, [open, verify]);

  const setValue = useCallback((raw: string) => {
    const code = normalizeInviteCode(raw);
    setValueState(code);
    writeStored(session(), INVITE_CODE_SESSION_KEY, code);
    setState((s) => (s.status !== 'empty' && 'code' in s && s.code === code ? s : { status: 'empty' }));
  }, []);

  const clear = useCallback(() => {
    setValueState('');
    valueRef.current = '';
    writeStored(session(), INVITE_CODE_SESSION_KEY, '');
    setState({ status: 'empty' });
  }, []);

  /** État à enregistrer après l'inscription : le dernier résultat du code saisi, sinon « non vérifié » (le serveur revérifie). */
  const stateForSave = useCallback((): InviteState => {
    const code = normalizeInviteCode(valueRef.current);
    if (!code) return { status: 'empty' };
    if ('code' in state && state.code === code) return state;
    return cache.current.get(code) ?? { status: 'unverified', code };
  }, [state]);

  return { api, open: enabled && open, value, state, setValue, verify, clear, stateForSave };
}

export type InviteCodeController = ReturnType<typeof useInviteCode>;
