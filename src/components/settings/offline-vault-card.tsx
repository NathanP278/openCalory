'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  HardDrive,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import {
  getCatalogSyncState,
  subscribeCatalogSync,
  type CatalogSyncState,
} from '@/lib/foods/client-catalog';
import {
  inspectOfflineReadiness,
  prepareFullOfflineVault,
  promptPwaInstall,
  subscribeSwStatus,
  useCanPromptPwaInstall,
  type OfflineReadinessSnapshot,
} from '@/lib/pwa/offline-readiness';

function formatBytesMb(bytes: number | null): string | null {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return null;
  const mb = bytes / (1024 * 1024);
  return mb < 1 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${mb.toFixed(1)} MB`;
}

export function OfflineVaultCard({ className }: { className?: string }) {
  const canInstallPwa = useCanPromptPwaInstall();
  const [catalogState, setCatalogState] = useState<CatalogSyncState>(() => getCatalogSyncState());
  const [snapshot, setSnapshot] = useState<OfflineReadinessSnapshot | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadSnapshot = () => {
      void inspectOfflineReadiness().then((next) => {
        if (!cancelled) setSnapshot(next);
      });
    };
    loadSnapshot();
    const unsubSw = subscribeSwStatus(loadSnapshot);
    const unsubCat = subscribeCatalogSync((nextCat) => {
      setCatalogState(nextCat);
      loadSnapshot();
    });
    window.addEventListener('online', loadSnapshot);
    window.addEventListener('offline', loadSnapshot);
    return () => {
      cancelled = true;
      unsubSw();
      unsubCat();
      window.removeEventListener('online', loadSnapshot);
      window.removeEventListener('offline', loadSnapshot);
    };
  }, []);

  async function handleVerifyAppCache() {
    setVerifying(true);
    setProgress('Verifying and caching all app pages, scripts, fonts & WASM…');
    try {
      const next = await prepareFullOfflineVault({ onProgress: setProgress });
      setSnapshot(next);
      if (next.ready) {
        setProgress(
          `100% offline ready — ${next.cachedRoutes}/${next.totalRoutes} routes & ${next.cachedAssets} app/WASM bundles verified.`
        );
      } else if (!next.isSecureContext) {
        setProgress(
          'HTTPS is required for offline caching (plain LAN HTTP disables Service Workers).'
        );
      } else {
        setProgress('Some files could not be cached yet. Connect briefly and tap Verify again.');
      }
    } catch (err) {
      setProgress(err instanceof Error ? err.message : 'Failed to verify offline cache.');
    } finally {
      setVerifying(false);
    }
  }

  async function handleInstallPwa() {
    const outcome = await promptPwaInstall();
    if (outcome === 'accepted') {
      setProgress('openCalory installed for standalone offline use.');
    }
  }

  const isInsecureHttp = snapshot !== null && !snapshot.isSecureContext;
  const isOfflineReady = Boolean(snapshot?.ready);
  const usageLabel = formatBytesMb(snapshot?.storageUsageBytes ?? null);
  const catalogLabel =
    catalogState.status === 'ready'
      ? `OPFS Ready${typeof catalogState.foodCount === 'number' ? ` (${catalogState.foodCount.toLocaleString()})` : ''}`
      : catalogState.status === 'syncing'
        ? 'Syncing…'
        : '2,500 staples + local cache';

  return (
    <section
      data-testid="offline-readiness-panel"
      className={`bg-card border border-border rounded-xl p-4 sm:p-5 space-y-3.5 ${className || ''}`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[var(--macro-carbs)]/15 flex items-center justify-center shrink-0">
            {isInsecureHttp ? (
              <ShieldAlert className="w-4 h-4 text-[var(--macro-fat)]" aria-hidden="true" />
            ) : isOfflineReady ? (
              <ShieldCheck className="w-4 h-4 text-[var(--macro-carbs)]" aria-hidden="true" />
            ) : (
              <HardDrive className="w-4 h-4 text-[var(--macro-calories)]" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-foreground tracking-tight">
              Offline App Vault
            </h2>
            <p className="text-xs text-muted-foreground">
              Full route, bundle, font &amp; SQLite WASM precache
            </p>
          </div>
        </div>

        <span
          data-testid="offline-readiness-badge"
          className={`px-2.5 py-1 rounded-md bg-surface-sub border border-border text-[11px] font-semibold tabular-nums inline-flex items-center gap-1 ${
            isInsecureHttp
              ? 'text-[var(--macro-fat)]'
              : isOfflineReady
                ? 'text-[var(--macro-carbs)]'
                : 'text-muted-foreground'
          }`}
        >
          {isOfflineReady && <CheckCircle2 className="w-3 h-3" aria-hidden="true" />}
          {isInsecureHttp
            ? 'HTTPS required'
            : isOfflineReady
              ? '100% Offline Ready'
              : 'Caching…'}
        </span>
      </div>

      {isInsecureHttp && (
        <p className="text-xs text-[var(--macro-fat)] leading-relaxed rounded-lg bg-surface-sub border border-border px-3 py-2">
          Browsers disable offline Service Workers on plain HTTP addresses. Serve openCalory over
          HTTPS (or localhost) to unlock 100% offline launch.
        </p>
      )}

      <dl className="grid grid-cols-2 gap-2 text-[11px]">
        <div className="rounded-lg bg-surface-sub border border-border px-2.5 py-1.5">
          <dt className="text-muted-foreground">App Routes &amp; Bundles</dt>
          <dd className="font-semibold text-foreground tabular-nums mt-0.5">
            {snapshot
              ? `${snapshot.cachedRoutes}/${snapshot.totalRoutes} routes · ${snapshot.cachedAssets}${
                  snapshot.totalAssets > 0 ? `/${snapshot.totalAssets}` : ''
                } files`
              : 'Checking…'}
          </dd>
        </div>
        <div className="rounded-lg bg-surface-sub border border-border px-2.5 py-1.5">
          <dt className="text-muted-foreground">Offline Food Search</dt>
          <dd className="font-semibold text-foreground tabular-nums mt-0.5 truncate">
            {catalogLabel}
          </dd>
        </div>
        <div className="rounded-lg bg-surface-sub border border-border px-2.5 py-1.5 col-span-2 flex items-center justify-between gap-2">
          <dt className="text-muted-foreground">Storage Protection</dt>
          <dd className="font-semibold text-foreground tabular-nums">
            {snapshot?.storagePersisted === true
              ? 'Persistent (Protected)'
              : snapshot?.storagePersisted === false
                ? 'Standard (Install PWA to protect)'
                : 'Checking…'}
            {usageLabel ? ` · ${usageLabel} used` : ''}
          </dd>
        </div>
      </dl>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={verifying}
            onClick={() => void handleVerifyAppCache()}
            className="touch-target inline-flex items-center gap-2 rounded-lg liquid-pill-glass h-9 px-3.5 text-xs font-semibold text-foreground disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{verifying ? 'Verifying…' : 'Verify & Cache App'}</span>
          </button>

          {canInstallPwa && (
            <button
              type="button"
              disabled={verifying}
              onClick={() => void handleInstallPwa()}
              className="touch-target inline-flex items-center gap-2 rounded-lg liquid-pill-primary h-9 px-3.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Install App</span>
            </button>
          )}
        </div>

        {progress && <p className="text-xs text-muted-foreground">{progress}</p>}
      </div>
    </section>
  );
}
