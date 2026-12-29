/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { soundManager } from '../../../utils/audio';

export interface LineSeriesConfig<T> {
  key: string;
  label: string;
  getValue: (item: T) => number;
  color: string;
  strokeWidth?: number;
  dashed?: boolean;
  dotRadius?: number;
  dotStroke?: string;
  areaFill?: boolean;
}

export interface ReferenceLineConfig {
  value: number;
  label: string;
  color: string;
  dashed?: boolean;
  labelPosition?: 'top-left' | 'top-right' | 'bottom-right';
}

export interface NativeLineChartProps<T> {
  data: T[];
  getXLabel: (item: T) => string;
  series: LineSeriesConfig<T>[];
  referenceLines?: ReferenceLineConfig[];
  yUnit?: string;
  yMin?: number | ((dataMin: number) => number);
  yMax?: number | ((dataMax: number) => number);
  isLight?: boolean;
  renderTooltip: (item: T, index: number) => React.ReactNode;
  ariaLabel?: string;
}

export interface NativeBarChartProps<T> {
  data: T[];
  getXLabel: (item: T) => string;
  getValue: (item: T) => number;
  seriesLabel: string;
  barColor: string;
  barHoverColor?: string;
  yUnit?: string;
  isLight?: boolean;
  renderTooltip: (item: T, index: number) => React.ReactNode;
  ariaLabel?: string;
}

export interface ChartDimensions {
  width: number;
  height: number;
}

export function useContainerDimensions(
  ref: React.RefObject<HTMLDivElement | null>
): ChartDimensions {
  const [size, setSize] = useState<ChartDimensions>({ width: 520, height: 240 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize((prev) =>
          Math.abs(prev.width - rect.width) > 1 || Math.abs(prev.height - rect.height) > 1
            ? { width: Math.round(rect.width), height: Math.round(rect.height) }
            : prev
        );
      }
    };

    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  return size;
}

export function useChartTouchScrub({
  dataLength,
  resolveIndex,
  onSelectIndex,
  onHoverIndex,
}: {
  dataLength: number;
  resolveIndex: (svgEl: SVGSVGElement, clientX: number, cachedRectLeft?: number | null) => number;
  onSelectIndex: (idx: number) => void;
  onHoverIndex?: (idx: number) => void;
}) {
  const touchScrubRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    scrubbing: boolean;
    rectLeft: number | null;
    lastScrubIdx: number | null;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    scrubbing: false,
    rectLeft: null,
    lastScrubIdx: null,
  });
  const suppressClickUntilRef = useRef<number>(0);

  const handleTouchPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType !== 'touch' || dataLength === 0) return;
    if (
      touchScrubRef.current.pointerId !== null &&
      touchScrubRef.current.pointerId !== e.pointerId
    ) {
      return;
    }
    // Preserva zona morta de 20px nas bordas da tela para o gesto nativo "Voltar" do iOS/Android
    if (typeof window !== 'undefined' && (e.clientX < 20 || e.clientX > window.innerWidth - 20)) {
      return;
    }
    touchScrubRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      scrubbing: false,
      rectLeft: e.currentTarget.getBoundingClientRect().left,
      lastScrubIdx: null,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dataLength === 0) return;
    if (e.pointerType === 'touch') {
      const state = touchScrubRef.current;
      if (state.pointerId !== e.pointerId) return;
      const dx = Math.abs(e.clientX - state.startX);
      const dy = Math.abs(e.clientY - state.startY);
      if (!state.scrubbing) {
        if (dy > 10 && dy >= dx) {
          state.pointerId = null;
          state.rectLeft = null;
          state.lastScrubIdx = null;
          return;
        }
        if (dx < 8) return;
        state.scrubbing = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore unsupported pointer capture
        }
      }
      e.stopPropagation();
      const idx = resolveIndex(e.currentTarget, e.clientX, state.rectLeft);
      if (state.lastScrubIdx !== idx) {
        if (state.lastScrubIdx !== null) {
          soundManager.vibrate(8);
        }
        state.lastScrubIdx = idx;
        onSelectIndex(idx);
      }
      return;
    }
    if (onHoverIndex) {
      const idx = resolveIndex(e.currentTarget, e.clientX);
      onHoverIndex(idx);
    }
  };

  const handleTouchPointerEnd = (e: React.PointerEvent<SVGSVGElement>) => {
    const state = touchScrubRef.current;
    if (state.pointerId !== e.pointerId) return;
    if (state.scrubbing) {
      suppressClickUntilRef.current = Date.now() + 450;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors
      }
    }
    touchScrubRef.current = {
      pointerId: null,
      startX: 0,
      startY: 0,
      scrubbing: false,
      rectLeft: null,
      lastScrubIdx: null,
    };
  };

  const isClickSuppressed = () => Date.now() < suppressClickUntilRef.current;

  return {
    handleTouchPointerDown,
    handlePointerMove,
    handleTouchPointerEnd,
    isClickSuppressed,
  };
}

