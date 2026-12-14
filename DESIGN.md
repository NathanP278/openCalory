---
name: openCalory
description: Obsidian Precision operating interface for offline-first, adherence-neutral calorie and macro telemetry.
colors:
  action-primary: "#ffffff"
  action-primary-ink: "#09090b"
  calorie-cobalt: "#6c8eff"
  calorie-cobalt-light: "#4f6fe6"
  protein-coral: "#e56b4e"
  protein-coral-light: "#d45338"
  carbs-emerald: "#4caf79"
  carbs-emerald-light: "#2e965e"
  fat-amber: "#e8c547"
  fat-amber-light: "#b08206"
  fiber-violet: "#9f85ff"
  fiber-violet-light: "#7c5ce6"
  neutral-surplus: "#8b909a"
  neutral-surplus-light: "#525c6b"
  obsidian-canvas: "#09090b"
  obsidian-rail: "#0c0d10"
  obsidian-well: "#0d0e12"
  obsidian-card: "#111216"
  obsidian-secondary: "#16181e"
  obsidian-elevated: "#181a20"
  ink-primary: "#fafafa"
  border-default: "rgba(255, 255, 255, 0.08)"
  border-subtle: "rgba(255, 255, 255, 0.06)"
  border-hairline: "rgba(255, 255, 255, 0.11)"
  border-focus: "rgba(255, 255, 255, 0.20)"
  track-dark: "rgba(255, 255, 255, 0.08)"
  scrim-dark: "rgba(0, 0, 0, 0.78)"
  focus-ring: "rgba(108, 142, 255, 0.75)"
  daylight-canvas: "#f6f7f9"
  daylight-card: "#ffffff"
  daylight-well: "#f0f2f5"
  daylight-elevated: "#e8ecf2"
  border-light: "rgba(15, 23, 42, 0.09)"
  border-hairline-light: "rgba(15, 23, 42, 0.12)"
  border-focus-light: "rgba(15, 23, 42, 0.24)"
typography:
  display:
    fontFamily: "Geist, ui-sans-serif, system-ui, -apple-system, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.025em"
    fontFeature: "cv02, cv03, cv04, cv11, tnum"
  headline:
    fontFamily: "Geist, ui-sans-serif, system-ui, -apple-system, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Geist, ui-sans-serif, system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Geist, ui-sans-serif, system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "Geist, ui-sans-serif, system-ui, -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.33
    letterSpacing: "0em"
  mono:
    fontFamily: "Geist Mono, ui-monospace, SFMono-Regular, monospace"
    fontSize: "0.625rem"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "0em"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  2xl: "16px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "20px"
  xl: "24px"
  2xl: "32px"
  topbar: "56px"
  sidebar: "232px"
components:
  button-primary:
    backgroundColor: "{colors.action-primary}"
    textColor: "{colors.action-primary-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    padding: "0 14px"
    height: "36px"
  button-secondary:
    backgroundColor: "{colors.obsidian-card}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    padding: "0 12px"
    height: "36px"
  button-secondary-hover:
    backgroundColor: "{colors.obsidian-elevated}"
    textColor: "{colors.ink-primary}"
  button-fab:
    backgroundColor: "{colors.action-primary}"
    textColor: "{colors.action-primary-ink}"
    rounded: "{rounded.xl}"
    size: "44px"
  card-matte:
    backgroundColor: "{colors.obsidian-card}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.xl}"
    padding: "20px"
  card-interactive-hover:
    backgroundColor: "{colors.obsidian-elevated}"
    textColor: "{colors.ink-primary}"
  input-well:
    backgroundColor: "{colors.obsidian-well}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    padding: "8px 12px"
  segmented-track:
    backgroundColor: "{colors.obsidian-well}"
    rounded: "{rounded.lg}"
    padding: "4px"
  segmented-active:
    backgroundColor: "{colors.obsidian-elevated}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "6px 12px"
  badge-training-day:
    backgroundColor: "{colors.obsidian-well}"
    textColor: "{colors.neutral-surplus}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "4px 10px"
  nav-sidebar-item:
    textColor: "{colors.neutral-surplus}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    padding: "8px 10px"
  nav-sidebar-item-active:
    backgroundColor: "{colors.obsidian-elevated}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    padding: "8px 10px"
  topbar-command-trigger:
    backgroundColor: "{colors.obsidian-well}"
    textColor: "{colors.neutral-surplus}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    padding: "0 12px"
    height: "36px"
    width: "256px"
