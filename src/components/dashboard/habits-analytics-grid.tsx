'use client';

import React from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import type { DailySummary } from '@/lib/nutrition/daily-summary';
import { computeLoggingStreak } from '@/lib/nutrition/analytics';
import type { DayNutritionPoint } from './macro-bento-grid';
import { AnimatedNumber } from '@/components/motion/motion-primitives';
import { EASE_EXPRESSIVE, isTestEnvironment } from '@/lib/motion';
import { ChevronRight } from 'lucide-react';

export interface LoggedDayDot {
  date: string;
  hasLogs: boolean;
  intensity?: 'none' | 'partial' | 'logged';
  calories?: number;
  targetCalories?: number;
}

type DotIntensity = 'none' | 'partial' | 'logged';

function resolveDotIntensity(dot: LoggedDayDot, fallbackTarget: number): DotIntensity {
  if (!dot.hasLogs || dot.intensity === 'none') return 'none';
  if (dot.intensity === 'partial' || dot.intensity === 'logged') return dot.intensity;
  const target = dot.targetCalories ?? fallbackTarget;
  return target > 0 && dot.calories !== undefined && dot.calories < target * 0.5 ? 'partial' : 'logged';
}

const DOT_STATUS: Record<DotIntensity, string> = { logged: 'logged', partial: 'partially logged', none: 'not logged' };
const DOT_TONE: Record<DotIntensity, string> = {
  logged: 'bg-[var(--macro-calories)]',
  partial: 'bg-[var(--macro-calories)]/45',
  none: 'bg-surface-elevated',
};

export interface HabitsAnalyticsGridProps {
  summary: DailySummary;
  weeklyDays: DayNutritionPoint[];
  thirtyDayDots: LoggedDayDot[];
  onSelectDate?: (isoDate: string) => void;
  className?: string;
}

