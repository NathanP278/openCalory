"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { BootSplashOverlay, type BootOverlayMode } from "./boot-splash-overlay";
import { useLoggerStore } from "@/stores/logger-store";
import { db } from "@/lib/db/opencalory-db";
import { isCloudSyncEnabled, syncWithCentralDb } from "@/lib/db/cloud-sync";
import {
  isEnvLocalOnly,
  isLocalOnlyMode,
  setUserLocalOnly,
} from "@/lib/config/local-only";

type BootPhase = "checking" | "locked" | "confirmed" | "revealing" | "ready";

export interface AppBootGateProps {
  children: React.ReactNode;
  /** Testing hook to run the boot gate inside jsdom unit tests. */
  forceGate?: boolean;
}

const BOOT_VERIFIED_SESSION_KEY = "opencalory_boot_verified_v1";
const BOOT_OK_LOCAL_KEY = "opencalory_boot_ok_v1";
const BOOT_FETCH_TIMEOUT_MS = 1200;

function isJsdomEnvironment(): boolean {
  return typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent);
}

function hasFastBootEligibility(): boolean {
  if (typeof window === "undefined") return false;
  if (isLocalOnlyMode()) return true;
  try {
    if (window.sessionStorage?.getItem(BOOT_VERIFIED_SESSION_KEY) === "1") return true;
    if (window.localStorage?.getItem(BOOT_OK_LOCAL_KEY) === "1") return true;
  } catch {
    // Ignore restricted storage errors
  }
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function markBootSessionVerified(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage?.setItem(BOOT_VERIFIED_SESSION_KEY, "1");
    window.localStorage?.setItem(BOOT_OK_LOCAL_KEY, "1");
  } catch {
    // Ignore restricted storage errors
  }
}

function clearBootVerifiedMarker(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage?.removeItem(BOOT_VERIFIED_SESSION_KEY);
    window.localStorage?.removeItem(BOOT_OK_LOCAL_KEY);
  } catch {
    // Ignore restricted storage errors
  }
}

/**
 * Root-level boot & Cloud Sync access gate.
 * Runs on every fresh app open / direct URL load across all routes so no page
 * content mounts until Cloud Sync access is verified, then reveals the page
 * with an authored dissolve transition.
 */