export function computeNiceScale(
  rawMin: number,
  rawMax: number,
  tickCount = 5
): {
  min: number;
  max: number;
  ticks: number[];
} {
  let min = Number.isFinite(rawMin) ? rawMin : 0;
  let max = Number.isFinite(rawMax) ? rawMax : 10;

  if (max <= min) {
    const pad = max === 0 ? 10 : Math.max(1, Math.abs(max) * 0.2);
    min = Math.max(0, min - pad);
    max = max + pad;
  }

  const range = max - min;
  const roughStep = range / Math.max(2, tickCount - 1);
  const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const fraction = roughStep / magnitude;

  let niceFraction: number;
  if (fraction <= 1) niceFraction = 1;
  else if (fraction <= 2) niceFraction = 2;
  else if (fraction <= 2.5) niceFraction = 2.5;
  else if (fraction <= 5) niceFraction = 5;
  else niceFraction = 10;

  const step = niceFraction * magnitude;
  const niceMin = Math.floor(min / step) * step;
  const niceMax = Math.ceil(max / step) * step;

  const ticks: number[] = [];
  const safeSteps = Math.min(10, Math.round((niceMax - niceMin) / step));
  for (let i = 0; i <= safeSteps; i++) {
    const val = Number((niceMin + i * step).toFixed(4));
    ticks.push(val);
  }

  return {
    min: ticks[0] ?? niceMin,
    max: ticks[ticks.length - 1] ?? niceMax,
    ticks,
  };
}

export function formatAxisTick(value: number, unit?: string): string {
  const abs = Math.abs(value);
  let formatted: string;
  if (abs >= 1000000) {
    formatted = `${Number((value / 1000000).toFixed(1))}M`;
  } else if (abs >= 10000) {
    formatted = `${Number((value / 1000).toFixed(1))}k`;
  } else if (Number.isInteger(value)) {
    formatted = value.toString();
  } else {
    formatted = Number(value.toFixed(1)).toString();
  }
  return unit ? `${formatted}${unit}` : formatted;
}

/**
 * Fritsch–Carlson monotone cubic spline path builder.
 */
export function buildMonotonePath(points: Array<{ x: number; y: number }>): string {
  const n = points.length;
  if (n === 0) return '';
  if (n === 1) return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  if (n === 2) {
    return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)} L ${points[1].x.toFixed(2)} ${points[1].y.toFixed(2)}`;
  }

  const dx: number[] = [];
  const dy: number[] = [];
  const slopes: number[] = [];

  for (let i = 0; i < n - 1; i++) {
    const deltaX = points[i + 1].x - points[i].x;
    const deltaY = points[i + 1].y - points[i].y;
    dx.push(deltaX);
    dy.push(deltaY);
    slopes.push(deltaX !== 0 ? deltaY / deltaX : 0);
  }

  const tangents: number[] = new Array(n).fill(0);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];

  for (let i = 1; i < n - 1; i++) {
    const sPrev = slopes[i - 1];
    const sNext = slopes[i];
    if (sPrev * sNext <= 0) {
      tangents[i] = 0;
    } else {
      const common = dx[i - 1] + dx[i];
      tangents[i] =
        (3 * common) / ((common + dx[i]) / sPrev + (common + dx[i - 1]) / sNext);
    }
  }

  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const h = dx[i] / 3;
    const cp1x = p0.x + h;
    const cp1y = p0.y + tangents[i] * h;
    const cp2x = p1.x - h;
    const cp2y = p1.y - tangents[i + 1] * h;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  }

  return d;
}

export function buildRoundedTopRectPath(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): string {
  if (height <= 0 || width <= 0) return '';
  const r = Math.min(radius, width / 2, height);
  const bottom = y + height;
  return [
    `M ${x.toFixed(2)} ${bottom.toFixed(2)}`,
    `L ${x.toFixed(2)} ${(y + r).toFixed(2)}`,
    `Q ${x.toFixed(2)} ${y.toFixed(2)} ${(x + r).toFixed(2)} ${y.toFixed(2)}`,
    `L ${(x + width - r).toFixed(2)} ${y.toFixed(2)}`,
    `Q ${(x + width).toFixed(2)} ${y.toFixed(2)} ${(x + width).toFixed(2)} ${(y + r).toFixed(2)}`,
    `L ${(x + width).toFixed(2)} ${bottom.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export function getVisibleXIndices(total: number, chartWidth: number): Set<number> {
  const maxLabels = Math.max(3, Math.floor(chartWidth / 64));
  const indices = new Set<number>();
  if (total <= maxLabels) {
    for (let i = 0; i < total; i++) indices.add(i);
    return indices;
  }
  const step = Math.ceil((total - 1) / (maxLabels - 1));
  for (let i = 0; i < total; i += step) {
    indices.add(i);
  }
  indices.add(total - 1);
  return indices;
}
