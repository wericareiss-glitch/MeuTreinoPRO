// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  registerModalBackHandler,
  __resetMobileBackStackForTests,
} from '../mobileBackStack';

describe('mobileBackStack', () => {
  beforeEach(() => {
    __resetMobileBackStackForTests();
    window.history.replaceState({}, '', '/');
  });

  it('closes the topmost modal first when popstate fires (LIFO Android back stack)', () => {
    const closeFirst = vi.fn();
    const closeSecond = vi.fn();

    const unsub1 = registerModalBackHandler(closeFirst);
    const unsub2 = registerModalBackHandler(closeSecond);

    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(closeSecond).toHaveBeenCalledTimes(1);
    expect(closeFirst).not.toHaveBeenCalled();

    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(closeFirst).toHaveBeenCalledTimes(1);

    unsub2();
    unsub1();
  });

  it('does not invoke onClose when modal is dismissed manually via cleanup', () => {
    const closeModal = vi.fn();
    const backSpy = vi.spyOn(window.history, 'back').mockImplementation(() => {});

    const cleanup = registerModalBackHandler(closeModal);
    cleanup();

    expect(closeModal).not.toHaveBeenCalled();
    expect(backSpy).toHaveBeenCalledTimes(1);

    // Simulated programmatic popstate should be ignored
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(closeModal).not.toHaveBeenCalled();

    backSpy.mockRestore();
  });
});
