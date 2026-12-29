// @vitest-environment happy-dom
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { I18nProvider } from '../../utils/i18n';
import { PlateCalculatorModal } from '../PlateCalculatorModal';
import { WarmupModal } from '../WarmupModal';
import { PWAInstallButton } from '../PWAInstallButton';
import { BiometricLockScreen } from '../BiometricLockScreen';
import { UserProfile } from '../../types/workout';
import { createDefaultBudgets } from '../../utils/auth';

const mockUser: UserProfile = {
  id: 'u_lock_test',
  name: 'Alex Atleta',
  username: 'alex',
  password: '',
  weightKg: 80,
  heightM: 178,
  gender: 'male',
  level: 'intermediate',
  focus: 'balanced',
  frequency: 4,
  preferredSplit: 'upper_lower',
  exercisesPerMuscle: 2,
  weeklyBudget: 60,
  muscleBudgets: createDefaultBudgets(60, 'balanced'),
  isVisitor: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('Unified BottomSheetModal & security overlay accessibility', () => {
  afterEach(() => {
    cleanup();
  });

  it('PlateCalculatorModal uses unified dialog semantics, applies weight, and closes on Escape', () => {
    const onClose = vi.fn();
    const onApplyWeight = vi.fn();

    render(
      <I18nProvider>
        <PlateCalculatorModal
          isOpen
          initialWeightKg={100}
          exerciseName="Supino Reto"
          onClose={onClose}
          onApplyWeight={onApplyWeight}
        />
      </I18nProvider>
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.className).toContain('--vvh');

    fireEvent.click(screen.getByRole('button', { name: /Aplicar 100 kg|Apply 100 kg/i }));
    expect(onApplyWeight).toHaveBeenCalledWith(100);
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('WarmupModal uses unified dialog semantics, injects warmup sets, and closes on Escape', () => {
    const onClose = vi.fn();
    const onInjectWarmupSets = vi.fn();

    render(
      <I18nProvider>
        <WarmupModal
          isOpen
          onClose={onClose}
          exerciseName="Agachamento Livre"
          initialWeight="100"
          onInjectWarmupSets={onInjectWarmupSets}
        />
      </I18nProvider>
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: /Inserir 3 séries \[W\]|Insert 3 \[W\] sets/i }));
    expect(onInjectWarmupSets).toHaveBeenCalledTimes(1);
    expect(onInjectWarmupSets.mock.calls[0][0]).toHaveLength(3);
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('PWAInstallButton opens focus-trapped guide dialog and closes cleanly on Escape', () => {
    render(
      <I18nProvider>
        <PWAInstallButton variant="full" />
      </I18nProvider>
    );

    const triggerBtn = screen.getByRole('button');
    fireEvent.click(triggerBtn);

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('BiometricLockScreen traps focus and cannot be bypassed via Escape key', () => {
    const onUnlocked = vi.fn();
    const onSwitchAccount = vi.fn();

    render(
      <I18nProvider>
        <BiometricLockScreen
          user={mockUser}
          onUnlocked={onUnlocked}
          onSwitchAccount={onSwitchAccount}
        />
      </I18nProvider>
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onUnlocked).not.toHaveBeenCalled();
    expect(onSwitchAccount).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});
