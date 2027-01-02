import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, UserRoundCheck } from 'lucide-react';
import { adminApi } from '../../lib/api';
import { DataTable, InfoCard, SectionCard, StatusBadge } from './adminUiUtils';
import { AdminPageHeader } from './adminPageShell';
import AccountOfferBadge from './AccountOfferBadge';
import { journeyStepLabel } from './signupJourneyUtils';

/** Une personne qui n'a pas fini son inscription, suivie par l'agent de relance jusqu'à la fin. */
export type FollowupRow = {
  userId: string;
  name: string | null;
  email: string;
  offer: 'nomad' | 'expat' | 'traveler' | 'cloud' | 'taas' | 'rep' | null;
  lastStep: string | null;
  nextStep: string | null;
  blockedSince: string | null;
  reminders: { count: number; lastAt: string | null; lastChannel: string | null };
  next: { at: string | null; channel: string | null; template: string | null } | null;
  state: 'active' | 'finished' | 'stopped';
  stopReason?: string | null;
};

type OfferFilter = 'all' | 'nomad' | 'expat' | 'traveler' | 'cloud' | 'taas' | 'rep';
const OFFER_FILTERS: Array<{ key: OfferFilter; label: string }> = [
  { key: 'all', label: 'Toutes' },
  { key: 'nomad', label: 'NOMAD' },
  { key: 'expat', label: 'EXPAT' },
  { key: 'traveler', label: 'TRAVELER' },
  { key: 'cloud', label: 'CLOUD' },
  { key: 'taas', label: 'TAAS' },
  { key: 'rep', label: 'Agents' },
];
const CHANNEL: Record<string, string> = { email: 'E-mail', site: 'Rappel sur le site', app: 'Notification app', whatsapp: 'WhatsApp', sms: 'SMS', call: 'Appel', ads: 'Reciblage' };

function since(iso: string | null) {
  if (!iso) return '—';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return days < 1 ? 'aujourd’hui' : days === 1 ? '1 jour' : `${days} jours`;
}

function offerCell(offer: FollowupRow['offer']) {
  if (offer === 'expat' || offer === 'traveler') return <AccountOfferBadge value={{ offer: 'nomad', variant: offer }} size="md" />;
  if (offer === 'nomad' || offer === 'cloud') return <AccountOfferBadge value={{ offer, product: null }} size="md" />;
  return offer === 'taas' ? 'TAAS' : offer === 'rep' ? 'Agent' : '—';
}

/** « 28/11 17:00 » : date courte, sans secondes. */
function shortDate(iso: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function stateBadge(r: FollowupRow) {
  const badge = (label: string, tone: 'success' | 'warning' | 'neutral') => <span className="whitespace-nowrap"><StatusBadge label={label} tone={tone} /></span>;
  if (r.state === 'finished') return badge('Finie', 'success');
  if (r.state === 'stopped') {
    return (
      <div>
        {badge('Arrêté', 'neutral')}
        {r.stopReason ? <p className="mt-1 text-slate-500">{r.stopReason}</p> : null}
      </div>
    );
  }
  return badge('En cours', 'warning');
}

export default function AdminSignupFollowupPage() {
  const [offer, setOffer] = useState<OfferFilter>('all');
  const [rows, setRows] = useState<FollowupRow[]>([]);
  const [summary, setSummary] = useState<{ open: number; stuck7Days: number; sent7Days: number; finishedAfter30Days: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    adminApi
      .signupFollowup({ offer: offer === 'all' ? undefined : offer })
      .then((response) => {
        setRows(response.data?.items || []);
        setSummary(response.data?.summary || null);
      })
      .catch(() => setError('Impossible de charger le suivi des inscriptions.'))
      .finally(() => setLoading(false));
  }, [offer]);

  useEffect(() => {
    load();
  }, [load]);

  const headers = ['Personne', 'Offre', 'Étape à faire', 'Depuis', 'Relances faites', 'Prochaine', 'Suivi'];
  const tableRows = rows.map((r) => [
    <div className="min-w-0">
      <Link to={`/admin/users/${r.userId}`} className="admin-link whitespace-nowrap font-semibold">{r.name || r.email}</Link>
      <p className="whitespace-nowrap text-slate-500">{r.email}</p>
    </div>,
    offerCell(r.offer),
    <div className="whitespace-nowrap">
      <p className="font-semibold text-slate-800">{r.nextStep ? journeyStepLabel(r.nextStep) : '—'}</p>
      <p className="text-slate-500">après : {journeyStepLabel(r.lastStep)}</p>
    </div>,
    <span className="whitespace-nowrap">{since(r.blockedSince)}</span>,
    r.reminders.count ? (
      <div className="whitespace-nowrap">
        <p>{r.reminders.count} relance{r.reminders.count > 1 ? 's' : ''}</p>
        <p className="text-slate-500">{CHANNEL[r.reminders.lastChannel || ''] || '—'} · {shortDate(r.reminders.lastAt)}</p>
      </div>
    ) : (
      <span className="text-slate-500">Aucune</span>
    ),
    r.next ? (
      <div className="whitespace-nowrap">
        <p>{CHANNEL[r.next.channel || ''] || '—'}</p>
        <p className="text-slate-500">{shortDate(r.next.at)}</p>
      </div>
    ) : (
      <span className="text-slate-500">—</span>
    ),
    stateBadge(r),
  ]);

  return (
    <div className="space-y-6 admin-stagger">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <AdminPageHeader
          icon={UserRoundCheck}
          title="Inscriptions à finir"
          subtitle="Chaque personne qui n’a pas fini son inscription, suivie par l’agent de relance jusqu’à la fin."
          badge="Agent de relance"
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

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <InfoCard label="Inscriptions à finir" value={String(summary?.open ?? '—')} />
        <InfoCard label="Arrêtées depuis plus de 7 jours" value={String(summary?.stuck7Days ?? '—')} />
        <InfoCard label="Relances envoyées (7 jours)" value={String(summary?.sent7Days ?? '—')} />
        <InfoCard label="Finies après relance (30 jours)" value={String(summary?.finishedAfter30Days ?? '—')} />
      </div>

      <SectionCard title="Offre">
        <div className="flex flex-wrap gap-2">
          {OFFER_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setOffer(f.key)}
              className={`rounded-xl border px-4 py-2 text-sm font-semibold ${
                offer === f.key ? 'border-transparent bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white' : 'border-violet-100 bg-white text-slate-700 hover:bg-violet-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </SectionCard>

      <SectionCard title="Personnes suivies">
        {loading ? <p className="py-6 text-sm text-slate-500">Chargement…</p> : <DataTable headers={headers} rows={tableRows} emptyMessage="Personne à relancer." />}
      </SectionCard>
    </div>
  );
}
