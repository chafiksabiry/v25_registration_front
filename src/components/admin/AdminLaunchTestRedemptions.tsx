import React, { useCallback, useEffect, useState } from 'react';
import {
  CANCEL_TEST_LABEL,
  TEST_COLUMNS,
  TEST_SECTION_DESC,
  TEST_SECTION_TITLE,
  cancelTestErrorMessage,
  cancelTestMessage,
  cancelTestQuestion,
  companyLabel,
  countryLabel,
  formatDateTimeFr,
  launchOfferAdminApi,
  loadTestRedemptions,
  redemptionStatusLabel,
  type TestRedemption,
} from '../../lib/launchOfferAdmin';

/** Tableau des activations de test (affichage seul, sans état). */
export function TestRedemptionsTable({
  rows,
  busyId,
  onCancel,
}: {
  rows: TestRedemption[];
  busyId: string | null;
  onCancel: (row: TestRedemption) => void;
}) {
  return (
    <div className="admin-lo-table-wrap" data-testid="test-redemptions-table">
      <table className="admin-lo-table">
        <thead>
          <tr>
            {TEST_COLUMNS.map((c) => (
              <th key={c}>{c}</th>
            ))}
            <th>
              <span className="sr-only">Action</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={TEST_COLUMNS.length + 1} className="admin-lo-empty">Aucun mois offert activé.</td>
            </tr>
          ) : (
            rows.map((r) => {
              const st = redemptionStatusLabel(r.status);
              return (
                <tr key={r.id} data-testid="test-redemption-row">
                  <td className="admin-lo-strong admin-lo-wrap">
                    {companyLabel(r)}
                    {r.firstName ? <span className="admin-lo-muted"> · {r.firstName}</span> : null}
                  </td>
                  <td className="admin-lo-code">{r.code}</td>
                  <td className="admin-lo-wrap">{countryLabel(r.country)}</td>
                  <td>{formatDateTimeFr(r.activatedAt)}</td>
                  <td>
                    <span className={`admin-lo-pill admin-lo-pill--${st.tone}`}>{st.label}</span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="admin-lo-btn admin-lo-btn--reject"
                      disabled={busyId !== null}
                      aria-busy={busyId === r.id}
                      onClick={() => onCancel(r)}
                      data-testid="cancel-test"
                    >
                      {busyId === r.id ? 'Annulation…' : CANCEL_TEST_LABEL}
                    </button>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Section « Mois offerts (test) » de /admin/launch-offer : recette seulement. Elle n'apparaît que si GET /admin/redemptions répond
 * (serveur avec LAUNCH_OFFER_TEST_RESET=1) ; sinon (404, refus, serveur injoignable) elle reste masquée.
 */
export default function AdminLaunchTestRedemptions({ onChanged }: { onChanged?: () => void | Promise<void> }) {
  const [state, setState] = useState<{ available: boolean; rows: TestRedemption[] } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);

  const reload = useCallback(async () => {
    setState(await loadTestRedemptions());
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const cancel = async (row: TestRedemption) => {
    if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(cancelTestQuestion(row))) return;
    setBusyId(row.id);
    setNotice(null);
    try {
      const result = await launchOfferAdminApi.cancelTest(row.id);
      setNotice({ text: cancelTestMessage(row, result), tone: 'success' });
      await Promise.all([reload(), onChanged?.()]);
    } catch (err) {
      setNotice({ text: cancelTestErrorMessage(err), tone: 'error' });
      await reload();
    } finally {
      setBusyId(null);
    }
  };

  if (!state?.available) return null;
  return (
    <section className="space-y-3" data-testid="test-redemptions">
      <div className="admin-lo-section-head">
        <div className="min-w-0">
          <h2 className="admin-lo-h2">{TEST_SECTION_TITLE}</h2>
          <p className="admin-lo-desc">{TEST_SECTION_DESC}</p>
        </div>
      </div>
      {notice && (
        <div className={`admin-alert ${notice.tone === 'error' ? 'admin-alert--error' : 'admin-alert--success'}`} role="status">
          {notice.text}
        </div>
      )}
      <TestRedemptionsTable rows={state.rows} busyId={busyId} onCancel={(r) => void cancel(r)} />
    </section>
  );
}
