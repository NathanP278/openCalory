"use client";

import { useSyncExternalStore } from "react";
import {
  getSideRailActive,
  getSideRailServerSnapshot,
  subscribeSideRail,
} from "@/lib/layout/side-rail";

/**
 * True while the shell should show the compact right-side rail instead of the
 * mobile bottom bars. Always false during SSR and on the first hydration pass.
 */
export function useSideRailLayout(): boolean {
  return useSyncExternalStore(subscribeSideRail, getSideRailActive, getSideRailServerSnapshot);
}