export function AppBootGate({ children, forceGate = false }: AppBootGateProps) {
  const bypassInTests = !forceGate && isJsdomEnvironment();
  const [phase, setPhase] = useState<BootPhase>(
    bypassInTests ? "ready" : "checking"
  );
  const [statusLabel, setStatusLabel] = useState(() =>
    isEnvLocalOnly() ? "Local-Only Mode" : "Checking Cloud Sync..."
  );
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const isMountedRef = useRef(true);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      if (isMountedRef.current) fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const prefersReducedMotion = useCallback(() => {
    return (
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
    );
  }, []);

  const revealApp = useCallback(
    (confirmedLabel: string) => {
      if (!forceGate) {
        markBootSessionVerified();
      }
      const reduced = prefersReducedMotion();
      setStatusLabel(confirmedLabel);
      setPhase("confirmed");

      const confirmBeatMs = reduced ? 20 : 35;
      const dissolveMs = reduced ? 60 : 120;

      scheduleTimer(() => {
        setPhase("revealing");
        scheduleTimer(() => {
          setPhase("ready");
        }, dissolveMs);
      }, confirmBeatMs);
    },
    [forceGate, prefersReducedMotion, scheduleTimer]
  );

  useEffect(() => {
    isMountedRef.current = true;
    const timers = timersRef.current;
    if (bypassInTests) {
      return () => {
        isMountedRef.current = false;
      };
    }

    const startedAt = Date.now();
    const controller = new AbortController();
    const timeoutId = scheduleTimer(() => controller.abort(), BOOT_FETCH_TIMEOUT_MS);

    async function verifyAccess() {
      if (!forceGate && hasFastBootEligibility()) {
        clearTimeout(timeoutId);
        useLoggerStore.getState().setSyncAuthLocked(false);
        await Promise.resolve();
        if (!isMountedRef.current) return;
        setPhase("ready");
        // Optimistic background verification: if passphrase changed on server, lock immediately
        if (
          !isLocalOnlyMode() &&
          (typeof navigator === "undefined" || navigator.onLine !== false)
        ) {
          void (async () => {
            const bgController = new AbortController();
            const bgTimer = setTimeout(() => bgController.abort(), BOOT_FETCH_TIMEOUT_MS);
            try {
              const res = await fetch("/api/auth/sync-session", {
                method: "GET",
                cache: "no-store",
                signal: bgController.signal,
              });
              if (!res.ok || !isMountedRef.current) return;
              const bgData = (await res.json()) as {
                authRequired?: boolean;
                authenticated?: boolean;
              };
              if (isMountedRef.current && bgData.authRequired && !bgData.authenticated) {
                clearBootVerifiedMarker();
                useLoggerStore.getState().setSyncAuthLocked(true);
                setStatusLabel("Passphrase Required");
                setPhase("locked");
              }
            } catch {
              // Offline or unreachable -> remain in ready local mode
            } finally {
              clearTimeout(bgTimer);
            }
          })();
        }
        return;
      }

      const reduced = prefersReducedMotion();
      const minProminentMs = reduced ? 0 : 0;

      const waitMinHold = async () => {
        const remaining = Math.max(0, minProminentMs - (Date.now() - startedAt));
        if (remaining > 0) {
          await new Promise<void>((resolve) => {
            scheduleTimer(resolve, remaining);
          });
        }
      };

      // If Local-Only Mode is active (server env or user preference), skip /api/auth/sync-session
      if (isLocalOnlyMode()) {
        clearTimeout(timeoutId);
        setStatusLabel("Local-Only Mode");
        useLoggerStore.getState().setSyncAuthLocked(false);
        await waitMinHold();
        if (!isMountedRef.current) return;
        revealApp("Local-Only Mode");
        return;
      }

      // If browser is offline, allow local-first offline access after prominent intro beat
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        await waitMinHold();
        if (!isMountedRef.current) return;
        revealApp("Offline · Local Mode");
        return;
      }

      try {
        const res = await fetch("/api/auth/sync-session", {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (!res.ok) {
          // Server error or unavailable -> allow local-first access
          await waitMinHold();
          if (!isMountedRef.current) return;
          revealApp("Local Workspace Ready");
          return;
        }

        const data = (await res.json()) as {
          authRequired?: boolean;
          authenticated?: boolean;
        };

        await waitMinHold();
        if (!isMountedRef.current) return;

        if (data.authRequired && !data.authenticated) {
          clearBootVerifiedMarker();
          useLoggerStore.getState().setSyncAuthLocked(true);
          setStatusLabel("Passphrase Required");
          setPhase("locked");
          return;
        }

        useLoggerStore.getState().setSyncAuthLocked(false);
        revealApp(data.authRequired ? "Cloud Sync Verified" : "Ready");
      } catch {
        clearTimeout(timeoutId);
        await waitMinHold();
        if (!isMountedRef.current) return;
        // Network unreachable / timeout -> offline-first local mode
        revealApp("Offline · Local Mode");
      }
    }

    void verifyAccess();

    return () => {
      isMountedRef.current = false;
      controller.abort();
      for (const t of timers) {
        clearTimeout(t);
      }
      timers.length = 0;
    };
  }, [bypassInTests, forceGate, prefersReducedMotion, revealApp, scheduleTimer]);

  const handleUnlocked = useCallback(() => {
    useLoggerStore.getState().setSyncAuthLocked(false);
    if (isCloudSyncEnabled()) {
      void syncWithCentralDb(db).catch(() => {});
    }
    revealApp("Cloud Sync Verified");
  }, [revealApp]);

  const handleContinueLocalOnly = useCallback(() => {
    setUserLocalOnly(true);
    useLoggerStore.getState().setSyncAuthLocked(false);
    revealApp("Local-Only Mode");
  }, [revealApp]);

  const shouldRenderPage = phase === "revealing" || phase === "ready";
  const overlayVisible = phase !== "ready";
  const overlayExiting = phase === "revealing";
  const overlayMode: BootOverlayMode =
    phase === "locked"
      ? "locked"
      : phase === "confirmed" || phase === "revealing"
        ? "confirmed"
        : "checking";

  return (
    <>
      <BootSplashOverlay
        visible={overlayVisible}
        exiting={overlayExiting}
        statusLabel={statusLabel}
        mode={overlayMode}
        onUnlocked={handleUnlocked}
        onContinueLocalOnly={handleContinueLocalOnly}
      />
      {shouldRenderPage ? (
        <div
          data-testid="app-boot-content"
          className={
            phase === "revealing"
              ? "min-h-dvh flex flex-col flex-1 boot-page-reveal"
              : "min-h-dvh flex flex-col flex-1"
          }
        >
          {children}
        </div>
      ) : null}
    </>
  );
}