---

# Design System: openCalory

## Overview

**Creative North Star: "The Obsidian Precision Cockpit"**

openCalory shares the **Obsidian Precision** operating interface of its sibling strength tracker **openLyft**: a quiet, matte, instrument-grade workspace built for sub-10ms daily logging on mobile and calm multi-column nutrition review on desktop. The visual field strips away decorative chrome—no volumetric 3D glass bevels, no radial ambient glow blobs, and no red-alert diet-culture guilt—so calories, macronutrients, micronutrients, weight EMA, and openSuite training context read at a glance.

Dark obsidian is the default ground, stepping cleanly through four matte tonal planes separated by `1px` translucent hairlines; light mode mirrors the exact same structural rhythm on cool daylight slate-paper. Chrome stays strictly achromatic so openCalory's five semantic nutrient hues act as unmistakable data signal rather than background decoration.

**Key Characteristics:**
- Matte tonal surface layering (`#09090b` dark / `#f6f7f9` light) with crisp `1px` hairlines and zero ambient glow blobs.
- Monochrome high-contrast primary actions (`#ffffff` on dark, `#09090b` on light) paired with a five-color semantic nutrient palette reserved for telemetry.
- Adherence-neutral surplus presentation (`#8b909a` dark / `#525c6b` light)—never punitive red alarms or guilt states.
- Full-height docked desktop rail (`232px`) + edge-to-edge sticky top bar (`56px`), collapsing to a floating mobile bottom dock with a context-aware quick-search strip.
- Geist and Geist Mono typography with `tabular-nums` locked across every numeric readout, arc, bar, and table.

## Colors

An achromatic obsidian-to-slate structural shell paired with a five-color semantic nutrient palette calibrated separately for dark and light WCAG AA legibility.

### Primary
- **Action Primary** (`#ffffff` dark / `#09090b` light): Solid monochrome fill for primary CTAs (`+ Log Food`, `Sync Now`, `Set My Targets`, mobile FAB). Reverses polarity cleanly between dark and light themes so the primary action never competes with nutrient colors.
- **Calorie Cobalt** (`#6c8eff` dark / `#4f6fe6` light): Primary brand and energy accent. Used for the `oC` monogram badge, calorie hero arc, active navigation icons, focus rings (`rgba(108, 142, 255, 0.75)`), native input accent/caret, text selection tint, and openSuite link iconography.

### Secondary
- **Protein Coral** (`#e56b4e` dark / `#d45338` light): Protein progress bars, weekly macro columns, and legend markers.
- **Carbs Emerald** (`#4caf79` dark / `#2e965e` light): Carbohydrate telemetry bars plus subtle positive system indicators (`Training targets` badge tint, `Auto-sync active` pill).
- **Fat Amber** (`#e8c547` dark / `#b08206` light): Dietary fat progress fills and legend markers, darkened to ochre in light mode to maintain contrast on white cards.
- **Fiber Violet** (`#9f85ff` dark / `#7c5ce6` light): Fiber progress fills and micronutrient/fiber callouts.

