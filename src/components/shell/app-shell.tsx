"use client";

import React, { useState, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence } from "motion/react";
import { Lock, Monitor, Moon, Plus, ScanBarcode, Search, Settings, ShieldCheck, Sparkles, Sun, X } from "lucide-react";
import { BottomNav } from "./bottom-nav";
import { DesktopSidebar } from "./desktop-sidebar";
import { SideRailNav } from "./side-rail-nav";
import { QuickActionDock, QuickActionType } from "./quick-action-dock";
import { UndoToast } from "./undo-toast";
import { CommandPalette } from "./command-palette";
import { SyncUnlockCard } from "@/components/auth/sync-unlock-modal";
import { useOptionalTheme } from "@/components/theme/theme-provider";
import { MotionModalOverlay, PageTransitionStage } from "@/components/motion/motion-primitives";
import { useRouteDirection } from "@/components/motion/route-direction-context";
import { QuickAddDrawer } from "@/components/logging/quick-add-drawer";
import { FoodSearchDrawer } from "@/components/logging/food-search-drawer";
import { OnboardingWizardGate } from "@/components/onboarding/onboarding-wizard-gate";
import { useLoggerStore } from "@/stores/logger-store";
import { db } from "@/lib/db/opencalory-db";
import { isCloudSyncEnabled, syncWithCentralDb } from "@/lib/db/cloud-sync";
import { useLocalOnlyConfig } from "@/lib/config/local-only";
import { initClientCatalogIfCached } from "@/lib/foods/client-catalog";
import { parseSuiteWeightDeepLink } from "@/lib/suite/handoff";
import { isTestEnvironment, triggerHaptic } from "@/lib/motion";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { useSideRailLayout } from "@/hooks/use-side-rail-layout";
import { installModalTouchGuard } from "@/lib/layout/modal-touch-guard";

const EditLogEntryDrawer = dynamic(() => import("@/components/logging/edit-log-entry-drawer").then((m) => m.EditLogEntryDrawer), { ssr: false });
const BarcodeScannerDrawer = dynamic(() => import("@/components/scanner/barcode-scanner-drawer").then((m) => m.BarcodeScannerDrawer), { ssr: false });
const AiMealScannerSheet = dynamic(() => import("@/components/scanner/ai-meal-scanner-sheet").then((m) => m.AiMealScannerSheet), { ssr: false });
const AiMealIdeasDrawer = dynamic(() => import("@/components/scanner/ai-meal-ideas-drawer").then((m) => m.AiMealIdeasDrawer), { ssr: false });
const WeighInDrawer = dynamic(() => import("@/components/weight/weigh-in-drawer").then((m) => m.WeighInDrawer), { ssr: false });

export { QuickActionDock };
export type { QuickActionType };

export interface AppShellProps {
  children: React.ReactNode;
  onQuickAction?: (action: QuickActionType) => void;
}

