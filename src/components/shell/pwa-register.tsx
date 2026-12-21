'use client';

import React, { useEffect, useSyncExternalStore } from 'react';
import { Share, X } from 'lucide-react';
import {
  handleSwBroadcastStatus,
  initInstallPromptListener,
  requestPersistentStorage,
  warmOfflineCacheFromClient,
  type SwOfflineStatus,
} from '@/lib/pwa/offline-readiness';

const IOS_NUDGE_DISMISSED_KEY = 'opencalory_ios_a2hs_dismissed_v1';
const CHUNK_RECOVERY_KEY = 'opencalory_chunk_recovery_ts';
const CHUNK_RECOVERY_COOLDOWN_MS = 15_000;

const iosNudgeListeners = new Set<() => void>();
let iosNudgeDismissedInMemory = false;

function notifyIosNudgeListeners(): void {
  for (const listener of iosNudgeListeners) listener();
}

function isIosSafariTab(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIosDevice =
    /iphone|ipad|ipod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIosDevice) return false;

  const isSafari = /safari/i.test(ua) && !/crios|fxios|edgios|opios|duckduckgo/i.test(ua);
  if (!isSafari) return false;

  const navStandalone = Boolean(
    (navigator as Navigator & { standalone?: boolean }).standalone
  );
  const mediaStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;

  return !navStandalone && !mediaStandalone;
}

function subscribeOnlineStatus(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('online', onStoreChange);
  window.addEventListener('offline', onStoreChange);
  return () => {
    window.removeEventListener('online', onStoreChange);
    window.removeEventListener('offline', onStoreChange);
  };
}

function getOfflineSnapshot(): boolean {
  return typeof navigator !== 'undefined' && !navigator.onLine;
}

function subscribeIosNudge(onStoreChange: () => void): () => void {
  iosNudgeListeners.add(onStoreChange);
  if (typeof window === 'undefined') {
    return () => {
      iosNudgeListeners.delete(onStoreChange);
    };
  }
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === IOS_NUDGE_DISMISSED_KEY) {
      onStoreChange();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    iosNudgeListeners.delete(onStoreChange);
    window.removeEventListener('storage', onStorage);
  };
}

function getIosNudgeSnapshot(): boolean {
  if (typeof window === 'undefined' || iosNudgeDismissedInMemory) return false;
  try {
    if (window.localStorage.getItem(IOS_NUDGE_DISMISSED_KEY) === '1') {
      return false;
    }
  } catch {
    // Ignore private browsing storage errors
  }
  return isIosSafariTab();
}

function isChunkLoadFailure(err: unknown): boolean {
  const msg =
    typeof err === 'string'
      ? err
      : err && typeof err === 'object' && 'message' in err
        ? String((err as { message?: unknown }).message ?? '')
        : '';
  const name =
    err && typeof err === 'object' && 'name' in err
      ? String((err as { name?: unknown }).name ?? '')
      : '';
  return (
    name === 'ChunkLoadError' ||
    /ChunkLoadError|Loading chunk [\w-]+ failed|Failed to fetch dynamically imported module/i.test(
      msg
    )
  );
}

function trySafeChunkRecovery(): void {
  if (typeof window === 'undefined') return;
  try {
    const now = Date.now();
    const last = Number(window.sessionStorage?.getItem(CHUNK_RECOVERY_KEY) ?? '0');
    if (Number.isFinite(last) && now - last < CHUNK_RECOVERY_COOLDOWN_MS) {
      return;
    }
    window.sessionStorage?.setItem(CHUNK_RECOVERY_KEY, String(now));
    window.location.reload();
  } catch {
    // Ignore reload/storage errors
  }
}