### Neutral
- **Obsidian Canvas / Daylight Canvas** (`#09090b` dark / `#f6f7f9` light): Root application background and theme-color chrome.
- **Obsidian Rail / Daylight Sidebar** (`#0c0d10` dark / `#ffffff` light): Full-height docked desktop navigation rail.
- **Obsidian Well / Daylight Well** (`#0d0e12` dark / `#f0f2f5` light): Recessed input wells, segmented-control tracks, status badges, and nested sub-panels inside cards.
- **Obsidian Card / Daylight Card** (`#111216` dark / `#ffffff` light): Primary matte card, popover, and sheet fill.
- **Obsidian Elevated / Daylight Elevated** (`#181a20` dark / `#e8ecf2` light): Hover surface for interactive cards/buttons, active sidebar items, active segmented thumbs in dark mode, and `kbd` shortcut pills.
- **Primary Ink** (`#fafafa` dark / `#09090b` light): Headings, primary body text, and numeric readouts.
- **Neutral Surplus & Muted Ink** (`#8b909a` dark / `#525c6b` light): Secondary labels, metadata, inactive navigation items, and adherence-neutral over-target indicators (`--neutral-over` and `--destructive`).
- **Hairline Borders** (`rgba(255, 255, 255, 0.08)` default, `0.11` hairline, `0.20` focus in dark; `rgba(15, 23, 42, 0.09)` default, `0.12` hairline, `0.24` focus in light): Crisp structural delineation on flat surfaces.
- **Progress Track** (`rgba(255, 255, 255, 0.08)` dark / `rgba(15, 23, 42, 0.09)` light): Unfilled background for the calorie arc, macro bars, and range sliders.

### Named Rules
**The Adherence-Neutral Rule.** Over-target calories and macros never turn red. Surplus states use Neutral Surplus (`#8b909a` / `#525c6b`) with explicit `+` delta signifiers so telemetry informs without guilt.

**The Signal-Only Chroma Rule.** The five nutrient hues appear exclusively on data visualizations, nutrient legends, active nav icons, and compact status badges—never as full-card tinted fills or decorative page gradients.

## Typography

**Display Font:** Geist (fallback: `ui-sans-serif, system-ui, -apple-system, sans-serif`)
**Body Font:** Geist (fallback: `ui-sans-serif, system-ui, -apple-system, sans-serif`)
**Label/Mono Font:** Geist Mono (fallback: `ui-monospace, SFMono-Regular, monospace`)

**Character:** Geometric neo-grotesque clarity with OpenType stylistic alternates (`"cv02", "cv03", "cv04", "cv11"`) enabled globally on `body`, paired with Geist Mono for keyboard hints (`⌘K`) and technical endpoint paths. Headings apply `text-wrap: balance`; paragraphs apply `text-wrap: pretty`.

### Hierarchy
- **Display** (700, `1.875rem`–`2.25rem` container-scaled, line-height `1.05`–`1.08`, tracking `-0.025em`): Central calorie readout inside the Daily Nutrition Hero arc; automatically steps down to `1.375rem`–`1.625rem` when digit length reaches 6+ characters (`data-digits="long"`).
- **Headline** (700, `1.5rem` mobile / `1.875rem` desktop, line-height `1.2`, tracking `-0.025em`): Route-level `<h1>` titles (`Dashboard`, `Food Log`, `Trends`, `Recipes`, `Settings`).
- **Title** (700 or 600, `0.875rem`–`1rem`, line-height `1.35`, tracking `-0.02em`): Card headers (`Daily Nutrition`, `openSuite Link (openLyft)`) and modal titles (`Sign in to Cloud Sync`).
- **Body** (400–500, `0.875rem` default / `0.75rem` dense card copy, line-height `1.5`): Settings descriptions, food rows, and modal guidance. On coarse-pointer devices, form inputs enforce `max(16px, 1rem)` to prevent iOS auto-zoom.
- **Label** (500–600, `0.6875rem`–`0.8125rem`, line-height `1.25`–`1.33`): Sidebar navigation links (`13px`), top-bar buttons and segmented controls (`12px`), bottom-nav labels and compact badges (`11px`), and sidebar group headers (`10px` uppercase, `0.05em` tracking).
- **Mono** (500, `0.625rem`–`0.75rem`, line-height `1.2`): `⌘K` keycaps, API endpoints (`POST /api/suite/bridge`), and environment variable names.

### Named Rules
**The Tabular Telemetry Rule.** Every calorie count, macro ratio, weight readout, working-set count, and timestamp uses `font-variant-numeric: tabular-nums` so live animations and date changes never cause horizontal jitter.

