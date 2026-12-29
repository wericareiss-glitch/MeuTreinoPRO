/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { getCurrentLanguage, pickLang } from '../../utils/i18n';
import { useModalBodyLock } from '../../hooks/useModalBodyLock';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { ModalDragHandle, useSheetDragToClose } from './ModalDragHandle';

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
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();

  const defaultCloseLabel = pickLang(getCurrentLanguage(), 'Fechar', 'Close', 'Cerrar');
  const resolvedCloseLabel = closeLabel || defaultCloseLabel;

  // Android Back + arraste pelo puxador, cabeçalho e corpo (quando scrollTop === 0) gerenciados pelo useSheetDragToClose
  const { isDragging, handleProps, sheetStyle, backdropStyle } = useSheetDragToClose(isOpen, onClose);
  useModalBodyLock(isOpen, { trapFocus: false });
  useFocusTrap(sheetRef, isOpen, { onClose });

  if (typeof document === 'undefined' || !isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[999] flex flex-col justify-end pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:justify-center sm:items-center sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))]"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      {/* Backdrop escurecido com redução progressiva de opacidade ao arrastar */}
      <div
        className={`fixed inset-0 bg-black/75 cursor-pointer animate-fadeIn ${
          isDragging ? '' : 'sm:backdrop-blur-xs'
        }`}
        style={backdropStyle}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Página / Bottom Sheet de Opções otimizada para uso mobile com uma mão */}
      <div
        ref={sheetRef}
        tabIndex={-1}
        className={`relative z-10 w-full sm:max-w-md bg-theme-surface border-t sm:border border-theme-menu rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[min(85dvh,calc(var(--vvh,100dvh)-1rem))] overflow-hidden focus:outline-none ${
          isDragging ? '' : 'animate-sheetSlideUp'
        }`}
        style={sheetStyle}
      >
        {/* Puxador superior — conecta automaticamente arraste pelo cabeçalho e pelo corpo quando no topo */}
        <ModalDragHandle {...handleProps} />

        {/* Cabeçalho do Menu de Opções */}
        <div className="px-5 pt-1 sm:pt-3 pb-3 border-b border-theme-menu-subtle flex items-center justify-between gap-3 shrink-0 select-none sm:select-auto">
          <div className="flex items-center gap-3 min-w-0">
            {icon && (
              <div className="w-10 h-10 rounded-2xl bg-theme-surface-secondary text-theme-heading border border-theme-menu-subtle flex items-center justify-center shrink-0">
                {icon}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 id={titleId} className="text-base font-extrabold text-theme-heading truncate">
                  {title}
                </h3>
                {badge && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
                    {badge}
                  </span>
                )}
              </div>
              {subtitle && (
                <p className="text-xs text-theme-muted line-clamp-2 leading-snug mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-transparent hover:bg-black/5 dark:hover:bg-white/10 text-theme-muted hover:text-theme-heading flex items-center justify-center transition-colors cursor-pointer shrink-0 touch-manipulation active:scale-95"
            aria-label={resolvedCloseLabel}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Lista de Opções (Amplas e fáceis de tocar com o polegar + safe-area iOS) */}
        <div className="p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-4 space-y-2 overflow-y-auto flex-1 min-h-0 overscroll-contain">
          {children}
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
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={`w-full min-h-[54px] p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3.5 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-[0.99] touch-manipulation ${itemStyle} ${
        disabled ? 'opacity-40 cursor-not-allowed' : ''
      }`}
    >
      <div className="flex items-center gap-3.5 min-w-0 flex-1">
        <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${iconStyle}`}>
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-bold leading-snug line-clamp-2">
              {title}
            </span>
            {badge && (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-400 shrink-0">
                {badge}
              </span>
            )}
          </div>
          {description && (
            <span className="text-xs text-theme-muted block line-clamp-2 leading-snug mt-0.5">
              {description}
            </span>
          )}
        </div>
      </div>
    </button>
  );
};
