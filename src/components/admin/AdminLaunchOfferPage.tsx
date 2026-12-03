import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Gift } from 'lucide-react';
import { AdminPageHeader } from './adminPageShell';
import AdminLaunchTestRedemptions from './AdminLaunchTestRedemptions';
import {
  CODE_COLUMNS,
  FILTER_OPTIONS,
  LAUNCH_ADMIN_TITLE,
  REFERRER_COLUMNS,
  TALLY_COLUMNS,
  adminErrorMessage,
  canDecide,
  channelRows,
  codeRows,
  codeState,
  codesCsv,
  countryRows,
  decisionMessage,
  fillPercent,
  flagLabel,
  formatCount,
  formatDateFr,
  formatDateTimeFr,
  formatRatio,
  grantedCredits,
  headline,
  launchOfferAdminApi,
  parseFlags,
  plural,
  poolRows,
  referrerPills,
  remainingLabel,
  reviewMeta,
  reviewTitle,
  sortReferrers,
  sumTally,
  type LaunchFilter,
  type LaunchReferrer,
  type LaunchSummary,
  type LaunchTally,
  type ReviewItem,
} from '../../lib/launchOfferAdmin';

type Tone = 'success' | 'warning' | 'neutral' | 'danger';

function Pill({ label, tone }: { label: string; tone: Tone }) {
  return <span className={`admin-lo-pill admin-lo-pill--${tone}`}>{label}</span>;
}

function Bar({ used, cap }: { used: number; cap: number | null }) {
  const pct = fillPercent(used, cap);
  return (
    <span className="admin-lo-bar" aria-hidden="true">
      <span className={`admin-lo-bar-fill ${pct >= 100 ? 'admin-lo-bar-fill--full' : ''}`} style={{ width: `${pct}%` }} />
    </span>
  );
}

function SectionHead({ title, desc, aside }: { title: string; desc?: string; aside?: React.ReactNode }) {
  return (
    <div className="admin-lo-section-head">
      <div className="min-w-0">
        <h2 className="admin-lo-h2">{title}</h2>
        {desc && <p className="admin-lo-desc">{desc}</p>}
      </div>
      {aside}
    </div>
  );
}

function TallyCells({ t }: { t: LaunchTally }) {
  return (
    <>
      <td className="admin-lo-num">{formatCount(t.signedUp)}</td>
      <td className="admin-lo-num">{formatCount(t.identityVerified)}</td>
      <td className="admin-lo-num">{formatCount(t.cardAdded)}</td>
      <td className="admin-lo-num">{formatCount(t.paying)}</td>
      <td className="admin-lo-num">{formatCount(t.stoppedWithoutCard)}</td>
    </>
  );
}

