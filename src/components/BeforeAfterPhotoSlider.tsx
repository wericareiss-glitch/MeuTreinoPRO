/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState } from 'react';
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
  const activePointerIdRef = useRef<number | null>(null);
  const [splitPercent, setSplitPercent] = useState(50);
  const [isDragging, setIsDragging] = useState(false);
  const [showGrid, setShowGrid] = useState(false);

  const updateFromClientX = (clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPercent(Math.max(4, Math.min(96, Math.round(pct * 10) / 10)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== null && activePointerIdRef.current !== e.pointerId) {
      return;
    }
    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic or unsupported pointer capture environments
    }
    setIsDragging(true);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || activePointerIdRef.current !== e.pointerId) return;
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== null && activePointerIdRef.current !== e.pointerId) {
      return;
    }
    activePointerIdRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors when capture was not active
    }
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
          className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 border transition-colors cursor-pointer shrink-0 ${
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
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative w-full aspect-[3/4] max-h-[420px] rounded-2xl overflow-hidden border border-slate-700 bg-slate-950 select-none touch-none cursor-ew-resize"
      >
        {/* Base Layer: AFTER (full frame) */}
        <img
          src={afterSrc}
          alt={`${afterLabel} — ${afterMeta}`}
          referrerPolicy="no-referrer"
          draggable={false}
          className={`absolute inset-0 w-full h-full object-cover transition-[filter] duration-200 ${
            blurred ? 'blur-2xl scale-105' : ''
          }`}
        />

        {/* Clipped Layer: BEFORE (left side up to splitPercent) */}
        <img
          src={beforeSrc}
          alt={`${beforeLabel} — ${beforeMeta}`}
          referrerPolicy="no-referrer"
          draggable={false}
          style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
          className={`absolute inset-0 w-full h-full object-cover transition-[filter] duration-200 ${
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
          style={{ left: `${splitPercent}%` }}
          className="pointer-events-none absolute inset-y-0 z-20 -translate-x-1/2 flex items-center justify-center"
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

      {/* Keyboard / Fine-tune Accessible Range Slider */}
      <input
        type="range"
        min={4}
        max={96}
        step={1}
        value={Math.round(splitPercent)}
        onChange={(e) => setSplitPercent(Number(e.target.value))}
        aria-label={dragHintLabel}
        className="w-full accent-teal-400 cursor-pointer"
      />
    </div>
  );
};
