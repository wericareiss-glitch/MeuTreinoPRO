/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  NativeBarChartProps,
  buildRoundedTopRectPath,
  computeNiceScale,
  formatAxisTick,
  getVisibleXIndices,
  useChartTouchScrub,
  useContainerDimensions,
} from './chartUtils';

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

  const resolveBarIndexFromClientX = (
    svgEl: SVGSVGElement,
    clientX: number,
    cachedRectLeft?: number | null
  ): number => {
    if (data.length <= 1) return 0;
    const rectLeft =
      typeof cachedRectLeft === 'number' ? cachedRectLeft : svgEl.getBoundingClientRect().left;
    const relX = clientX - rectLeft;
    const clamped = Math.max(margin.left, Math.min(margin.left + innerWidth - 0.001, relX));
    const idx = Math.floor((clamped - margin.left) / slotWidth);
    return Math.max(0, Math.min(data.length - 1, idx));
  };

  const {
    handleTouchPointerDown,
    handlePointerMove,
    handleTouchPointerEnd,
    isClickSuppressed,
  } = useChartTouchScrub({
    dataLength: data.length,
    resolveIndex: resolveBarIndexFromClientX,
    onSelectIndex: (idx) => {
      setActiveIndex((prev) => (prev === idx ? prev : idx));
      setPinnedIndex((prev) => (prev === idx ? prev : idx));
    },
  });

  const handleChartClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (data.length === 0 || isClickSuppressed()) return;
    const idx = resolveBarIndexFromClientX(e.currentTarget, e.clientX);
    const nextPinned = pinnedIndex === idx ? null : idx;
    setPinnedIndex(nextPinned);
    if (nextPinned === null) {
      setActiveIndex(null);
    }
  };

  const handleChartKeyDown = (e: React.KeyboardEvent<SVGSVGElement>) => {
    if (data.length === 0) return;
    const baseIdx = currentIndex ?? data.length - 1;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = Math.min(data.length - 1, baseIdx + 1);
      setActiveIndex(next);
      setPinnedIndex(next);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = Math.max(0, baseIdx - 1);
      setActiveIndex(prev);
      setPinnedIndex(prev);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(0);
      setPinnedIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIndex(data.length - 1);
      setPinnedIndex(data.length - 1);
    } else if (e.key === 'Escape') {
      setActiveIndex(null);
      setPinnedIndex(null);
    }
  };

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
      <div
        ref={chartBoxRef}
        className="relative flex-1 min-h-[180px] w-full overscroll-x-contain touch-pan-y"
      >
        <svg
          width={width}
          height={height}
          role="slider"
          aria-label={ariaLabel}
          aria-valuemin={0}
          aria-valuemax={Math.max(0, data.length - 1)}
          aria-valuenow={currentIndex ?? Math.max(0, data.length - 1)}
          aria-valuetext={activeDatum ? getXLabel(activeDatum) : undefined}
          tabIndex={0}
          className="block w-full h-full overflow-visible cursor-pointer touch-pan-y focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-lg"
          onPointerDown={handleTouchPointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handleTouchPointerEnd}
          onPointerCancel={handleTouchPointerEnd}
          onPointerLeave={(e) => {
            if (e.pointerType !== 'touch') setActiveIndex(null);
          }}
          onClick={handleChartClick}
          onKeyDown={handleChartKeyDown}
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
                onPointerEnter={(e) => {
                  if (e.pointerType !== 'touch') setActiveIndex(idx);
                }}
              >
                {/* Invisible full-height hover column */}
                <rect
                  x={slotX}
                  y={margin.top}
                  width={slotWidth}
                  height={innerHeight}
                  fill={
                    isActive
                      ? isLight
                        ? 'rgba(15,23,42,0.04)'
                        : 'rgba(148,163,184,0.08)'
                      : 'transparent'
                  }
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
                ? {
                    left: Math.min(
                      Math.max(8, width - 210),
                      Math.max(margin.left, activeCenterX + 12)
                    ),
                  }
                : {
                    right: Math.min(
                      Math.max(8, width - 210),
                      Math.max(8, width - activeCenterX + 12)
                    ),
                  }
            }
          >
            {renderTooltip(activeDatum, currentIndex)}
          </div>
        )}
      </div>
    </div>
  );
}
