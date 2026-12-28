/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { ArrowRightLeft, Grid3X3 } from 'lucide-react';

export interface BeforeAfterPhotoSliderProps {
  beforeSrc: string;
  afterSrc: string;
  beforeLabel: string;
  afterLabel: string;
  beforeMeta: string;
  afterMeta: string;
  deltaLabel?: string;
  blurred?: boolean;
  gridToggleLabel?: string;
  dragHintLabel?: string;
}

export const BeforeAfterPhotoSlider: React.FC<BeforeAfterPhotoSliderProps> = ({
  beforeSrc,
  afterSrc,
  beforeLabel,
  afterLabel,
  beforeMeta,
  afterMeta,
  deltaLabel,
  blurred = false,
  gridToggleLabel = 'Grade',
  dragHintLabel = 'Arraste para comparar',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const beforeImgRef = useRef<HTMLImageElement>(null);
  const dividerRef = useRef<HTMLDivElement>(null);
  const rangeInputRef = useRef<HTMLInputElement>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const cachedRectRef = useRef<{ left: number; width: number } | null>(null);
  const livePercentRef = useRef<number>(50);
  const pendingClientXRef = useRef<number | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const [splitPercent, setSplitPercent] = useState(50);
  const [isDragging, setIsDragging] = useState(false);
  const [showGrid, setShowGrid] = useState(false);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, []);

  const computePercentFromClientX = (clientX: number): number | null => {
    let rect = cachedRectRef.current;
    if (!rect || rect.width <= 0) {
      const el = containerRef.current;
      if (!el) return null;
      const measured = el.getBoundingClientRect();
      if (measured.width <= 0) return null;
      rect = { left: measured.left, width: measured.width };
      cachedRectRef.current = rect;
    }
    const pct = ((clientX - rect.left) / rect.width) * 100;
    return Math.max(4, Math.min(96, Math.round(pct * 10) / 10));
  };

  const applyVisualSplit = (pct: number) => {
    livePercentRef.current = pct;
    if (beforeImgRef.current) {
      beforeImgRef.current.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
    }
    if (dividerRef.current) {
      dividerRef.current.style.left = `${pct}%`;
    }
    if (rangeInputRef.current) {
      rangeInputRef.current.value = String(Math.round(pct));
    }
  };

  const flushPendingDragFrame = () => {
    rafIdRef.current = null;
    const clientX = pendingClientXRef.current;
    pendingClientXRef.current = null;
    if (clientX === null) return;
    const pct = computePercentFromClientX(clientX);
    if (pct !== null) {
      applyVisualSplit(pct);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) {
      return;
    }
    if (activePointerIdRef.current !== null && activePointerIdRef.current !== e.pointerId) {
      return;
    }
    // Preserva zona morta de 16px nas extremidades da tela para o gesto nativo Voltar do iOS/Android
    if (
      e.pointerType === 'touch' &&
      typeof window !== 'undefined' &&
      (e.clientX < 16 || e.clientX > window.innerWidth - 16)
    ) {
      return;
    }
    e.stopPropagation();
    activePointerIdRef.current = e.pointerId;
    const el = containerRef.current;
    if (el) {
      const measured = el.getBoundingClientRect();
      cachedRectRef.current = measured.width > 0 ? { left: measured.left, width: measured.width } : null;
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic or unsupported pointer capture environments
    }
    setIsDragging(true);
    const initialPct = computePercentFromClientX(e.clientX);
    if (initialPct !== null) {
      applyVisualSplit(initialPct);
      setSplitPercent(initialPct);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    pendingClientXRef.current = e.clientX;
    if (rafIdRef.current === null) {
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        rafIdRef.current = window.requestAnimationFrame(flushPendingDragFrame);
      } else {
        flushPendingDragFrame();
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== null && activePointerIdRef.current !== e.pointerId) {
      return;
    }
    if (rafIdRef.current !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (pendingClientXRef.current !== null) {
      flushPendingDragFrame();
    }
    activePointerIdRef.current = null;
    cachedRectRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors when capture was not active
    }
    setSplitPercent(livePercentRef.current);
    setIsDragging(false);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
        <span className="truncate">{dragHintLabel}</span>
        <button
          type="button"
          onClick={() => setShowGrid((prev) => !prev)}
          aria-pressed={showGrid}
          className={`min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-bold flex items-center gap-1.5 border transition-colors cursor-pointer shrink-0 touch-manipulation active:scale-95 ${
            showGrid
              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
              : 'bg-[#0b1322] text-slate-400 border-slate-800 hover:text-white'
          }`}
        >
          <Grid3X3 className="w-3.5 h-3.5" />
          <span>{gridToggleLabel}</span>
        </button>
      </div>

      {/* Interactive Curtain Viewport */}
      <div
        ref={containerRef}
        data-no-sheet-drag="true"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative w-full aspect-[3/4] max-h-[420px] rounded-2xl overflow-hidden border border-slate-700 bg-slate-950 select-none touch-none overscroll-x-contain cursor-ew-resize"
      >
        {/* Base Layer: AFTER (full frame) */}
        <img
          src={afterSrc}
          alt={`${afterLabel} — ${afterMeta}`}
          referrerPolicy="no-referrer"
          decoding="async"
          draggable={false}
          className={`absolute inset-0 w-full h-full object-cover transition-[filter] duration-200 ${
            blurred ? 'blur-2xl scale-105' : ''
          }`}
        />

        {/* Clipped Layer: BEFORE (left side up to splitPercent) */}
        <img
          ref={beforeImgRef}
          src={beforeSrc}
          alt={`${beforeLabel} — ${beforeMeta}`}
          referrerPolicy="no-referrer"
          decoding="async"
          draggable={false}
          style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
          className={`absolute inset-0 w-full h-full object-cover transition-[filter] duration-200 will-change-[clip-path] ${
            blurred ? 'blur-2xl scale-105' : ''
          }`}
        />

        {/* Optional 3x3 Alignment Grid */}
        {showGrid && (
          <div className="pointer-events-none absolute inset-0 z-10">
            <div className="absolute top-1/3 inset-x-0 border-t border-white/25" />
            <div className="absolute top-2/3 inset-x-0 border-t border-white/25" />
            <div className="absolute left-1/3 inset-y-0 border-l border-white/25" />
            <div className="absolute left-2/3 inset-y-0 border-l border-white/25" />
          </div>
        )}

        {/* Measured Contrast Scrim for Bottom Metadata */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/85 via-black/45 to-transparent z-10" />

        {/* Before / After Labels over Scrim */}
        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex items-end justify-between gap-2 text-xs">
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-slate-300 block">{beforeLabel}</span>
            <span className="text-xs font-mono font-extrabold text-white tabular-nums">{beforeMeta}</span>
          </div>
          {deltaLabel && (
            <span className="text-xs font-mono font-black text-emerald-300 tabular-nums shrink-0">
              {deltaLabel}
            </span>
          )}
          <div className="min-w-0 text-right">
            <span className="text-[11px] font-bold text-emerald-300 block">{afterLabel}</span>
            <span className="text-xs font-mono font-extrabold text-white tabular-nums">{afterMeta}</span>
          </div>
        </div>

        {/* Vertical Divider Line + Ergonomic 44x44px Thumb Handle */}
        <div
          ref={dividerRef}
          style={{ left: `${splitPercent}%` }}
          className="pointer-events-none absolute inset-y-0 z-20 -translate-x-1/2 flex items-center justify-center will-change-[left]"
        >
          <div className="w-0.5 h-full bg-white/90 shadow-[0_0_12px_rgba(0,0,0,0.8)]" />
          <div
            className={`absolute w-11 h-11 rounded-full bg-slate-950/90 border-2 border-white text-white shadow-xl flex items-center justify-center transition-transform ${
              isDragging ? 'scale-110 border-emerald-400 text-emerald-300' : ''
            }`}
          >
            <ArrowRightLeft className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Keyboard / Fine-tune Accessible Range Slider (isolado do pull-to-close com área tátil de 44px) */}
      <div data-no-sheet-drag="true" className="min-h-[44px] flex items-center">
        <input
          ref={rangeInputRef}
          type="range"
          min={4}
          max={96}
          step={1}
          value={Math.round(splitPercent)}
          onChange={(e) => {
            const val = Number(e.target.value);
            livePercentRef.current = val;
            setSplitPercent(val);
          }}
          aria-label={dragHintLabel}
          className="w-full h-10 accent-teal-400 cursor-pointer touch-manipulation"
        />
      </div>
    </div>
  );
};
