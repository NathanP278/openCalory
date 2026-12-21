"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  LayoutGrid,
  Apple,
  Plus,
  UtensilsCrossed,
  TrendingUp,
  Search,
  ScanBarcode,
  Sparkles,
} from "lucide-react";
import { useLoggerStore } from "@/stores/logger-store";
import { useLocalOnlyConfig } from "@/lib/config/local-only";
import {
  EASE_EXPRESSIVE,
  SPRING_PILL,
  isTestEnvironment,
  triggerHaptic,
} from "@/lib/motion";
import type { QuickActionType } from "./quick-action-dock";

export interface BottomNavProps {
  onOpenQuickActions: () => void;
  onDirectAction?: (action: QuickActionType) => void;
}

export interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS_LEFT: NavItem[] = [
  { label: "Dashboard", href: "/", icon: LayoutGrid },
  { label: "Food Log", href: "/log", icon: Apple },
];

const NAV_ITEMS_RIGHT: NavItem[] = [
  { label: "Trends", href: "/trends", icon: TrendingUp },
  { label: "Recipes", href: "/recipes", icon: UtensilsCrossed },
];

/** Primary mobile destinations, shared with the compact side rail. */
export const MOBILE_NAV_ITEMS: readonly NavItem[] = [...NAV_ITEMS_LEFT, ...NAV_ITEMS_RIGHT];

export function isMobileNavItemActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Routes that show the quick food search / barcode / AI scan controls. */
export function hasMobileQuickSearch(pathname: string): boolean {
  return pathname === "/" || pathname.startsWith("/log");
}

export function BottomNav({ onOpenQuickActions, onDirectAction }: BottomNavProps) {
  const pathname = usePathname() ?? "/";
  const setCommandPaletteOpen = useLoggerStore((s) => s.setCommandPaletteOpen);
  const { isLocalOnly } = useLocalOnlyConfig();

  const showQuickSearchBar = Boolean(onDirectAction) && hasMobileQuickSearch(pathname);

  const isItemActive = (href: string) => isMobileNavItemActive(pathname, href);

  const renderNavLink = (item: NavItem) => {
    const Icon = item.icon;
    const active = isItemActive(item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => triggerHaptic(8)}
        className={`touch-target tactile-press relative flex flex-col items-center justify-center flex-1 min-w-0 min-h-[44px] py-1.5 rounded-lg ${
          active
            ? "text-foreground font-semibold"
            : "text-muted-foreground hover:text-foreground"
        }`}
        aria-current={active ? "page" : undefined}
      >
        <span className="relative flex items-center justify-center w-11 h-7 rounded-lg mb-0.5">
          {active && (
            <motion.span
              layoutId="bottom-nav-active-pill"
              transition={SPRING_PILL}
              aria-hidden="true"
              className="absolute inset-0 rounded-lg bg-surface-elevated border border-border-focus/60"
            />
          )}
          <Icon
            aria-hidden="true"
            className={`relative z-10 w-[18px] h-[18px] ${
              active ? "text-[var(--macro-calories)] stroke-[2]" : "stroke-[1.75]"
            }`}
          />
        </span>
        <span className="text-[11px] tracking-tight whitespace-nowrap">
          {item.label}
        </span>
      </Link>
    );
  };

  return (
    <div
      style={{ viewTransitionName: "bottom-chrome" }}
      className="mobile-bottom-chrome fixed bottom-0 left-0 right-0 z-30 pointer-events-none lg:hidden"
    >
      <div aria-hidden="true" className="h-5 bg-gradient-to-t from-background to-transparent" />
      <div className="bg-background">
        {/* Persistent Quick Search Strip on Dashboard & Food Log */}
        <AnimatePresence initial={false}>
          {showQuickSearchBar && onDirectAction && (
            <motion.div
              key="quick-search-strip"
              initial={isTestEnvironment() ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={isTestEnvironment() ? undefined : { opacity: 0, y: 12 }}
              transition={{ duration: 0.24, ease: EASE_EXPRESSIVE }}
            >
              <div className="max-w-2xl mx-auto pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:px-6 pb-2 pointer-events-auto">
                <div className="surface-floating-bar rounded-xl h-11 px-2.5 flex items-center gap-1.5 border border-border">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      onDirectAction("search");
                    }}
                    aria-label="Search for a food"
                    className="tactile-press flex-1 flex items-center gap-2 text-left text-muted-foreground hover:text-foreground transition-colors h-full min-w-0 px-1.5"
                  >
                    <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="text-xs sm:text-sm font-medium truncate">
                      Search for a food
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      setCommandPaletteOpen(true);
                    }}
                    aria-label="Open command palette"
                    className="hidden sm:inline-flex tactile-press items-center gap-1 px-2 py-0.5 rounded-md bg-surface-elevated border border-border text-[10px] font-mono text-muted-foreground hover:text-foreground shrink-0"
                  >
                    <span>⌘K</span>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(8);
                        onDirectAction("barcode");
                      }}
                      aria-label="Open barcode camera"
                      className="touch-target tactile-press min-w-[40px] min-h-[40px] sm:min-w-0 sm:px-2.5 sm:h-8 rounded-lg flex items-center justify-center gap-1.5 text-muted-foreground hover:text-foreground hover:bg-surface-elevated"
                    >
                      <ScanBarcode className="w-4 h-4" aria-hidden="true" />
                      <span className="hidden sm:inline text-[11px] font-medium">
                        Barcode
                      </span>
                    </button>
                    {!isLocalOnly && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(8);
                          onDirectAction("ai-scan");
                        }}
                        aria-label="Open photo scanner"
                        className="touch-target tactile-press min-w-[40px] min-h-[40px] sm:min-w-0 sm:px-2.5 sm:h-8 rounded-lg flex items-center justify-center gap-1.5 text-foreground hover:bg-surface-elevated"
                      >
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                        <span className="hidden sm:inline text-[11px] font-semibold">
                          AI Scan
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Matte Floating Bottom Navigation Dock matching openLyft */}
        <div className="pb-[max(0.6rem,env(safe-area-inset-bottom))] pt-0.5 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:px-6">
          <nav
            data-testid="bottom-nav"
            aria-label="Bottom"
            className="pointer-events-auto max-w-2xl mx-auto bg-surface-card border border-border surface-floating-bar rounded-2xl"
          >
            <div className="h-[60px] px-2 sm:px-3.5 flex items-center justify-between gap-1">
              <div className="flex items-center gap-0.5 flex-1 justify-around min-w-0">
                {NAV_ITEMS_LEFT.map(renderNavLink)}
              </div>

              <div className="px-2 sm:px-3 shrink-0">
                <button
                  type="button"
                  onClick={onOpenQuickActions}
                  aria-label="Open quick actions"
                  className="touch-target w-11 h-11 rounded-xl liquid-pill-primary flex items-center justify-center"
                >
                  <Plus className="w-5 h-5 stroke-[2.25]" aria-hidden="true" />
                </button>
              </div>

              <div className="flex items-center gap-0.5 flex-1 justify-around min-w-0">
                {NAV_ITEMS_RIGHT.map(renderNavLink)}
              </div>
            </div>
          </nav>
        </div>
      </div>
    </div>
  );
}
