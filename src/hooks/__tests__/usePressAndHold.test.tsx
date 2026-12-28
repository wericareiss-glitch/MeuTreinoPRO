// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, act, cleanup } from '@testing-library/react';
import { HoldRepeatButton } from '../../components/common/HoldRepeatButton';

describe('HoldRepeatButton / usePressAndHold', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('fires onStep once on a normal quick tap', () => {
    const onStep = vi.fn();
    const { getByRole } = render(<HoldRepeatButton onStep={onStep}>+1</HoldRepeatButton>);
    const btn = getByRole('button');

    fireEvent.pointerDown(btn, { clientX: 10, clientY: 10, pointerId: 1, pointerType: 'touch' });
    act(() => {
      vi.advanceTimersByTime(120);
    });
    fireEvent.pointerUp(btn, { pointerId: 1 });
    fireEvent.click(btn);

    expect(onStep).toHaveBeenCalledTimes(1);
  });

  it('accelerates repeating while held and suppresses the trailing click', () => {
    const onStep = vi.fn();
    const { getByRole } = render(<HoldRepeatButton onStep={onStep}>+15s</HoldRepeatButton>);
    const btn = getByRole('button');

    fireEvent.pointerDown(btn, { clientX: 10, clientY: 10, pointerId: 1, pointerType: 'touch' });

    // Initial hold delay (380ms) fires 1st step
    act(() => {
      vi.advanceTimersByTime(380);
    });
    expect(onStep).toHaveBeenCalledTimes(1);

    // Next ticks fire at 150ms then accelerate
    act(() => {
      vi.advanceTimersByTime(150 * 2 + 95 * 2);
    });
    const countAfterHold = onStep.mock.calls.length;
    expect(countAfterHold).toBeGreaterThanOrEqual(4);

    // Releasing and browser firing click should NOT double-step
    fireEvent.pointerUp(btn, { pointerId: 1 });
    fireEvent.click(btn);
    expect(onStep).toHaveBeenCalledTimes(countAfterHold);
  });

  it('cancels hold if finger moves more than scroll tolerance (12px)', () => {
    const onStep = vi.fn();
    const { getByRole } = render(<HoldRepeatButton onStep={onStep}>+2.5</HoldRepeatButton>);
    const btn = getByRole('button');

    fireEvent.pointerDown(btn, { clientX: 10, clientY: 10, pointerId: 2, pointerType: 'touch' });
    fireEvent.pointerMove(btn, { clientX: 10, clientY: 32, pointerId: 2, pointerType: 'touch' });

    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(onStep).toHaveBeenCalledTimes(0);
  });

  it('stops repeating immediately if button becomes disabled mid-hold', () => {
    const onStep = vi.fn();
    const { getByRole, rerender } = render(
      <HoldRepeatButton onStep={onStep} disabled={false}>
        -15s
      </HoldRepeatButton>
    );
    const btn = getByRole('button');

    fireEvent.pointerDown(btn, { clientX: 10, clientY: 10, pointerId: 3, pointerType: 'touch' });
    act(() => {
      vi.advanceTimersByTime(380);
    });
    expect(onStep).toHaveBeenCalledTimes(1);

    rerender(
      <HoldRepeatButton onStep={onStep} disabled={true}>
        -15s
      </HoldRepeatButton>
    );

    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(onStep).toHaveBeenCalledTimes(1);
  });
});
