'use client';

import { useMemo } from 'react';
import type { AdaptiveTdeeResult } from '@/lib/nutrition/adaptive-tdee';
import {
  VB_H,
  VB_W,
  formatInt,
  isFiniteNum,
  linePoints,
  niceRange,
  scale,
  useScrub,
} from './chart-utils';

export interface TdeeChartProps {
  result: AdaptiveTdeeResult;
  className?: string;
}

function ProgressRow({ label, value, max }: { label: string; value: number; max: number }) {
  const v = isFiniteNum(value) ? Math.max(0, Math.min(max, value)) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{label}</span>
        <span className="tabular-nums text-foreground">
          {v} / {max}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={v}
        className="h-1.5 w-full overflow-hidden rounded-full"
        style={{ background: 'var(--surface-sub)' }}
      >
        <div
          className="h-full rounded-full"
          style={{ width: `${(v / max) * 100}%`, background: 'var(--macro-calories)' }}
        />
      </div>
    </div>
  );
}

export function TdeeChart({ result, className = '' }: TdeeChartProps) {
  const series = useMemo(
    () => (result?.tdeeSeries ?? []).filter((p) => p && isFiniteNum(p.observedTdee)),
    [result],
  );
  const mifflin = isFiniteNum(result?.mifflinEstimate) ? result.mifflinEstimate : null;

  const geo = useMemo(() => {
    const ys = [...series.map((p) => p.observedTdee), ...(mifflin !== null ? [mifflin] : [])];
    const [y0, y1] = niceRange(ys);
    const innerL = 6;
    const innerR = VB_W - 6;
    const xs = series.map((_, i) =>
      series.length === 1 ? (innerL + innerR) / 2 : scale(i, 0, series.length - 1, innerL, innerR),
    );
    const yAt = (v: number) => scale(v, y0, y1, VB_H - 10, 10);
    return { y0, y1, xs, yAt, innerL, innerR };
  }, [series, mifflin]);

  const scrub = useScrub(geo.xs);

  if (!result || result.status === 'calibrating') {
    return (
      <div className={`flex-1 flex flex-col justify-center space-y-3 rounded-lg bg-surface-sub border border-border p-4 ${className}`}>
        <div>
          <h3 className="text-sm font-semibold text-foreground">Calibrating your TDEE</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            A few more days of food logs and weigh-ins will unlock your observed TDEE. No rush.
          </p>
        </div>
        <ProgressRow
          label="Logged food days"
          value={result?.loggedFoodDays ?? 0}
          max={result?.requiredFoodDays ?? 10}
        />
        <ProgressRow
          label="Weigh-in days"
          value={result?.weighInDays ?? 0}
          max={result?.requiredWeighInDays ?? 4}
        />
        <ProgressRow
          label="Days spanned"
          value={result?.spanDays ?? 0}
          max={result?.requiredSpanDays ?? 10}
        />
      </div>
    );
  }

  if (series.length === 0) {
    return (
      <div className={`flex-1 min-h-[180px] rounded-lg bg-surface-sub border border-dashed border-border p-5 flex items-center justify-center text-center ${className}`}>
        <p className="text-sm text-muted-foreground">
          Not enough history to chart your TDEE yet.
        </p>
      </div>
    );
  }

  const last = series[series.length - 1];
  const summary = `Observed TDEE trend, ${series.length} point${series.length === 1 ? '' : 's'}. Latest ${formatInt(last.observedTdee)} kcal${mifflin !== null ? `; formula estimate ${formatInt(mifflin)} kcal` : ''}.`;
  const pts: Array<[number, number]> = series.map((p, i) => [geo.xs[i], geo.yAt(p.observedTdee)]);
  const a = scrub.active !== null ? series[scrub.active] : null;
  const ticks = [geo.y0, (geo.y0 + geo.y1) / 2, geo.y1];

  return (
    <div className={`relative flex-1 flex flex-col justify-between tabular-nums ${className}`}>
      <div className="flex items-stretch gap-2.5">
        <div
          aria-hidden="true"
          className="flex flex-col justify-between py-1 text-[11px] leading-none text-muted-foreground tabular-nums text-right shrink-0 select-none min-w-[2.4rem]"
        >
          <span>{formatInt(geo.y1)}</span>
          <span>{formatInt((geo.y0 + geo.y1) / 2)}</span>
          <span>{formatInt(geo.y0)}</span>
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
              const y = geo.yAt(t);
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
            {mifflin !== null && (
              <line
                x1={geo.innerL}
                x2={geo.innerR}
                y1={geo.yAt(mifflin)}
                y2={geo.yAt(mifflin)}
                stroke="var(--neutral-over)"
                strokeWidth={1.5}
                strokeDasharray="4 3"
                data-series="mifflin"
              />
            )}
            {series.length > 1 ? (
              <polyline
                points={linePoints(pts)}
                fill="none"
                stroke="var(--macro-calories)"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                data-series="observed"
              />
            ) : (
              <circle cx={pts[0][0]} cy={pts[0][1]} r={3.5} fill="var(--macro-calories)" data-series="observed" />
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
                <circle cx={pts[scrub.active][0]} cy={pts[scrub.active][1]} r={3.5} fill="var(--macro-calories)" />
              </g>
            )}
          </svg>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3 rounded-full" style={{ background: 'var(--macro-calories)' }} /> Observed
          </span>
          {mifflin !== null && (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block w-3 border-t border-dashed"
                style={{ borderColor: 'var(--neutral-over)' }}
              />{' '}
              Formula estimate
            </span>
          )}
        </div>
        {a && (
          <div data-testid="scrub-readout" className="text-xs tabular-nums text-foreground" aria-live="polite">
            {a.date} · observed {formatInt(a.observedTdee)} kcal · avg intake {formatInt(a.avgCalories)} kcal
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
        {summary} Use left and right arrow keys to read each point.
      </div>
    </div>
  );
}
