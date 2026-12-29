/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef } from 'react';
import { useModalBodyLock } from '../../hooks/useModalBodyLock';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { ModalDragHandle, useSheetDragToClose } from './ModalDragHandle';

export interface BottomSheetModalProps {
  isOpen: boolean;
  onClose?: () => void;
  labelledBy?: string;
  ariaLabel?: string;
  zIndexClass?: string;
  maxWidthClass?: string;
  maxHeightClass?: string;
  overlayClassName?: string;
  containerClassName?: string;
  sheetClassName?: string;
  centered?: boolean;
  showDragHandle?: boolean;
  dragHandleClassName?: string;
  trapFocusActive?: boolean;
  closeOnBackdropClick?: boolean;
  closeOnEscape?: boolean;
  children: React.ReactNode;
}

const noop = () => {};

/**
 * Wrapper padrão de modal/bottom-sheet do MeuTreino Pro:
 * - Altura dinâmica com teclado virtual aberto (--vvh)
 * - Trava e restauração de foco empilhável (useFocusTrap + Escape)
 * - Bloqueio de scroll de fundo com proteção iOS (useModalBodyLock)
 * - Gesto de arrastar para fechar sincronizado com o backdrop (backdropStyle + Android Back)
 */
export const BottomSheetModal: React.FC<BottomSheetModalProps> = ({
  isOpen,
  onClose,
  labelledBy,
  ariaLabel,
  zIndexClass = 'z-50',
  maxWidthClass = 'max-w-lg',
  maxHeightClass = 'max-h-[min(90dvh,calc(var(--vvh,100dvh)-1rem))]',
  overlayClassName = 'bg-slate-950/80 sm:backdrop-blur-sm',
  containerClassName = '',
  sheetClassName = 'bg-[#101828] border border-b-0 sm:border-b border-[#1e2c45] rounded-t-[28px] sm:rounded-3xl flex flex-col shadow-2xl relative overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0',
  centered = false,
  showDragHandle = true,
  dragHandleClassName,
  trapFocusActive = true,
  closeOnBackdropClick = true,
  closeOnEscape = true,
  children,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const canDragClose = showDragHandle && Boolean(onClose);

  useModalBodyLock(isOpen, {
    trapFocus: false,
    onClose: canDragClose ? undefined : onClose,
  });
  useFocusTrap(dialogRef, isOpen && trapFocusActive, {
    onClose: closeOnEscape && onClose ? onClose : undefined,
  });
  const { handleProps, sheetStyle, backdropStyle } = useSheetDragToClose(
    isOpen && canDragClose,
    onClose ?? noop
  );

  if (!isOpen) return null;

  const containerPaddingClass = centered
    ? 'items-center pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))]'
    : 'items-end sm:items-center p-0 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))]';

  const entranceAnimClass = centered ? 'animate-modalPop' : 'animate-sheetSlideUp sm:animate-modalPop';

  return (
    <div
      className={`fixed inset-0 ${zIndexClass} flex ${containerPaddingClass} justify-center animate-fadeIn ${containerClassName}`}
    >
      {/* Backdrop separado sincronizado com o gesto de arrastar */}
      <div
        aria-hidden="true"
        onClick={closeOnBackdropClick && onClose ? onClose : undefined}
        style={canDragClose ? backdropStyle : undefined}
        className={`fixed inset-0 ${overlayClassName}`}
      />

      {/* Superfície do diálogo */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={ariaLabel}
        tabIndex={-1}
        style={canDragClose ? sheetStyle : { overscrollBehavior: 'contain' }}
        className={`w-full ${maxWidthClass} ${maxHeightClass} ${sheetClassName} ${entranceAnimClass} z-10 focus:outline-none`}
      >
        {canDragClose && (
          <ModalDragHandle {...handleProps} className={dragHandleClassName} />
        )}
        {children}
      </div>
    </div>
  );
};
