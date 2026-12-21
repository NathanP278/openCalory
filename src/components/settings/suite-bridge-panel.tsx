'use client';

import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, ExternalLink, Link2, RefreshCw, Upload } from 'lucide-react';
import { db } from '@/lib/db/opencalory-db';
import { isCloudSyncEnabled, syncWithCentralDb } from '@/lib/db/cloud-sync';
import { useLocalOnlyConfig } from '@/lib/config/local-only';
import {
  buildOpenLyftUrl,
  exportWeightHandoffJson,
  importOpenLyftWeights,
} from '@/lib/suite/handoff';
import { useLoggerStore } from '@/stores/logger-store';
import type { SuiteBridgeStatus } from '@/types/nutrition';

function triggerDownload(content: string, filename: string, mime = 'application/json') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function SuiteBridgePanel() {
  const { isLocalOnly } = useLocalOnlyConfig();
  const syncAuthLocked = useLoggerStore((s) => s.syncAuthLocked);
  const weightCount = useLiveQuery(() => db.weightLogs.count(), [], 0);
  const trainingDayCount = useLiveQuery(() => db.trainingDays.count(), [], 0);

  const [status, setStatus] = useState<SuiteBridgeStatus>({
    configured: false,
    mode: 'file-only',
  });
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [openLyftOrigin, setOpenLyftOrigin] = useState('');

  useEffect(() => {
    if (isLocalOnly) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    let active = true;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 5000) : null;
    fetch('/api/suite/status', {
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SuiteBridgeStatus | null) => {
        if (active && data) setStatus(data);
      })
      .catch(() => {})
      .finally(() => {
        if (timeoutId !== null) clearTimeout(timeoutId);
      });
    return () => {
      active = false;
      controller?.abort();
      if (timeoutId !== null) clearTimeout(timeoutId);
    };
  }, [isLocalOnly, syncAuthLocked]);

  const effectiveMode = isLocalOnly ? 'file-only' : status.mode;
  const tierLabel =
    effectiveMode === 'shared-db'
      ? 'Tier 1 · Shared Turso DB'
      : effectiveMode === 'rest-bridge'
        ? 'Tier 2 · REST Bridge Ready'
        : 'Tier 3 · Local File Handoff';

  async function handleSyncNow() {
    if (isLocalOnly || !isCloudSyncEnabled()) {
      setFeedback('Disabled in Local-Only Mode. Use JSON/CSV handoff below.');
      return;
    }
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await syncWithCentralDb(db);
      setFeedback(
        res.configured
          ? `Synced openSuite tables (${res.counts.weightLogs} weigh-in(s), ${res.counts.trainingDays ?? trainingDayCount} training day(s)).`
          : `${res.label} — data stays safely in local IndexedDB.`
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'openSuite sync failed.');
    } finally {
      setSyncing(false);
    }
  }

  async function handleExportWeights() {
    const weights = await db.weightLogs.toArray();
    const json = exportWeightHandoffJson(weights);
    triggerDownload(json, 'opensuite-opencalory-weights.json');
    setFeedback(`Exported ${weights.length} weigh-in(s) in openSuite merge-safe JSON.`);
  }

  async function handleImportWeights(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await importOpenLyftWeights(text);
      setFeedback(`Imported ${res.imported} new and updated ${res.updated} weigh-in(s) from openLyft.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to import openLyft weigh-ins.');
    } finally {
      e.target.value = '';
    }
  }

  function handleOpenPeer() {
    if (!openLyftOrigin.trim()) return;
    try {
      const url = buildOpenLyftUrl(openLyftOrigin);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setFeedback(
        err instanceof Error
          ? err.message
          : 'Enter a valid openLyft URL (e.g. https://lyft.example.com).'
      );
    }
  }

  return (
    <section
      aria-labelledby="opensuite-link-heading"
      data-testid="suite-bridge-panel"
      className="bg-card border border-border rounded-xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link2 className="w-4 h-4 text-[var(--macro-calories)] shrink-0" aria-hidden="true" />
          <h2 id="opensuite-link-heading" className="text-sm font-semibold text-foreground">
            openSuite Link (openLyft)
          </h2>
        </div>
        <span className="surface-glass-pill rounded-md px-2 py-0.5 text-[11px] font-semibold text-[var(--macro-calories)]">
          {tierLabel}
        </span>
      </div>

      <p className="text-xs text-muted-foreground leading-relaxed">
        Sync bodyweight and training days with your sibling <strong>openLyft</strong> strength tracker.
        Workouts stay in openLyft; nutrition, macros, and adaptive TDEE stay in openCalory.
      </p>

      {effectiveMode === 'shared-db' && (
        <div className="space-y-3 rounded-lg border border-border bg-surface-sub p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-foreground">Shared openLyft Database</span>
            <span className="surface-glass-pill rounded-md px-2 py-0.5 text-[10px] font-semibold text-[var(--macro-carbs)]">
              Auto-sync active
            </span>
          </div>
          <p className="text-muted-foreground">
            Detected shared openLyft tables in your Turso/SQLite database. Weigh-ins and training-day context sync automatically.
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
            <span className="font-medium text-foreground">
              {`${weightCount} ${weightCount === 1 ? 'weigh-in' : 'weigh-ins'}`}
            </span>
            <span className="font-medium text-foreground">
              {`${trainingDayCount} ${trainingDayCount === 1 ? 'training day' : 'training days'}`}
            </span>
          </div>
          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncNow}
            className="touch-target inline-flex items-center gap-2 rounded-lg liquid-pill-primary h-9 px-3.5 text-xs font-semibold disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{syncing ? 'Syncing…' : 'Sync Now'}</span>
          </button>
        </div>
      )}

      {effectiveMode === 'rest-bridge' && (
        <div className="space-y-2.5 rounded-lg border border-border bg-surface-sub p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-foreground">REST Bridge Endpoint Active</span>
            <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-surface-elevated border border-border text-muted-foreground">
              POST /api/suite/bridge
            </span>
          </div>
          <p className="text-muted-foreground">
            Authenticated via <code className="font-mono text-foreground">{status.bridgeKeySource}</code>. Point openLyft&apos;s{' '}
            <code className="font-mono text-foreground">OPENCALORY_URL</code> &amp;{' '}
            <code className="font-mono text-foreground">OPENCALORY_BRIDGE_KEY</code> here to sync weigh-ins and training days.
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
            <span className="font-medium text-foreground">
              {`${weightCount} ${weightCount === 1 ? 'weigh-in' : 'weigh-ins'}`}
            </span>
            <span className="font-medium text-foreground">
              {`${trainingDayCount} ${trainingDayCount === 1 ? 'training day' : 'training days'}`}
            </span>
          </div>
        </div>
      )}

      <div className="space-y-2.5 pt-1">
        <div className="text-xs font-medium text-muted-foreground">
          Offline &amp; Manual Weight Handoff
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleExportWeights}
            className="touch-target inline-flex items-center justify-center gap-1.5 rounded-lg liquid-pill-glass h-9 px-3 text-xs font-medium text-foreground"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">Export Weights JSON</span>
          </button>
          <label className="touch-target inline-flex items-center justify-center gap-1.5 rounded-lg liquid-pill-glass h-9 px-3 text-xs font-medium text-foreground cursor-pointer">
            <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">Import Weights</span>
            <input
              type="file"
              accept=".json,.csv"
              onChange={handleImportWeights}
              className="hidden"
            />
          </label>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <input
            type="url"
            aria-label="openLyft URL"
            value={openLyftOrigin}
            onChange={(e) => setOpenLyftOrigin(e.target.value)}
            placeholder="https://your-openlyft-url.example"
            className="liquid-input-well flex-1 min-w-0 rounded-lg px-3 py-2 text-xs text-foreground"
          />
          <button
            type="button"
            onClick={handleOpenPeer}
            className="touch-target inline-flex items-center justify-center gap-1.5 rounded-lg liquid-pill-glass h-9 px-3.5 text-xs font-medium text-foreground shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open openLyft</span>
          </button>
        </div>
      </div>

      {feedback && (
        <p role="status" className="text-xs text-[var(--macro-calories)]">
          {feedback}
        </p>
      )}
    </section>
  );
}
