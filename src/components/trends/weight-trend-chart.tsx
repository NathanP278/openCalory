'use client';

import { useMemo } from 'react';
import { Plus } from 'lucide-react';
import type { DailyWeightPoint } from '@/lib/nutrition/adaptive-tdee';
import {
  VB_H,
  VB_W,
  formatWeight,
  isFiniteNum,
  linePoints,
  niceRange,
  scale,
  toUnit,
  useScrub,
} from './chart-utils';

export interface WeightTrendChartProps {
  points: DailyWeightPoint[];
  unit: 'kg' | 'lb';
  onLogFirst?: () => void;
  className?: string;
}

function dayNumber(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000 : NaN;
}

export function WeightTrendChart({ points, unit, onLogFirst, className = '' }: WeightTrendChartProps) {
  const clean = useMemo(
    () =>
      (points ?? []).filter(
        (p) => p && isFiniteNum(p.scaleKg) && isFiniteNum(p.trendKg) && isFiniteNum(dayNumber(p.date)),
      ),
    [points],
  );

  const geo = useMemo(() => {
    const ys = clean.flatMap((p) => [toUnit(p.scaleKg, unit), toUnit(p.trendKg, unit)]);
    const [y0, y1] = niceRange(ys);
    const d0 = clean.length ? dayNumber(clean[0].date) : 0;
    const d1 = clean.length ? dayNumber(clean[clean.length - 1].date) : 0;
    const innerL = 6;
    const innerR = VB_W - 6;
    const xs = clean.map((p) =>
      clean.length === 1 ? (innerL + innerR) / 2 : scale(dayNumber(p.date), d0, d1, innerL, innerR),
    );
    const yScale = (kg: number) => scale(toUnit(kg, unit), y0, y1, VB_H - 10, 10);
    return { y0, y1, xs, yScale, innerL, innerR };
  }, [clean, unit]);

  const scrub = useScrub(geo.xs);

  if (clean.length === 0) {
    return (
      <div
        className={`flex-1 min-h-[180px] rounded-lg bg-surface-sub border border-dashed border-border p-5 flex flex-col items-center justify-center text-center gap-3 ${className}`}
      >
        <p className="text-sm text-muted-foreground max-w-xs">
          No weigh-ins in this range yet. Add one and your trend will appear here.
        </p>
        {onLogFirst && (
          <button
            type="button"
            onClick={onLogFirst}
            className="touch-target inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg liquid-pill-primary text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Weigh-In</span>
          </button>
        )}
      </div>
    );
  }

  const latest = clean[clean.length - 1];
  const summary = `Weight trend, ${clean.length} weigh-in${clean.length === 1 ? '' : 's'}. Latest trend ${formatWeight(latest.trendKg, unit)}, scale ${formatWeight(latest.scaleKg, unit)} on ${latest.date}.`;
  const trendPts: Array<[number, number]> = clean.map((p, i) => [geo.xs[i], geo.yScale(p.trendKg)]);
  const a = scrub.active !== null ? clean[scrub.active] : null;
  const ticks = [geo.y0, (geo.y0 + geo.y1) / 2, geo.y1];

  return (
    <div className={`relative flex-1 flex flex-col justify-between tabular-nums ${className}`}>
      <div className="flex items-stretch gap-2.5">
        <div
          aria-hidden="true"
          className="flex flex-col justify-between py-1 text-[11px] leading-none text-muted-foreground tabular-nums text-right shrink-0 select-none min-w-[2.4rem]"
        >
          <span>{geo.y1.toFixed(1)}</span>
          <span>{((geo.y0 + geo.y1) / 2).toFixed(1)}</span>
          <span>{geo.y0.toFixed(1)}</span>
        </div>

        <div className="flex-1 min-w-0">
          <svg
            viewBox={`0 0 ${VB_W} ${VB_H}`}
            style={{ width: '100%', height: 'auto', touchAction: 'pan-y' }}
            role="img"
            aria-label={summary}
            onPointerMove={scrub.onPointerMove}
            onPointerDown={scrub.onPointerMove}
            onPointerLeave={scrub.onPointerLeave}
          >
            {ticks.map((t, i) => {
              const y = scale(t, geo.y0, geo.y1, VB_H - 10, 10);
              return (
                <line
                  key={i}
                  x1={geo.innerL}
                  x2={geo.innerR}
                  y1={y}
                  y2={y}
                  stroke="var(--border-hairline)"
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
            {clean.map((p, i) => (
              <circle
                key={p.entryId + i}
                cx={geo.xs[i]}
                cy={geo.yScale(p.scaleKg)}
                r={2.2}
                fill="var(--neutral-over)"
                opacity={0.7}
                data-series="scale"
              />
            ))}
            {clean.length > 1 ? (
              <polyline
                points={linePoints(trendPts)}
                fill="none"
                stroke="var(--macro-calories)"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                data-series="trend"
              />
            ) : (
              <circle cx={geo.xs[0]} cy={trendPts[0][1]} r={3.5} fill="var(--macro-calories)" data-series="trend" />
            )}
            {a && scrub.active !== null && (
              <g pointerEvents="none">
                <line
                  x1={geo.xs[scrub.active]}
                  x2={geo.xs[scrub.active]}
                  y1={10}
                  y2={VB_H - 10}
                  stroke="var(--border-focus)"
                  strokeWidth={1}
                />
                <circle cx={geo.xs[scrub.active]} cy={trendPts[scrub.active][1]} r={3.5} fill="var(--macro-calories)" />
              </g>
            )}
          </svg>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3 rounded-full" style={{ background: 'var(--macro-calories)' }} /> EMA trend
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: 'var(--neutral-over)', opacity: 0.7 }} /> Scale
          </span>
        </div>
        {a && (
          <div data-testid="scrub-readout" className="text-xs tabular-nums text-foreground" aria-live="polite">
            {a.date} · scale {formatWeight(a.scaleKg, unit)} · trend {formatWeight(a.trendKg, unit)}
          </div>
        )}
      </div>
      <div
        data-testid="chart-data-summary"
        tabIndex={0}
        onKeyDown={scrub.onKeyDown}
        onBlur={scrub.onBlur}
        className="sr-only focus:not-sr-only focus:mt-1 focus:text-xs focus:text-muted-foreground"
      >
        {summary} Use left and right arrow keys to read each weigh-in.
      </div>
    </div>
  );
}