## Layout

openCalory uses an asymmetric desktop shell that collapses cleanly into a thumb-first mobile PWA:

- **Desktop (`>= 1024px`):** A full-height sticky left sidebar (`232px` wide, `1px` right hairline) paired with a sticky edge-to-edge top utility bar (`56px` tall, `1px` bottom hairline). Main route content sits inside a centered `max-w-[1280px]` container with `32px` horizontal padding and `24px` vertical padding.
- **Tablet & Mobile (`< 1024px`):** The sidebar and desktop top bar hide; a `56px` mobile header displays the `oC` monogram wordmark and Settings shortcut, while a floating bottom navigation dock (`60px` tall, `max-w-2xl`) anchors above the home indicator with safe-area padding (`env(safe-area-inset-*)`). On `/` and `/log`, a compact `44px` quick-search strip floats `8px` above the dock and hides cleanly when the on-screen virtual keyboard opens (`html.keyboard-open`).
- **Dashboard Bento Grid:** A 12-column responsive grid (`gap: 16px` mobile, `20px` tablet/desktop) pairing the Daily Nutrition Hero (`md:col-span-6 lg:col-span-5`) beside Habits & Analytics (`md:col-span-6 lg:col-span-7`), followed by a 7/5 lower split for quick tools, micronutrients, and diary entries.
- **Container-Responsive Hero:** The Daily Nutrition card declares `container: hero / inline-size`, scaling its arc box (`156px` → `184px` at `340px` → `210px` at `420px`) and switching the 7-day summary from a 4-column bottom strip to a right-hand vertical column at `>= 360px`.
- **Touch & Virtual Viewport Hygiene:** Coarse-pointer interactive controls expand invisible hit areas to at least `44px × 44px` via `.touch-target::after`. Long food-search lists apply `content-visibility: auto; contain-intrinsic-size: auto 76px` for 60fps scrolling.

## Elevation & Depth

Depth is communicated primarily through matte tonal steps and `1px` hairlines rather than drop shadows. Standard cards, pills, inputs, and docked chrome sit completely flat at rest (`box-shadow: none`, `backdrop-filter: none`). True shadows and frosted backdrop blur are restricted strictly to transient floating chrome and modal sheets.

### Shadow Vocabulary
- **Ambient Floating** (`box-shadow: 0 12px 32px -8px rgba(0, 0, 0, 0.58)` dark; `0 10px 28px -8px rgba(15, 23, 42, 0.12)` light): Applied to the floating mobile bottom dock and quick-search strip (`backdrop-filter: blur(14px)` at 96% card opacity).
- **Elevated Sheet** (`box-shadow: 0 24px 64px -16px rgba(0, 0, 0, 0.75)` dark; `0 20px 54px -14px rgba(15, 23, 42, 0.18)` light): Applied to modal dialogs, drawers, and command palettes (`backdrop-filter: blur(16px)` at 98% card opacity) above a solid opaque-tinted scrim (`rgba(0, 0, 0, 0.78)` dark / `rgba(9, 9, 11, 0.50)` light) with zero scrim blur.
- **Light Segmented Lift** (`box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08), 0 0 0 1px rgba(15, 23, 42, 0.07)`): Subtle crisp elevation used exclusively in light mode to lift the white active thumb off the `#f0f2f5` segmented track.

### Named Rules
**The Two-Tier Surface Rule.** Only Tier 1 floating chrome (modal sheets and the mobile bottom dock/search bar) may use `backdrop-filter`, and live blur automatically disables while a mobile keyboard is open (`html.keyboard-open`). All Tier 2 cards, pills, buttons, and inputs remain strictly matte with zero `backdrop-filter` and zero 3D bevels.

## Shapes

Obsidian Precision favors crisp, engineered corners scaled proportionally to element size—rejecting bubbly pill buttons on rectangular controls while preserving full capsules strictly for linear telemetry tracks.

