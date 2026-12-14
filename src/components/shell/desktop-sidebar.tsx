"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutGrid,
  Apple,
  TrendingUp,
  UtensilsCrossed,
  Settings,
} from "lucide-react";
import { useLoggerStore } from "@/stores/logger-store";
import { triggerHaptic } from "@/lib/motion";
import type { QuickActionType } from "./quick-action-dock";

export interface DesktopSidebarProps {
  onOpenQuickActions?: () => void;
  onDirectAction?: (action: QuickActionType) => void;
}

interface SidebarNavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface SidebarSection {
  title: string;
  items: SidebarNavItem[];
}

const SIDEBAR_SECTIONS: SidebarSection[] = [
  {
    title: "Nutrition",
    items: [
      { label: "Dashboard", href: "/", icon: LayoutGrid },
      { label: "Food Log", href: "/log", icon: Apple },
      { label: "Recipes", href: "/recipes", icon: UtensilsCrossed },
    ],
  },
  {
    title: "Analytics",
    items: [{ label: "Trends", href: "/trends", icon: TrendingUp }],
  },
  {
    title: "System",
    items: [{ label: "Settings", href: "/settings", icon: Settings }],
  },
];

export function DesktopSidebar({
  onOpenQuickActions: _onOpenQuickActions,
  onDirectAction: _onDirectAction,
}: DesktopSidebarProps) {
  void _onOpenQuickActions;
  void _onDirectAction;
  const pathname = usePathname() ?? "/";
  const setCommandPaletteOpen = useLoggerStore((s) => s.setCommandPaletteOpen);
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);

  const isItemActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  if (!isDesktop) {
    return (
      <aside
        data-testid="desktop-sidebar"
        aria-hidden="true"
        className="hidden lg:flex lg:flex-col lg:w-[232px] lg:shrink-0 lg:sticky lg:top-0 lg:h-dvh bg-[var(--surface-sidebar)] border-r border-border"
      />
    );
  }

  return (
    <aside
      data-testid="desktop-sidebar"
      aria-label="Primary"
      style={{ viewTransitionName: "desktop-sidebar" }}
      className="hidden lg:flex lg:flex-col lg:w-[232px] lg:shrink-0 lg:sticky lg:top-0 lg:h-dvh bg-[var(--surface-sidebar)] border-r border-border justify-between"
    >
      <div className="flex flex-col min-h-0">
        {/* Brand header aligned to 56px top bar */}
        <div className="h-14 border-b border-border px-4 flex items-center shrink-0">
          <Link
            href="/"
            onClick={() => triggerHaptic(6)}
            className="flex items-center gap-2.5 min-w-0 rounded-lg py-1 pr-2 hover:opacity-90 transition-opacity"
          >
            <span className="w-7 h-7 rounded-lg bg-[var(--macro-calories)] text-primary-foreground flex items-center justify-center text-xs font-bold tracking-tight shrink-0">
              oC
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold tracking-tight text-foreground leading-none">
                openCalory
              </div>
              <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground mt-0.5 truncate">
                Nutrition Log
              </div>
            </div>
          </Link>
        </div>

        {/* Grouped Navigation matching openLyft Obsidian Precision */}
        <nav aria-label="Sidebar" className="p-3 space-y-5 overflow-y-auto">
          {SIDEBAR_SECTIONS.map((section) => (
            <div key={section.title} className="space-y-1">
              <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/75">
                {section.title}
              </div>
              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const active = isItemActive(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => triggerHaptic(6)}
                      aria-current={active ? "page" : undefined}
                      className={`tactile-press flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-colors ${
                        active
                          ? "bg-surface-elevated text-foreground font-semibold"
                          : "text-muted-foreground hover:text-foreground hover:bg-surface-elevated/60 font-medium"
                      }`}
                    >
                      <Icon
                        aria-hidden="true"
                        className={`w-4 h-4 shrink-0 ${
                          active ? "text-[var(--macro-calories)] stroke-[2]" : "stroke-[1.75]"
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      {/* Quiet Footer */}
      <button
        type="button"
        onClick={() => {
          triggerHaptic(6);
          setCommandPaletteOpen(true);
        }}
        className="border-t border-border px-4 py-3 text-[11px] text-muted-foreground hover:text-foreground flex items-center justify-between transition-colors"
      >
        <span>Local-first PWA</span>
        <span className="font-mono text-[10px] text-muted-foreground/80">⌘K</span>
      </button>
    </aside>
  );
}
