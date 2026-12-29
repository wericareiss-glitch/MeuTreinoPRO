// @vitest-environment happy-dom
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { BottomSheetModal } from '../common/BottomSheetModal';

describe('BottomSheetModal A11y & mobile guarantees', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders dialog semantics, aria-labelledby, and virtual-keyboard-aware --vvh height class', () => {
    const onClose = vi.fn();
    render(
      <BottomSheetModal isOpen onClose={onClose} labelledBy="modal-title-1">
        <h2 id="modal-title-1">Calculadora de Anilhas</h2>
        <button type="button">Aplicar</button>
      </BottomSheetModal>
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('modal-title-1');
    expect(dialog.className).toContain('--vvh');
    expect(screen.getByText('Calculadora de Anilhas')).toBeTruthy();
  });

  it('closes on Escape key and on backdrop click by default', () => {
    const onClose = vi.fn();
    render(
      <BottomSheetModal isOpen onClose={onClose} ariaLabel="Modal de teste">
        <button type="button">Botão interno</button>
      </BottomSheetModal>
    );

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    const dialog = screen.getByRole('dialog');
    const backdrop = dialog.previousElementSibling as HTMLElement;
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('respects closeOnEscape={false} and closeOnBackdropClick={false} guards', () => {
    const onClose = vi.fn();
    render(
      <BottomSheetModal
        isOpen
        onClose={onClose}
        ariaLabel="Modal bloqueado"
        closeOnEscape={false}
        closeOnBackdropClick={false}
      >
        <button type="button">Importando...</button>
      </BottomSheetModal>
    );

    fireEvent.keyDown(document, { key: 'Escape' });
    const dialog = screen.getByRole('dialog');
    const backdrop = dialog.previousElementSibling as HTMLElement;
    fireEvent.click(backdrop);

    expect(onClose).not.toHaveBeenCalled();
  });

  it('renders nothing when isOpen is false', () => {
    const { container } = render(
      <BottomSheetModal isOpen={false} onClose={vi.fn()} ariaLabel="Fechado">
        <div>Oculto</div>
      </BottomSheetModal>
    );
    expect(container.innerHTML).toBe('');
  });
});
