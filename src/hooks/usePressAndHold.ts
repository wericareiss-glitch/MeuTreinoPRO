/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef } from 'react';
import { soundManager } from '../utils/audio';

export interface UsePressAndHoldOptions {
  onStep: () => void;
  disabled?: boolean;
  /** Atraso inicial antes de começar a repetir ao segurar (ms). */
  initialDelayMs?: number;
  /** Tolerância de movimento do dedo antes de cancelar o hold (evita disparar ao rolar). */
  moveTolerancePx?: number;
  /** Emite retorno tátil leve nos passos repetidos durante o hold. */
  hapticOnRepeat?: boolean;
}

function getRepeatIntervalMs(repeatTickCount: number): number {
  if (repeatTickCount < 3) return 150;
  if (repeatTickCount < 8) return 95;
  return 60;
}

/**
 * Hook ergonômico de press-and-hold com aceleração progressiva para botões +/- no mobile.
 * - Toque curto: dispara normalmente via `onClick` (100% compatível com teclado e leitores de tela).
 * - Segurar: inicia repetição após `initialDelayMs` e acelera progressivamente, suprimindo o `onClick` final.
 * - Movimento do dedo (>12px): cancela imediatamente para não conflitar com rolagem da tela.
 */
export function usePressAndHold({
  onStep,
  disabled = false,
  initialDelayMs = 380,
  moveTolerancePx = 12,
  hapticOnRepeat = false,
}: UsePressAndHoldOptions) {
  const onStepRef = useRef(onStep);
  onStepRef.current = onStep;

  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerOriginRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const didRepeatRef = useRef(false);
  const repeatCountRef = useRef(0);

  const stopHold = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    pointerOriginRef.current = null;
    repeatCountRef.current = 0;
  }, []);

  useEffect(() => {
    if (disabled) {
      stopHold();
    }
  }, [disabled, stopHold]);

  useEffect(() => {
    return () => {
      stopHold();
    };
  }, [stopHold]);

  const scheduleNextRepeat = useCallback(() => {
    const delay = getRepeatIntervalMs(repeatCountRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      if (disabledRef.current || !pointerOriginRef.current) {
        stopHold();
        return;
      }
      repeatCountRef.current += 1;
      onStepRef.current();
      if (hapticOnRepeat) {
        soundManager.vibrate(8);
      }
      scheduleNextRepeat();
    }, delay);
  }, [hapticOnRepeat, stopHold]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (disabledRef.current) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (pointerOriginRef.current && pointerOriginRef.current.pointerId !== e.pointerId) return;

      stopHold();
      didRepeatRef.current = false;
      pointerOriginRef.current = {
        x: e.clientX,
        y: e.clientY,
        pointerId: e.pointerId,
      };

      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (disabledRef.current || !pointerOriginRef.current) {
          stopHold();
          return;
        }
        didRepeatRef.current = true;
        repeatCountRef.current = 1;
        onStepRef.current();
        if (hapticOnRepeat) {
          soundManager.vibrate(10);
        }
        scheduleNextRepeat();
      }, initialDelayMs);
    },
    [hapticOnRepeat, initialDelayMs, scheduleNextRepeat, stopHold]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      const origin = pointerOriginRef.current;
      if (!origin || origin.pointerId !== e.pointerId) return;
      const dist = Math.hypot(e.clientX - origin.x, e.clientY - origin.y);
      if (dist > moveTolerancePx) {
        stopHold();
      }
    },
    [moveTolerancePx, stopHold]
  );

  const onPointerUp = useCallback(
    (e?: React.PointerEvent<HTMLButtonElement>) => {
      if (e && pointerOriginRef.current && pointerOriginRef.current.pointerId !== e.pointerId) return;
      stopHold();
    },
    [stopHold]
  );

  const onPointerCancel = useCallback(
    (e?: React.PointerEvent<HTMLButtonElement>) => {
      if (e && pointerOriginRef.current && pointerOriginRef.current.pointerId !== e.pointerId) return;
      stopHold();
    },
    [stopHold]
  );

  const onPointerLeave = useCallback(
    (e?: React.PointerEvent<HTMLButtonElement>) => {
      if (e && pointerOriginRef.current && pointerOriginRef.current.pointerId !== e.pointerId) return;
      stopHold();
    },
    [stopHold]
  );

  const onBlur = useCallback(() => {
    stopHold();
  }, [stopHold]);

  const onContextMenu = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    if (pointerOriginRef.current || didRepeatRef.current) {
      e.preventDefault();
    }
  }, []);

  const onClick = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabledRef.current) return;
    if (didRepeatRef.current) {
      didRepeatRef.current = false;
      e.preventDefault();
      return;
    }
    onStepRef.current();
  }, []);

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onPointerLeave,
    onBlur,
    onContextMenu,
    onClick,
  };
}
