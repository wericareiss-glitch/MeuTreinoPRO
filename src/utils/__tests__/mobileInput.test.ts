// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
import { createTapGuard, selectInputOnFocus, dismissActiveKeyboard } from '../mobileInput';

describe('mobileInput', () => {
  it('blocks rapid accidental double-taps within cooldown and allows taps after cooldown', () => {
    let now = 1000;
    const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => now);
    const allowTap = createTapGuard(350);

    expect(allowTap()).toBe(true);
    now = 1120;
    expect(allowTap()).toBe(false);
    now = 1349;
    expect(allowTap()).toBe(false);
    now = 1360;
    expect(allowTap()).toBe(true);

    perfSpy.mockRestore();
  });

  it('selects full input text safely when focused', () => {
    const input = document.createElement('input');
    input.type = 'text';
    input.value = '82.5';
    document.body.appendChild(input);
    input.focus();

    const setRangeSpy = vi.spyOn(input, 'setSelectionRange');
    selectInputOnFocus(input);

    expect(setRangeSpy).toHaveBeenCalledWith(0, 4);
    input.remove();
  });

  it('blurs active editable input when dismissActiveKeyboard is called', () => {
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    const blurSpy = vi.spyOn(input, 'blur');

    dismissActiveKeyboard();

    expect(blurSpy).toHaveBeenCalledTimes(1);
    input.remove();
  });
});