function TallyTable({ first, rows, testId }: { first: string; rows: Array<LaunchTally & { key: string; label: string }>; testId: string }) {
  const total = sumTally(rows);
  return (
    <div className="admin-lo-table-wrap" data-testid={testId}>
      <table className="admin-lo-table">
        <thead>
          <tr>
            <th>{first}</th>
            {TALLY_COLUMNS.map((c) => (
              <th key={c} className="admin-lo-num">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="admin-lo-strong">{r.label}</td>
              <TallyCells t={r} />
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>Total</td>
            <TallyCells t={total} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function downloadCsv(content: string) {
  try {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mois-offert-codes-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    /* navigateur sans téléchargement : rien */
  }
}

function ReviewRow({
  item,
  busy,
  onDecide,
}: {
  item: ReviewItem;
  busy: boolean;
  onDecide: (item: ReviewItem, decision: 'grant' | 'reject') => void;
}) {
  const flags = parseFlags(item.flags);
  return (
    <li className="admin-lo-review-item" data-testid="review-item">
      <span className={`admin-lo-dot ${item.kind === 'credit' ? 'admin-lo-dot--danger' : 'admin-lo-dot--warning'}`} aria-hidden="true" />
      <div className="admin-lo-review-body">
        <p className="admin-lo-review-title">
          {reviewTitle(item)}
          {flags.length > 0 && <span className="admin-lo-review-flags"> : {flags.map(flagLabel).join(' · ')}</span>}
        </p>
        <p className="admin-lo-review-meta">{reviewMeta(item)}</p>
        {item.kind === 'credit' && (
          <p className="admin-lo-review-meta">Aucun mois parrain n’est versé tant que ce signal n’est pas tranché.</p>
        )}
      </div>
      {canDecide(item) && (
        <div className="admin-lo-review-actions">
          <button type="button" className="admin-lo-btn admin-lo-btn--grant" disabled={busy} onClick={() => onDecide(item, 'grant')}>
            Valider
          </button>
          <button type="button" className="admin-lo-btn admin-lo-btn--reject" disabled={busy} onClick={() => onDecide(item, 'reject')}>
            Refuser
          </button>
        </div>
      )}
    </li>
  );
}

export default function AdminLaunchOfferPage() {
  const [filter, setFilter] = useState<LaunchFilter>('all');
  const [summary, setSummary] = useState<LaunchSummary | null>(null);
  const [referrers, setReferrers] = useState<LaunchReferrer[]>([]);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<{ summary?: string; referrers?: string; review?: string }>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'success' | 'warning' | 'error' } | null>(null);

  const loadSummary = useCallback(async (f: LaunchFilter) => {
    try {
      setSummary(await launchOfferAdminApi.summary(f));
      setErrors((e) => ({ ...e, summary: undefined }));
    } catch (err) {
      setErrors((e) => ({ ...e, summary: adminErrorMessage(err) }));
    }
  }, []);

  const loadReferrersAndReview = useCallback(async () => {
    const [r, v] = await Promise.allSettled([launchOfferAdminApi.referrers(), launchOfferAdminApi.toReview()]);
    if (r.status === 'fulfilled') setReferrers(Array.isArray(r.value?.referrers) ? r.value.referrers : []);
    if (v.status === 'fulfilled') setItems(Array.isArray(v.value?.items) ? v.value.items : []);
    setErrors((e) => ({
      ...e,
      referrers: r.status === 'rejected' ? adminErrorMessage(r.reason) : undefined,
      review: v.status === 'rejected' ? adminErrorMessage(v.reason) : undefined,
    }));
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([loadSummary('all'), loadReferrersAndReview()]).finally(() => {
      if (alive) setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [loadSummary, loadReferrersAndReview]);

  const changeFilter = (f: LaunchFilter) => {
    setFilter(f);
    void loadSummary(f);
  };

  const decide = async (item: ReviewItem, decision: 'grant' | 'reject') => {
    const question =
      decision === 'grant'
        ? `Valider le mois parrain du code ${item.code || ''} ? Le crédit est versé tout de suite sur le solde Stripe du parrain.`
        : `Refuser le mois parrain du code ${item.code || ''} ? Aucun crédit ne sera versé pour ce filleul.`;
    if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(question)) return;
    setBusyId(item.id);
    setNotice(null);
    try {
      const result = await launchOfferAdminApi.decide(item.id, decision);
      setNotice(decisionMessage(decision, result));
      await Promise.all([loadReferrersAndReview(), loadSummary(filter)]);
    } catch (err) {
      setNotice({ text: adminErrorMessage(err), tone: 'error' });
      await loadReferrersAndReview();
    } finally {
      setBusyId(null);
    }
  };

  const rows = useMemo(() => codeRows(summary?.codes), [summary]);
  const rowTotal = useMemo(() => sumTally(rows), [rows]);
  const pools = useMemo(() => poolRows(summary?.pools), [summary]);
  const channels = useMemo(() => channelRows(summary?.channels), [summary]);
  const countries = useMemo(() => countryRows(summary?.countries), [summary]);
  const sortedReferrers = useMemo(() => sortReferrers(referrers), [referrers]);
  const h = useMemo(() => headline(summary, referrers), [summary, referrers]);
  const offerOpen = summary?.offer?.open === true;
  const endsAt = summary?.offer?.endsAt || '2026-12-31T22:59:00.000Z';
  const referralCodeCount = rows.find((r) => r.key === 'referral')?.count ?? 0;

  return (
    <div className="admin-lo space-y-8 admin-stagger pb-16" data-testid="launch-offer-admin">
      <AdminPageHeader
        icon={Gift}
        badge="Opération de lancement"
        title={LAUNCH_ADMIN_TITLE}
        subtitle={`HARX Nomad : ${h.cap == null ? '' : `${formatCount(h.cap || 100)} places, `}1 mois offert sans carte bancaire. Codes ouverts jusqu’au ${formatDateTimeFr(endsAt)} (heure de Paris).`}
      />

      {loading ? (
        <p className="admin-lo-desc animate-pulse">Chargement…</p>
      ) : (
        <>
          {errors.summary && <div className="admin-alert admin-alert--error">{errors.summary}</div>}

          {summary && (
            <>
              <div className="admin-lo-hero" data-testid="launch-hero">
                <div className="min-w-0">
                  <p className="admin-lo-hero-title">
                    {h.cap == null ? `${formatCount(h.used)} places utilisées` : `${formatCount(h.used)} places utilisées sur ${formatCount(h.cap)}`}
                  </p>
                  <p className="admin-lo-hero-meta">
                    Au {formatDateFr(new Date().toISOString())} ·{' '}
                    {offerOpen ? `codes ouverts jusqu’au ${formatDateFr(endsAt)}` : `codes fermés depuis le ${formatDateFr(endsAt)}`}
                    {h.ended > 0 &&
                      ` · ${plural(h.paying, 'passé payant', 'passés payants')} sur ${plural(h.ended, 'mois offert terminé', 'mois offerts terminés')} (${h.conversion} %)`}
                  </p>
                </div>
                <button type="button" className="admin-lo-hero-btn" onClick={() => downloadCsv(codesCsv(rows))} disabled={!rows.length}>
                  Exporter en CSV
                </button>
              </div>

              <div className="admin-lo-cards">
                <div className="admin-lo-card">
                  <p className="admin-lo-card-label">Places utilisées</p>
                  <p className="admin-lo-card-value">
                    {formatCount(h.used)} {h.cap == null ? null : <span className="admin-lo-card-cap">/ {formatCount(h.cap)}</span>}
                  </p>
                  <p className="admin-lo-card-sub">{h.notTaken == null ? 'Sans plafond' : plural(h.notTaken, 'place non prise', 'places non prises')}</p>
                </div>
                <div className="admin-lo-card">
                  <p className="admin-lo-card-label">En mois offert</p>
                  <p className="admin-lo-card-value">{formatCount(h.inTrial)}</p>
                  <p className="admin-lo-card-sub">Carte ajoutée : {formatCount(h.cardAdded)}</p>
                </div>
                <div className="admin-lo-card">
                  <p className="admin-lo-card-label">Payants</p>
                  <p className="admin-lo-card-value admin-lo-card-value--green">{formatCount(h.paying)}</p>
                  <p className="admin-lo-card-sub">premier vrai paiement reçu</p>
                </div>
                <div className="admin-lo-card">
                  <p className="admin-lo-card-label">Arrêtés sans carte</p>
                  <p className="admin-lo-card-value">{formatCount(h.stopped)}</p>
                  <p className="admin-lo-card-sub">numéros libérés</p>
                </div>
                <div className="admin-lo-card">
                  <p className="admin-lo-card-label">Mois gagnés</p>
                  <p className="admin-lo-card-value">{formatCount(h.monthsEarned)}</p>
                  <p className="admin-lo-card-sub">
                    {plural(h.activeReferrers, 'parrain actif', 'parrains actifs')}
                    {h.suspended > 0 && ` · ${plural(h.suspended, 'mois suspendu', 'mois suspendus')}`}
                  </p>
                </div>
              </div>

              <section className="space-y-3">
                <SectionHead
                  title="Par code"
                  desc="Places : mois offerts activés, sur le plafond du code. Les codes NOMAD + prénom sont regroupés ; le détail est dans « Parrains »."
                  aside={
                    <div className="admin-lo-filters" role="group" aria-label="Filtre des codes">
                      {FILTER_OPTIONS.map((o) => (
                        <button
                          key={o.value}
                          type="button"
                          aria-pressed={filter === o.value}
                          className={`admin-filter-pill ${filter === o.value ? 'admin-filter-pill--active' : 'admin-filter-pill--idle'}`}
                          onClick={() => changeFilter(o.value)}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                  }
                />
                <div className="admin-lo-table-wrap" data-testid="codes-table">
                  <table className="admin-lo-table">
                    <thead>
                      <tr>
                        {CODE_COLUMNS.map((c, i) => (
                          <th key={c} className={i >= 4 ? 'admin-lo-num' : undefined}>{c}</th>
                        ))}
                        <th>Statut</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.length === 0 ? (
                        <tr>
                          <td colSpan={CODE_COLUMNS.length + 1} className="admin-lo-empty">Aucun code pour ce filtre.</td>
                        </tr>
                      ) : (
                        rows.map((r) => {
                          const state = codeState(r);
                          return (
                            <tr key={r.key}>
                              <td className="admin-lo-code">
                                {r.code}
                                {r.count > 1 && <span className="admin-lo-code-count"> ×{r.count}</span>}
                              </td>
                              <td className="admin-lo-wrap">{r.channel}</td>
                              <td className="admin-lo-wrap">{r.country}</td>
                              <td>
                                <span className="admin-lo-places">
                                  <Bar used={r.used} cap={r.cap} />
                                  <span className="admin-lo-strong">{formatRatio(r.used, r.cap)}</span>
                                </span>
                              </td>
                              <TallyCells t={r} />
                              <td>
                                <Pill label={state.label} tone={state.tone} />
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    {rows.length > 0 && (
                      <tfoot>
                        <tr>
                          <td>Total</td>
                          <td>{plural(channels.filter((c) => c.signedUp > 0).length, 'canal', 'canaux')}</td>
                          <td>{plural(countries.filter((c) => c.signedUp > 0).length, 'pays', 'pays')}</td>
                          <td>
                            {filter === 'all' ? (
                              <span className="admin-lo-places">
                                <Bar used={h.used} cap={h.cap} />
                                <span>{formatRatio(h.used, h.cap)}</span>
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <TallyCells t={rowTotal} />
                          <td />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </section>

              <section className="space-y-3">
                <SectionHead
                  title="Places restantes"
                  desc="Réserves prises à l’activation du mois offert. Les codes NOMAD + prénom puisent dans la réserve du pays du numéro (Parrainage FR pour la France)."
                />
                <div className="admin-lo-pools" data-testid="pools">
                  {pools.map((p) => (
                    <div key={p.key} className="admin-lo-pool">
                      <p className="admin-lo-strong">{p.label}</p>
                      <span className="admin-lo-places">
                        <Bar used={p.used} cap={p.cap} />
                        <span className="admin-lo-strong">{formatRatio(p.used, p.cap)}</span>
                      </span>
                      <Pill label={remainingLabel(p.remaining)} tone={p.remaining == null || p.remaining > 0 ? 'success' : 'warning'} />
                    </div>
                  ))}
                </div>
              </section>

              <section className="space-y-3">
                <SectionHead title="Par canal" />
                <TallyTable first="Canal" rows={channels} testId="channels-table" />
              </section>

              <section className="space-y-3">
                <SectionHead title="Par pays" />
                <TallyTable first="Pays" rows={countries} testId="countries-table" />
              </section>
            </>
          )}

          <section className="space-y-3">
            <SectionHead
              title="Parrains"
              desc="Aucune limite de filleuls par code. Le parrain gagne 1 mois quand son filleul paie son premier mois, 3 mois au maximum."
              aside={
                referrers.length > 0 ? (
                  <p className="admin-lo-desc">
                    {plural(h.activeReferrers, 'parrain actif', 'parrains actifs')} sur {formatCount(referralCodeCount || referrers.length)} · tri par filleuls
                  </p>
                ) : undefined
              }
            />
            {errors.referrers && <div className="admin-alert admin-alert--error">{errors.referrers}</div>}
            <div className="admin-lo-table-wrap" data-testid="referrers-table">
              <table className="admin-lo-table">
                <thead>
                  <tr>
                    {REFERRER_COLUMNS.map((c, i) => (
                      <th key={c} className={i >= 2 ? 'admin-lo-num' : undefined}>{c}</th>
                    ))}
                    <th>Mois appliqués</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedReferrers.length === 0 ? (
                    <tr>
                      <td colSpan={REFERRER_COLUMNS.length + 1} className="admin-lo-empty">Aucun parrain pour l’instant.</td>
                    </tr>
                  ) : (
                    sortedReferrers.map((r) => {
                      const granted = grantedCredits(r);
                      const pills = referrerPills(r);
                      return (
                        <tr key={r.code}>
                          <td className="admin-lo-strong">{r.firstName || '—'}</td>
                          <td className="admin-lo-code">{r.code}</td>
                          <td className="admin-lo-num admin-lo-strong">{formatCount(r.referrals)}</td>
                          <td className="admin-lo-num">{formatCount(r.paying)}</td>
                          <td className="admin-lo-num admin-lo-strong">{formatRatio(r.monthsEarned, r.maxMonths)}</td>
                          <td>
                            <span className="admin-lo-applied">
                              {pills.map((p) => (
                                <Pill key={p.label} label={p.label} tone={p.tone} />
                              ))}
                              <span className="admin-lo-muted">{granted.length ? granted.join(', ') : pills.length ? '' : '—'}</span>
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <SectionHead
              title="À vérifier"
              desc="Signaux relevés automatiquement ; aucun mois parrain n’est accordé tant qu’un signal est ouvert."
            />
            {notice && (
              <div
                className={`admin-alert ${notice.tone === 'error' ? 'admin-alert--error' : notice.tone === 'warning' ? 'admin-alert--warning' : 'admin-alert--success'}`}
                role="status"
              >
                {notice.text}
              </div>
            )}
            {errors.review && <div className="admin-alert admin-alert--error">{errors.review}</div>}
            {!errors.review && (
              <ul className="admin-lo-review" data-testid="review-list">
                {items.length === 0 ? (
                  <li className="admin-lo-review-item admin-lo-empty">Aucun élément à vérifier.</li>
                ) : (
                  items.map((it) => <ReviewRow key={`${it.kind}-${it.id}`} item={it} busy={busyId !== null} onDecide={decide} />)
                )}
              </ul>
            )}
          </section>

          <AdminLaunchTestRedemptions onChanged={() => Promise.all([loadSummary(filter), loadReferrersAndReview()]).then(() => undefined)} />
        </>
      )}
    </div>
  );
}
