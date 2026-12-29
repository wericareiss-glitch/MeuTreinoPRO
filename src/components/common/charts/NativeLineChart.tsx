/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  NativeLineChartProps,
  buildMonotonePath,
  computeNiceScale,
  formatAxisTick,
  getVisibleXIndices,
  useChartTouchScrub,
  useContainerDimensions,
} from './chartUtils';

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
        const y =
          margin.top + innerHeight - ((s.getValue(item) - scale.min) / span) * innerHeight;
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

  const resolveIndexFromClientX = (
    svgEl: SVGSVGElement,
    clientX: number,
    cachedRectLeft?: number | null
  ): number => {
    if (data.length <= 1) return 0;
    const rectLeft =
      typeof cachedRectLeft === 'number' ? cachedRectLeft : svgEl.getBoundingClientRect().left;
    const relX = clientX - rectLeft;
    const clamped = Math.max(margin.left, Math.min(margin.left + innerWidth, relX));
    const idx = Math.round(((clamped - margin.left) / innerWidth) * (data.length - 1));
    return Math.max(0, Math.min(data.length - 1, idx));
  };

  const {
    handleTouchPointerDown,
    handlePointerMove,
    handleTouchPointerEnd,
    isClickSuppressed,
  } = useChartTouchScrub({
    dataLength: data.length,
    resolveIndex: resolveIndexFromClientX,
    onSelectIndex: (idx) => {
      setActiveIndex((prev) => (prev === idx ? prev : idx));
      setPinnedIndex((prev) => (prev === idx ? prev : idx));
    },
    onHoverIndex: (idx) => {
      setActiveIndex((prev) => (prev === idx ? prev : idx));
    },
  });

  const handlePointerClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (data.length === 0 || isClickSuppressed()) return;
    const idx = resolveIndexFromClientX(e.currentTarget, e.clientX);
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
          className="block w-full h-full overflow-visible cursor-crosshair touch-pan-y focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-lg"
          onPointerDown={handleTouchPointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handleTouchPointerEnd}
          onPointerCancel={handleTouchPointerEnd}
          onPointerLeave={(e) => {
            if (e.pointerType !== 'touch') setActiveIndex(null);
          }}
          onClick={handlePointerClick}
          onKeyDown={handleChartKeyDown}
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
                    stroke={
                      isActive
                        ? isLight
                          ? '#ffffff'
                          : '#f8fafc'
                        : g.config.dotStroke ?? g.config.color
                    }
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
