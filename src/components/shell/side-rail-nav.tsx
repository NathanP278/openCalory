"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { Plus, Search, ScanBarcode, Sparkles } from "lucide-react";
import { useLocalOnlyConfig } from "@/lib/config/local-only";
import { SPRING_PILL, SPRING_SNAPPY, triggerHaptic } from "@/lib/motion";
import { MOBILE_NAV_ITEMS, hasMobileQuickSearch, isMobileNavItemActive } from "./bottom-nav";
import type { QuickActionType } from "./quick-action-dock";

export interface SideRailNavProps {
  onOpenQuickActions: () => void;
  onDirectAction: (action: QuickActionType) => void;
}

const RAIL_BUTTON =
  "touch-target tactile-press relative w-11 h-11 shrink-0 rounded-full flex items-center justify-center";

function RailDivider() {
  return <div aria-hidden="true" className="w-6 h-px shrink-0 bg-border" />;
}

/**
 * Compact rail used instead of the mobile bottom bars when the OS reserves a
 * right-hand status column (`html.side-rail`). It sits inside that column —
 * centred on `env(safe-area-inset-right)` and anchored to the column's foot,
 * like a native vertical tab bar — and never reaches into the top of the
 * column (`--side-rail-status-clearance`), which belongs to the camera, clock
 * and status icons. Quick actions sit above the tabs; tabs are at the foot.
 * Spacing is kept tight so all eight 44px targets fit below the allowance on
 * the cover and in unfolded landscape without scrolling.
 *
 * Its top and bottom are set in globals.css (`.side-rail-chrome`) from the
 * visible area, not the layout viewport, so it stays put while the page
 * scrolls even when iOS leaves the two out of step.
 *
 * If the column is reported but hidden from the page (`html.side-rail-edge`),
 * globals.css moves the rail just inside the usable edge instead.
 */
export function SideRailNav({ onOpenQuickActions, onDirectAction }: SideRailNavProps) {
  const pathname = usePathname() ?? "/";
  const { isLocalOnly } = useLocalOnlyConfig();
  const showQuickSearch = hasMobileQuickSearch(pathname);

  const runAction = (action: QuickActionType) => {
    triggerHaptic(8);
    onDirectAction(action);
  };

  return (
    <div
      data-testid="side-rail"
      style={{ viewTransitionName: "bottom-chrome" }}
      className="side-rail-chrome fixed z-40 flex flex-col justify-end pointer-events-none lg:hidden w-[var(--side-rail-width)] right-[calc((env(safe-area-inset-right)-var(--side-rail-width))/2)]"
    >
      <div className="pointer-events-auto w-full max-h-full overflow-y-auto overscroll-contain [scrollbar-width:none] bg-surface-card border border-border surface-floating-bar rounded-[1.75rem] py-1 flex flex-col items-center gap-0.5">
        {showQuickSearch && (
          <>
            <button
              type="button"
              onClick={() => runAction("search")}
              aria-label="Search for a food"
              title="Search for a food"
              className={`${RAIL_BUTTON} text-muted-foreground hover:text-foreground hover:bg-surface-sub`}
            >
              <Search className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => runAction("barcode")}
              aria-label="Open barcode camera"
              title="Barcode"
              className={`${RAIL_BUTTON} text-muted-foreground hover:text-foreground hover:bg-surface-sub`}
            >
              <ScanBarcode className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
            {!isLocalOnly && (
              <button
                type="button"
                onClick={() => runAction("ai-scan")}
                aria-label="Open photo scanner"
                title="AI Scan"
                className={`${RAIL_BUTTON} text-foreground hover:bg-surface-sub`}
              >
                <Sparkles className="w-[18px] h-[18px]" aria-hidden="true" />
              </button>
            )}
            <RailDivider />
          </>
        )}

        <motion.button
          type="button"
          onClick={onOpenQuickActions}
          aria-label="Open quick actions"
          whileTap={{ scale: 0.93 }}
          transition={SPRING_SNAPPY}
          className="group touch-target w-11 h-11 shrink-0 rounded-full liquid-pill-primary flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
        >
          <Plus className="w-5 h-5 stroke-[2.5]" aria-hidden="true" />
        </motion.button>

        <RailDivider />

        <nav aria-label="Side Navigation" data-testid="side-rail-nav" className="flex flex-col items-center">
          {MOBILE_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isMobileNavItemActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => triggerHaptic(8)}
                aria-label={item.label}
                title={item.label}
                aria-current={active ? "page" : undefined}
                className={`${RAIL_BUTTON} ${
                  active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="side-rail-active-pill"
                    transition={SPRING_PILL}
                    aria-hidden="true"
                    className="absolute inset-1 rounded-full bg-foreground/14 border border-border-focus liquid-glass-active-pill"
                  />
                )}
                <Icon
                  aria-hidden="true"
                  className={`relative z-10 w-[19px] h-[19px] ${active ? "stroke-[2.25]" : "stroke-[1.75]"}`}
                />
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
