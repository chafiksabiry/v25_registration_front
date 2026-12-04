import React, { useState } from 'react';
import {
  capLabel,
  defaultCapNote,
  fillPercent,
  formatCount,
  formatRatio,
  launchOfferAdminApi,
  parseCapInput,
  poolCapErrorMessage,
  poolCapQuestion,
  poolCapSavedMessage,
  remainingLabel,
  type PoolRow,
} from '../../lib/launchOfferAdmin';

/**
 * « Places restantes » de /admin/launch-offer : une carte par réserve, avec le plafond en vigueur et « Modifier » (décision du
 * fondateur du 03/12/2026 : plafonds « Réglables dans l'admin »). Saisie d'un entier ≥ places utilisées, ou « Sans plafond »,
 * puis confirmation ; le refus du serveur (409 sous les places utilisées) est affiché dans la carte.
 */
export type PoolCardMode = 'view' | 'edit' | 'confirm';

export type PoolCardViewProps = {
  row: PoolRow;
  mode: PoolCardMode;
  draft: string;
  unlimited: boolean;
  error: string | null;
  busy: boolean;
  pendingCap?: number | null;
  onEdit: () => void;
  onDraft: (v: string) => void;
  onUnlimited: (v: boolean) => void;
  onSubmit: () => void;
  onConfirm: () => void;
  onBack: () => void;
  onCancel: () => void;
};

/** Carte d'une réserve (affichage seul, sans état : testée telle quelle). */
export function PoolCardView(p: PoolCardViewProps) {
  const { row } = p;
  const pct = fillPercent(row.used, row.cap);
  const note = defaultCapNote(row);
  const inputId = `pool-cap-${row.key}`;
  return (
    <div className="admin-lo-pool" data-testid={`pool-${row.key}`}>
      <p className="admin-lo-strong">{row.label}</p>
      <span className="admin-lo-places">
        <span className="admin-lo-bar" aria-hidden="true">
          <span className={`admin-lo-bar-fill ${pct >= 100 ? 'admin-lo-bar-fill--full' : ''}`} style={{ width: `${pct}%` }} />
        </span>
        <span className="admin-lo-strong">{formatRatio(row.used, row.cap)}</span>
      </span>
      <span className={`admin-lo-pill admin-lo-pill--${row.remaining == null || row.remaining > 0 ? 'success' : 'warning'}`}>
        {remainingLabel(row.remaining)}
      </span>

      {p.mode === 'view' && (
        <div className="admin-lo-cap-row">
          <span className="admin-lo-cap">
            {capLabel(row.cap)}
            {note && <span className="admin-lo-muted"> ({note})</span>}
          </span>
          <button type="button" className="admin-lo-btn admin-lo-btn--ghost" onClick={p.onEdit} data-testid="pool-edit">
            Modifier
          </button>
        </div>
      )}

      {p.mode === 'edit' && (
        <form
          className="admin-lo-cap-form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            p.onSubmit();
          }}
        >
          <label htmlFor={inputId} className="admin-lo-cap-label">
            Nouveau plafond
          </label>
          <input
            id={inputId}
            type="number"
            inputMode="numeric"
            min={row.used}
            step={1}
            className="admin-lo-cap-input"
            value={p.unlimited ? '' : p.draft}
            disabled={p.unlimited || p.busy}
            onChange={(e) => p.onDraft(e.target.value)}
            aria-invalid={Boolean(p.error)}
            aria-describedby={`${inputId}-help`}
          />
          <label className="admin-lo-cap-check">
            <input type="checkbox" checked={p.unlimited} disabled={p.busy} onChange={(e) => p.onUnlimited(e.target.checked)} />
            Sans plafond
          </label>
          <p id={`${inputId}-help`} className="admin-lo-cap-help">
            Au moins {formatCount(row.used)} ({row.used === 1 ? 'place déjà utilisée' : 'places déjà utilisées'}).
          </p>
          {p.error && (
            <p className="admin-alert admin-alert--error" role="alert">
              {p.error}
            </p>
          )}
          <div className="admin-lo-cap-actions">
            <button type="submit" className="admin-lo-btn admin-lo-btn--grant" disabled={p.busy}>
              Enregistrer
            </button>
            <button type="button" className="admin-lo-btn admin-lo-btn--ghost" disabled={p.busy} onClick={p.onCancel}>
              Annuler
            </button>
          </div>
        </form>
      )}

      {p.mode === 'confirm' && (
        <div className="admin-lo-cap-form" role="group" aria-label={`Confirmer le plafond ${row.label}`}>
          <p className="admin-lo-cap-question">{poolCapQuestion(row.label, row.cap, p.pendingCap ?? null)}</p>
          {p.error && (
            <p className="admin-alert admin-alert--error" role="alert">
              {p.error}
            </p>
          )}
          <div className="admin-lo-cap-actions">
            <button type="button" className="admin-lo-btn admin-lo-btn--grant" disabled={p.busy} aria-busy={p.busy} onClick={p.onConfirm}>
              {p.busy ? 'Enregistrement…' : 'Confirmer'}
            </button>
            <button type="button" className="admin-lo-btn admin-lo-btn--ghost" disabled={p.busy} onClick={p.onBack}>
              Retour
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function PoolCard({ row, onSaved }: { row: PoolRow; onSaved: (row: PoolRow, cap: number | null) => Promise<void> }) {
  const [mode, setMode] = useState<PoolCardMode>('view');
  const [draft, setDraft] = useState('');
  const [unlimited, setUnlimited] = useState(false);
  const [pendingCap, setPendingCap] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setMode('view');
    setError(null);
  };
  return (
    <PoolCardView
      row={row}
      mode={mode}
      draft={draft}
      unlimited={unlimited}
      error={error}
      busy={busy}
      pendingCap={pendingCap}
      onEdit={() => {
        setDraft(row.cap == null ? '' : String(row.cap));
        setUnlimited(row.cap == null);
        setError(null);
        setMode('edit');
      }}
      onDraft={setDraft}
      onUnlimited={setUnlimited}
      onSubmit={() => {
        const parsed = parseCapInput(draft, unlimited, row.used);
        if (!parsed.ok) {
          setError(parsed.error);
          return;
        }
        setPendingCap(parsed.cap);
        setError(null);
        setMode('confirm');
      }}
      onConfirm={async () => {
        setBusy(true);
        setError(null);
        try {
          await launchOfferAdminApi.setPoolCap(row.key, pendingCap);
          setMode('view');
          await onSaved(row, pendingCap);
        } catch (e) {
          setError(poolCapErrorMessage(e));
        } finally {
          setBusy(false);
        }
      }}
      onBack={() => {
        setError(null);
        setMode('edit');
      }}
      onCancel={reset}
    />
  );
}

export default function AdminLaunchPools({ pools, onChanged }: { pools: PoolRow[]; onChanged: () => Promise<void> }) {
  const [notice, setNotice] = useState<string | null>(null);
  return (
    <>
      {notice && (
        <div className="admin-alert admin-alert--success" role="status">
          {notice}
        </div>
      )}
      <div className="admin-lo-pools" data-testid="pools">
        {pools.map((p) => (
          <PoolCard
            key={p.key}
            row={p}
            onSaved={async (row, cap) => {
              setNotice(poolCapSavedMessage(row.label, cap));
              await onChanged();
            }}
          />
        ))}
      </div>
    </>
  );
}
