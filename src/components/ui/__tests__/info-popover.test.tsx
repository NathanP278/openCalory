import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { InfoPopover } from '../info-popover';
import { createSafeAreaProbe, setSideRailActive } from '@/lib/layout/side-rail';

describe('InfoPopover', () => {
  afterEach(() => {
    cleanup();
    act(() => setSideRailActive(false));
    document.body.innerHTML = '';
    delete (document.documentElement as unknown as Record<string, unknown>).clientWidth;
    vi.restoreAllMocks();
  });

  it('portals the tooltip directly into document.body to escape card stacking contexts', () => {
    const { container } = render(
      <div data-testid="bento-card" className="bg-card overflow-hidden">
        <InfoPopover
          label="Weekly Calorie Bank"
          description="Tracks your cumulative calorie balance across the week."
        />
      </div>
    );

    const trigger = screen.getByRole('button', {
      name: /what is weekly calorie bank\?/i,
    });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip).toBeInTheDocument();
    expect(tooltip).toHaveTextContent('Weekly Calorie Bank');
    expect(tooltip).toHaveTextContent(
      'Tracks your cumulative calorie balance across the week.'
    );
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    // Tooltip must be portaled to document.body, NOT trapped inside the bento card
    const card = screen.getByTestId('bento-card');
    expect(card.contains(tooltip)).toBe(false);
    expect(tooltip.parentElement).toBe(document.body);
    expect(container.contains(tooltip)).toBe(false);

    // Pressing Escape closes the popover and returns focus to trigger
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes on outside mousedown in fallback mode', () => {
    render(
      <div>
        <InfoPopover
          label="Observed TDEE"
          description="Rolling 21-day expenditure estimate."
          align="right"
        />
        <button type="button">Outside</button>
      </div>
    );

    const trigger = screen.getByRole('button', {
      name: /what is observed tdee\?/i,
    });
    fireEvent.click(trigger);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('keeps the panel beside a side status column while the rail is active', () => {
    // Folded iPhone Duo cover: 466px layout viewport, 84px status column.
    document.body.appendChild(createSafeAreaProbe(document));
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element, pseudo?: string | null) =>
      el instanceof HTMLElement && el.hasAttribute('data-safe-area-probe')
        ? ({ paddingTop: '0px', paddingRight: '84px', paddingBottom: '34px', paddingLeft: '0px' } as CSSStyleDeclaration)
        : real(el, pseudo)
    );
    Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 466 });
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return 1;
    });
    act(() => setSideRailActive(true));

    render(<InfoPopover label="EMA Trend" description="Smoothed weight." />);
    const trigger = screen.getByRole('button', { name: /what is ema trend\?/i });
    // Trigger near the column's edge; a left-aligned 256px panel would reach into it.
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(
      { left: 350, right: 366, top: 100, bottom: 116, width: 16, height: 16, x: 350, y: 100, toJSON() {} } as DOMRect
    );
    fireEvent.click(trigger);

    const tooltip = screen.getByRole('tooltip');
    const left = parseFloat(tooltip.style.left);
    // 382 (column edge) - 256 (panel) - 12 (margin)
    expect(left).toBe(114);
  });
});