export function PwaRegister() {
  const isOffline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOfflineSnapshot,
    () => false
  );
  const showIosNudge = useSyncExternalStore(
    subscribeIosNudge,
    getIosNudgeSnapshot,
    () => false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const cleanupInstallPrompt = initInstallPromptListener();

    // Protect IndexedDB + OPFS + Cache Storage from browser eviction
    void requestPersistentStorage();

    // Auto-recover cleanly if a lazy chunk fails during an offline/deploy transition
    const onWindowError = (event: ErrorEvent) => {
      if (isChunkLoadFailure(event.error ?? event.message)) {
        trySafeChunkRecovery();
      }
    };
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (isChunkLoadFailure(event.reason)) {
        trySafeChunkRecovery();
      }
    };
    window.addEventListener('error', onWindowError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);

    if (!navigator.serviceWorker) {
      return () => {
        cleanupInstallPrompt();
        window.removeEventListener('error', onWindowError);
        window.removeEventListener('unhandledrejection', onUnhandledRejection);
      };
    }

    let cancelled = false;
    let registrationRef: ServiceWorkerRegistration | null = null;

    const triggerWarm = () => {
      if (cancelled) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      void warmOfflineCacheFromClient(false);
    };

    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; status?: SwOfflineStatus } | null;
      if (data?.type === 'OFFLINE_CACHE_STATUS' && data.status) {
        handleSwBroadcastStatus(data.status);
      }
    };

    const onControllerChange = () => {
      triggerWarm();
    };

    const onOnline = () => {
      void registrationRef?.update?.().catch(() => undefined);
      triggerWarm();
    };

    navigator.serviceWorker.addEventListener?.('message', onSwMessage);
    navigator.serviceWorker.addEventListener?.('controllerchange', onControllerChange);
    window.addEventListener('online', onOnline);

    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((reg) => {
        if (cancelled) return;
        registrationRef = reg;
        void reg?.update?.().catch(() => undefined);
        triggerWarm();
      })
      .catch((err) => {
        // Non-fatal, e.g. private browsing or unsupported environment
        console.debug('Service Worker registration skipped/failed:', err);
      });

    return () => {
      cancelled = true;
      cleanupInstallPrompt();
      window.removeEventListener('error', onWindowError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
      window.removeEventListener('online', onOnline);
      navigator.serviceWorker?.removeEventListener?.('message', onSwMessage);
      navigator.serviceWorker?.removeEventListener?.('controllerchange', onControllerChange);
    };
  }, []);

  const dismissIosNudge = () => {
    try {
      window.localStorage.setItem(IOS_NUDGE_DISMISSED_KEY, '1');
    } catch {
      iosNudgeDismissedInMemory = true;
    }
    notifyIosNudgeListeners();
  };

  if (!isOffline && !showIosNudge) {
    return null;
  }

  return (
    <div className="side-rail-overlay side-rail-toast-region fixed top-[calc(env(safe-area-inset-top,0px)+0.5rem)] lg:top-16 inset-x-0 lg:left-[232px] z-50 flex flex-col items-center gap-2 px-4 pointer-events-none">
      {isOffline && (
        <aside
          role="status"
          aria-live="polite"
          data-testid="offline-status-pill"
          className="px-3 py-1.5 rounded-lg surface-floating-bar text-foreground text-xs font-medium border border-border flex items-center gap-2 select-none whitespace-nowrap"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--macro-fat)] animate-pulse" aria-hidden="true" />
          <span>Offline Mode — Local storage &amp; 2,500 staples active</span>
        </aside>
      )}

      {showIosNudge && (
        <aside
          role="note"
          aria-label="Install openCalory for 7-day storage protection"
          data-testid="ios-a2hs-nudge"
          className="surface-floating-bar pointer-events-auto w-full max-w-md rounded-xl border border-border px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-foreground"
        >
          <span className="w-7 h-7 rounded-lg bg-surface-sub border border-border flex items-center justify-center text-[var(--macro-calories)] shrink-0">
            <Share className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
          <p className="flex-1 leading-snug text-muted-foreground">
            <span className="font-semibold text-foreground">Add to Home Screen</span>{' '}
            for Safari 7-day offline storage protection.
          </p>
          <button
            type="button"
            onClick={dismissIosNudge}
            aria-label="Dismiss Add to Home Screen notice"
            className="touch-target p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-sub shrink-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </aside>
      )}
    </div>
  );
}
