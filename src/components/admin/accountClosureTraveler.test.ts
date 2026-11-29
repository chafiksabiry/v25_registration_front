import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import AdminAccountClosure from './AdminAccountClosure';
import { isTravelerAccount } from './accountOfferUtils';

const user = { _id: 'u1', email: 'voyageur@example.com' };
const render = (traveler?: boolean, numbers: string[] = ['+447700900123']) =>
  renderToStaticMarkup(React.createElement(AdminAccountClosure, { user, name: 'Voyageur', numbers, traveler, onChanged: () => {}, onDeleted: () => {} }))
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
      "Numéro conservé jusqu'à la fin du pass ; les appels entrants vont au répondeur.",
      'Réactivation en un clic tant que le pass court.',
      'Pass Traveler clos tout de suite, jours restants non remboursés.',
      "Données personnelles supprimées, pièce d'identité comprise.",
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
});
