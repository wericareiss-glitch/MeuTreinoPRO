/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';

export interface SheetDragHandleProps {
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => void;
}

export function useSheetDragToClose(isOpen: boolean, onClose: () => void) {
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartYRef = useRef<number | null>(null);
  const dragStartTimeRef = useRef<number>(0);
  const activePointerIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setDragOffsetY(0);
      setIsDragging(false);
      dragStartYRef.current = null;
      activePointerIdRef.current = null;
    }
  }, [isOpen]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (activePointerIdRef.current !== null) return;
    activePointerIdRef.current = e.pointerId;
    dragStartYRef.current = e.clientY;
    dragStartTimeRef.current = performance.now();
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture may fail in synthetic events
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null || activePointerIdRef.current !== e.pointerId) return;
    const deltaY = Math.max(0, e.clientY - dragStartYRef.current);
    setDragOffsetY(deltaY);
  };

  const releaseCaptureSafely = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore synthetic event release errors
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null || activePointerIdRef.current !== e.pointerId) return;
    const deltaY = Math.max(0, e.clientY - dragStartYRef.current);
    const elapsedMs = Math.max(16, performance.now() - dragStartTimeRef.current);
    const velocityPxPerSec = (deltaY / elapsedMs) * 1000;

    releaseCaptureSafely(e);
    dragStartYRef.current = null;
    activePointerIdRef.current = null;
    setIsDragging(false);

    if (deltaY > 90 || (deltaY > 36 && velocityPxPerSec > 500)) {
      setDragOffsetY(0);
      onClose();
      return;
    }
    setDragOffsetY(0);
  };

  const cancelDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== null && activePointerIdRef.current !== e.pointerId) return;
    releaseCaptureSafely(e);
    dragStartYRef.current = null;
    activePointerIdRef.current = null;
    setIsDragging(false);
    setDragOffsetY(0);
  };

  const handleProps: SheetDragHandleProps = {
    onPointerDown: handlePointerDown,
    onPointerMove: handlePointerMove,
    onPointerUp: finishDrag,
    onPointerCancel: cancelDrag,
  };

  const sheetStyle: React.CSSProperties = {
    overscrollBehavior: 'contain',
    transform: dragOffsetY > 0 ? `translate3d(0, ${dragOffsetY}px, 0)` : undefined,
    willChange: isDragging ? 'transform' : undefined,
    transition: isDragging ? 'none' : 'transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1)',
  };

  return {
    isDragging,
    dragOffsetY,
    handleProps,
    sheetStyle,
  };
}

interface ModalDragHandleProps extends SheetDragHandleProps {
  className?: string;
}

export const ModalDragHandle: React.FC<ModalDragHandleProps> = ({
  className = '',
  ...pointerProps
}) => (
  <div
    {...pointerProps}
    aria-hidden="true"
    className={`pt-2.5 pb-1.5 flex justify-center cursor-grab active:cursor-grabbing touch-none select-none shrink-0 sm:hidden ${className}`}
  >
    <div className="w-11 h-1.5 rounded-full bg-slate-500/45" />
  </div>
);
