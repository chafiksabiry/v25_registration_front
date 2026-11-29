import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import AdminAccountClosure from './AdminAccountClosure';
import { isTravelerAccount, isTravelerPassEnded } from './accountOfferUtils';

const user = { _id: 'u1', email: 'voyageur@example.com' };
const render = (traveler?: boolean, numbers: string[] = ['+447700900123'], travelerEnded?: boolean) =>
  renderToStaticMarkup(React.createElement(AdminAccountClosure, { user, name: 'Voyageur', numbers, traveler, travelerEnded, onChanged: () => {}, onDeleted: () => {} }))
    .replace(/<[^>]+>/g, '')
    .replace(/&#x27;/g, "'");

describe('Bloc « Accès et suppression du compte » : compte NOMAD Traveler', () => {
  it('Traveler seulement pour un compte NOMAD marqué traveler par le serveur', () => {
    expect(isTravelerAccount({ offer: 'nomad', traveler: true })).toBe(true);
    expect(isTravelerAccount({ offer: 'nomad' })).toBe(false);
    expect(isTravelerAccount({ offer: 'cloud', traveler: true })).toBe(false);
    expect(isTravelerAccount(null)).toBe(false);
  });

  it('textes validés pour Traveler (désactivation et suppression)', () => {
    const text = render(true);
    for (const line of [
      'Connexion bloquée tout de suite (portail et app NOMAD), sessions ouvertes fermées.',
      'Pass Traveler non modifié : les 21 jours continuent de courir, sans aucun prélèvement.',
      'Numéro conservé jusqu’à la fin du pass ; les appels entrants vont au répondeur.',
      'Réactivation en un clic tant que le pass court.',
      'Pass Traveler clos tout de suite, jours restants non remboursés.',
      'Données personnelles supprimées, pièce d’identité comprise.',
      'Email libéré pour une nouvelle inscription.',
    ]) expect(text).toContain(line);
    expect(text).toMatch(/Numéro \+44[\d\s]+ remis en stock\./);
    expect(text).not.toContain('Abonnement Stripe');
    expect(text).not.toContain('rien n’est perdu');
    expect(render(true, [])).toContain('Numéro remis en stock.');
  });

  it('NOMAD mensuel et autres comptes : textes inchangés', () => {
    for (const text of [render(false), render(undefined)]) {
      for (const line of [
        'Abonnement Stripe non modifié : il continue d’être facturé.',
        'Numéro conservé ; les appels entrants vont au répondeur.',
        'Réactivation en un clic, rien n’est perdu.',
        'Abonnement Stripe résilié immédiatement.',
        'Données personnelles supprimées.',
      ]) expect(text).toContain(line);
      expect(text).not.toContain('Traveler');
    }
  });

  it('pass terminé : état lu sur le serveur (Traveler NOMAD seulement)', () => {
    expect(isTravelerPassEnded({ offer: 'nomad', traveler: true, travelerEnded: true })).toBe(true);
    expect(isTravelerPassEnded({ offer: 'nomad', traveler: true, travelerEnded: false })).toBe(false);
    expect(isTravelerPassEnded({ offer: 'nomad', travelerEnded: true })).toBe(false);
  });

  it('Traveler au pass terminé : textes validés, pas de ligne numéro sauf numéro encore rattaché', () => {
    const text = render(true, [], true);
    for (const line of [
      'Connexion bloquée tout de suite (portail et app NOMAD), sessions ouvertes fermées.',
      'Pass Traveler terminé : aucun prélèvement.',
      'Numéro déjà rendu à la fin du pass.',
      'Réactivation en un clic.',
      'Pass Traveler déjà terminé : rien à résilier.',
      'Données personnelles supprimées, pièce d’identité comprise.',
      'Email libéré pour une nouvelle inscription.',
    ]) expect(text).toContain(line);
    expect(text).not.toContain('remis en stock');
    expect(text).not.toContain('tant que le pass court');
    expect(text).not.toContain('Abonnement Stripe');
    expect(render(true, ['+447700900123'], true)).toMatch(/Numéro \+44[\d\s]+ remis en stock\./);
  });
});
