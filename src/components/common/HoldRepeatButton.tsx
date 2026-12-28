/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { usePressAndHold } from '../../hooks/usePressAndHold';

export interface HoldRepeatButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  onStep: () => void;
  initialDelayMs?: number;
  hapticOnRepeat?: boolean;
}

/**
 * Botão drop-in para ajustes contínuos (+/-, -15s/+15s) com aceleração progressiva ao segurar.
 */
export const HoldRepeatButton: React.FC<HoldRepeatButtonProps> = ({
  onStep,
  initialDelayMs,
  hapticOnRepeat = false,
  disabled,
  onPointerDown: externalPointerDown,
  onPointerMove: externalPointerMove,
  onPointerUp: externalPointerUp,
  onPointerCancel: externalPointerCancel,
  onPointerLeave: externalPointerLeave,
  onBlur: externalBlur,
  onContextMenu: externalContextMenu,
  type = 'button',
  className,
  ...rest
}) => {
  const holdHandlers = usePressAndHold({
    onStep,
    disabled,
    initialDelayMs,
    hapticOnRepeat,
  });

  const mergedClassName = [
    'touch-manipulation select-none',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type={type}
      disabled={disabled}
      {...rest}
      className={mergedClassName}
      onPointerDown={(e) => {
        externalPointerDown?.(e);
        holdHandlers.onPointerDown(e);
      }}
      onPointerMove={(e) => {
        externalPointerMove?.(e);
        holdHandlers.onPointerMove(e);
      }}
      onPointerUp={(e) => {
        externalPointerUp?.(e);
        holdHandlers.onPointerUp(e);
      }}
      onPointerCancel={(e) => {
        externalPointerCancel?.(e);
        holdHandlers.onPointerCancel(e);
      }}
      onPointerLeave={(e) => {
        externalPointerLeave?.(e);
        holdHandlers.onPointerLeave(e);
      }}
      onBlur={(e) => {
        externalBlur?.(e);
        holdHandlers.onBlur();
      }}
      onContextMenu={(e) => {
        externalContextMenu?.(e);
        holdHandlers.onContextMenu(e);
      }}
      onClick={holdHandlers.onClick}
    />
  );
};