function DesktopTopBar({
  onOpenQuickActions,
  onDirectAction,
}: {
  onOpenQuickActions: () => void;
  onDirectAction: (action: QuickActionType) => void;
}) {
  const setCommandPaletteOpen = useLoggerStore((s) => s.setCommandPaletteOpen);
  const { isLocalOnly } = useLocalOnlyConfig();
  const themeCtx = useOptionalTheme();

  const cycleTheme = () => {
    if (!themeCtx) return;
    triggerHaptic(6);
    const next =
      themeCtx.theme === "dark" ? "light" : themeCtx.theme === "light" ? "system" : "dark";
    themeCtx.setTheme(next);
  };

  const ThemeIcon =
    themeCtx?.theme === "light" ? Sun : themeCtx?.theme === "system" ? Monitor : Moon;

  return (
    <header
      data-testid="desktop-top-bar"
      className="hidden lg:flex h-14 sticky top-[env(safe-area-inset-top)] z-30 border-b border-border bg-background/95 items-center shrink-0"
    >
      <div className="w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => {
            triggerHaptic(6);
            setCommandPaletteOpen(true);
          }}
          className="w-64 h-9 px-3 rounded-lg bg-surface-sub border border-border hover:border-border-focus text-xs text-muted-foreground hover:text-foreground flex items-center justify-between gap-2 transition-colors"
        >
          <span className="inline-flex items-center gap-2 truncate">
            <Search className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Quick jump…</span>
          </span>
          <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-surface-elevated border border-border text-muted-foreground">
            ⌘K
          </kbd>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onDirectAction("barcode")}
            className="h-9 px-3 rounded-lg liquid-pill-glass text-xs font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5"
          >
            <ScanBarcode className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Barcode</span>
          </button>

          {!isLocalOnly && (
            <button
              type="button"
              onClick={() => onDirectAction("ai-scan")}
              className="h-9 px-3 rounded-lg liquid-pill-glass text-xs font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>AI Scan</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenQuickActions}
            className="h-9 px-3.5 rounded-lg liquid-pill-primary text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.25]" aria-hidden="true" />
            <span>Log Food</span>
          </button>

          {themeCtx && (
            <button
              type="button"
              onClick={cycleTheme}
              aria-label={`Switch theme (current: ${themeCtx.theme})`}
              title={`Theme: ${themeCtx.theme}`}
              className="h-9 w-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
            >
              <ThemeIcon className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

function SyncAuthModal() {
  const [isDismissed, setIsDismissed] = useState(false);
  const modalRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(modalRef, !isDismissed);

  useEffect(() => {
    if (isDismissed) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); setIsDismissed(true); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDismissed]);

  const handleContinueLocal = () => { triggerHaptic(8); setIsDismissed(true); };

  return (
    <MotionModalOverlay
      open={!isDismissed}
      onClose={handleContinueLocal}
      ariaLabel="Sign in to Cloud Sync & AI"
      dataTestId="sync-auth-modal"
      align="center"
      panelRef={modalRef}
      panelClassName="w-full max-w-md surface-elevated-sheet rounded-xl p-5 sm:p-6 space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-surface-sub border border-border flex items-center justify-center text-foreground shrink-0">
            <Lock className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold tracking-tight text-foreground">Sign in to Cloud Sync</h2>
            <p className="text-xs text-muted-foreground">Optional cross-device sync &amp; AI meal scanning</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleContinueLocal}
          aria-label="Close cloud sync sign in"
          className="touch-target tactile-press w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-surface-elevated shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <SyncUnlockCard
        compact
        onUnlocked={() => { if (isCloudSyncEnabled()) void syncWithCentralDb(db).catch(() => {}); }}
      />

      <div className="pt-1 flex flex-col gap-2">
        <button
          type="button"
          onClick={handleContinueLocal}
          className="touch-target w-full h-10 px-4 rounded-lg liquid-pill-glass text-xs font-semibold text-foreground flex items-center justify-center gap-1.5"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-foreground/80" aria-hidden="true" />
          <span>Continue in Local Mode</span>
        </button>
        <p className="text-[11px] text-center text-muted-foreground">
          Your meals, recipes, and weigh-ins stay 100% stored offline on this device. You can unlock anytime in Settings.
        </p>
      </div>
    </MotionModalOverlay>
  );
}

export function AppShell({ children, onQuickAction }: AppShellProps) {
  const [isDockOpen, setIsDockOpen] = useState(false);
  const [initialSyncDone, setInitialSyncDone] = useState(false);
  const pathname = usePathname() ?? "/";
  const { direction: routeDirection } = useRouteDirection();
  const hasQuickSearchBar = pathname === "/" || pathname === "/log" || pathname.startsWith("/log/");
  const activeSheet = useLoggerStore((s) => s.activeSheet);
  const openSheet = useLoggerStore((s) => s.openSheet);
  const closeSheet = useLoggerStore((s) => s.closeSheet);
  const activeDate = useLoggerStore((s) => s.activeDate);
  const activeMealSlot = useLoggerStore((s) => s.activeMealSlot);
  const editingEntry = useLoggerStore((s) => s.editingEntry);
  const setEditingEntry = useLoggerStore((s) => s.setEditingEntry);
  const editingWeight = useLoggerStore((s) => s.editingWeight);
  const prefillWeight = useLoggerStore((s) => s.prefillWeight);
  const openWeightPrefill = useLoggerStore((s) => s.openWeightPrefill);
  const syncAuthLocked = useLoggerStore((s) => s.syncAuthLocked);
  const { isLocalOnly } = useLocalOnlyConfig();
  const isSideRail = useSideRailLayout();

  // Swipes in an open popup scroll the popup, never the page behind it,
  // including while the keyboard is up (where iOS ignores the CSS hold).
  useEffect(() => {
    if (!isSideRail) return;
    return installModalTouchGuard(document);
  }, [isSideRail]);

  // Handle openSuite confirmation-gated deep-link weight handoff (/?suiteImport=weight&kg=...&date=...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const parsed = parseSuiteWeightDeepLink(window.location.search);
    if (!parsed) return;
    openWeightPrefill({
      weightKg: parsed.weightKg,
      date: parsed.date,
      source: "openlyft",
    });
    try {
      window.history.replaceState({}, "", window.location.pathname || "/");
    } catch {
      // Ignore history restriction
    }
  }, [openWeightPrefill]);

  // Restore & debounced persist per-route scroll position
  useEffect(() => {
    if (typeof window === "undefined") return;
    const key = `macro_scroll_${pathname}`;
    try {
      const y = parseInt(window.sessionStorage?.getItem(key) ?? "", 10);
      if (Number.isFinite(y) && y > 0) {
        requestAnimationFrame(() => window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior }));
      }
    } catch { /* sessionStorage unavailable */ }

    let timer: number | null = null;
    const persistScroll = () => {
      if (timer !== null) { window.clearTimeout(timer); timer = null; }
      try { window.sessionStorage?.setItem(key, String(Math.round(window.scrollY))); } catch { /* ignore */ }
    };
    const onScroll = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(persistScroll, 250);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", persistScroll);
    return () => {
      persistScroll();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", persistScroll);
    };
  }, [pathname]);

  // Warm-only OPFS catalog worker preload during idle
  useEffect(() => {
    if (typeof window === "undefined" || isTestEnvironment()) return;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const triggerWarm = () => { void initClientCatalogIfCached(); };
    if (typeof win.requestIdleCallback === "function") {
      const id = win.requestIdleCallback(triggerWarm, { timeout: 200 });
      return () => win.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(triggerWarm, 200);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const SYNC_COOLDOWN_MS = 3000;
    const INITIAL_SYNC_TIMEOUT_MS = 8000;
    let lastSyncAttemptAt = 0;

    const canSync = () =>
      !isLocalOnly &&
      !useLoggerStore.getState().syncAuthLocked &&
      isCloudSyncEnabled() &&
      (typeof navigator === "undefined" || navigator.onLine !== false);

    const triggerSync = (force = false) => {
      if (!canSync()) return;
      const now = Date.now();
      if (!force && now - lastSyncAttemptAt < SYNC_COOLDOWN_MS) return;
      lastSyncAttemptAt = now;
      void syncWithCentralDb(db).catch(() => {});
    };

    void (async () => {
      if (canSync()) {
        lastSyncAttemptAt = Date.now();
        let timerId: ReturnType<typeof setTimeout> | null = null;
        try {
          await Promise.race([
            syncWithCentralDb(db).catch((err) => {
              if (typeof navigator === "undefined" || navigator.onLine !== false) {
                console.error("Central DB sync warning:", err);
              }
            }),
            new Promise<void>((resolve) => {
              timerId = setTimeout(resolve, INITIAL_SYNC_TIMEOUT_MS);
            }),
          ]);
        } finally {
          if (timerId !== null) clearTimeout(timerId);
        }
      }
      if (!cancelled) setInitialSyncDone(true);
    })();

    if (isLocalOnly || syncAuthLocked || !isCloudSyncEnabled()) return () => { cancelled = true; };

    const onVisibility = () => {
      if (document.visibilityState === "visible") triggerSync(false);
    };
    const onFocus = () => triggerSync(false);
    const onOnline = () => triggerSync(true);

    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [isLocalOnly, syncAuthLocked]);

  const handleAction = (action: QuickActionType) => {
    triggerHaptic(8);
    setIsDockOpen(false);
    openSheet(action);
    onQuickAction?.(action);
  };

  const openQuickActions = () => { triggerHaptic(10); setIsDockOpen(true); };
  const isSettingsRoute = pathname === "/settings" || pathname.startsWith("/settings/");

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-background text-foreground lg:flex lg:items-start">
      <div
        aria-hidden="true"
        className="fixed top-0 left-0 right-0 z-40 h-[env(safe-area-inset-top)] bg-background/95 pointer-events-none"
      />
      <DesktopSidebar onOpenQuickActions={openQuickActions} onDirectAction={handleAction} />
      <div
        data-testid="app-shell-container"
        data-shell-layout={isSideRail ? "side-rail" : "default"}
        className={`flex-1 min-w-0 w-full lg:w-auto min-h-dvh flex flex-col relative pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] ${
          isSideRail
            ? "pr-[env(safe-area-inset-right)] pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
            : `pr-[env(safe-area-inset-right)] ${
                hasQuickSearchBar
                  ? "pb-[calc(9.5rem+env(safe-area-inset-bottom))] sm:pb-[calc(10rem+env(safe-area-inset-bottom))] lg:pb-8"
                  : "pb-[calc(6.25rem+env(safe-area-inset-bottom))] sm:pb-[calc(6.75rem+env(safe-area-inset-bottom))] lg:pb-8"
              }`
        }`}
      >
        <DesktopTopBar onOpenQuickActions={openQuickActions} onDirectAction={handleAction} />

        {/* Mobile top header with oC brand mark & Settings link */}
        <header className="lg:hidden h-12 border-b border-border flex items-center justify-between px-4 sm:px-6 shrink-0">
          <Link
            href="/"
            onClick={() => triggerHaptic(6)}
            className="inline-flex items-center gap-2 rounded-lg py-1 pr-2"
          >
            <span className="w-6 h-6 rounded-md bg-[var(--macro-calories)] text-primary-foreground flex items-center justify-center text-[10px] font-bold tracking-tight shrink-0">
              oC
            </span>
            <span className="text-sm font-semibold tracking-tight text-foreground">
              openCalory
            </span>
          </Link>

          {!isSettingsRoute && (
            <Link
              href="/settings"
              onClick={() => triggerHaptic(8)}
              aria-label="Settings"
              className="touch-target tactile-press w-8 h-8 rounded-lg liquid-pill-glass flex items-center justify-center text-muted-foreground hover:text-foreground"
            >
              <Settings className="w-4 h-4" aria-hidden="true" />
            </Link>
          )}
        </header>

        {syncAuthLocked && !isLocalOnly && <SyncAuthModal />}
        <OnboardingWizardGate initialSyncDone={initialSyncDone} />

        <AnimatePresence initial={false}>
          <PageTransitionStage
            routeKey={pathname}
            direction={routeDirection}
            className="flex-1 min-w-0 flex flex-col w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-3.5 pb-5 sm:py-6"
          >
            {children}
          </PageTransitionStage>
        </AnimatePresence>

        <UndoToast />
        <CommandPalette />
        {isSideRail ? (
          <SideRailNav onOpenQuickActions={openQuickActions} onDirectAction={handleAction} />
        ) : (
          <BottomNav onOpenQuickActions={openQuickActions} onDirectAction={handleAction} />
        )}
        <QuickActionDock open={isDockOpen} onAction={handleAction} onClose={() => setIsDockOpen(false)} />
        <QuickAddDrawer open={activeSheet === "quick-add"} date={activeDate} mealSlot={activeMealSlot} onClose={closeSheet} />
        <FoodSearchDrawer open={activeSheet === "search"} date={activeDate} mealSlot={activeMealSlot} onClose={closeSheet} />

        {activeSheet === "barcode" && <BarcodeScannerDrawer open date={activeDate} mealSlot={activeMealSlot} onClose={closeSheet} />}
        {activeSheet === "ai-scan" && !isLocalOnly && <AiMealScannerSheet open date={activeDate} mealSlot={activeMealSlot} onClose={closeSheet} />}
        {activeSheet === "meal-ideas" && !isLocalOnly && <AiMealIdeasDrawer open date={activeDate} onClose={closeSheet} />}
        {activeSheet === "weight" && <WeighInDrawer open initialEntry={editingWeight} prefill={prefillWeight} defaultDate={activeDate} onClose={closeSheet} />}
        {editingEntry !== null && <EditLogEntryDrawer entry={editingEntry} onClose={() => setEditingEntry(null)} />}
      </div>
    </div>
  );
}
