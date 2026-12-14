import React from 'react';
import { formatDate } from './adminUiUtils';
import type { RepStep } from './repJourneyUtils';

const DOT: Record<RepStep['state'], string> = {
  done: 'bg-emerald-500',
  current: 'bg-amber-500 ring-4 ring-amber-200',
  todo: 'bg-slate-300',
};

function StepList({ title, steps }: { title: string; steps: RepStep[] }) {
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">{title}</p>
      <ol className="space-y-2.5">
        {steps.map((s) => (
          <li key={s.id} className="flex items-center gap-3 text-sm" data-step={s.id} data-state={s.state}>
            <span aria-hidden="true" className={`inline-block h-3 w-3 shrink-0 rounded-full ${DOT[s.state]}`} />
            <span className={s.state === 'todo' ? 'text-slate-400' : 'text-slate-900 font-semibold'}>{s.label}</span>
            <span
              className={`ml-auto text-sm whitespace-nowrap ${
                s.state === 'done' ? 'text-slate-600' : s.state === 'current' ? 'text-amber-700 font-bold' : 'text-slate-400'
              }`}
            >
              {s.state === 'done' ? (s.at ? formatDate(s.at) : 'Fait') : s.state === 'current' ? 'Étape à faire' : 'À faire'}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

const LEVELS: Record<string, string> = { A1: 'débutant', A2: 'élémentaire', B1: 'intermédiaire', B2: 'avancé', C1: 'courant', C2: 'bilingue' };

function names(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((x) => (typeof x === 'string' ? x : (x as { name?: string })?.name))
    .filter((x): x is string => Boolean(x) && !/^[0-9a-f]{24}$/i.test(String(x)));
}

function countryName(c: unknown): string | null {
  if (typeof c === 'string' && /^[A-Z]{2}$/i.test(c)) {
    try { return new Intl.DisplayNames(['fr'], { type: 'region' }).of(c.toUpperCase()) ?? c; } catch { return c; }
  }
  if (c && typeof c === 'object' && 'name' in (c as object)) return String((c as { name: string }).name);
  return null;
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{label}</p>
      <div className="mt-1 text-sm font-semibold text-slate-900 break-words">{value}</div>
    </div>
  );
}

function Chips({ items }: { items: string[] }) {
  if (!items.length) return <span className="text-slate-400 font-normal">Non renseigné</span>;
  return (
    <span className="flex flex-wrap gap-1.5">
      {items.map((t) => (
        <span key={t} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-sm font-semibold text-slate-700">{t}</span>
      ))}
    </span>
  );
}

/** Profil REP en bref : les données clés du profil, avec un lien vers le profil complet plus bas dans la fiche. */
function RepProfileSummary({ agent }: { agent: Record<string, any> | null | undefined }) {
  if (!agent) {
    return (
      <div className="pl-3 rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500" data-testid="rep-profile-summary" data-empty="true">
        Profil REP pas encore rempli : pays, langues, industries et expériences apparaîtront ici dès la phase 2.
      </div>
    );
  }
  const personal = agent.personalInfo || {};
  const summary = agent.professionalSummary || {};
  const langs = (Array.isArray(personal.languages) ? personal.languages : [])
    .map((l: { language?: unknown; proficiency?: string }) => {
      const n = typeof l?.language === 'string' && !/^[0-9a-f]{24}$/i.test(l.language) ? l.language : (l?.language as { name?: string })?.name;
      return n ? `${n}${l.proficiency ? ` · ${l.proficiency} ${LEVELS[l.proficiency] ?? ''}`.trimEnd() : ''}` : null;
    })
    .filter(Boolean) as string[];
  const years = typeof summary.yearsOfExperience === 'number' ? `${summary.yearsOfExperience} an${summary.yearsOfExperience > 1 ? 's' : ''}` : null;
  const tz = typeof agent.availability?.timeZone === 'string' ? agent.availability.timeZone : null;
  const days = Array.isArray(agent.availability?.schedule) ? agent.availability.schedule.length : 0;
  return (
    <div className="pl-3 space-y-4" data-testid="rep-profile-summary">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Profil en bref</p>
        <a href="#profil-rep" className="text-sm font-bold text-violet-700 hover:underline" data-testid="rep-profile-link">Voir le profil complet ↓</a>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 rounded-xl border border-slate-200 bg-white/70 p-4">
        <Field label="Pays" value={countryName(personal.country) ?? <span className="text-slate-400 font-normal">Non renseigné</span>} />
        <Field label="Poste actuel" value={summary.currentRole || <span className="text-slate-400 font-normal">Non renseigné</span>} />
        <Field label="Expérience" value={years ?? <span className="text-slate-400 font-normal">Non renseignée</span>} />
        <Field label="Langues parlées" value={<Chips items={langs} />} />
        <Field label="Industries" value={<Chips items={names(summary.industries)} />} />
        <Field label="Activités" value={<Chips items={names(summary.activities)} />} />
        <Field label="Disponibilités" value={days ? `${days} jour${days > 1 ? 's' : ''} par semaine${tz ? ` · ${tz}` : ''}` : <span className="text-slate-400 font-normal">Non renseignées</span>} />
        <Field label="Expériences" value={Array.isArray(agent.experience) && agent.experience.length ? `${agent.experience.length} renseignée${agent.experience.length > 1 ? 's' : ''}` : <span className="text-slate-400 font-normal">Aucune</span>} />
        <Field label="Compétences" value={<Chips items={names([...(agent.skills?.technical ?? []), ...(agent.skills?.professional ?? []), ...(agent.skills?.soft ?? [])].map((x: any) => x?.skill ?? x)).slice(0, 6)} />} />
      </div>
    </div>
  );
}

/** Carte « Parcours REP » : inscription puis 5 phases, avec l'étape à faire mise en avant. */
export default function RepJourneyCard({ steps, finished, current, agent }: { steps: RepStep[]; finished: boolean; current: RepStep | null; agent?: Record<string, any> | null }) {
  const done = steps.filter((s) => s.state === 'done').length;
  return (
    <section className="admin-section space-y-4" data-testid="rep-journey" data-finished={finished ? 'true' : 'false'}>
      <div className="pl-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="admin-section-title">Parcours REP</h2>
          <p className="admin-section-desc">De la création du compte jusqu’à l’accès aux missions.</p>
        </div>
        <div className="text-right">
          <p className={`text-base font-black ${finished ? 'text-emerald-700' : 'text-amber-700'}`}>
            {finished ? 'Parcours terminé' : `Étape à faire : ${current?.label}`}
          </p>
          <p className="text-sm text-slate-500">{done} étape{done > 1 ? 's' : ''} faite{done > 1 ? 's' : ''} sur {steps.length}</p>
        </div>
      </div>
      <div className="pl-3 h-2 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
        <div className="h-full bg-gradient-to-r from-emerald-500 to-emerald-400" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <div className="pl-3 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <StepList title="Inscription" steps={steps.filter((s) => s.group === 'signup')} />
        <StepList title="Onboarding REP" steps={steps.filter((s) => s.group === 'rep')} />
      </div>
      <RepProfileSummary agent={agent} />
    </section>
  );
}