export function HabitsAnalyticsGrid({
  summary, weeklyDays, thirtyDayDots, onSelectDate, className = '',
}: HabitsAnalyticsGridProps) {
  const { currentStreak, loggedCount, consistencyPct } = computeLoggingStreak(thirtyDayDots);
  const calTarget = Math.max(1, summary.calories.target);
  const calConsumed = summary.calories.consumed;
  const maxCalAxis = Math.max(calTarget * 1.15, calConsumed, 1);
  const fillWidthPct = Math.min(100, Math.round((calConsumed / maxCalAxis) * 100));
  const targetMarkerPct = Math.min(96, Math.round((calTarget / maxCalAxis) * 100));

  const maxStackKcal = Math.max(
    calTarget,
    ...weeklyDays.map((d) => Math.max(d.calories, d.protein * 4 + d.fat * 9 + d.carbs * 4)),
    1
  );

  let loggedWeeklyCount = 0, sumCal = 0, sumTarget = 0, sumP = 0, sumF = 0, sumC = 0;
  for (const d of weeklyDays) {
    if (d.calories > 0 || d.protein > 0 || d.fat > 0 || d.carbs > 0) {
      loggedWeeklyCount++;
      sumCal += d.calories;
      sumTarget += d.caloriesTarget > 0 ? d.caloriesTarget : calTarget;
      sumP += d.protein;
      sumF += d.fat;
      sumC += d.carbs;
    }
  }
  const avg7dCalories = loggedWeeklyCount > 0 ? Math.round(sumCal / loggedWeeklyCount) : 0;
  const avg7dTarget = loggedWeeklyCount > 0 ? Math.round(sumTarget / loggedWeeklyCount) : calTarget;
  const avg7dProtein = loggedWeeklyCount > 0 ? Math.round(sumP / loggedWeeklyCount) : 0;
  const avg7dFat = loggedWeeklyCount > 0 ? Math.round(sumF / loggedWeeklyCount) : 0;
  const avg7dCarbs = loggedWeeklyCount > 0 ? Math.round(sumC / loggedWeeklyCount) : 0;
  const weeklyBankDelta = loggedWeeklyCount > 0 ? Math.round(sumCal - sumTarget) : 0;

  const calGoalPct = Math.round(summary.calories.percent);
  const macroKcalTotal = summary.protein.consumed * 4 + summary.carbs.consumed * 4 + summary.fat.consumed * 9;
  const proShare = macroKcalTotal > 0 ? Math.round(((summary.protein.consumed * 4) / macroKcalTotal) * 100) : 0;
  const carbShare = macroKcalTotal > 0 ? Math.round(((summary.carbs.consumed * 4) / macroKcalTotal) * 100) : 0;
  const fatShare = macroKcalTotal > 0 ? Math.max(0, 100 - proShare - carbShare) : 0;

  return (
    <div className={`@container/habits h-full flex flex-col gap-4 ${className}`}>
      <section aria-label="Nutrition analytics" className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-base font-bold tracking-tight text-foreground">Nutrition</h2>
          <Link href="/log" className="touch-target py-1 px-1.5 -mr-1.5 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground transition-colors">
            See All
          </Link>
        </div>

        <div className="grid grid-cols-1 @[360px]/habits:grid-cols-2 gap-3 sm:gap-4">
          <Link href="/log" className="min-w-0 rounded-xl bg-card border border-border p-3.5 sm:p-4 flex flex-col justify-between gap-3 tactile-press macro-card-interactive group">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-foreground">Calories</div>
                <div className="text-xs text-muted-foreground">Today</div>
              </div>
              <span className="text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded-md bg-surface-sub border border-border text-muted-foreground shrink-0">
                {calGoalPct}%
              </span>
            </div>

            <div className="space-y-2">
              <div className="relative w-full h-3 rounded-sm bg-[var(--surface-track)] overflow-hidden">
                <motion.div
                  initial={isTestEnvironment() ? false : { scaleX: 0 }}
                  animate={{ scaleX: fillWidthPct / 100 }}
                  transition={{ duration: 0.65, ease: EASE_EXPRESSIVE }}
                  className="w-full h-full rounded-sm"
                  style={{ transformOrigin: 'left center', backgroundColor: 'var(--macro-calories)' }}
                />
                <div aria-hidden="true" className="absolute top-0 bottom-0 w-0.5 bg-foreground/75" style={{ left: `${targetMarkerPct}%` }} />
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums text-muted-foreground">
                <span>
                  {macroKcalTotal > 0 ? (
                    <>
                      <span className="text-[var(--macro-protein)] font-semibold">{proShare}%</span> P ·{' '}
                      <span className="text-[var(--macro-carbs)] font-semibold">{carbShare}%</span> C ·{' '}
                      <span className="text-[var(--macro-fat)] font-semibold">{fatShare}%</span> F
                    </>
                  ) : (
                    `Target ${calTarget.toLocaleString()} kcal`
                  )}
                </span>
                <span className="shrink-0">
                  {summary.calories.overTarget ? `+${summary.calories.delta.toLocaleString()}` : `${summary.calories.remaining.toLocaleString()} left`}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-1 pt-2 border-t border-border">
              <span className="text-sm sm:text-base font-bold tabular-nums text-foreground whitespace-nowrap">
                <AnimatedNumber value={summary.calories.consumed} /> <span className="text-xs font-normal text-muted-foreground">kcal</span>
              </span>
              <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all duration-150 shrink-0" aria-hidden="true" />
            </div>
          </Link>

          <div className="min-w-0 rounded-xl bg-card border border-border p-3.5 sm:p-4 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-foreground">Macros</div>
                <div className="text-xs text-muted-foreground">Last 7 Days</div>
              </div>
              <Link href="/trends" aria-label="Open 7-day macro history" className="touch-target p-1 -mr-1 -mt-0.5 rounded-lg text-muted-foreground hover:text-foreground transition-colors shrink-0">
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
            <div className="flex-1 min-h-[68px] grid grid-cols-7 items-end gap-1 sm:gap-1.5 pt-0.5">
              {weeklyDays.map((day, idx) => {
                const proCal = day.protein * 4, fatCal = day.fat * 9, carbCal = day.carbs * 4;
                const macroSum = proCal + fatCal + carbCal;
                const totalHeightPct = macroSum > 0 ? Math.max(14, Math.min(100, Math.round((macroSum / maxStackKcal) * 100))) : 16;
                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => onSelectDate?.(day.date)}
                    title={`${day.date}: ${Math.round(day.calories)} kcal`}
                    aria-label={`View ${day.date} (${Math.round(day.calories)} kcal)`}
                    className={`h-full flex flex-col items-center justify-end gap-1 group rounded-md px-0.5 py-0.5 transition-colors ${
                      day.isSelected ? 'bg-surface-elevated ring-1 ring-border-focus' : 'hover:bg-surface-sub'
                    }`}
                  >
                    <div className="w-full flex-1 flex items-end min-h-[42px]">
                      <motion.div
                        initial={isTestEnvironment() ? false : { scaleY: 0 }}
                        animate={{ scaleY: totalHeightPct / 100 }}
                        transition={{ duration: 0.52, delay: isTestEnvironment() ? 0 : idx * 0.045, ease: EASE_EXPRESSIVE }}
                        className={`w-full h-full rounded-[3px] overflow-hidden flex flex-col-reverse ${macroSum === 0 ? 'bg-[var(--surface-track)]' : 'group-hover:opacity-90'}`}
                        style={{ transformOrigin: 'bottom center' }}
                      >
                        {macroSum > 0 && (
                          <>
                            <div style={{ height: `${(carbCal / macroSum) * 100}%`, backgroundColor: 'var(--macro-carbs)' }} />
                            <div style={{ height: `${(fatCal / macroSum) * 100}%`, backgroundColor: 'var(--macro-fat)' }} />
                            <div style={{ height: `${(proCal / macroSum) * 100}%`, backgroundColor: 'var(--macro-protein)' }} />
                          </>
                        )}
                      </motion.div>
                    </div>
                    <span className={`text-[10px] leading-none ${day.isSelected ? 'text-foreground font-semibold' : 'text-muted-foreground'}`}>
                      {day.dayLetter}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-border tabular-nums">
              <span className="text-sm sm:text-base font-bold text-foreground whitespace-nowrap">
                {avg7dCalories.toLocaleString()} <span className="text-xs font-normal text-muted-foreground">kcal avg</span>
              </span>
              <span className="text-[11px] text-muted-foreground shrink-0">{loggedWeeklyCount}/7d</span>
            </div>
          </div>
        </div>
      </section>

      <section aria-label="Habits and daily balance" className="flex-1 flex flex-col gap-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-base font-bold tracking-tight text-foreground">Habits</h2>
          <span className="text-xs font-medium text-muted-foreground">Adherence Neutral</span>
        </div>

        <div className="flex-1 grid grid-cols-1 @[380px]/habits:grid-cols-2 gap-3 sm:gap-4">
          <div className="min-w-0 rounded-xl bg-card border border-border p-3.5 sm:p-4 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-foreground truncate">Food Logging</div>
                <div className="text-xs text-muted-foreground tabular-nums">{loggedCount}/{thirtyDayDots.length} days logged</div>
              </div>
              <Link href="/trends" aria-label="Open logging trends" className="touch-target p-1 -mr-1 -mt-0.5 rounded-lg text-muted-foreground hover:text-foreground transition-colors shrink-0">
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="space-y-2.5 my-auto">
              <div role="group" className="grid grid-cols-10 gap-1.5" aria-label={`Food logging 30-day heatmap: ${loggedCount} of ${thirtyDayDots.length} days logged`}>
                {thirtyDayDots.map((dot, idx) => {
                  const intensity = resolveDotIntensity(dot, calTarget);
                  const label = `${dot.date}: ${DOT_STATUS[intensity]}${dot.calories !== undefined ? `, ${Math.round(dot.calories)} kcal` : ''}`;
                  return (
                    <button
                      key={dot.date}
                      type="button"
                      onClick={() => onSelectDate?.(dot.date)}
                      data-intensity={intensity}
                      title={label}
                      aria-label={label}
                      className={`aspect-square w-full rounded-[3px] transition-opacity duration-150 hover:opacity-85 ${DOT_TONE[intensity]} ${
                        idx === thirtyDayDots.length - 1 ? 'ring-1 ring-border-focus ring-offset-1 ring-offset-card' : ''
                      }`}
                    />
                  );
                })}
              </div>

              <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                <span>Last 30 days</span>
                <span className="inline-flex items-center gap-1">
                  <span>Less</span>
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-surface-elevated" aria-hidden="true" />
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[var(--macro-calories)]/45" aria-hidden="true" />
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[var(--macro-calories)]" aria-hidden="true" />
                  <span>More</span>
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-border text-xs tabular-nums">
              <span className="font-semibold text-foreground truncate">{currentStreak} day streak</span>
              <span className="font-medium text-muted-foreground shrink-0">{consistencyPct}%</span>
            </div>
          </div>

          <Link href="/trends" className="min-w-0 rounded-xl bg-card border border-border p-3.5 sm:p-4 flex flex-col justify-between gap-3 tactile-press macro-card-interactive group">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-foreground truncate">7-Day Pace</div>
                <div className="text-xs text-muted-foreground truncate tabular-nums">
                  {loggedWeeklyCount > 0 ? `${loggedWeeklyCount}/7 days logged` : 'No days logged yet'}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="text-right tabular-nums">
                  <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground leading-none">7D Bank</div>
                  <div className="text-sm font-bold whitespace-nowrap mt-0.5 leading-tight" style={{ color: weeklyBankDelta > 0 ? 'var(--neutral-over)' : 'var(--macro-calories)' }}>
                    {weeklyBankDelta > 0 ? `+${weeklyBankDelta.toLocaleString()}` : weeklyBankDelta < 0 ? `-${Math.abs(weeklyBankDelta).toLocaleString()}` : '0'}
                    <span className="text-[10px] font-medium text-muted-foreground ml-0.5">kcal</span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all shrink-0" aria-hidden="true" />
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 items-end pt-0.5">
              {weeklyDays.map((day) => {
                const target = Math.max(1, day.caloriesTarget || calTarget);
                const pct = day.calories > 0 ? Math.min(100, Math.round((day.calories / target) * 100)) : 0;
                return (
                  <div key={day.date} className="flex flex-col items-center gap-1 min-w-0">
                    <div className="w-full h-8 rounded-[4px] bg-[var(--surface-track)] overflow-hidden flex items-end p-[1px]">
                      {pct > 0 && (
                        <div
                          className="w-full rounded-[3px] transition-all duration-300"
                          style={{ height: `${Math.max(16, pct)}%`, backgroundColor: day.calories > target ? 'var(--neutral-over)' : 'var(--macro-calories)' }}
                        />
                      )}
                    </div>
                    <span className={`text-[10px] font-medium leading-none ${day.isSelected ? 'text-foreground font-semibold' : 'text-muted-foreground'}`}>
                      {day.dayLetter}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-2.5 tabular-nums pt-0.5">
              {[
                { label: 'Protein', avg: avg7dProtein, target: Math.max(1, summary.protein.target), color: 'var(--macro-protein)' },
                { label: 'Fat', avg: avg7dFat, target: Math.max(1, summary.fat.target), color: 'var(--macro-fat)' },
                { label: 'Carbs', avg: avg7dCarbs, target: Math.max(1, summary.carbs.target), color: 'var(--macro-carbs)' },
              ].map((m) => {
                const pct = Math.min(100, Math.round((m.avg / m.target) * 100));
                return (
                  <div key={m.label} className="min-w-0 space-y-1">
                    <div className="flex items-baseline justify-between gap-1 text-[11px]">
                      <span className="font-medium text-muted-foreground truncate">{m.label}</span>
                      <span className="text-[10px] text-muted-foreground/80 shrink-0">{pct}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[var(--surface-track)] overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: m.color }} />
                    </div>
                    <div className="text-xs font-bold whitespace-nowrap truncate" style={{ color: m.color }}>
                      {m.avg.toLocaleString()}<span className="text-[10px] font-medium text-muted-foreground ml-0.5">g avg</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-border text-xs tabular-nums">
              <span className="font-semibold text-foreground truncate">
                {loggedWeeklyCount > 0 ? `${avg7dCalories.toLocaleString()} kcal/day avg` : 'Log meals to track pace'}
              </span>
              <span className="text-[11px] text-muted-foreground shrink-0">Avg target {avg7dTarget.toLocaleString()}</span>
            </div>
          </Link>
        </div>
      </section>
    </div>
  );
}
