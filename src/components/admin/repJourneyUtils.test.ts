import { describe, expect, it } from 'vitest';
import { buildRepJourney } from './repJourneyUtils';

describe('buildRepJourney', () => {
  it('nouveau REP : seul le compte est créé, l’étape à faire est l’e-mail', () => {
    const r = buildRepJourney({ createdAt: '2026-12-14T06:31:11Z', isVerified: false, phone: null, progress: null });
    expect(r.finished).toBe(false);
    expect(r.current?.id).toBe('email_verified');
    expect(r.steps).toHaveLength(8);
    expect(r.steps.filter((s) => s.state === 'done').map((s) => s.id)).toEqual(['account_created']);
  });

  it('REP en phase 3 : inscription faite, phases 1-2 faites', () => {
    const r = buildRepJourney({
      createdAt: '2026-12-02T09:10:00Z', isVerified: true, phone: '+212600000000',
      progress: { phases: { phase1: { status: 'completed' }, phase2: { status: 'completed', completedAt: '2026-12-04T18:02:00Z' }, phase3: { status: 'in_progress' } } },
    });
    expect(r.current?.id).toBe('phase3');
    expect(r.steps.filter((s) => s.state === 'done')).toHaveLength(5);
    expect(r.steps.filter((s) => s.state === 'todo').map((s) => s.id)).toEqual(['phase4', 'phase5']);
  });

  it('parcours complet : terminé, aucune étape en cours', () => {
    const phases = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`phase${n}`, { status: 'completed' }]));
    const r = buildRepJourney({ createdAt: '2026-11-01T00:00:00Z', isVerified: true, phone: '+33600000000', progress: { phases } });
    expect(r.finished).toBe(true);
    expect(r.current).toBeNull();
  });
});
