/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { getCurrentLanguage, pickLang } from '../../utils/i18n';
import { useModalBodyLock } from '../../hooks/useModalBodyLock';

export interface ActionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  badge?: string;
  children: React.ReactNode;
  closeLabel?: string;
}

export const ActionSheet: React.FC<ActionSheetProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  badge,
  children,
  closeLabel,
}) => {
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartYRef = useRef<number | null>(null);
  const dragStartTimeRef = useRef<number>(0);

  const defaultCloseLabel = pickLang(getCurrentLanguage(), 'Fechar', 'Close', 'Cerrar');
  const resolvedCloseLabel = closeLabel || defaultCloseLabel;

  useModalBodyLock(isOpen);

  useEffect(() => {
    if (!isOpen) {
      setDragOffsetY(0);
      setIsDragging(false);
      dragStartYRef.current = null;
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const handleDragPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartYRef.current = e.clientY;
    dragStartTimeRef.current = performance.now();
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture may fail in synthetic events
    }
  };

  const handleDragPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const deltaY = Math.max(0, e.clientY - dragStartYRef.current);
    setDragOffsetY(deltaY);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const deltaY = Math.max(0, e.clientY - dragStartYRef.current);
    const elapsedMs = Math.max(16, performance.now() - dragStartTimeRef.current);
    const velocityPxPerSec = (deltaY / elapsedMs) * 1000;

    dragStartYRef.current = null;
    setIsDragging(false);

    if (deltaY > 90 || (deltaY > 36 && velocityPxPerSec > 500)) {
      setDragOffsetY(0);
      onClose();
      return;
    }
    setDragOffsetY(0);
  };

  if (typeof document === 'undefined' || !isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[999] flex flex-col justify-end sm:justify-center sm:items-center sm:p-4">
      {/* Backdrop escurecido com toque para fechar */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs cursor-pointer animate-fadeIn"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Página / Bottom Sheet de Opções otimizada para uso mobile com uma mão */}
      <div
        className={`relative z-10 w-full sm:max-w-md bg-theme-surface border-t sm:border border-theme-menu rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[85dvh] overflow-hidden ${
          isDragging ? '' : 'animate-sheetSlideUp transition-transform duration-200 ease-out'
        }`}
        style={{
          overscrollBehavior: 'contain',
          transform: dragOffsetY > 0 ? `translateY(${dragOffsetY}px)` : undefined,
        }}
        role="dialog"
        aria-modal="true"
      >
        {/* Barra puxador (drag handle) para mobile */}
        <div
          onPointerDown={handleDragPointerDown}
          onPointerMove={handleDragPointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          className="pt-3 pb-2 flex justify-center cursor-grab active:cursor-grabbing touch-none select-none sm:hidden"
        >
          <div className="w-12 h-1.5 rounded-full bg-slate-500/40" />
        </div>

        {/* Cabeçalho do Menu de Opções */}
        <div className="px-5 pt-3 pb-3 border-b border-theme-menu-subtle flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {icon && (
              <div className="w-10 h-10 rounded-2xl bg-theme-surface-secondary text-theme-heading border border-theme-menu-subtle flex items-center justify-center shrink-0">
                {icon}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-extrabold text-theme-heading truncate">
                  {title}
                </h3>
                {badge && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                    {badge}
                  </span>
                )}
              </div>
              {subtitle && (
                <p className="text-xs text-theme-muted truncate mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-transparent hover:bg-black/5 dark:hover:bg-white/10 text-theme-muted hover:text-theme-heading flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label={resolvedCloseLabel}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Lista de Opções (Amplas e fáceis de tocar com o polegar) */}
        <div className="p-4 space-y-2 overflow-y-auto max-h-[60dvh] overscroll-contain">
          {children}
        </div>

        {/* Botão de Fechar no rodapé (alcance imediato do polegar + safe-area iOS) */}
        <div className="px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-theme-menu-subtle bg-theme-surface">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-3 rounded-2xl bg-theme-surface-secondary hover:bg-black/5 dark:hover:bg-white/10 text-theme-muted hover:text-theme-heading font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer active:scale-[0.99] border border-theme-menu-subtle"
          >
            {resolvedCloseLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export interface ActionSheetItemProps {
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  description?: string;
  variant?: 'default' | 'danger' | 'accent';
  badge?: string;
  disabled?: boolean;
}

export const ActionSheetItem: React.FC<ActionSheetItemProps> = ({
  onClick,
  icon,
  title,
  description,
  variant = 'default',
  badge,
  disabled = false,
}) => {
  const isDanger = variant === 'danger';
  const isAccent = variant === 'accent';

  let itemStyle = 'bg-theme-surface-secondary hover:bg-white/5 border-theme-menu-subtle text-theme-heading';
  let iconStyle = 'bg-theme-menu text-theme-muted border-theme-menu';

  if (isDanger) {
    itemStyle = 'bg-rose-500/10 hover:bg-rose-500/15 border-rose-500/30 text-rose-400';
    iconStyle = 'bg-rose-500/20 text-rose-400 border-rose-500/30';
  } else if (isAccent) {
    itemStyle = 'bg-emerald-500/10 hover:bg-emerald-500/15 border-emerald-500/30 text-emerald-400';
    iconStyle = 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30';
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`w-full min-h-[54px] p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3.5 transition-all cursor-pointer active:scale-[0.99] ${itemStyle} ${
        disabled ? 'opacity-40 cursor-not-allowed' : ''
      }`}
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${iconStyle}`}>
          {icon}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold block truncate">
              {title}
            </span>
            {badge && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-400">
                {badge}
              </span>
            )}
          </div>
          {description && (
            <span className="text-xs text-theme-muted block truncate mt-0.5">
              {description}
            </span>
          )}
        </div>
      </div>
    </button>
  );
};
