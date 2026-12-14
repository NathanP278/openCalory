---
version: 1
slug: "src-app-page-tsx"
primary_target: "src/app/page.tsx"
related_targets: ["src/app/globals.css","src/components/shell/app-shell.tsx","src/app/log/page.tsx","src/app/trends/page.tsx","src/app/recipes/page.tsx","src/app/settings/page.tsx"]
---

# Surface Brief: openCalory App Shell & Core Routes

- **Scope:** Full application shell (`src/app/globals.css`, `src/app/layout.tsx`, `src/components/shell/*`) and all five core routes (`/`, `/log`, `/trends`, `/recipes`, `/settings`) plus modals, drawers, and onboarding.
- **Visitor mode:** Operate
- **Audience & job:** Lifters, athletes, and everyday nutrition trackers logging meals offline in seconds on mobile and reviewing daily macros, micronutrients, weight EMA, adaptive TDEE, and openSuite training context on desktop/tablet.
- **Constraints:** Preserve adherence-neutral telemetry (no red alarms for surplus), 5-color semantic nutrient palette (Cobalt calories, Coral protein, Emerald carbs, Amber fat, Violet fiber), WCAG 2.1 AA contrast, Tier 1/Tier 2 blur boundary (`glass-performance.test.ts`), and full offline-first reliability.

## Direction contract

- **THESIS:** Replace legacy volumetric 3D-bevel Liquid Glass with openLyft's sibling **Obsidian Precision** operating interface—matte `#09090b` dark / `#f6f7f9` light surfaces, crisp `1px` hairlines, docked `232px` left sidebar + `h-14` edge-to-edge sticky top bar, and quiet data-first nutrition cards that refuse glossy pill clutter and radial ambient blobs.
- **OWN-WORLD:** Pure matte obsidian `#09090b` canvas (`#f6f7f9` light), `#0c0d10` docked rail (`#ffffff` light), `#111216` flat cards (`#ffffff` light), `#0d0e12` recessed wells (`#f0f2f5` light), `#181a20` elevated hover/active (`#e8ecf2` light), crisp `rounded-xl` cards / `rounded-lg` controls / `rounded-md` chips, Geist + Geist Mono with `tabular-nums`, solid high-contrast `#ffffff`/`#09090b` primary CTA, and openCalory's 5-color semantic nutrient palette reserved strictly for data signal.
- **STORY:** Users land on an uncluttered daily cockpit with instant search (`⌘K`), Barcode, AI Scan, and Log Food access, immediate calorie/macro/training-day telemetry, zero visual fatigue across desktop and one-handed mobile, and effortless openSuite sync with openLyft.
- **FIRST VIEWPORT:** Docked `232px` sidebar (`oC` cobalt monogram, `NUTRITION` / `ANALYTICS` / `SYSTEM` nav) + `h-14` sticky top bar (`Quick jump… ⌘K`, state-aware `+ Log Food`, Theme toggle) framing the Dashboard header (date navigation + optional openLyft `Trained today` pill) above the 12-column macro/habits bento and quick tools.
- **FORM:** seed: none (pinned) "i updated from the bad ugly liquid glass design here from openCalory to a more modern slick and clean ui design [openLyft Obsidian Precision], please adapt that same ui design to openCalory, use impeccable too"
- **FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
