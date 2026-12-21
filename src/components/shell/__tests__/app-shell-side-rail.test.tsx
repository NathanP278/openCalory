import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { AppShell } from '../app-shell';
import { useLoggerStore } from '@/stores/logger-store';
import { db } from '@/lib/db/opencalory-db';
import { setSideRailActive } from '@/lib/layout/side-rail';
import { setServerLocalOnlyFlag, setUserLocalOnly } from '@/lib/config/local-only';

const { mockUsePathname } = vi.hoisted(() => ({
  mockUsePathname: vi.fn<() => string | null>(() => '/'),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => mockUsePathname(),
}));

function renderShell() {
  return render(
    <AppShell>
      <div>Body</div>
    </AppShell>
  );
}

describe('AppShell side rail', () => {
  beforeEach(async () => {
    mockUsePathname.mockReturnValue('/');
    if (!db.isOpen()) await db.open();
    await db.foodLogs.clear();
    useLoggerStore.setState({
      activeDate: '2026-11-14',
      activeMealSlot: 'breakfast',
      activeSheet: null,
      searchInitialQuery: '',
      editingEntry: null,
      isCommandPaletteOpen: false,
      undoToast: null,
      syncAuthLocked: false,
    });
  });

  afterEach(() => {
    act(() => {
      setSideRailActive(false);
      setServerLocalOnlyFlag(false);
      setUserLocalOnly(false);
    });
    vi.restoreAllMocks();
  });

  it('keeps the bottom bars and their content padding by default', () => {
    renderShell();

    expect(screen.getByTestId('bottom-nav')).toBeInTheDocument();
    expect(screen.queryByTestId('side-rail')).not.toBeInTheDocument();

    const container = screen.getByTestId('app-shell-container');
    expect(container).toHaveAttribute('data-shell-layout', 'default');
    expect(container.className).toContain('pb-[calc(9.5rem+env(safe-area-inset-bottom))]');
    expect(container.className).toContain('pr-[env(safe-area-inset-right)]');
  });

  it('moves nav, +, search, barcode, and AI scan to the rail and drops the bottom-bar padding', () => {
    act(() => setSideRailActive(true));
    renderShell();

    expect(screen.queryByTestId('bottom-nav')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: /bottom navigation/i })).not.toBeInTheDocument();

    const rail = screen.getByTestId('side-rail');
    const nav = within(rail).getByRole('navigation', { name: /side navigation/i });
    for (const [name, href] of [
      ['Dashboard', '/'],
      ['Food Log', '/log'],
      ['Trends', '/trends'],
      ['Recipes', '/recipes'],
    ] as const) {
      expect(within(nav).getByRole('link', { name })).toHaveAttribute('href', href);
    }
    expect(within(nav).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');

    expect(within(rail).getByRole('button', { name: /open quick actions/i })).toBeInTheDocument();
    expect(within(rail).getByRole('button', { name: /search for a food/i })).toBeInTheDocument();
    expect(within(rail).getByRole('button', { name: /open barcode camera/i })).toBeInTheDocument();
    expect(within(rail).getByRole('button', { name: /open photo scanner/i })).toBeInTheDocument();

    // Like a native vertical tab bar, the tabs sit at the foot of the rail.
    const groups = rail.firstElementChild!;
    expect(groups.lastElementChild).toBe(nav);
    const order = Array.from(groups.querySelectorAll('button, a')).map((el) => el.getAttribute('aria-label'));
    expect(order).toEqual([
      'Search for a food',
      'Open barcode camera',
      'Open photo scanner',
      'Open quick actions',
      'Dashboard',
      'Food Log',
      'Trends',
      'Recipes',
    ]);

    const container = screen.getByTestId('app-shell-container');
    expect(container).toHaveAttribute('data-shell-layout', 'side-rail');
    expect(container.className).not.toMatch(/pb-\[calc\((9\.5|10|6\.25|6\.75)rem/);
    // Main content stops at the status column; the rail lives inside it.
    expect(container.className).toContain('pr-[env(safe-area-inset-right)]');

    const toastRegion = screen.getByRole('region', { name: /notifications/i });
    expect(toastRegion.className).toContain('right-[env(safe-area-inset-right)]');
    expect(toastRegion.className).not.toContain('8.75rem');
  });

  it('opens the quick-action dock and the food search sheet from the rail', () => {
    act(() => setSideRailActive(true));
    renderShell();
    const rail = screen.getByTestId('side-rail');

    fireEvent.click(within(rail).getByRole('button', { name: /open quick actions/i }));
    expect(screen.getByTestId('quick-action-dock')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /close quick actions/i }));

    fireEvent.click(within(rail).getByRole('button', { name: /search for a food/i }));
    expect(useLoggerStore.getState().activeSheet).toBe('search');

    const drawer = screen.getByTestId('food-search-drawer');
    expect(drawer).toHaveClass('modal-viewport-overlay', 'modal-viewport-keyboard-fill');
    expect(within(drawer).getByRole('textbox', { name: /search foods/i })).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: /close food search/i })).toBeInTheDocument();
    expect(within(drawer).getByTestId('food-search-results')).toHaveClass('modal-viewport-scroll', 'overflow-y-auto');
  });

  it('opens barcode and AI scan sheets from the rail', () => {
    act(() => setSideRailActive(true));
    renderShell();
    const rail = screen.getByTestId('side-rail');

    fireEvent.click(within(rail).getByRole('button', { name: /open barcode camera/i }));
    expect(useLoggerStore.getState().activeSheet).toBe('barcode');

    act(() => useLoggerStore.setState({ activeSheet: null }));
    fireEvent.click(within(rail).getByRole('button', { name: /open photo scanner/i }));
    expect(useLoggerStore.getState().activeSheet).toBe('ai-scan');
  });

  it('hides AI scan in local-only mode', () => {
    setUserLocalOnly(true);
    act(() => setSideRailActive(true));
    renderShell();
    const rail = screen.getByTestId('side-rail');

    expect(within(rail).getByRole('button', { name: /open barcode camera/i })).toBeInTheDocument();
    expect(within(rail).queryByRole('button', { name: /open photo scanner/i })).not.toBeInTheDocument();
  });

  it('keeps quick search controls to the same routes as the bottom bar', () => {
    mockUsePathname.mockReturnValue('/trends');
    act(() => setSideRailActive(true));
    renderShell();
    const rail = screen.getByTestId('side-rail');

    expect(within(rail).getByRole('link', { name: 'Trends' })).toHaveAttribute('aria-current', 'page');
    expect(within(rail).getByRole('button', { name: /open quick actions/i })).toBeInTheDocument();
    expect(within(rail).queryByRole('button', { name: /search for a food/i })).not.toBeInTheDocument();
    expect(within(rail).queryByRole('button', { name: /open barcode camera/i })).not.toBeInTheDocument();
  });

  it('keeps swipes in the food search sheet off the page in the rail layout only', () => {
    const swipeOnSheetHeader = () => {
      const drawer = screen.getByTestId('food-search-drawer');
      const target = within(drawer).getByRole('textbox', { name: /search foods/i }).parentElement!;
      const send = (type: string, y: number) => {
        const ev = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(ev, 'touches', { value: [{ clientX: 100, clientY: y }] });
        target.dispatchEvent(ev);
        return ev;
      };
      send('touchstart', 300);
      return send('touchmove', 240).defaultPrevented;
    };

    const { unmount } = renderShell();
    act(() => useLoggerStore.getState().openSheet('search'));
    // Bottom-bar layout: unchanged, the guard is not installed.
    expect(swipeOnSheetHeader()).toBe(false);
    unmount();

    act(() => setSideRailActive(true));
    renderShell();
    expect(swipeOnSheetHeader()).toBe(true);
  });

  it('switches between bottom bars and rail when the posture changes', () => {
    renderShell();
    expect(screen.getByTestId('bottom-nav')).toBeInTheDocument();

    act(() => setSideRailActive(true));
    expect(screen.getByTestId('side-rail')).toBeInTheDocument();
    expect(screen.queryByTestId('bottom-nav')).not.toBeInTheDocument();

    act(() => setSideRailActive(false));
    expect(screen.getByTestId('bottom-nav')).toBeInTheDocument();
    expect(screen.queryByTestId('side-rail')).not.toBeInTheDocument();
  });
});
