import React, { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DataTable, StatusBadge, formatDate } from './adminUiUtils';

/** Ligne du journal des appels (collection `calls`), telle que renvoyée par l'API admin. */
export type AdminCallRow = {
  callId: string;
  startedAt: string;
  direction: 'inbound' | 'outbound';
  from: string | null;
  to: string | null;
  durationSec: number;
  status: string | null;
  provider: 'twilio' | 'telnyx' | string | null;
  chargedLabel: string | null;
  /** Coût réel du fournisseur (interne, jamais montré au client). */
  providerCostLabel?: string | null;
  providerCostReason?: string | null;
  client?: { userId: string | null; companyId: string | null; name: string | null } | null;
};

function CopyId({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      title={`${value} — copier`}
      onClick={() => {
        navigator.clipboard?.writeText(value).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-0.5 font-mono text-[14px] text-slate-700 hover:bg-violet-50"
    >
      <span className="whitespace-nowrap">{value.length > 16 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value}</span>
      {copied ? <Check size={14} className="shrink-0 text-emerald-600" /> : <Copy size={14} className="shrink-0 text-slate-400" />}
    </button>
  );
}

const COST_REASON: Record<string, string> = {
  pending: 'En attente Twilio',
  provider_not_supported: 'Non lu (Telnyx)',
  no_credentials: 'Non lu',
  not_found: 'Introuvable',
};

const duration = (s: number) => (s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`);

function callStatus(status: string | null) {
  if (status === 'completed') return <StatusBadge label="Terminé" tone="success" />;
  if (status === 'no-answer') return <StatusBadge label="Sans réponse" tone="warning" />;
  if (status === 'busy') return <StatusBadge label="Occupé" tone="warning" />;
  if (status === 'failed') return <StatusBadge label="Échec" tone="danger" />;
  if (status === 'voicemail') return <StatusBadge label="Message laissé" tone="neutral" />;
  return <StatusBadge label={status || '—'} tone="neutral" />;
}

export default function AdminCallsTable({ calls, showClient }: { calls: AdminCallRow[]; showClient: boolean }) {
  const headers = ['Date', 'ID de l’appel', ...(showClient ? ['Client'] : []), 'Sens', 'De → Vers', 'Durée', 'Statut', 'Opérateur', 'Décompté HARX', 'Coût fournisseur'];
  const rows = calls.map((c) => [
    <span className="whitespace-nowrap text-slate-600">{formatDate(c.startedAt)}</span>,
    <CopyId value={c.callId} />,
    ...(showClient
      ? [
          <div className="min-w-0">
            {c.client?.userId ? (
              <Link to={`/admin/users/${c.client.userId}`} className="admin-link whitespace-nowrap font-semibold">
                {c.client?.name || 'Client'}
              </Link>
            ) : (
              <span className="font-semibold text-slate-800">{c.client?.name || '—'}</span>
            )}
            {c.client?.companyId ? <div><CopyId value={c.client.companyId} /></div> : null}
          </div>,
        ]
      : []),
    c.direction === 'inbound' ? 'Reçu' : 'Passé',
    <div className="whitespace-nowrap">
      <p>{c.from || '—'}</p>
      <p className="text-slate-500">→ {c.to || '—'}</p>
    </div>,
    <span className="whitespace-nowrap">{duration(c.durationSec)}</span>,
    callStatus(c.status),
    c.provider === 'twilio' ? 'Twilio' : c.provider === 'telnyx' ? 'Telnyx' : c.provider || '—',
    <span className="whitespace-nowrap">{c.chargedLabel || '—'}</span>,
    c.providerCostLabel ? (
      <span className="whitespace-nowrap font-semibold text-slate-800">{c.providerCostLabel}</span>
    ) : (
      <span className="whitespace-nowrap text-slate-500">{COST_REASON[c.providerCostReason || 'pending'] || '—'}</span>
    ),
  ]);
  return <DataTable headers={headers} rows={rows} emptyMessage="Aucun appel." />;
}
