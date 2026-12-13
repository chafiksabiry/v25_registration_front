import React from 'react';
import { ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import { OfferWordmark } from '../Hub/OfferWordmark';
import AdminCallsTable, { type AdminCallRow } from './AdminCallsTable';
import { DataTable, InfoCard, SectionCard, StatusBadge, formatDate } from './adminUiUtils';

/** Fiche client renvoyée par GET /admin/users/:id (`clientSheet`) : tout ce qu'il faut pour administrer le client. */
export type ClientSheet = {
  contact?: {
    name?: string | null;
    email?: string | null;
    phone?: string | null;
    country?: string | null;
    signupCountry?: string | null;
    language?: string | null;
  } | null;
  address?: {
    line1?: string | null;
    line2?: string | null;
    postalCode?: string | null;
    city?: string | null;
    country?: string | null;
    source?: 'billing' | 'number' | 'profile' | null;
  } | null;
  numbers?: Array<{
    number: string;
    country?: string | null;
    provider?: 'twilio' | 'telnyx' | string | null;
    kind?: 'mobile' | 'local' | 'national' | 'tollfree' | string | null;
    sms?: boolean | null;
    status?: 'active' | 'pending' | 'suspended' | 'released' | string | null;
    since?: string | null;
    renewsAt?: string | null;
  }> | null;
  billing?: {
    offer?: string | null;
    priceLabel?: string | null;
    status?: 'active' | 'trialing' | 'past_due' | 'canceled' | string | null;
    nextChargeAt?: string | null;
    paymentMethod?: string | null;
    stripeCustomerId?: string | null;
    stripeCustomerUrl?: string | null;
    taxId?: string | null;
    billingName?: string | null;
    invoices?: Array<{ date: string; amountLabel: string; status: string; url?: string | null }> | null;
  } | null;
  /** Identifiants du client (utilisateur et société), affichés pour le support. */
  ids?: { userId?: string | null; companyId?: string | null } | null;
  /** 20 derniers appels du client. */
  calls?: AdminCallRow[] | null;
  balances?: {
    callCredit?: string | null;
    includedInbound?: string | null;
    aiTokens?: string | null;
    sms?: string | null;
  } | null;
};

const ADDRESS_SOURCE: Record<string, string> = {
  billing: 'Adresse de facturation (Stripe)',
  number: 'Adresse déclarée pour le numéro',
  profile: 'Adresse du profil',
};
const PROVIDER: Record<string, string> = { twilio: 'Twilio', telnyx: 'Telnyx' };
const KIND: Record<string, string> = { mobile: 'Mobile', local: 'Fixe local', national: 'Fixe national', tollfree: 'Numéro gratuit' };

function numberStatus(status?: string | null) {
  if (status === 'active') return <StatusBadge label="Actif" tone="success" />;
  if (status === 'pending') return <StatusBadge label="En attente" tone="warning" />;
  if (status === 'suspended') return <StatusBadge label="Suspendu" tone="danger" />;
  if (status === 'released') return <StatusBadge label="Rendu" tone="neutral" />;
  return <StatusBadge label={status || '—'} tone="neutral" />;
}

function billingStatus(status?: string | null) {
  if (status === 'active') return <StatusBadge label="Actif" tone="success" />;
  if (status === 'trialing') return <StatusBadge label="Mois offert" tone="warning" />;
  if (status === 'past_due') return <StatusBadge label="Paiement en échec" tone="danger" />;
  if (status === 'canceled') return <StatusBadge label="Résilié" tone="neutral" />;
  return <StatusBadge label={status || '—'} tone="neutral" />;
}

function invoiceStatus(status: string) {
  if (status === 'paid') return <StatusBadge label="Payée" tone="success" />;
  if (status === 'open') return <StatusBadge label="À payer" tone="warning" />;
  if (status === 'uncollectible') return <StatusBadge label="Impayée" tone="danger" />;
  return <StatusBadge label={status} tone="neutral" />;
}

export default function AdminClientSheet({ sheet }: { sheet: ClientSheet }) {
  const c = sheet.contact || {};
  const a = sheet.address || {};
  const b = sheet.billing || {};
  const s = sheet.balances || {};
  const addressLines = [a.line1, a.line2, [a.postalCode, a.city].filter(Boolean).join(' '), a.country].filter(Boolean);

  return (
    <div className="space-y-6" data-testid="client-sheet">
      <SectionCard title="Fiche client" description="Coordonnées, adresse, numéros et facturation du client.">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <InfoCard label="Nom" value={c.name || '—'} />
          <InfoCard label="E-mail" value={c.email || '—'} />
          <InfoCard label="Téléphone de contact" value={c.phone || '—'} />
          <InfoCard label="Pays" value={c.country || '—'} />
          <InfoCard label="Pays détecté à l’inscription" value={c.signupCountry || '—'} />
          <InfoCard label="Langue" value={c.language || '—'} />
        </div>
      </SectionCard>

      <SectionCard title="Adresse">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <InfoCard
            label="Adresse postale"
            value={addressLines.length ? addressLines.map((l) => <div key={l}>{l}</div>) : '—'}
          />
          <InfoCard label="Source" value={a.source ? ADDRESS_SOURCE[a.source] || a.source : '—'} />
        </div>
      </SectionCard>

      <SectionCard title="Numéros HARX" description="Numéros attribués à ce client, chez Twilio ou Telnyx.">
        <DataTable
          headers={['Numéro', 'Pays', 'Opérateur', 'Type', 'SMS', 'Statut', 'Depuis', 'Prochaine échéance']}
          emptyMessage="Aucun numéro attribué."
          rows={(sheet.numbers || []).map((n) => [
            <span className="font-medium whitespace-nowrap">{n.number}</span>,
            n.country || '—',
            n.provider ? PROVIDER[n.provider] || n.provider : '—',
            n.kind ? KIND[n.kind] || n.kind : '—',
            n.sms ? 'Oui' : 'Non',
            numberStatus(n.status),
            n.since ? formatDate(n.since) : '—',
            n.renewsAt ? formatDate(n.renewsAt) : '—',
          ])}
        />
      </SectionCard>

      <SectionCard title="Abonnement et facturation">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <InfoCard
            label="Offre"
            value={
              b.offer === 'nomad' ? (
                <span className="inline-flex [&_svg]:h-4 [&_svg]:w-auto"><OfferWordmark offer="nomad" label="NOMAD" /></span>
              ) : (
                b.offer || '—'
              )
            }
          />
          <InfoCard label="Prix" value={b.priceLabel || '—'} />
          <InfoCard label="Statut" value={billingStatus(b.status)} />
          <InfoCard label="Prochain prélèvement" value={b.nextChargeAt ? formatDate(b.nextChargeAt) : '—'} />
          <InfoCard label="Moyen de paiement" value={b.paymentMethod || '—'} />
          <InfoCard label="Nom de facturation" value={b.billingName || '—'} />
          <InfoCard label="N° de TVA" value={b.taxId || '—'} />
          <InfoCard
            label="Client Stripe"
            value={
              b.stripeCustomerId ? (
                b.stripeCustomerUrl ? (
                  <a href={b.stripeCustomerUrl} target="_blank" rel="noreferrer" className="admin-link inline-flex items-center gap-1">
                    {b.stripeCustomerId} <ExternalLink size={14} />
                  </a>
                ) : (
                  b.stripeCustomerId
                )
              ) : (
                '—'
              )
            }
          />
        </div>
        <div className="mt-4">
          <DataTable
            headers={['Date', 'Montant TTC', 'Statut', 'Facture']}
            emptyMessage="Aucune facture."
            rows={(b.invoices || []).map((i) => [
              formatDate(i.date),
              i.amountLabel,
              invoiceStatus(i.status),
              i.url ? (
                <a href={i.url} target="_blank" rel="noreferrer" className="admin-link inline-flex items-center gap-1">
                  Ouvrir <ExternalLink size={14} />
                </a>
              ) : (
                '—'
              ),
            ])}
          />
        </div>
      </SectionCard>

      <SectionCard
        title="Journal des appels"
        description={`20 derniers appels · ID client ${sheet.ids?.companyId || sheet.ids?.userId || '—'}`}
      >
        <AdminCallsTable calls={sheet.calls || []} showClient={false} />
        {sheet.ids?.companyId ? (
          <Link to={`/admin/calls?q=${sheet.ids.companyId}`} className="admin-link mt-3 inline-flex text-sm font-semibold">
            Voir tous les appels de ce client
          </Link>
        ) : null}
      </SectionCard>

      <SectionCard title="Soldes">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <InfoCard label="Crédit d’appels" value={s.callCredit || '—'} />
          <InfoCard label="Minutes reçues incluses restantes" value={s.includedInbound || '—'} />
          <InfoCard label="Jetons IA" value={s.aiTokens || '—'} />
          <InfoCard label="SMS" value={s.sms || '—'} />
        </div>
      </SectionCard>
    </div>
  );
}
