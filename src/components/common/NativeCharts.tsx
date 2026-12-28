/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';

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

interface ChartDimensions {
  width: number;
  height: number;
}

function useContainerDimensions(ref: React.RefObject<HTMLDivElement | null>): ChartDimensions {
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

function computeNiceScale(rawMin: number, rawMax: number, tickCount = 5): {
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

function formatAxisTick(value: number, unit?: string): string {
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
 * Matches Recharts `type="monotone"` without overshooting extrema.
 */
function buildMonotonePath(points: Array<{ x: number; y: number }>): string {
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

function buildRoundedTopRectPath(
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

function getVisibleXIndices(total: number, chartWidth: number): Set<number> {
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

export function NativeLineChart<T>({
  data,
  getXLabel,
  series,
  referenceLines = [],
  yUnit,
  yMin,
  yMax,
  isLight = false,
  renderTooltip,
  ariaLabel = 'Progression chart',
}: NativeLineChartProps<T>) {
  const chartBoxRef = useRef<HTMLDivElement>(null);
  const { width, height } = useContainerDimensions(chartBoxRef);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [pinnedIndex, setPinnedIndex] = useState<number | null>(null);
  const touchScrubRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    scrubbing: boolean;
  }>({ pointerId: null, startX: 0, startY: 0, scrubbing: false });
  const baseId = useId().replace(/:/g, '');

  const currentIndex = activeIndex ?? pinnedIndex;

  useEffect(() => {
    setActiveIndex(null);
    setPinnedIndex(null);
  }, [data]);

  const margin = useMemo(
    () => ({
      top: 14,
      right: 16,
      bottom: 26,
      left: yUnit ? 48 : 40,
    }),
    [yUnit]
  );

  const innerWidth = Math.max(60, width - margin.left - margin.right);
  const innerHeight = Math.max(60, height - margin.top - margin.bottom);

  const scale = useMemo(() => {
    const allValues: number[] = [];
    data.forEach((item) => {
      series.forEach((s) => {
        const v = s.getValue(item);
        if (Number.isFinite(v)) allValues.push(v);
      });
    });

    const dataMin = allValues.length > 0 ? Math.min(...allValues) : 0;
    const dataMax = allValues.length > 0 ? Math.max(...allValues) : 10;

    let domainMin = typeof yMin === 'function' ? yMin(dataMin) : yMin ?? dataMin;
    let domainMax = typeof yMax === 'function' ? yMax(dataMax) : yMax ?? dataMax;

    referenceLines.forEach((ref) => {
      if (Number.isFinite(ref.value)) {
        domainMin = Math.min(domainMin, ref.value);
        domainMax = Math.max(domainMax, ref.value);
      }
    });

    return computeNiceScale(domainMin, domainMax, 5);
  }, [data, series, referenceLines, yMin, yMax]);

  const xForIndex = (index: number): number => {
    if (data.length <= 1) return margin.left + innerWidth / 2;
    return margin.left + (index / (data.length - 1)) * innerWidth;
  };

  const yForValue = (value: number): number => {
    const span = scale.max - scale.min || 1;
    const ratio = (value - scale.min) / span;
    return margin.top + innerHeight - ratio * innerHeight;
  };

  const visibleXIndices = useMemo(
    () => getVisibleXIndices(data.length, innerWidth),
    [data.length, innerWidth]
  );

  const seriesGeometries = useMemo(() => {
    const span = scale.max - scale.min || 1;
    const baselineY = margin.top + innerHeight;
    return series.map((s) => {
      const pts = data.map((item, idx) => {
        const x =
          data.length <= 1
            ? margin.left + innerWidth / 2
            : margin.left + (idx / (data.length - 1)) * innerWidth;
        const y = margin.top + innerHeight - ((s.getValue(item) - scale.min) / span) * innerHeight;
        return { x, y };
      });
      const linePath = buildMonotonePath(pts);
      const areaPath =
        s.areaFill && pts.length > 1
          ? `${linePath} L ${pts[pts.length - 1].x.toFixed(2)} ${baselineY.toFixed(2)} L ${pts[0].x.toFixed(2)} ${baselineY.toFixed(2)} Z`
          : '';
      return { config: s, points: pts, linePath, areaPath };
    });
  }, [data, series, scale.min, scale.max, innerWidth, innerHeight, margin.left, margin.top]);

  const resolveIndexFromClientX = (svgEl: SVGSVGElement, clientX: number): number => {
    if (data.length <= 1) return 0;
    const rect = svgEl.getBoundingClientRect();
    const relX = clientX - rect.left;
    const clamped = Math.max(margin.left, Math.min(margin.left + innerWidth, relX));
    const idx = Math.round(((clamped - margin.left) / innerWidth) * (data.length - 1));
    return Math.max(0, Math.min(data.length - 1, idx));
  };

  const handleTouchPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType !== 'touch' || data.length === 0) return;
    // Preserva zona morta de 20px nas bordas da tela para o gesto nativo "Voltar" do iOS/Android
    if (typeof window !== 'undefined' && (e.clientX < 20 || e.clientX > window.innerWidth - 20)) {
      return;
    }
    touchScrubRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      scrubbing: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (data.length === 0) return;
    if (e.pointerType === 'touch') {
      const state = touchScrubRef.current;
      if (state.pointerId !== e.pointerId) return;
      const dx = Math.abs(e.clientX - state.startX);
      const dy = Math.abs(e.clientY - state.startY);
      if (!state.scrubbing) {
        if (dy > 10 && dy >= dx) {
          state.pointerId = null;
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
      const idx = resolveIndexFromClientX(e.currentTarget, e.clientX);
      setActiveIndex(idx);
      setPinnedIndex(idx);
      return;
    }
    setActiveIndex(resolveIndexFromClientX(e.currentTarget, e.clientX));
  };

  const handleTouchPointerEnd = (e: React.PointerEvent<SVGSVGElement>) => {
    const state = touchScrubRef.current;
    if (state.pointerId !== e.pointerId) return;
    if (state.scrubbing) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors
      }
    }
    touchScrubRef.current = { pointerId: null, startX: 0, startY: 0, scrubbing: false };
  };

  const handlePointerClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (data.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const idx =
      data.length === 1
        ? 0
        : Math.max(
            0,
            Math.min(
              data.length - 1,
              Math.round(
                ((Math.max(margin.left, Math.min(margin.left + innerWidth, relX)) - margin.left) /
                  innerWidth) *
                  (data.length - 1)
              )
            )
          );
    const nextPinned = pinnedIndex === idx ? null : idx;
    setPinnedIndex(nextPinned);
    if (nextPinned === null) {
      setActiveIndex(null);
    }
  };

  const gridStroke = isLight ? '#e2e8f0' : '#1f293d';
  const axisStroke = isLight ? '#cbd5e1' : '#334155';
  const tickFill = isLight ? '#475569' : '#94a3b8';
  const crosshairStroke = isLight ? '#94a3b8' : '#475569';
  const legendTextClass = isLight ? 'text-slate-700' : 'text-slate-300';

  const activeDatum = currentIndex !== null ? data[currentIndex] : null;
  const activeX = currentIndex !== null ? xForIndex(currentIndex) : 0;
  const tooltipOnRight = activeX < width * 0.55;

  return (
    <div className="flex flex-col w-full h-full select-none">
      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pb-2 text-[11px] font-bold">
        {series.map((s) => (
          <div key={s.key} className={`inline-flex items-center gap-1.5 ${legendTextClass}`}>
            <span
              className="inline-block w-4 h-0.5 rounded-full"
              style={{
                backgroundColor: s.dashed ? 'transparent' : s.color,
                borderTop: s.dashed ? `2px dashed ${s.color}` : undefined,
              }}
            />
            <span>{s.label}</span>
          </div>
        ))}
      </div>

      {/* SVG Canvas */}
      <div ref={chartBoxRef} className="relative flex-1 min-h-[180px] w-full overscroll-x-contain touch-pan-y">
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={ariaLabel}
          className="block w-full h-full overflow-visible cursor-crosshair touch-pan-y"
          onPointerDown={handleTouchPointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handleTouchPointerEnd}
          onPointerCancel={handleTouchPointerEnd}
          onPointerLeave={(e) => {
            if (e.pointerType !== 'touch') setActiveIndex(null);
          }}
          onClick={handlePointerClick}
        >
          <defs>
            {series.map((s) =>
              s.areaFill ? (
                <linearGradient
                  key={s.key}
                  id={`${baseId}-area-${s.key}`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="5%" stopColor={s.color} stopOpacity={isLight ? 0.22 : 0.28} />
                  <stop offset="95%" stopColor={s.color} stopOpacity={0.01} />
                </linearGradient>
              ) : null
            )}
          </defs>

          {/* Horizontal Grid & Y Axis Ticks */}
          {scale.ticks.map((tick) => {
            const y = yForValue(tick);
            return (
              <g key={tick}>
                <line
                  x1={margin.left}
                  y1={y}
                  x2={margin.left + innerWidth}
                  y2={y}
                  stroke={gridStroke}
                  strokeDasharray="3 3"
                  strokeWidth={1}
                />
                <text
                  x={margin.left - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill={tickFill}
                  fontSize={10.5}
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  {formatAxisTick(tick, yUnit)}
                </text>
              </g>
            );
          })}

          {/* Baseline */}
          <line
            x1={margin.left}
            y1={margin.top + innerHeight}
            x2={margin.left + innerWidth}
            y2={margin.top + innerHeight}
            stroke={axisStroke}
            strokeWidth={1}
          />

          {/* Reference Lines */}
          {referenceLines.map((ref, idx) => {
            const y = yForValue(ref.value);
            if (y < margin.top - 8 || y > margin.top + innerHeight + 8) return null;
            const isBottomRight = ref.labelPosition === 'bottom-right';
            const isTopLeft = ref.labelPosition === 'top-left';
            const textX = isTopLeft ? margin.left + 6 : margin.left + innerWidth - 4;
            const textAnchor = isTopLeft ? 'start' : 'end';
            const textY = isBottomRight ? y + 12 : y - 5;

            return (
              <g key={`${ref.label}-${idx}`}>
                <line
                  x1={margin.left}
                  y1={y}
                  x2={margin.left + innerWidth}
                  y2={y}
                  stroke={ref.color}
                  strokeWidth={1.5}
                  strokeDasharray={ref.dashed === false ? undefined : '4 4'}
                />
                <text
                  x={textX}
                  y={textY}
                  textAnchor={textAnchor}
                  fill={ref.color}
                  fontSize={10}
                  fontWeight={700}
                >
                  {ref.label}
                </text>
              </g>
            );
          })}

          {/* Area fills */}
          {seriesGeometries.map((g) =>
            g.areaPath ? (
              <path
                key={`area-${g.config.key}`}
                d={g.areaPath}
                fill={`url(#${baseId}-area-${g.config.key})`}
              />
            ) : null
          )}

          {/* Active Crosshair */}
          {currentIndex !== null && (
            <line
              x1={activeX}
              y1={margin.top}
              x2={activeX}
              y2={margin.top + innerHeight}
              stroke={crosshairStroke}
              strokeWidth={1}
              strokeDasharray="3 3"
            />
          )}

          {/* Series Lines & Dots */}
          {seriesGeometries.map((g) => (
            <g key={`line-${g.config.key}`}>
              {g.points.length > 1 && (
                <path
                  d={g.linePath}
                  fill="none"
                  stroke={g.config.color}
                  strokeWidth={g.config.strokeWidth ?? 2.5}
                  strokeDasharray={g.config.dashed ? '4 4' : undefined}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {g.points.map((pt, idx) => {
                const isActive = currentIndex === idx;
                const r = isActive ? (g.config.dotRadius ?? 4) + 2.5 : (g.config.dotRadius ?? 3.5);
                return (
                  <circle
                    key={idx}
                    cx={pt.x}
                    cy={pt.y}
                    r={r}
                    fill={g.config.color}
                    stroke={isActive ? (isLight ? '#ffffff' : '#f8fafc') : (g.config.dotStroke ?? g.config.color)}
                    strokeWidth={isActive ? 2 : 1.5}
                  />
                );
              })}
            </g>
          ))}

          {/* X Axis Labels */}
          {data.map((item, idx) => {
            if (!visibleXIndices.has(idx)) return null;
            const x = xForIndex(idx);
            const isFirst = idx === 0 && data.length > 1;
            const isLast = idx === data.length - 1 && data.length > 1;
            const anchor = isFirst ? 'start' : isLast ? 'end' : 'middle';
            return (
              <text
                key={idx}
                x={x}
                y={margin.top + innerHeight + 17}
                textAnchor={anchor}
                fill={tickFill}
                fontSize={10.5}
              >
                {getXLabel(item)}
              </text>
            );
          })}
        </svg>

        {/* Floating Tooltip */}
        {activeDatum && currentIndex !== null && (
          <div
            className="pointer-events-none absolute top-2 z-20 transition-colors duration-100"
            style={
              tooltipOnRight
                ? { left: Math.min(Math.max(8, width - 210), Math.max(margin.left, activeX + 12)) }
                : { right: Math.min(Math.max(8, width - 210), Math.max(8, width - activeX + 12)) }
            }
          >
            {renderTooltip(activeDatum, currentIndex)}
          </div>
        )}
      </div>
    </div>
  );
}

export function NativeBarChart<T>({
  data,
  getXLabel,
  getValue,
  seriesLabel,
  barColor,
  barHoverColor,
  yUnit,
  isLight = false,
  renderTooltip,
  ariaLabel = 'Volume bar chart',
}: NativeBarChartProps<T>) {
  const chartBoxRef = useRef<HTMLDivElement>(null);
  const { width, height } = useContainerDimensions(chartBoxRef);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [pinnedIndex, setPinnedIndex] = useState<number | null>(null);
  const baseId = useId().replace(/:/g, '');

  const currentIndex = activeIndex ?? pinnedIndex;

  useEffect(() => {
    setActiveIndex(null);
    setPinnedIndex(null);
  }, [data]);

  const margin = useMemo(
    () => ({
      top: 14,
      right: 16,
      bottom: 26,
      left: yUnit ? 52 : 44,
    }),
    [yUnit]
  );

  const innerWidth = Math.max(60, width - margin.left - margin.right);
  const innerHeight = Math.max(60, height - margin.top - margin.bottom);

  const scale = useMemo(() => {
    const vals = data.map((d) => getValue(d)).filter((v) => Number.isFinite(v));
    const maxVal = vals.length > 0 ? Math.max(...vals, 1) : 10;
    return computeNiceScale(0, maxVal, 5);
  }, [data, getValue]);

  const yForValue = (value: number): number => {
    const span = scale.max - scale.min || 1;
    const ratio = Math.max(0, (value - scale.min) / span);
    return margin.top + innerHeight - ratio * innerHeight;
  };

  const slotWidth = data.length > 0 ? innerWidth / data.length : innerWidth;
  const barWidth = Math.max(8, Math.min(48, slotWidth * 0.62));
  const visibleXIndices = useMemo(
    () => getVisibleXIndices(data.length, innerWidth),
    [data.length, innerWidth]
  );

  const gridStroke = isLight ? '#e2e8f0' : '#1f293d';
  const axisStroke = isLight ? '#cbd5e1' : '#334155';
  const tickFill = isLight ? '#475569' : '#94a3b8';
  const legendTextClass = isLight ? 'text-slate-700' : 'text-slate-300';

  const activeDatum = currentIndex !== null ? data[currentIndex] : null;
  const activeCenterX =
    currentIndex !== null ? margin.left + currentIndex * slotWidth + slotWidth / 2 : 0;
  const tooltipOnRight = activeCenterX < width * 0.55;

  return (
    <div className="flex flex-col w-full h-full select-none">
      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pb-2 text-[11px] font-bold">
        <div className={`inline-flex items-center gap-1.5 ${legendTextClass}`}>
          <span
            className="inline-block w-3 h-3 rounded-sm"
            style={{ backgroundColor: barColor }}
          />
          <span>{seriesLabel}</span>
        </div>
      </div>

      {/* SVG Canvas */}
      <div ref={chartBoxRef} className="relative flex-1 min-h-[180px] w-full overscroll-x-contain touch-pan-y">
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={ariaLabel}
          className="block w-full h-full overflow-visible touch-pan-y"
          onPointerLeave={(e) => {
            if (e.pointerType !== 'touch') setActiveIndex(null);
          }}
        >
          <defs>
            <linearGradient id={`${baseId}-bar`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={barColor} stopOpacity={1} />
              <stop offset="100%" stopColor={barColor} stopOpacity={0.78} />
            </linearGradient>
          </defs>

          {/* Horizontal Grid & Y Axis Ticks */}
          {scale.ticks.map((tick) => {
            const y = yForValue(tick);
            return (
              <g key={tick}>
                <line
                  x1={margin.left}
                  y1={y}
                  x2={margin.left + innerWidth}
                  y2={y}
                  stroke={gridStroke}
                  strokeDasharray="3 3"
                  strokeWidth={1}
                />
                <text
                  x={margin.left - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill={tickFill}
                  fontSize={10.5}
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  {formatAxisTick(tick, yUnit)}
                </text>
              </g>
            );
          })}

          {/* Baseline */}
          <line
            x1={margin.left}
            y1={margin.top + innerHeight}
            x2={margin.left + innerWidth}
            y2={margin.top + innerHeight}
            stroke={axisStroke}
            strokeWidth={1}
          />

          {/* Bars & Interactive Slots */}
          {data.map((item, idx) => {
            const val = getValue(item);
            const slotX = margin.left + idx * slotWidth;
            const centerX = slotX + slotWidth / 2;
            const barX = centerX - barWidth / 2;
            const barY = yForValue(val);
            const barH = Math.max(0, margin.top + innerHeight - barY);
            const isActive = currentIndex === idx;

            return (
              <g
                key={idx}
                className="cursor-pointer"
                onPointerEnter={(e) => {
                  if (e.pointerType !== 'touch') setActiveIndex(idx);
                }}
                onClick={() => {
                  const nextPinned = pinnedIndex === idx ? null : idx;
                  setPinnedIndex(nextPinned);
                  if (nextPinned === null) {
                    setActiveIndex(null);
                  }
                }}
              >
                {/* Invisible full-height hover column */}
                <rect
                  x={slotX}
                  y={margin.top}
                  width={slotWidth}
                  height={innerHeight}
                  fill={isActive ? (isLight ? 'rgba(15,23,42,0.04)' : 'rgba(148,163,184,0.08)') : 'transparent'}
                  rx={6}
                />
                {barH > 0 && (
                  <path
                    d={buildRoundedTopRectPath(barX, barY, barWidth, barH, 8)}
                    fill={isActive && barHoverColor ? barHoverColor : `url(#${baseId}-bar)`}
                    opacity={currentIndex === null || isActive ? 1 : 0.72}
                  />
                )}
                {visibleXIndices.has(idx) && (
                  <text
                    x={centerX}
                    y={margin.top + innerHeight + 17}
                    textAnchor="middle"
                    fill={tickFill}
                    fontSize={10.5}
                  >
                    {getXLabel(item)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {/* Floating Tooltip */}
        {activeDatum && currentIndex !== null && (
          <div
            className="pointer-events-none absolute top-2 z-20 transition-colors duration-100"
            style={
              tooltipOnRight
                ? { left: Math.min(Math.max(8, width - 210), Math.max(margin.left, activeCenterX + 12)) }
                : { right: Math.min(Math.max(8, width - 210), Math.max(8, width - activeCenterX + 12)) }
            }
          >
            {renderTooltip(activeDatum, currentIndex)}
          </div>
        )}
      </div>
    </div>
  );
}
