import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TrainingDayBadge } from '@/components/suite/training-day-badge';
import { SuiteBridgePanel } from '@/components/settings/suite-bridge-panel';
import { WeighInDrawer } from '@/components/weight/weigh-in-drawer';
import { db } from '@/lib/db/opencalory-db';

describe('openSuite UI components', () => {
  beforeEach(async () => {
    await db.weightLogs.clear();
    await db.trainingDays.clear();
    vi.restoreAllMocks();
  });

  it('renders TrainingDayBadge with session name, working sets, and optional Training targets pill', () => {
    render(
      <TrainingDayBadge
        isToday
        targetsActive
        trainingDay={{
          id: '2026-12-14',
          date: '2026-12-14',
          sessionCount: 1,
          durationSec: 3000,
          workingSets: 18,
          volumeKg: 9800,
          primaryMuscles: ['chest'],
          sessionNames: ['Upper Power'],
          updatedAt: 1000,
        }}
      />
    );

    const badge = screen.getByTestId('training-day-badge');
    expect(badge.textContent).toContain('Trained today');
    expect(badge.textContent).toContain('Upper Power');
    expect(badge.textContent).toContain('18 working sets');
    expect(badge.textContent).toContain('Training targets');
  });

  it('renders SuiteBridgePanel with Tier 1 status when /api/suite/status returns shared-db', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ configured: true, mode: 'shared-db', trainingDaysCount: 3 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    render(<SuiteBridgePanel />);

    await waitFor(() => {
      expect(screen.getByText('Tier 1 · Shared Turso DB')).toBeInTheDocument();
    });
    expect(screen.getByText('Shared openLyft Database')).toBeInTheDocument();
  });

  it('prefills WeighInDrawer from openLyft deep-link without auto-saving to IndexedDB', async () => {
    render(
      <WeighInDrawer
        open
        prefill={{ weightKg: 78.8, date: '2026-12-14', source: 'openlyft' }}
        onClose={() => {}}
      />
    );

    expect(screen.getByTestId('suite-weight-prefill-notice')).toBeInTheDocument();
    expect(screen.getByLabelText('Weight')).toHaveValue(78.8);
    expect(screen.getByLabelText('Date')).toHaveValue('2026-12-14');
    expect(await db.weightLogs.count()).toBe(0);
  });
});
