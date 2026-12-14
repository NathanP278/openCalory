'use client';

import React from 'react';
import { Dumbbell } from 'lucide-react';
import type { TrainingDaySummary } from '@/types/nutrition';

export interface TrainingDayBadgeProps {
  trainingDay?: TrainingDaySummary | null;
  isToday?: boolean;
  targetsActive?: boolean;
}

export function TrainingDayBadge({
  trainingDay,
  isToday = false,
  targetsActive = false,
}: TrainingDayBadgeProps) {
  if (!trainingDay || trainingDay.sessionCount <= 0) return null;

  const primaryName =
    trainingDay.sessionNames.find((n) => n.trim().length > 0)?.trim() ??
    (trainingDay.sessionCount === 1 ? 'Workout' : `${trainingDay.sessionCount} sessions`);
  const setsLabel = `${trainingDay.workingSets} working ${trainingDay.workingSets === 1 ? 'set' : 'sets'}`;

  return (
    <div
      data-testid="training-day-badge"
      className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 px-2.5 py-1 rounded-md bg-surface-sub border border-border text-[11px] font-medium text-muted-foreground tabular-nums"
    >
      <span className="inline-flex items-center gap-1.5 text-foreground font-semibold">
        <Dumbbell className="w-3 h-3 text-[var(--macro-calories)] shrink-0" aria-hidden="true" />
        <span>{isToday ? 'Trained today' : 'Trained'}</span>
      </span>
      <span className="truncate max-w-[200px]">{primaryName}</span>
      <span>{setsLabel}</span>
      {targetsActive && (
        <span className="px-1.5 py-0.5 rounded bg-[var(--macro-carbs)]/15 text-[var(--macro-carbs)] text-[10px] font-semibold">
          Training targets
        </span>
      )}
    </div>
  );
}