- **Cards & Modal Sheets (`12px` / `rounded-xl`):** Every dashboard card, settings panel, banner, quick-tool tile, mobile quick-search strip, mobile FAB, and dialog container.
- **Controls & Navigation (`8px` / `rounded-lg`):** Primary and secondary buttons, recessed text inputs, segmented-control outer tracks, sidebar links, icon wells, and the `28px × 28px` `oC` monogram badge.
- **Chips, Badges & Active Thumbs (`6px` / `rounded-md`):** `TrainingDayBadge`, tier status pills, date selector chips, and the gliding thumb inside segmented controls.
- **Micro Indicators (`4px` / `rounded-sm`):** `⌘K` keycaps, inline code badges, and 7-day mini vertical macro bars.
- **Floating Mobile Dock (`16px` / `rounded-2xl`):** Outer capsule frame for the mobile bottom navigation bar.
- **Linear Progress & Sliders (`9999px` / `rounded-full`):** Reserved exclusively for macro progress bars, calorie arc round linecaps, and `<input type="range">` tracks and thumbs.
- **Iconography:** Lucide stroke icons uniformly set to `1.75px` stroke width (`2px` when active in navigation, `2.25px` on `+` primary action triggers).

## Components

### Buttons
Crisp, tactile, rectangular-radius controls (`8px` standard, `12px` mobile FAB) that scale gently to `0.98` on press and respect `prefers-reduced-motion`.
- **Shape:** Gently rounded rectangle (`8px` radius, `36px` standard height / `40px` full-width modal button).
- **Primary:** Solid `#ffffff` fill with `#09090b` bold ink in dark mode (inverted in light mode), transparent `1px` border, `0 14px` horizontal padding. Hover reduces opacity to `0.9`.
- **Secondary:** Matte card fill (`#111216` / `#ffffff`) with `1px` default hairline border and `0 12px` padding. Hover lifts fill to elevated surface (`#181a20` / `#e8ecf2`) and border to focus hairline.
- **Ghost / Icon:** Transparent fill at rest (`32px`–`36px` square, `8px` radius); hover fills elevated surface and shifts icon from muted to primary ink.
- **Focus:** `2px solid rgba(108, 142, 255, 0.75)` outline with `2px` offset (`:focus-visible`).

### Chips & Status Badges
Quiet, low-profile metadata containers that pair recessed surfaces with sparse semantic text accents.
- **Style:** Recessed well (`#0d0e12` / `#f0f2f5`) with `1px` default hairline border, `6px` radius, `4px 10px` (or `2px 8px`) padding, and `11px` medium/semibold typography.
- **State:** Informational by default; active tier or training-target status uses Calorie Cobalt or Carbs Emerald text (with `15%` tint fill for nested sub-tags like `Training targets`).

### Cards / Containers
Flat matte panels anchored by hairline borders instead of heavy shadows.
- **Corner Style:** `12px` radius (`rounded-xl`).
- **Background:** `#111216` dark / `#ffffff` light, with nested sub-panels stepping down into `#0d0e12` dark / `#f0f2f5` light wells (`8px` radius).
- **Shadow Strategy:** Flat at rest (`box-shadow: none`); interactive cards transition border to focus hairline and background to elevated surface on pointer hover, compressing to `0.99` on active press.
- **Border:** `1px solid` default hairline.
- **Internal Padding:** `16px` mobile (`p-4`), `20px` tablet/standard (`p-5`), `24px` desktop hero (`p-6`).

### Inputs / Fields
Recessed matte wells that signal focus through border luminance rather than noisy glows.
- **Style:** `#0d0e12` dark / `#f0f2f5` light background, `1px solid` default border, `8px` radius, `8px 12px` padding, `12px` text (`16px` minimum on coarse pointers).
- **Focus:** Border shifts smoothly (`150ms ease`) to focus hairline (`rgba(255, 255, 255, 0.20)` dark / `rgba(15, 23, 42, 0.24)` light) plus keyboard `:focus-visible` cobalt ring.
- **Range Sliders:** `6px` full-radius track (`--surface-track`) with an `18px` solid primary circular thumb.

