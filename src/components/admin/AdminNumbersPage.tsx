import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Hash, RefreshCw, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { adminApi } from '../../lib/api';
import { DataTable, InfoCard, SectionCard, StatusBadge, formatDate } from './adminUiUtils';
import { AdminPageHeader } from './adminPageShell';
import { NUMBER_FILTERS, SITUATIONS, countByFilter, matchesFilter, type AdminNumberRow, type NumberFilter, type NumbersSummary } from './adminNumbersUtils';

const SUPPLIER: Record<string, string> = { twilio: 'Twilio', telnyx: 'Telnyx' };
const usd = (n: number) => `${n.toFixed(2).replace('.', ',')} $`;

/** Numéros facturés par Twilio et Telnyx, comparés aux numéros que HARX attribue et facture (contrôle quotidien, interne). */
export default function AdminNumbersPage() {
  const [items, setItems] = useState<AdminNumberRow[]>([]);
  const [summary, setSummary] = useState<NumbersSummary | null>(null);
  const [filter, setFilter] = useState<NumberFilter>('todo');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback((refresh = false) => {
    setLoading(true);
    setError(null);
    adminApi
      .numbers(refresh)
      .then((response) => {
        setItems(response.data?.items || []);
        setSummary(response.data?.summary || null);
      })
      .catch(() => setError('Impossible de charger le contrôle des numéros.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(() => countByFilter(items), [items]);
  const shown = items.filter((n) => matchesFilter(n, filter, search));

  const rows = shown.map((n) => [
    <span className="whitespace-nowrap font-semibold text-slate-800">{n.number}</span>,
    n.client?.userId ? (
      <Link to={`/admin/users/${n.client.userId}`} className="admin-link font-semibold">{n.client.name || 'Client'}</Link>
    ) : (
      <span className={n.client ? 'font-semibold text-slate-800' : 'text-slate-500'}>{n.client?.name || (n.usage ? n.usage : 'Aucun')}</span>
    ),
    n.held ? (
      <div className="whitespace-nowrap">
        <p>{SUPPLIER[n.supplier] || n.supplier}</p>
        <p className="text-slate-500">{n.monthlyCostUsd == null ? 'Coût non lu' : `${usd(n.monthlyCostUsd)} / mois`}</p>
      </div>
    ) : (
      <span className="whitespace-nowrap font-semibold text-red-700">Absent de {SUPPLIER[n.supplier] || n.supplier}</span>
    ),
    n.billing ? (
      <div className="whitespace-nowrap">
        <p>{n.billing.label}</p>
        <p className={n.billing.paid ? 'text-slate-500' : 'font-semibold text-amber-700'}>{n.billing.paid ? 'Payé' : 'Impayé'}{n.billing.numbers > 1 ? `, pour ses ${n.billing.numbers} numéros` : ''}</p>
      </div>
    ) : (
      <span className="text-slate-500">Rien</span>
    ),
    <div className="flex flex-col items-start gap-1.5 whitespace-nowrap">
      {n.situations.length
        ? n.situations.map((s) => <StatusBadge key={s} label={SITUATIONS[s].label} tone={SITUATIONS[s].tone} />)
        : <StatusBadge label="Conforme" tone="success" />}
    </div>,
    <span className="block min-w-[13rem] text-slate-600">{n.situations.length ? SITUATIONS[n.situations[0]].todo : '—'}</span>,
  ]);

  return (
    <div className="space-y-6 admin-stagger">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <AdminPageHeader
          icon={Hash}
          title="Contrôle des numéros"
          subtitle={`Ce que Twilio et Telnyx facturent à HARX, comparé à ce que HARX facture à ses clients.${summary?.checkedAt ? ` Dernier contrôle : ${formatDate(summary.checkedAt)}.` : ''}`}
          badge="Téléphonie"
        />
        <button
          type="button"
          onClick={() => load(true)}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-violet-200 bg-white px-3 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-50"
        >
          <RefreshCw size={16} /> Actualiser
        </button>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      {summary?.unreadable?.length ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Contrôle incomplet : {summary.unreadable.join(' et ')} ne répond pas. Ses numéros ne sont pas vérifiés.
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <InfoCard label="Numéros payés par HARX" value={summary ? `${summary.held} (${summary.twilio} Twilio, ${summary.telnyx} Telnyx)` : '—'} />
        <InfoCard label="Coût fournisseur par mois" value={summary ? usd(summary.monthlyCostUsd) : '—'} />
        <InfoCard label="Payés sans client, par mois" value={summary ? usd(summary.orphanCostUsd) : '—'} />
        <InfoCard label="Clients facturés sans numéro" value={summary ? `${counts.missing} ${counts.missing > 1 ? 'numéros' : 'numéro'}` : '—'} />
      </div>

      <SectionCard title="Numéros">
        <div className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Numéro ou nom du client…"
              className="w-full rounded-xl border border-violet-100 bg-white py-2.5 pl-10 pr-3 text-sm outline-none focus:border-violet-300 focus:ring-2 focus:ring-violet-100"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {NUMBER_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key)}
                className={`rounded-xl border px-4 py-2 text-sm font-semibold ${
                  filter === f.key
                    ? 'border-transparent bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white'
                    : 'border-violet-100 bg-white text-slate-700 hover:bg-violet-50'
                }`}
              >
                {f.label} ({counts[f.key]})
              </button>
            ))}
          </div>
          {loading ? (
            <p className="py-6 text-sm text-slate-500">Chargement…</p>
          ) : (
            <DataTable
              headers={['Numéro', 'Client', 'Payé par HARX', 'Facturé au client', 'Situation', 'À faire']}
              rows={rows}
              emptyMessage="Aucun numéro dans cette liste."
            />
          )}
        </div>
      </SectionCard>
    </div>
  );
}
