import React, { useCallback, useEffect, useState } from 'react';
import { PhoneCall, RefreshCw, Search } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { adminApi } from '../../lib/api';
import { InfoCard, SectionCard } from './adminUiUtils';
import { AdminPageHeader } from './adminPageShell';
import AdminCallsTable, { type AdminCallRow } from './AdminCallsTable';

type Direction = 'all' | 'inbound' | 'outbound';
const FILTERS: Array<{ key: Direction; label: string }> = [
  { key: 'all', label: 'Tous' },
  { key: 'inbound', label: 'Reçus' },
  { key: 'outbound', label: 'Passés' },
];

export default function AdminCallLogPage() {
  const [params] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') || '');
  const [direction, setDirection] = useState<Direction>('all');
  const [calls, setCalls] = useState<AdminCallRow[]>([]);
  const [summary, setSummary] = useState<{ today: number; last7Days: number; failed7Days: number; shownChargedMinutes?: number; shownProviderCostUsd?: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    adminApi
      .callLog({ q: search.trim() || undefined, direction: direction === 'all' ? undefined : direction, limit: 100 })
      .then((response) => {
        setCalls(response.data?.items || []);
        setSummary(response.data?.summary || null);
      })
      .catch(() => setError('Impossible de charger le journal des appels.'))
      .finally(() => setLoading(false));
  }, [search, direction]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6 admin-stagger">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <AdminPageHeader
          icon={PhoneCall}
          title="Journal des appels"
          subtitle="Tous les appels de la plateforme, avec l’identifiant de l’appel et celui du client."
          badge="Téléphonie"
        />
        <button
          type="button"
          onClick={load}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-violet-200 bg-white px-3 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-50"
        >
          <RefreshCw size={16} /> Actualiser
        </button>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 xl:grid-cols-5">
        <InfoCard label="Appels aujourd’hui" value={String(summary?.today ?? '—')} />
        <InfoCard label="Appels (7 jours)" value={String(summary?.last7Days ?? '—')} />
        <InfoCard label="Appels en échec (7 jours)" value={String(summary?.failed7Days ?? '—')} />
        <InfoCard label="Décompté HARX (appels affichés)" value={summary?.shownChargedMinutes != null ? `${String(summary.shownChargedMinutes).replace('.', ',')} min` : '—'} />
        <InfoCard label="Coût fournisseur (appels affichés)" value={summary?.shownProviderCostUsd != null ? `${summary.shownProviderCostUsd.toFixed(2).replace('.', ',')} $` : '—'} />
      </div>

      <SectionCard title="Filtres">
        <div className="flex flex-col gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ID de l’appel, ID du client, numéro ou nom…"
              className="w-full rounded-xl border border-violet-100 bg-white py-2.5 pl-10 pr-3 text-sm outline-none focus:border-violet-300 focus:ring-2 focus:ring-violet-100"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setDirection(f.key)}
                className={`rounded-xl border px-4 py-2 text-sm font-semibold ${
                  direction === f.key
                    ? 'border-transparent bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white'
                    : 'border-violet-100 bg-white text-slate-700 hover:bg-violet-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Appels">
        {loading ? <p className="py-6 text-sm text-slate-500">Chargement…</p> : <AdminCallsTable calls={calls} showClient />}
      </SectionCard>
    </div>
  );
}