### Navigation
Dual-surface navigation built for zero-latency route switching with directional view transitions (`forward` / `backward`).
- **Desktop Sidebar (`232px`):** Sticky full-height rail on `#0c0d10` (`#ffffff` light) topped by a `56px` brand header (`oC` cobalt `28px` square + `openCalory` / `Nutrition Log`), grouped into `Nutrition`, `Analytics`, and `System` (`10px` uppercase section titles). Active links sit on elevated surface with semibold primary ink and a Calorie Cobalt `2px`-stroke icon; footer button opens the `⌘K` command palette.
- **Desktop Top Bar (`56px`):** Edge-to-edge sticky bar carrying the `256px` recessed `Quick jump… ⌘K` trigger on the left, and `Barcode`, optional `AI Scan`, monochrome `+ Log Food`, and Theme cycle (`dark` / `light` / `system`) controls on the right.
- **Mobile Bottom Dock (`< 1024px`):** Floating `16px`-radius Tier 1 bar (`60px` tall) splitting four route links around a centered `44px × 44px` `12px`-radius monochrome `+` FAB, with a spring-gliding active pill (`SPRING_PILL`: stiffness `350`, damping `28`, mass `0.88`).

### Daily Nutrition Hero & Segmented Control
The signature dashboard module (`MacroBentoGrid`) pairs a 240° rounded-cap SVG calorie arc (Calorie Cobalt over neutral track) flanked by tabular remaining/surplus and target counts, three animated horizontal macro bars (`Protein`, `Fat`, `Carbs`), and a fiber line. Two spring-gliding `SegmentedControl` switches toggle `Today` / `7-Day` views (also touch-swipeable) and `Consumed` / `Remaining` display modes without leaving the card.

### openSuite Training-Day Badge & Bridge Panel
When sibling **openLyft** records a workout on the viewed date, `TrainingDayBadge` renders a compact `6px`-radius well beneath the Dashboard date bar showing a Cobalt `Dumbbell` icon, `Trained today`, workout name, working-set count, and an optional emerald `Training targets` tag when macro cycling is active. In Settings, `SuiteBridgePanel` presents the active sync tier (`Tier 1 · Shared Turso DB`, `Tier 2 · REST Bridge Ready`, or `Tier 3 · Local File Handoff`) inside a standard matte card with recessed status wells and mono endpoint tags.

## Do's and Don'ts

### Do:
- **Do** use matte tonal layering (`#09090b` → `#0c0d10` → `#111216` → `#181a20` in dark; `#f6f7f9` → `#f0f2f5` → `#ffffff` → `#e8ecf2` in light) with crisp `1px` hairlines for all Tier 2 cards, pills, and inputs.
- **Do** reserve the five semantic nutrient hues strictly for telemetry bars, arcs, legends, active navigation icons, and compact status indicators.
- **Do** display calorie and macro surpluses in Neutral Surplus (`#8b909a` / `#525c6b`) with an explicit `+` delta rather than punitive warning colors.
- **Do** apply `tabular-nums` to every numeric value, enforce `>= 44px` hit areas on coarse pointers, and disable transitions/transforms under `prefers-reduced-motion: reduce`.
- **Do** preserve the Tier 1 / Tier 2 blur boundary: allow `backdrop-filter` only on floating sheets and the mobile bottom bar, and strip live blur when `html.keyboard-open` is active.

### Don't:
- **Don't** reintroduce legacy Liquid Glass artifacts—no 3D specular bevels, no multi-stop glossy highlights, no radial ambient background blobs, and no nested `backdrop-filter` on Tier 2 cards or modal backdrop scrims.
- **Don't** animate `backdrop-filter` in any CSS transition list.
- **Don't** tint primary CTA buttons with nutrient colors; primary buttons stay monochrome (`#ffffff` on dark, `#09090b` on light) so nutrient accents keep unambiguous semantic meaning.
- **Don't** use red or guilt-inducing alerts for surplus calories or missed logging days.
- **Don't** apply pill (`rounded-full`) geometry to standard rectangular action buttons or cards; reserve `rounded-full` for linear progress bars and range sliders.
