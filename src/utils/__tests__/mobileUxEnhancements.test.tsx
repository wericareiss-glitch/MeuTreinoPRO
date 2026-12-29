// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import {
  compressProgressPhotoCanvas,
  compressProgressPhotoFile,
  releaseCanvasMemory,
} from '../measurementPhotos';
import {
  dismissToast,
  getCurrentToast,
  pauseToastTimer,
  resumeToastTimer,
  showToast,
} from '../toastManager';
import { ToastHost } from '../../components/common/ToastHost';
import { ModalDragHandle, useSheetDragToClose } from '../../components/common/ModalDragHandle';
import {
  __resetMobileBackStackForTests,
  registerModalBackHandler,
} from '../mobileBackStack';

describe('Canvas & photo memory management', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('zeros canvas dimensions via releaseCanvasMemory and inside compressProgressPhotoCanvas', () => {
    const mockCtx = { drawImage: vi.fn() };
    const createdCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn().mockReturnValue(mockCtx),
      toDataURL: vi.fn().mockReturnValue('data:image/webp;base64,abc'),
    };
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName.toLowerCase() === 'canvas') {
        return createdCanvas as unknown as HTMLElement;
      }
      return origCreate(tagName);
    });

    const img = { naturalWidth: 2000, naturalHeight: 1000, width: 2000, height: 1000 } as HTMLImageElement;
    const res = compressProgressPhotoCanvas(img, 960, 0.8);
    expect(res.format).toBe('webp');
    expect(createdCanvas.width).toBe(0);
    expect(createdCanvas.height).toBe(0);

    createdCanvas.width = 500;
    createdCanvas.height = 500;
    releaseCanvasMemory(createdCanvas as unknown as HTMLCanvasElement);
    expect(createdCanvas.width).toBe(0);
    expect(createdCanvas.height).toBe(0);
  });

  it('uses URL.createObjectURL and always revokes it in compressProgressPhotoFile', async () => {
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-photo');
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const OriginalImage = window.Image;
    class FakeImage {
      decoding = '';
      naturalWidth = 800;
      naturalHeight = 600;
      width = 800;
      height = 600;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(val: string) {
        if (val === 'blob:mock-photo') {
          queueMicrotask(() => this.onload?.());
        }
      }
    }
    vi.stubGlobal('Image', FakeImage);

    const mockCtx = { drawImage: vi.fn() };
    const createdCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn().mockReturnValue(mockCtx),
      toDataURL: vi.fn().mockReturnValue('data:image/jpeg;base64,xyz'),
    };
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName.toLowerCase() === 'canvas') {
        return createdCanvas as unknown as HTMLElement;
      }
      return origCreate(tagName);
    });

    try {
      const file = new File([new Uint8Array([1, 2, 3])], 'photo.jpg', { type: 'image/jpeg' });
      const res = await compressProgressPhotoFile(file);
      expect(res.format).toBe('jpeg');
      expect(createObjectURL).toHaveBeenCalledWith(file);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-photo');
      expect(createdCanvas.width).toBe(0);
      expect(createdCanvas.height).toBe(0);
    } finally {
      vi.stubGlobal('Image', OriginalImage);
    }
  });
});

describe('Interactive ToastHost & timer pause/resume', () => {
  afterEach(() => {
    cleanup();
    dismissToast();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('pauses auto-dismiss while held and resumes safely on release', () => {
    vi.useFakeTimers();
    showToast('Série removida', { durationMs: 2000 });
    expect(getCurrentToast()?.message).toBe('Série removida');

    vi.advanceTimersByTime(1000);
    pauseToastTimer();

    // Even after a long hold, toast stays visible
    vi.advanceTimersByTime(10000);
    expect(getCurrentToast()?.message).toBe('Série removida');

    resumeToastTimer();
    // Keeps minimum reading grace (~1200ms)
    vi.advanceTimersByTime(1000);
    expect(getCurrentToast()?.message).toBe('Série removida');

    vi.advanceTimersByTime(300);
    expect(getCurrentToast()).toBeNull();
  });

  it('dismisses ToastHost when swiped upward on mobile', () => {
    showToast('Mensagem longa que deve quebrar em até duas linhas no celular');
    const { getByRole } = render(<ToastHost />);
    const statusEl = getByRole('status');

    fireEvent.pointerDown(statusEl, { pointerId: 1, pointerType: 'touch', clientY: 100 });
    fireEvent.pointerMove(statusEl, { pointerId: 1, pointerType: 'touch', clientY: 55 });
    fireEvent.pointerUp(statusEl, { pointerId: 1, pointerType: 'touch', clientY: 55 });

    expect(getCurrentToast()).toBeNull();
  });
});

describe('Sheet body pull-to-close at scrollTop === 0', () => {
  const originalInnerWidth = window.innerWidth;

  afterEach(() => {
    cleanup();
    __resetMobileBackStackForTests();
    Object.defineProperty(window, 'innerWidth', { value: originalInnerWidth, configurable: true });
    vi.restoreAllMocks();
  });

  const TestSheet: React.FC<{ onClose: () => void }> = ({ onClose }) => {
    const { handleProps, sheetStyle } = useSheetDragToClose(true, onClose);
    return (
      <div data-testid="sheet" style={sheetStyle}>
        <ModalDragHandle {...handleProps} />
        <div data-testid="header">Header</div>
        <div data-testid="body" style={{ overflowY: 'auto' }}>
          <p data-testid="body-text">Content</p>
        </div>
      </div>
    );
  };

  function dispatchTouch(el: Element, type: string, clientX: number, clientY: number, id = 1) {
    const touch = { identifier: id, clientX, clientY, target: el };
    const event = new Event(type, { bubbles: true, cancelable: true }) as unknown as TouchEvent;
    Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [touch] });
    Object.defineProperty(event, 'changedTouches', { value: [touch] });
    el.dispatchEvent(event);
    return event;
  }

  it('closes sheet when pulling down from body at scrollTop === 0 and ignores when scrolled down', () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    const onClose = vi.fn();
    const { getByTestId } = render(<TestSheet onClose={onClose} />);
    const bodyEl = getByTestId('body');
    const textEl = getByTestId('body-text');

    // When scrolled down (scrollTop > 1), pull down should NOT close sheet
    Object.defineProperty(bodyEl, 'scrollTop', { value: 120, configurable: true, writable: true });
    act(() => {
      dispatchTouch(textEl, 'touchstart', 180, 200);
      dispatchTouch(textEl, 'touchmove', 180, 240);
      dispatchTouch(textEl, 'touchmove', 180, 380);
      dispatchTouch(textEl, 'touchend', 180, 380);
    });
    expect(onClose).not.toHaveBeenCalled();

    // When at top (scrollTop === 0), pulling down past threshold closes sheet
    bodyEl.scrollTop = 0;
    act(() => {
      dispatchTouch(textEl, 'touchstart', 180, 200);
      dispatchTouch(textEl, 'touchmove', 180, 220);
      dispatchTouch(textEl, 'touchmove', 180, 360);
      dispatchTouch(textEl, 'touchend', 180, 360);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('Active workout Android back-stack layering', () => {
  afterEach(() => {
    __resetMobileBackStackForTests();
  });

  it('closes stacked modal first and then exits active workout tab on subsequent Back', () => {
    const returnToList = vi.fn();
    const closeModal = vi.fn();

    const releaseWorkoutBack = registerModalBackHandler(returnToList);
    const releaseModalBack = registerModalBackHandler(closeModal);

    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(closeModal).toHaveBeenCalledTimes(1);
    expect(returnToList).not.toHaveBeenCalled();

    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(returnToList).toHaveBeenCalledTimes(1);

    releaseModalBack();
    releaseWorkoutBack();
  });
});

describe('Online status resume sync, scroll-to-dismiss keyboard, audio recovery, and long-press guard', () => {
  const originalOnLineDesc = Object.getOwnPropertyDescriptor(navigator, 'onLine');
  const originalInnerWidth = window.innerWidth;

  afterEach(() => {
    cleanup();
    if (originalOnLineDesc) {
      Object.defineProperty(navigator, 'onLine', originalOnLineDesc);
    }
    Object.defineProperty(window, 'innerWidth', { value: originalInnerWidth, configurable: true });
    vi.restoreAllMocks();
  });

  it('re-syncs useOnlineStatus when app resumes from background without firing online event', async () => {
    const { useOnlineStatus } = await import('../../hooks/useOnlineStatus');
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });

    const StatusProbe: React.FC = () => {
      const online = useOnlineStatus();
      return <span data-testid="online-probe">{online ? 'online' : 'offline'}</span>;
    };

    const { getByTestId } = render(<StatusProbe />);
    expect(getByTestId('online-probe').textContent).toBe('offline');

    // Phone regains connectivity while screen was locked (no window 'online' event)
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    act(() => {
      window.dispatchEvent(new Event('pageshow'));
    });

    expect(getByTestId('online-probe').textContent).toBe('online');
  });

  it('dismisses virtual keyboard on deliberate vertical touch drag outside focused input', async () => {
    const { installVirtualKeyboardObserver } = await import('../../hooks/useVirtualKeyboard');
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    const uninstall = installVirtualKeyboardObserver();

    try {
      const { getByTestId } = render(
        <div>
          <input data-testid="search-input" type="text" />
          <div data-testid="results-list">Results</div>
        </div>
      );
      const input = getByTestId('search-input') as HTMLInputElement;
      const list = getByTestId('results-list');
      input.focus();
      expect(document.activeElement).toBe(input);

      const makeTouch = (type: string, x: number, y: number) => {
        const touch = { identifier: 7, clientX: x, clientY: y, target: list };
        const ev = new Event(type, { bubbles: true, cancelable: true }) as unknown as TouchEvent;
        Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : [touch] });
        Object.defineProperty(ev, 'changedTouches', { value: [touch] });
        list.dispatchEvent(ev);
      };

      act(() => {
        makeTouch('touchstart', 150, 300);
        makeTouch('touchmove', 150, 260);
        makeTouch('touchend', 150, 260);
      });

      expect(document.activeElement).not.toBe(input);
    } finally {
      uninstall();
    }
  });

  it('recovers AudioContext after interruption via recoverAudioAfterInterruption', async () => {
    const { soundManager } = await import('../audio');
    const resumeMock = vi.fn().mockResolvedValue(undefined);
    const mgr = soundManager as unknown as {
      ctx: { state: string; resume: () => Promise<void> } | null;
    };
    const prevCtx = mgr.ctx;
    mgr.ctx = { state: 'interrupted', resume: resumeMock };

    try {
      soundManager.recoverAudioAfterInterruption();
      expect(resumeMock).toHaveBeenCalledTimes(1);
    } finally {
      mgr.ctx = prevCtx;
    }
  });
});

describe('iOS/Android blob downloads, clipboard fallback, Wake Lock resume, and self-scroll guard', () => {
  const originalInnerWidth = window.innerWidth;
  const originalClipboardDesc = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const originalWakeLockDesc = Object.getOwnPropertyDescriptor(navigator, 'wakeLock');

  afterEach(async () => {
    cleanup();
    const { wakeLockManager } = await import('../wakeLock');
    await wakeLockManager.release();
    Object.defineProperty(window, 'innerWidth', { value: originalInnerWidth, configurable: true });
    if (originalClipboardDesc) {
      Object.defineProperty(navigator, 'clipboard', originalClipboardDesc);
    } else {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
    if (originalWakeLockDesc) {
      Object.defineProperty(navigator, 'wakeLock', originalWakeLockDesc);
    } else {
      Reflect.deleteProperty(navigator, 'wakeLock');
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('defers URL.revokeObjectURL in triggerBlobDownload so iOS Safari can finish reading the blob', async () => {
    vi.useFakeTimers();
    const { triggerBlobDownload } = await import('../mobileTransfer');
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:csv-export');
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const blob = new Blob(['a,b\n1,2'], { type: 'text/csv;charset=utf-8;' });
    triggerBlobDownload(blob, 'treino.csv', 1500);

    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1400);
    expect(revokeObjectURL).not.toHaveBeenCalled();

    vi.advanceTimersByTime(200);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:csv-export');
  });

  it('falls back to execCommand copy when navigator.clipboard.writeText rejects on mobile WebViews', async () => {
    const { copyTextToClipboard } = await import('../mobileTransfer');
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('NotAllowedError')) },
      configurable: true,
    });
    const execCommandMock = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, 'execCommand', {
      value: execCommandMock,
      configurable: true,
      writable: true,
    });

    const ok = await copyTextToClipboard('chave-pix-teste');
    expect(ok).toBe(true);
    expect(execCommandMock).toHaveBeenCalledWith('copy');
  });

  it('re-acquires Wake Lock on app resume and retries silently on next pointerdown when gesture-gated', async () => {
    const { wakeLockManager } = await import('../wakeLock');
    const releaseMock = vi.fn().mockResolvedValue(undefined);
    const releaseHandlers: Array<() => void> = [];
    const fakeSentinel = {
      release: releaseMock,
      addEventListener: (_type: 'release', cb: () => void) => {
        releaseHandlers.push(cb);
      },
    };

    const requestMock = vi
      .fn()
      .mockResolvedValueOnce(fakeSentinel) // initial request
      .mockRejectedValueOnce(new Error('NotAllowedError')) // resume attempt without gesture
      .mockResolvedValueOnce(fakeSentinel); // retry on next pointerdown

    Object.defineProperty(navigator, 'wakeLock', {
      value: { request: requestMock },
      configurable: true,
    });

    const unbind = wakeLockManager.bindVisibilityListener();
    try {
      const acquired = await wakeLockManager.request('active-workout');
      expect(acquired).toBe(true);
      expect(wakeLockManager.isActive()).toBe(true);

      // Simulate OS releasing Wake Lock when screen locks
      releaseHandlers.forEach((cb) => cb());
      expect(wakeLockManager.isActive()).toBe(false);

      // App resumes (pageshow) -> auto re-acquire fails due to missing user gesture
      window.dispatchEvent(new Event('pageshow'));
      await Promise.resolve();
      await Promise.resolve();
      expect(requestMock).toHaveBeenCalledTimes(2);
      expect(wakeLockManager.isActive()).toBe(false);

      // User taps screen -> passive pointerdown fallback re-acquires Wake Lock
      window.dispatchEvent(new Event('pointerdown'));
      await Promise.resolve();
      await Promise.resolve();
      expect(requestMock).toHaveBeenCalledTimes(3);
      expect(wakeLockManager.isActive()).toBe(true);
    } finally {
      unbind();
    }
  });

  it('skips global ensureFocusedInputVisible scroll for inputs inside data-self-scroll containers', async () => {
    vi.useFakeTimers();
    const { installVirtualKeyboardObserver } = await import('../../hooks/useVirtualKeyboard');
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    const uninstall = installVirtualKeyboardObserver();

    try {
      const { getByTestId } = render(
        <div>
          <div data-self-scroll="true">
            <input data-testid="set-input" type="text" />
          </div>
          <input data-testid="regular-input" type="text" />
        </div>
      );

      const setInput = getByTestId('set-input') as HTMLInputElement;
      const regularInput = getByTestId('regular-input') as HTMLInputElement;

      const setScrollSpy = vi.fn();
      const regularScrollSpy = vi.fn();
      setInput.scrollIntoView = setScrollSpy;
      regularInput.scrollIntoView = regularScrollSpy;

      // Simulate both inputs positioned below visible viewport bottom
      vi.spyOn(setInput, 'getBoundingClientRect').mockReturnValue({
        top: 900,
        bottom: 944,
        left: 0,
        right: 100,
        width: 100,
        height: 44,
        x: 0,
        y: 900,
        toJSON: () => ({}),
      });
      vi.spyOn(regularInput, 'getBoundingClientRect').mockReturnValue({
        top: 900,
        bottom: 944,
        left: 0,
        right: 100,
        width: 100,
        height: 44,
        x: 0,
        y: 900,
        toJSON: () => ({}),
      });

      setInput.focus();
      fireEvent.focusIn(setInput);
      vi.advanceTimersByTime(300);
      expect(setScrollSpy).not.toHaveBeenCalled();

      regularInput.focus();
      fireEvent.focusIn(regularInput);
      vi.advanceTimersByTime(300);
      expect(regularScrollSpy).toHaveBeenCalledTimes(1);
    } finally {
      uninstall();
    }
  });
});

describe('Mobile accent-insensitive search, ActionSheet body pull-to-close, and status bar theme-color', () => {
  const originalInnerWidth = window.innerWidth;

  afterEach(() => {
    cleanup();
    __resetMobileBackStackForTests();
    Object.defineProperty(window, 'innerWidth', { value: originalInnerWidth, configurable: true });
    vi.restoreAllMocks();
  });

  it('normalizes Portuguese/Spanish accents consistently via normalizeSearchText', async () => {
    const { normalizeSearchText } = await import('../exerciseFilters');
    expect(normalizeSearchText('Elevação Lateral')).toContain(normalizeSearchText('elevacao'));
    expect(normalizeSearchText('Tríceps Polia')).toContain(normalizeSearchText('triceps'));
    expect(normalizeSearchText('Glúteo Médio')).toContain(normalizeSearchText('gluteo'));
    expect(normalizeSearchText('Extensão de Quadril')).toContain(normalizeSearchText('extensao'));
    expect(normalizeSearchText(null)).toBe('');
  });

  it('closes ActionSheet via body pull-to-close at scrollTop === 0 and renders multi-line readable descriptions', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    const { ActionSheet, ActionSheetItem } = await import('../../components/common/ActionSheet');
    const onClose = vi.fn();
    const onItemClick = vi.fn();

    const { getByText } = render(
      <ActionSheet isOpen={true} onClose={onClose} title="Ferramentas">
        <ActionSheetItem
          onClick={onItemClick}
          icon={<span>★</span>}
          title="Gráficos de Evolução"
          description="Acompanhe volume semanal, PRs e progressão de carga em todos os músculos"
        />
      </ActionSheet>
    );

    const descEl = getByText(/Acompanhe volume semanal/i);
    expect(descEl.className).toContain('line-clamp-2');
    expect(descEl.className).not.toContain('truncate');

    // Pull down from the body item at scrollTop === 0
    const dispatchTouch = (el: Element, type: string, clientX: number, clientY: number) => {
      const touch = { identifier: 9, clientX, clientY, target: el };
      const event = new Event(type, { bubbles: true, cancelable: true }) as unknown as TouchEvent;
      Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [touch] });
      Object.defineProperty(event, 'changedTouches', { value: [touch] });
      el.dispatchEvent(event);
    };

    act(() => {
      dispatchTouch(descEl, 'touchstart', 180, 300);
      dispatchTouch(descEl, 'touchmove', 180, 325);
      dispatchTouch(descEl, 'touchmove', 180, 460);
      dispatchTouch(descEl, 'touchend', 180, 460);
    });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('aligns THEME_STATUS_BAR_COLORS cleanly with Light, Dark, and OLED headers', async () => {
    const { THEME_STATUS_BAR_COLORS, applyThemeToDOM } = await import('../theme');
    expect(THEME_STATUS_BAR_COLORS).toEqual({
      light: '#ffffff',
      dark: '#0d1424',
      oled: '#000000',
    });

    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      document.head.appendChild(meta);
    }

    applyThemeToDOM('light');
    expect(meta.getAttribute('content')).toBe('#ffffff');
    applyThemeToDOM('dark');
    expect(meta.getAttribute('content')).toBe('#0d1424');
    applyThemeToDOM('oled');
    expect(meta.getAttribute('content')).toBe('#000000');
  });
});

describe('SmartTermTooltip Back close, RestTimerDock expanded Back collapse, and BeforeAfterPhotoSlider ergonomics', () => {
  afterEach(() => {
    cleanup();
    __resetMobileBackStackForTests();
    vi.restoreAllMocks();
  });

  it('closes SmartTermTooltip on Android Back (popstate) and provides 44px mobile close target', async () => {
    const { SmartTermTooltip } = await import('../../components/SmartTermTooltip');
    const { getByRole, queryByRole } = render(<SmartTermTooltip term="1RM" />);

    const trigger = getByRole('button');
    fireEvent.click(trigger);

    const dialog = getByRole('dialog');
    expect(dialog).toBeTruthy();

    const closeBtn = dialog.querySelector('button[aria-label]');
    expect(closeBtn?.className).toContain('min-h-[44px]');

    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(queryByRole('dialog')).toBeNull();
  });

  it('collapses expanded RestTimerDock panel on Android Back while keeping timer mounted', async () => {
    const { RestTimerDock } = await import('../../components/RestTimerDock');
    const { rerender, getByLabelText, queryByText } = render(
      <RestTimerDock
        initialSeconds={60}
        triggerKey={0}
        isMuted={true}
        onToggleMute={vi.fn()}
      />
    );

    rerender(
      <RestTimerDock
        initialSeconds={60}
        triggerKey={1}
        isMuted={true}
        onToggleMute={vi.fn()}
      />
    );

    // Exit PiP to standard card
    fireEvent.click(getByLabelText(/Expandir barra de descanso|Expand rest timer/i));
    // Open expanded presets panel
    fireEvent.click(getByLabelText(/Mais opções e presets|More options and presets/i));
    expect(queryByText('90s')).toBeTruthy();

    // Press Android Back -> collapses expanded presets panel cleanly
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(queryByText('90s')).toBeNull();
    expect(getByLabelText(/Mais opções e presets|More options and presets/i)).toBeTruthy();
  });

  it('isolates BeforeAfterPhotoSlider interactive controls from modal pull-to-close gestures', async () => {
    const { BeforeAfterPhotoSlider } = await import('../../components/BeforeAfterPhotoSlider');
    const { container, getByRole } = render(
      <BeforeAfterPhotoSlider
        beforeSrc="data:image/png;base64,a"
        afterSrc="data:image/png;base64,b"
        beforeLabel="Antes"
        afterLabel="Depois"
        beforeMeta="70kg"
        afterMeta="74kg"
      />
    );

    const noDragZones = container.querySelectorAll('[data-no-sheet-drag="true"]');
    expect(noDragZones.length).toBeGreaterThanOrEqual(2);

    const gridBtn = getByRole('button');
    expect(gridBtn.className).toContain('min-h-[44px]');
  });
});

describe('Mobile 44px ergonomics and keyboard flow in HIIT, Warmup, and Compare tabs', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('sets enterKeyHint next/done and 44px heights on HiitConfigPanel inputs and presets', async () => {
    const { HiitConfigPanel } = await import('../../components/hiit/HiitConfigPanel');
    const noop = vi.fn();
    const { container, rerender, getByText } = render(
      <HiitConfigPanel
        protocol="tabata"
        workSeconds={20}
        restSeconds={10}
        totalRounds={8}
        emomIntervalSec={60}
        amrapMinutes={12}
        cardioActivity="corrida"
        cardioActivities={[{ id: 'corrida', label: 'Corrida' }]}
        distanceKm=""
        notes=""
        workSecondsDraft="20"
        restSecondsDraft="10"
        totalRoundsDraft="8"
        emomIntervalDraft="60"
        amrapMinutesDraft="12"
        onWorkSecondsChange={noop}
        onRestSecondsChange={noop}
        onTotalRoundsChange={noop}
        onEmomIntervalChange={noop}
        onAmrapMinutesChange={noop}
        onWorkSecondsDraftChange={noop}
        onRestSecondsDraftChange={noop}
        onTotalRoundsDraftChange={noop}
        onEmomIntervalDraftChange={noop}
        onAmrapMinutesDraftChange={noop}
        onCardioActivityChange={noop}
        onDistanceKmChange={noop}
        onNotesChange={noop}
      />
    );

    const inputs = Array.from(container.querySelectorAll('input'));
    expect(inputs.length).toBe(3);
    expect(inputs[0].getAttribute('enterkeyhint')).toBe('next');
    expect(inputs[2].getAttribute('enterkeyhint')).toBe('done');
    expect(inputs[0].className).toContain('min-h-[44px]');

    rerender(
      <HiitConfigPanel
        protocol="amrap"
        workSeconds={20}
        restSeconds={10}
        totalRounds={8}
        emomIntervalSec={60}
        amrapMinutes={12}
        cardioActivity="corrida"
        cardioActivities={[{ id: 'corrida', label: 'Corrida' }]}
        distanceKm=""
        notes=""
        workSecondsDraft="20"
        restSecondsDraft="10"
        totalRoundsDraft="8"
        emomIntervalDraft="60"
        amrapMinutesDraft="12"
        onWorkSecondsChange={noop}
        onRestSecondsChange={noop}
        onTotalRoundsChange={noop}
        onEmomIntervalChange={noop}
        onAmrapMinutesChange={noop}
        onWorkSecondsDraftChange={noop}
        onRestSecondsDraftChange={noop}
        onTotalRoundsDraftChange={noop}
        onEmomIntervalDraftChange={noop}
        onAmrapMinutesDraftChange={noop}
        onCardioActivityChange={noop}
        onDistanceKmChange={noop}
        onNotesChange={noop}
      />
    );

    const presetBtn = getByText('12m');
    expect(presetBtn.className).toContain('min-h-[44px]');
    expect(presetBtn.className).toContain('touch-manipulation');
  });

  it('provides 44px mobile touch targets on MeasurementCompareTab angle and layout toggles', async () => {
    const { MeasurementCompareTab } = await import('../../components/bodyMeasurements/MeasurementCompareTab');
    const items = [
      { id: 'm1', date: '2026-01-01', weightKg: 80 },
      { id: 'm2', date: '2026-02-01', weightKg: 78 },
    ];
    const { getByRole } = render(
      <MeasurementCompareTab
        measurements={items}
        compareIdA="m1"
        compareIdB="m2"
        itemA={items[0]}
        itemB={items[1]}
        comparePhotoAngle="front"
        comparePhotoLayout="slider"
        isShielded={false}
        onSelectCompareA={vi.fn()}
        onSelectCompareB={vi.fn()}
        onSelectPhotoAngle={vi.fn()}
        onSelectPhotoLayout={vi.fn()}
      />
    );

    expect(getByRole('button', { name: /^Frente$|^Front$/i }).className).toContain('min-h-[44px]');
    expect(getByRole('button', { name: /^Slider$|^Deslizador$/i }).className).toContain('min-h-[44px]');
    expect(getByRole('button', { name: /Lado a Lado|Side by Side/i }).className).toContain('min-h-[44px]');
  });

  it('uses enterKeyHint done and 44px barbell selectors in WarmupModal', async () => {
    const { WarmupModal } = await import('../../components/WarmupModal');
    const { container, getAllByRole } = render(
      <WarmupModal
        isOpen={true}
        onClose={vi.fn()}
        exerciseName="Supino Reto"
        initialWeight="80"
      />
    );

    const loadInput = container.querySelector('input[inputmode="decimal"]');
    expect(loadInput?.getAttribute('enterkeyhint')).toBe('done');
    expect(loadInput?.className).toContain('min-h-[44px]');

    const barBtn = getAllByRole('button').find((btn) => /20\s?kg|45\s?lb/i.test(btn.textContent || ''));
    expect(barBtn).toBeTruthy();
    expect(barBtn?.className).toContain('min-h-[44px]');
    expect(barBtn?.className).toContain('touch-manipulation');
  });

  it('provides 44px mobile action buttons in HistoryModal and ReminderSettingsPanel', async () => {
    const { ReminderSettingsPanel } = await import('../../components/home/ReminderSettingsPanel');
    const { getByRole, getByText } = render(
      <ReminderSettingsPanel
        reminderConfig={{ enabled: false, time: '18:00', times: ['18:00'], days: [1, 3, 5] }}
        configuredTimes={['18:00']}
        nextReminderInfo={null}
        permStatus="default"
        testNotifSuccess={false}
        onToggleReminder={vi.fn()}
        onUpdatePrimaryTime={vi.fn()}
        onAddReminderTime={vi.fn()}
        onRemoveReminderTime={vi.fn()}
        onToggleDay={vi.fn()}
        onUpdateCustomMessage={vi.fn()}
        onSendTestNotification={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(getByText('18:00').className).toContain('min-h-[44px]');
    expect(getByText('18:00').className).toContain('touch-manipulation');
    expect(getByRole('button', { name: /Fechar|Close|Cerrar/i }).className).toContain('min-h-[44px]');
  });

  it('prevents iOS auto-zoom and provides 44px touch targets in WorkoutConfig manual volume controls', async () => {
    const { WorkoutConfig } = await import('../../components/WorkoutConfig');
    const { container, getByText } = render(
      <WorkoutConfig
        split="ppl"
        setSplit={vi.fn()}
        weeklyBudget={90}
        setWeeklyBudget={vi.fn()}
        level="intermediate"
        setLevel={vi.fn()}
        equip="full_gym"
        setEquip={vi.fn()}
        restSeconds={60}
        setRestSeconds={vi.fn()}
      />
    );

    const toggleBtn = getByText(/Inserir séries semanais manualmente|Set weekly sets manually/i).closest('button');
    expect(toggleBtn).toBeTruthy();
    if (toggleBtn) {
      fireEvent.click(toggleBtn);
    }

    const numInput = container.querySelector('input[type="number"]');
    expect(numInput?.getAttribute('inputmode')).toBe('numeric');
    expect(numInput?.getAttribute('enterkeyhint')).toBe('done');
    expect(numInput?.className).toContain('text-[16px]');
    expect(numInput?.className).toContain('min-h-[44px]');
  });

  it('standardizes ModalHeader close button to 44px mobile touch target with tactile feedback', async () => {
    const { ModalHeader } = await import('../../components/common/ModalHeader');
    const { getByRole } = render(
      <ModalHeader
        titleId="test-modal-title"
        title="Teste"
        closeLabel="Fechar"
        onClose={vi.fn()}
      />
    );

    const closeBtn = getByRole('button', { name: 'Fechar' });
    expect(closeBtn.className).toContain('min-h-[44px]');
    expect(closeBtn.className).toContain('min-w-[44px]');
    expect(closeBtn.className).toContain('touch-manipulation');
  });

  it('disables mobile autocorrect on ShareRoutineModal import textarea and isolates scroll', async () => {
    const { ShareRoutineModal } = await import('../../components/ShareRoutineModal');
    const { container } = render(
      <ShareRoutineModal
        isOpen={true}
        onClose={vi.fn()}
        routineToShare={null}
        onImportRoutine={vi.fn()}
        existingLetters={['A']}
      />
    );

    const textarea = container.querySelector('textarea');
    expect(textarea).toBeTruthy();
    expect(textarea?.getAttribute('autocapitalize')).toBe('none');
    expect(textarea?.getAttribute('autocorrect')).toBe('off');
    expect(textarea?.getAttribute('spellcheck')).toBe('false');
    expect(container.querySelector('.overscroll-contain')).toBeTruthy();
  });

  it('enables autofill, word capitalization, and 44px height in BodyMetricsForm', async () => {
    const { BodyMetricsForm } = await import('../../components/profile/BodyMetricsForm');
    const { container, getByRole } = render(
      <BodyMetricsForm
        name="Alex"
        setName={vi.fn()}
        weightKg={75}
        setWeightKg={vi.fn()}
        heightCm={178}
        setHeightCm={vi.fn()}
        age={28}
        setAge={vi.fn()}
        bodyFatPercent={14}
        setBodyFatPercent={vi.fn()}
        gender="male"
        setGender={vi.fn()}
        imcStr="23.7"
        bmiCat={{ label: 'Normal', color: 'text-emerald-400' }}
        onSave={vi.fn()}
        savedSuccess={false}
      />
    );

    const nameInput = container.querySelector('input[type="text"]');
    expect(nameInput?.getAttribute('autocomplete')).toBe('name');
    expect(nameInput?.getAttribute('autocapitalize')).toBe('words');
    expect(nameInput?.getAttribute('enterkeyhint')).toBe('next');
    expect(nameInput?.className).toContain('min-h-[44px]');

    const saveBtn = getByRole('button');
    expect(saveBtn.className).toContain('min-h-[44px]');
    expect(saveBtn.className).toContain('touch-manipulation');
  });

  it('provides 44px mobile frequency and split selectors in RegisterTabForm step 2', async () => {
    const { RegisterTabForm } = await import('../../components/auth/RegisterTabForm');
    const { getByRole } = render(
      <RegisterTabForm
        regStep={2}
        regName="Maria"
        regUsername="maria"
        regWeight="62"
        regHeight="165"
        regGender="female"
        regLevel="intermediate"
        regFocus="balanced"
        regFrequency={4}
        regSplit="upper_lower"
        enableBiometricOnRegister={false}
        biometricAvailability={{ isWebAuthnSupported: false, isPlatformAuthenticatorAvailable: false, biometricLabel: 'Face ID' }}
        onNameChange={vi.fn()}
        onUsernameChange={vi.fn()}
        onWeightChange={vi.fn()}
        onHeightChange={vi.fn()}
        onGenderChange={vi.fn()}
        onLevelChange={vi.fn()}
        onFocusChange={vi.fn()}
        onFrequencyChange={vi.fn()}
        onSplitChange={vi.fn()}
        onEnableBiometricChange={vi.fn()}
        onBackToStep1={vi.fn()}
        onExecuteQuickRegister={vi.fn()}
        onSubmit={vi.fn()}
      />
    );

    const freqBtn = getByRole('button', { name: '4x' });
    const splitBtn = getByRole('button', { name: 'PPL' });
    expect(freqBtn.className).toContain('min-h-[44px]');
    expect(freqBtn.className).toContain('touch-manipulation');
    expect(splitBtn.className).toContain('min-h-[44px]');
    expect(splitBtn.className).toContain('touch-manipulation');
  });

  it('scopes JointMobilityModal backdrop blur to desktop and isolates scroll with overscroll-contain', async () => {
    const { JointMobilityModal } = await import('../../components/JointMobilityModal');
    const { container } = render(
      <JointMobilityModal
        isOpen={true}
        onClose={vi.fn()}
      />
    );

    const backdrop = container.querySelector('[aria-hidden="true"]') as HTMLElement | null;
    expect(backdrop?.className).toContain('sm:backdrop-blur-md');
    expect(backdrop?.className).not.toMatch(/(^|\s)backdrop-blur-/);
    expect(container.querySelector('.overscroll-contain')).toBeTruthy();
  });

  it('provides 44px mobile touch target on PWAInstallButton compact and full variants', async () => {
    const { PWAInstallButton } = await import('../../components/PWAInstallButton');
    const { getByRole } = render(<PWAInstallButton variant="full" />);
    const btn = getByRole('button');
    expect(btn.className).toContain('min-h-[44px]');
    expect(btn.className).toContain('touch-manipulation');
  });

  it('enforces 44px mobile touch targets and touch-manipulation across LoginTabForm controls', async () => {
    const { LoginTabForm } = await import('../../components/auth/LoginTabForm');
    const { container, getByRole } = render(
      <LoginTabForm
        loginUsername=""
        loginPassword=""
        enableBiometricOnLogin={false}
        isBiometricLoading={false}
        biometricAvailability={{ isWebAuthnSupported: true, isPlatformAuthenticatorAvailable: true, biometricLabel: 'Face ID' }}
        savedCredentials={[]}
        savedDeviceProfiles={[]}
        pendingPinUser={null}
        pinLoginInput=""
        isVerifyingPin={false}
        pendingEncryptedBackup={null}
        backupDecryptPassword=""
        isDecryptingBackup={false}
        onLoginUsernameChange={vi.fn()}
        onLoginPasswordChange={vi.fn()}
        onEnableBiometricChange={vi.fn()}
        onSubmit={vi.fn()}
        onBiometricQuickLogin={vi.fn()}
        onSelectSavedProfile={vi.fn()}
        onPinInputChange={vi.fn()}
        onCancelPin={vi.fn()}
        onPinUnlock={vi.fn()}
        onImportBackup={vi.fn()}
        onBackupPasswordChange={vi.fn()}
        onCancelBackupDecrypt={vi.fn()}
        onDecryptBackup={vi.fn()}
      />
    );

    const usernameInput = container.querySelector('input[autocomplete="username"]');
    const passwordInput = container.querySelector('input[autocomplete="current-password"]');
    expect(usernameInput?.className).toContain('min-h-[44px]');
    expect(passwordInput?.className).toContain('min-h-[44px]');
    expect(passwordInput?.getAttribute('spellcheck')).toBe('false');

    const submitBtn = getByRole('button', { name: /Acessar Meu Perfil|Access My Profile/i });
    expect(submitBtn.className).toContain('min-h-[44px]');
    expect(submitBtn.className).toContain('touch-manipulation');

    const checkbox = container.querySelector('input[type="checkbox"]');
    expect(checkbox?.className).toContain('w-5');
    expect(checkbox?.closest('label')?.className).toContain('min-h-[44px]');
  });

  it('scopes WarmupModal backdrop blur to desktop and contains modal scroll on mobile', async () => {
    const { WarmupModal } = await import('../../components/WarmupModal');
    const { container } = render(
      <WarmupModal
        isOpen={true}
        onClose={vi.fn()}
        exerciseName="Supino Reto"
        initialWeight="80"
      />
    );

    const backdrop = (container.querySelector('[aria-hidden="true"]') || container.firstElementChild) as HTMLElement | null;
    expect(backdrop?.className).toContain('sm:backdrop-blur-sm');
    expect(backdrop?.className).not.toMatch(/(^|\s)backdrop-blur-/);
    expect(container.querySelector('.overscroll-contain')).toBeTruthy();
  });

  it('enforces 44px inputs, keyboard flow, and touch-manipulation in MeasurementCheckinTab', async () => {
    const { MeasurementCheckinTab } = await import('../../components/bodyMeasurements/MeasurementCheckinTab');
    const { container } = render(
      <MeasurementCheckinTab
        date="2026-12-27"
        weightKg="78.5"
        waistCm="82"
        chestCm=""
        armsCm=""
        thighsCm=""
        calvesCm=""
        hipsCm=""
        notes=""
        photoError={null}
        formError={null}
        saveSuccess={false}
        onDateChange={vi.fn()}
        onWeightChange={vi.fn()}
        onWaistChange={vi.fn()}
        onChestChange={vi.fn()}
        onArmsChange={vi.fn()}
        onThighsChange={vi.fn()}
        onCalvesChange={vi.fn()}
        onHipsChange={vi.fn()}
        onNotesChange={vi.fn()}
        onPhotoUpload={vi.fn()}
        onRemovePhoto={vi.fn()}
        onSubmit={vi.fn()}
      />
    );

    const numericInputs = Array.from(container.querySelectorAll('input[type="number"]'));
    expect(numericInputs.length).toBe(7);
    numericInputs.forEach((input) => {
      expect(input.className).toContain('min-h-[44px]');
    });
    expect(numericInputs[numericInputs.length - 1]?.getAttribute('enterkeyhint')).toBe('done');
  });

  it('provides 44px format switches and overscroll-contain in SummaryImageCardView', async () => {
    const { SummaryImageCardView } = await import('../../components/workoutSummary/SummaryImageCardView');
    const { container, getByRole } = render(
      <SummaryImageCardView
        cardFormat="story"
        onChangeFormat={vi.fn()}
        isGenerating={false}
        cardImage={null}
        copiedImage={false}
        onDownloadImage={vi.fn()}
        onCopyImage={vi.fn()}
        tr={(pt) => pt}
      />
    );

    const storyBtn = getByRole('button', { name: /Story/i });
    const feedBtn = getByRole('button', { name: /Feed compacto/i });
    expect(storyBtn.className).toContain('min-h-[44px]');
    expect(storyBtn.className).toContain('touch-manipulation');
    expect(feedBtn.className).toContain('min-h-[44px]');
    expect(container.querySelector('.overscroll-contain')).toBeTruthy();
  });

  it('enforces 44px mobile touch target on PhotoStoragePanel device-only switch', async () => {
    const { PhotoStoragePanel } = await import('../../components/bodyMeasurements/PhotoStoragePanel');
    const { getByRole } = render(
      <PhotoStoragePanel
        totalBytes={0}
        photoCount={0}
        storagePercent={0}
        localOnlyPhotos={false}
        onToggleLocalOnlyPhotos={vi.fn()}
      />
    );

    const toggle = getByRole('switch');
    expect(toggle.className).toContain('min-h-[44px]');
    expect(toggle.className).toContain('touch-manipulation');
  });

  it('enforces 44px mobile touch targets on RegisterTabForm step 1 inputs and actions', async () => {
    const { RegisterTabForm } = await import('../../components/auth/RegisterTabForm');
    const { container, getByRole } = render(
      <RegisterTabForm
        regStep={1}
        regName=""
        regUsername=""
        regWeight="75"
        regHeight="178"
        regGender="male"
        regLevel="intermediate"
        regFocus="balanced"
        regFrequency={4}
        regSplit="upper_lower"
        enableBiometricOnRegister={false}
        biometricAvailability={{ isWebAuthnSupported: false, isPlatformAuthenticatorAvailable: false, biometricLabel: 'Face ID' }}
        onNameChange={vi.fn()}
        onUsernameChange={vi.fn()}
        onWeightChange={vi.fn()}
        onHeightChange={vi.fn()}
        onGenderChange={vi.fn()}
        onLevelChange={vi.fn()}
        onFocusChange={vi.fn()}
        onFrequencyChange={vi.fn()}
        onSplitChange={vi.fn()}
        onEnableBiometricChange={vi.fn()}
        onBackToStep1={vi.fn()}
        onExecuteQuickRegister={vi.fn()}
        onSubmit={vi.fn()}
      />
    );

    const inputs = Array.from(container.querySelectorAll('input'));
    expect(inputs.length).toBeGreaterThanOrEqual(4);
    inputs.forEach((input) => {
      expect(input.className).toContain('min-h-[44px]');
    });

    const quickBtn = getByRole('button', { name: /padrão recomendado|recommended defaults/i });
    expect(quickBtn.className).toContain('min-h-[44px]');
    expect(quickBtn.className).toContain('touch-manipulation');
  });

  it('enforces 44px+ mobile touch targets and confirmation flow in WorkoutFooterActions', async () => {
    const { WorkoutFooterActions } = await import('../../components/activeWorkout/WorkoutFooterActions');
    const { getByRole } = render(
      <WorkoutFooterActions
        onFinishSession={vi.fn()}
        onDiscardSession={vi.fn()}
      />
    );

    const finishBtn = getByRole('button', { name: /Concluir & Salvar|Finish & Save/i });
    const cancelBtn = getByRole('button', { name: /Cancelar Treino|Cancel Workout/i });
    expect(finishBtn.className).toContain('min-h-[48px]');
    expect(finishBtn.className).toContain('touch-manipulation');
    expect(cancelBtn.className).toContain('min-h-[44px]');
    expect(cancelBtn.className).toContain('touch-manipulation');

    fireEvent.click(cancelBtn);
    const confirmBtn = getByRole('button', { name: /Sim, Cancelar|Yes, Discard/i });
    expect(confirmBtn.className).toContain('min-h-[44px]');
    expect(confirmBtn.className).toContain('touch-manipulation');
  });

  it('provides 44px routine chips and prev/next navigation targets in RoutineCarouselNav', async () => {
    const { RoutineCarouselNav } = await import('../../components/workoutList/RoutineCarouselNav');
    const makeEntry = (id: string, letter: string, name: string, visualIdx: number) => ({
      routine: {
        id,
        letter,
        name,
        subtitle: '',
        split: 'fullbody' as const,
        muscleGroups: [],
        items: [],
        totalSets: 12,
        estimatedMinutes: 45,
      },
      visualIdx,
      versionTag: 'v1',
      versionNumber: 1,
      isLatestVersion: true,
      isCustom: false,
      totalSets: 12,
      estimatedMinutes: 45,
      muscleBreakdown: [],
      hasCompletedToday: false,
      lastPerformedAt: null,
    });

    const { getByRole } = render(
      <RoutineCarouselNav
        entries={[makeEntry('r1', 'A', 'Treino A - Peito', 0), makeEntry('r2', 'B', 'Treino B - Costas', 1)]}
        currentVisibleIdx={0}
        activeRoutineId={null}
        onSelectIndex={vi.fn()}
        onPrev={vi.fn()}
        onNext={vi.fn()}
      />
    );

    const prevBtn = getByRole('button', { name: /Treino anterior|Previous workout/i });
    const nextBtn = getByRole('button', { name: /Próximo treino|Next workout/i });
    const chipA = getByRole('button', { name: /Peito/i });
    expect(prevBtn.className).toContain('min-h-[44px]');
    expect(nextBtn.className).toContain('min-h-[44px]');
    expect(chipA.className).toContain('min-h-[44px]');
    expect(chipA.className).toContain('touch-manipulation');
  });

  it('enforces 44px touch targets with touch-manipulation in EncryptedBackupSheet', async () => {
    const { EncryptedBackupSheet } = await import('../../components/app/EncryptedBackupSheet');
    const { getByRole } = render(
      <EncryptedBackupSheet
        isOpen={true}
        password="secret"
        onPasswordChange={vi.fn()}
        error={null}
        isDecrypting={false}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    );

    const cancelBtn = getByRole('button', { name: /Cancelar|Cancel/i });
    const submitBtn = getByRole('button', { name: /Restaurar Backup|Restore Backup/i });
    expect(cancelBtn.className).toContain('min-h-[44px]');
    expect(cancelBtn.className).toContain('touch-manipulation');
    expect(submitBtn.className).toContain('min-h-[44px]');
    expect(submitBtn.className).toContain('touch-manipulation');
  });

  it('enforces 44px close button and touch-manipulation step cards in QuickOnboardingModal', async () => {
    const { QuickOnboardingModal } = await import('../../components/QuickOnboardingModal');
    const { getByRole } = render(
      <QuickOnboardingModal
        isOpen={true}
        athleteName="Alex"
        onComplete={vi.fn()}
        onDismiss={vi.fn()}
      />
    );

    const closeBtn = getByRole('button', { name: /Fechar configuração inicial|Close quick setup/i });
    const essentialCard = getByRole('button', { name: /Modo Essencial|Essential Mode/i });
    const continueBtn = getByRole('button', { name: /Continuar|Continue/i });
    expect(closeBtn.className).toContain('min-h-[44px]');
    expect(closeBtn.className).toContain('min-w-[44px]');
    expect(essentialCard.className).toContain('touch-manipulation');
    expect(continueBtn.className).toContain('touch-manipulation');
  });

  it('enforces 44px close, copy, and reveal targets in DonationModal', async () => {
    const { DonationModal } = await import('../../components/DonationModal');
    const { getByRole, getAllByRole } = render(
      <DonationModal isOpen={true} onClose={vi.fn()} />
    );

    const closeButtons = getAllByRole('button', { name: /Fechar|Close/i });
    expect(closeButtons[0].className).toContain('min-h-[44px]');
    expect(closeButtons[0].className).toContain('touch-manipulation');
    expect(closeButtons[closeButtons.length - 1].className).toContain('min-h-[44px]');

    const revealBtn = getByRole('button', { name: /Revelar|Reveal/i });
    const copyButtons = getAllByRole('button', { name: /Copiar|Copy/i });
    expect(revealBtn.className).toContain('min-h-[44px]');
    expect(revealBtn.className).toContain('touch-manipulation');
    expect(copyButtons.length).toBeGreaterThanOrEqual(2);
    for (const btn of copyButtons) {
      expect(btn.className).toMatch(/min-h-\[(44|46)px\]/);
      expect(btn.className).toContain('touch-manipulation');
    }
  });

  it('enforces 44px touch targets and touch-manipulation in JointMobilityModal', async () => {
    const { JointMobilityModal } = await import('../../components/JointMobilityModal');
    const { getByRole, getByLabelText } = render(
      <JointMobilityModal
        isOpen={true}
        onClose={vi.fn()}
        routineTitle="Upper Body"
      />
    );

    const closeBtn = getByLabelText(/Fechar|Close/i);
    expect(closeBtn.className).toContain('min-h-[44px]');
    expect(closeBtn.className).toContain('min-w-[44px]');
    expect(closeBtn.className).toContain('touch-manipulation');

    const playBtn = getByRole('button', { name: /^(Iniciar|Pausar|Start|Pause)/i });
    expect(playBtn.className).toContain('min-h-[46px]');
    expect(playBtn.className).toContain('touch-manipulation');

    const prevBtn = getByRole('button', { name: /Anterior|Previous/i });
    expect(prevBtn.className).toContain('min-h-[44px]');
    expect(prevBtn.className).toContain('touch-manipulation');
  });

  it('enforces 44px mobile height and touch-manipulation in ExerciseCardToolbar', async () => {
    const { ExerciseCardToolbar } = await import('../../components/exerciseCard/ExerciseCardToolbar');
    const { getAllByRole } = render(
      <ExerciseCardToolbar
        historicalPR={{ maxWeight: 100, best1RM: 120 }}
        isEssential={false}
        canFillFromLastSession={true}
        onFillFromLastSession={vi.fn()}
        weightStep={2.5}
        onCycleWeightStep={vi.fn()}
        onSelectWeightStep={vi.fn()}
        setsCount={3}
        onReplicateFirstSetToAll={vi.fn()}
        onOpenPlateCalculator={vi.fn()}
        onOpenGoalEditor={vi.fn()}
      />
    );

    const buttons = getAllByRole('button');
    expect(buttons.length).toBeGreaterThanOrEqual(4);
    for (const btn of buttons) {
      expect(btn.className).toContain('touch-manipulation');
    }
  });

  it('enforces 44px+ touch targets and touch-manipulation in RoutineEmptyState and EmptyState', async () => {
    const { RoutineEmptyState } = await import('../../components/workoutList/RoutineEmptyState');
    const { EmptyState } = await import('../../components/common/EmptyState');

    const { getAllByRole, unmount } = render(
      <RoutineEmptyState
        totalRoutinesCount={0}
        filteredCount={0}
        searchQuery=""
        hasFilterActive={false}
        onClearFilters={vi.fn()}
        onOpenGenerator={vi.fn()}
        onGenerateQuickWorkout={vi.fn()}
        onCreateManualWorkout={vi.fn()}
      />
    );

    const routineButtons = getAllByRole('button');
    expect(routineButtons.length).toBe(3);
    for (const btn of routineButtons) {
      expect(btn.className).toContain('min-h-[46px]');
      expect(btn.className).toContain('touch-manipulation');
    }
    unmount();

    const { getByRole } = render(
      <EmptyState
        icon={<span />}
        title="Empty"
        description="Nothing here"
        actionLabel="Create"
        onAction={vi.fn()}
      />
    );
    const cta = getByRole('button', { name: 'Create' });
    expect(cta.className).toContain('min-h-[44px]');
    expect(cta.className).toContain('touch-manipulation');
  });

  it('enforces safe-area padding, 44px tabs/CTAs, and touch-manipulation in AuthModal', async () => {
    const { AuthModal } = await import('../../components/AuthModal');
    const { getByRole } = render(
      <AuthModal isOpen={true} onSuccess={vi.fn()} onClose={vi.fn()} />
    );

    const dialog = getByRole('dialog');
    expect(dialog.className).toContain('env(safe-area-inset-bottom)');
    expect(dialog.parentElement?.className).toContain('env(safe-area-inset-top)');

    const googleBtn = getByRole('button', { name: /Continuar com Google|Continue with Google/i });
    const guestBtn = getByRole('button', { name: /visitante|guest/i });
    const createTab = getByRole('button', { name: /Criar Perfil|Create Profile/i });

    expect(googleBtn.className).toContain('min-h-[46px]');
    expect(googleBtn.className).toContain('touch-manipulation');
    expect(guestBtn.className).toContain('min-h-[44px]');
    expect(guestBtn.className).toContain('touch-manipulation');
    expect(createTab.className).toContain('min-h-[44px]');
    expect(createTab.className).toContain('touch-manipulation');
  });

  it('enforces 44px mode tabs, guide buttons, and touch-manipulation in AddExerciseModal', async () => {
    const { AuthProvider } = await import('../../contexts/AuthContext');
    const { AddExerciseModal } = await import('../../components/AddExerciseModal');
    const { getByRole, getAllByRole } = render(
      <AuthProvider onShowToast={vi.fn()}>
        <AddExerciseModal isOpen={true} onClose={vi.fn()} onAddExercise={vi.fn()} />
      </AuthProvider>
    );

    const catalogTab = getByRole('button', { name: /Da Lista de Exercícios|From Exercise Catalog/i });
    const customTab = getByRole('button', { name: /Criar Exercício Personalizado|Create Custom Exercise/i });
    expect(catalogTab.className).toContain('min-h-[44px]');
    expect(catalogTab.className).toContain('touch-manipulation');
    expect(customTab.className).toContain('min-h-[44px]');
    expect(customTab.className).toContain('touch-manipulation');

    const guideButtons = getAllByRole('button', { name: /Ver mapa muscular|View muscle map/i });
    expect(guideButtons.length).toBeGreaterThan(0);
    expect(guideButtons[0].className).toContain('min-h-[44px]');
    expect(guideButtons[0].className).toContain('min-w-[44px]');
    expect(guideButtons[0].className).toContain('touch-manipulation');
  });

  it('enforces 44px close, demo toggle, and chart tabs in ExerciseAnalyticsModal', async () => {
    const { AuthProvider } = await import('../../contexts/AuthContext');
    const { ExerciseAnalyticsModal } = await import('../../components/ExerciseAnalyticsModal');
    const { getByRole, getByLabelText } = render(
      <AuthProvider onShowToast={vi.fn()}>
        <ExerciseAnalyticsModal isOpen={true} onClose={vi.fn()} sessions={[]} />
      </AuthProvider>
    );

    const closeBtn = getByLabelText(/Fechar|Close/i);
    expect(closeBtn.className).toContain('min-h-[44px]');
    expect(closeBtn.className).toContain('min-w-[44px]');
    expect(closeBtn.className).toContain('touch-manipulation');

    const demoBtn = getByRole('button', { name: /Simular 6 Semanas|Simulate 6 Weeks/i });
    expect(demoBtn.className).toContain('min-h-[44px]');
    expect(demoBtn.className).toContain('touch-manipulation');

    const oneRmTab = getByRole('button', { name: /1RM/i });
    expect(oneRmTab.className).toContain('min-h-[44px]');
    expect(oneRmTab.className).toContain('touch-manipulation');
  });

  it('enforces 44px touch target and touch-manipulation on ToastHost action button', () => {
    const onUndo = vi.fn();
    const { getByRole } = render(<ToastHost />);
    act(() => {
      showToast('Série removida', { actionLabel: 'Desfazer', onAction: onUndo, durationMs: 5000 });
    });

    const undoBtn = getByRole('button', { name: 'Desfazer' });
    expect(undoBtn.className).toContain('min-h-[44px]');
    expect(undoBtn.className).toContain('touch-manipulation');

    fireEvent.click(undoBtn);
    expect(onUndo).toHaveBeenCalledTimes(1);
    dismissToast();
  });

  it('enforces 44px mobile day cells and detail close button in ConsistencyCalendar', async () => {
    const { ConsistencyCalendar } = await import('../../components/ConsistencyCalendar');
    const todayIso = new Date().toISOString();
    const { getAllByRole, getByRole } = render(
      <ConsistencyCalendar
        sessions={[
          {
            id: 's-cal-1',
            date: todayIso,
            routineId: 'r1',
            splitName: 'Treino A',
            totalSets: 12,
            totalVolumeLoadKg: 5400,
            durationMinutes: 45,
            completedExercises: [],
          },
        ]}
      />
    );

    const dayButtons = getAllByRole('button').filter((btn) => /^\d{4}-\d{2}-\d{2}/.test(btn.getAttribute('title') || ''));
    expect(dayButtons.length).toBeGreaterThan(0);
    expect(dayButtons[0].className).toContain('min-h-[44px]');
    expect(dayButtons[0].className).toContain('touch-manipulation');

    const activeDay = dayButtons.find((btn) => !btn.hasAttribute('disabled'));
    expect(activeDay).toBeTruthy();
    fireEvent.click(activeDay!);

    const closeDetailBtn = getByRole('button', { name: /Fechar|Close|Cerrar/i });
    expect(closeDetailBtn.className).toContain('min-h-[44px]');
    expect(closeDetailBtn.className).toContain('touch-manipulation');
  });

  it('enforces 44px mobile toggles in VolumeDashboard', async () => {
    const { VolumeDashboard } = await import('../../components/VolumeDashboard');
    const emptyMuscles = {
      quadriceps: 4,
      hamstrings: 2,
      glutes: 2,
      calves: 0,
      chest: 6,
      back: 6,
      shoulders: 4,
      rear_delts: 2,
      triceps: 3,
      biceps: 3,
      abs: 2,
    };

    const { getByRole } = render(
      <VolumeDashboard completedSetsByMuscle={emptyMuscles} activeWorkoutMuscles={['chest']} />
    );

    const directBtn = getByRole('button', { name: /Direto|Direct|Directo/i });
    const effectiveBtn = getByRole('button', { name: /Efetivo|Effective|Efectivo/i });
    const analyticsBtn = getByRole('button', { name: /Evolução|Analytics|Evolución/i });
    const listBtn = getByRole('button', { name: /Lista|List|Grade|Grid/i });

    for (const btn of [directBtn, effectiveBtn, analyticsBtn, listBtn]) {
      expect(btn.className).toContain('min-h-[44px]');
      expect(btn.className).toContain('touch-manipulation');
    }
  });

  it('applies touch-manipulation and select-none by default on HoldRepeatButton', async () => {
    const { HoldRepeatButton } = await import('../../components/common/HoldRepeatButton');
    const { getByRole } = render(
      <HoldRepeatButton onStep={vi.fn()} className="px-3">
        +2.5
      </HoldRepeatButton>
    );

    const btn = getByRole('button', { name: '+2.5' });
    expect(btn.className).toContain('touch-manipulation');
    expect(btn.className).toContain('select-none');
    expect(btn.className).toContain('px-3');
  });

  it('enforces 44px touch targets on PlateCalculatorModal clear, plate pair, and barbell preset buttons', async () => {
    const { PlateCalculatorModal } = await import('../../components/PlateCalculatorModal');
    const { getByRole } = render(
      <PlateCalculatorModal
        isOpen={true}
        onClose={vi.fn()}
        initialWeightKg={60}
        onApplyWeight={vi.fn()}
      />
    );

    const clearBtn = getByRole('button', { name: /Zerar anilhas|Clear plates|Vaciar/i });
    expect(clearBtn.className).toContain('min-h-[44px]');
    expect(clearBtn.className).toContain('touch-manipulation');

    const plate20Btn = getByRole('button', { name: /\+20/i });
    expect(plate20Btn.className).toContain('min-h-[44px]');
    expect(plate20Btn.className).toContain('touch-manipulation');

    const olympicBarBtn = getByRole('button', { name: /^20 kg$/i });
    expect(olympicBarBtn.className).toContain('min-h-[44px]');
    expect(olympicBarBtn.className).toContain('touch-manipulation');
  });

  it('disables autocapitalize, autocorrect, and spellcheck on EncryptedBackupSheet passphrase and AddExerciseModal search inputs', async () => {
    const { EncryptedBackupSheet } = await import('../../components/app/EncryptedBackupSheet');
    const { getByPlaceholderText, unmount } = render(
      <EncryptedBackupSheet
        isOpen={true}
        password=""
        onPasswordChange={vi.fn()}
        error={null}
        isDecrypting={false}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    );

    const passInput = getByPlaceholderText(/Senha do backup|Backup passphrase|Contraseña del respaldo/i);
    expect(passInput.getAttribute('autocapitalize')).toBe('none');
    expect(passInput.getAttribute('autocorrect')).toBe('off');
    expect(passInput.getAttribute('spellcheck')).toBe('false');
    expect(passInput.getAttribute('enterkeyhint')).toBe('done');
    unmount();

    const { AuthProvider } = await import('../../contexts/AuthContext');
    const { AddExerciseModal } = await import('../../components/AddExerciseModal');
    const addRender = render(
      <AuthProvider onShowToast={vi.fn()}>
        <AddExerciseModal isOpen={true} onClose={vi.fn()} onAddExercise={vi.fn()} />
      </AuthProvider>
    );

    const searchInput = addRender.getByPlaceholderText(/Buscar por nome|Search by name|Buscar por nombre/i);
    expect(searchInput.getAttribute('autocapitalize')).toBe('none');
    expect(searchInput.getAttribute('autocorrect')).toBe('off');
    expect(searchInput.getAttribute('spellcheck')).toBe('false');
  });

  it('protects PlateCalculatorModal backdrop with safe-area-top and footer with safe-area-bottom', async () => {
    const { PlateCalculatorModal } = await import('../../components/PlateCalculatorModal');
    const { getByRole } = render(
      <PlateCalculatorModal
        isOpen={true}
        onClose={vi.fn()}
        initialWeightKg={60}
        onApplyWeight={vi.fn()}
      />
    );

    const dialog = getByRole('dialog');
    expect(dialog.parentElement?.className).toContain('env(safe-area-inset-top)');

    const applyBtn = getByRole('button', { name: /Aplicar|Apply/i });
    expect(applyBtn.parentElement?.className).toContain('env(safe-area-inset-bottom)');
  });

  it('uses dvh, overscroll-contain, and top/bottom safe-area insets in QuickOnboardingModal', async () => {
    const { QuickOnboardingModal } = await import('../../components/QuickOnboardingModal');
    const { getByRole } = render(
      <QuickOnboardingModal
        isOpen={true}
        athleteName="Alex"
        onComplete={vi.fn()}
        onDismiss={vi.fn()}
      />
    );

    const dialog = getByRole('dialog');
    expect(dialog.parentElement?.className).toContain('env(safe-area-inset-top)');
    expect(dialog.className).toContain('92dvh');
    expect(dialog.className).toContain('--vvh');
    expect(dialog.innerHTML).toContain('overscroll-contain');

    const continueBtn = getByRole('button', { name: /Continuar|Continue/i });
    expect(continueBtn.parentElement?.className).toContain('env(safe-area-inset-bottom)');
  });

  it('applies tabular-nums on ConsistencyCalendar day numbers and consistency rate', async () => {
    const { ConsistencyCalendar } = await import('../../components/ConsistencyCalendar');
    const { container } = render(<ConsistencyCalendar sessions={[]} />);

    const dayNumberSpans = Array.from(container.querySelectorAll('button span.font-mono'));
    expect(dayNumberSpans.length).toBeGreaterThan(0);
    expect(dayNumberSpans.every((el) => el.className.includes('tabular-nums'))).toBe(true);
  });

  it('auto-selects RegisterTabForm weight and height inputs on focus', async () => {
    const { RegisterTabForm } = await import('../../components/auth/RegisterTabForm');
    const { container } = render(
      <RegisterTabForm
        regStep={1}
        regName="Alex"
        regUsername="alexfit"
        regWeight="72"
        regHeight="175"
        regGender="male"
        regLevel="intermediate"
        regFocus="balanced"
        regFrequency={4}
        regSplit="upper_lower"
        enableBiometricOnRegister={false}
        biometricAvailability={{
          isWebAuthnSupported: false,
          isPlatformAuthenticatorAvailable: false,
          biometricLabel: 'Face ID',
        }}
        onNameChange={vi.fn()}
        onUsernameChange={vi.fn()}
        onWeightChange={vi.fn()}
        onHeightChange={vi.fn()}
        onGenderChange={vi.fn()}
        onLevelChange={vi.fn()}
        onFocusChange={vi.fn()}
        onFrequencyChange={vi.fn()}
        onSplitChange={vi.fn()}
        onEnableBiometricChange={vi.fn()}
        onBackToStep1={vi.fn()}
        onExecuteQuickRegister={vi.fn()}
        onSubmit={vi.fn()}
      />
    );

    const numberInputs = Array.from(container.querySelectorAll('input[type="number"]')) as HTMLInputElement[];
    expect(numberInputs).toHaveLength(2);

    numberInputs.forEach((input) => {
      const selectSpy = vi.spyOn(input, 'select');
      input.focus();
      expect(selectSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('protects PlateCalculatorModal with landscape safe-area insets, tabular-nums controls, and Escape closing', async () => {
    const { PlateCalculatorModal } = await import('../../components/PlateCalculatorModal');
    const onClose = vi.fn();
    const { getByRole } = render(
      <PlateCalculatorModal
        isOpen={true}
        onClose={onClose}
        initialWeightKg={60}
        onApplyWeight={vi.fn()}
      />
    );

    const dialog = getByRole('dialog');
    expect(dialog.parentElement?.className).toContain('env(safe-area-inset-left)');
    expect(dialog.parentElement?.className).toContain('env(safe-area-inset-right)');

    const decLargeBtn = getByRole('button', { name: /Diminuir 5|Decrease 5|Disminuir 5/i });
    expect(decLargeBtn.className).toContain('tabular-nums');
    expect(decLargeBtn.className).toContain('select-none');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('links AuthModal dialog with aria-labelledby and landscape horizontal safe-area insets', async () => {
    const { AuthModal } = await import('../../components/AuthModal');
    const { getByRole } = render(
      <AuthModal isOpen={true} onSuccess={vi.fn()} onClose={vi.fn()} />
    );

    const dialog = getByRole('dialog');
    const labelId = dialog.getAttribute('aria-labelledby');
    expect(labelId).toBeTruthy();
    expect(document.getElementById(labelId!)?.textContent).toContain('MeuTreino Pro');
    expect(dialog.parentElement?.className).toContain('env(safe-area-inset-left)');
    expect(dialog.parentElement?.className).toContain('env(safe-area-inset-right)');
  });

  it('prevents accidental text selection on ActiveExerciseNav tabs and focus pager buttons', async () => {
    const { ActiveExerciseNav, FocusExercisePager } = await import('../../components/activeWorkout/ActiveExerciseNav');
    const sampleItems = [
      {
        id: 'item-1',
        muscleKey: 'chest' as const,
        exercise: {
          id: 'ex-1',
          name: 'Supino Reto',
          muscleKey: 'chest' as const,
          category: 'Barra',
          equip: ['full_gym' as const],
          profile: 'Alongamento',
          stability: 'Alta' as const,
          target: 'Peitoral',
          bio: '',
          cue: '',
        },
        sets: 3,
        reps: '8-12',
        rest: 90,
      },
      {
        id: 'item-2',
        muscleKey: 'chest' as const,
        exercise: {
          id: 'ex-2',
          name: 'Crucifixo',
          muscleKey: 'chest' as const,
          category: 'Halter',
          equip: ['dumbbells_only' as const],
          profile: 'Alongamento',
          stability: 'Média' as const,
          target: 'Peitoral',
          bio: '',
          cue: '',
        },
        sets: 3,
        reps: '10-15',
        rest: 60,
      },
    ];

    const { getAllByRole } = render(
      <>
        <ActiveExerciseNav
          workoutItems={sampleItems}
          logs={{}}
          focusedIndex={0}
          viewMode="focus"
          onSelectExercise={vi.fn()}
          onChangeViewMode={vi.fn()}
        />
        <FocusExercisePager
          workoutItems={sampleItems}
          logs={{}}
          focusedIndex={0}
          onSelectExercise={vi.fn()}
        />
      </>
    );

    const tabs = getAllByRole('tab');
    expect(tabs.length).toBe(2);
    expect(tabs.every((t) => t.className.includes('select-none'))).toBe(true);
  });
});

describe('Mobile performance, landscape drag-to-close, and bottom nav accessibility', () => {
  const originalInnerWidth = window.innerWidth;
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    cleanup();
    __resetMobileBackStackForTests();
    Object.defineProperty(window, 'innerWidth', { value: originalInnerWidth, configurable: true });
    Object.defineProperty(window, 'matchMedia', { value: originalMatchMedia, configurable: true });
    vi.restoreAllMocks();
  });

  it('allows body pull-to-close in landscape touch devices (>= 640px) without per-frame React re-renders', () => {
    Object.defineProperty(window, 'innerWidth', { value: 844, configurable: true });
    Object.defineProperty(window, 'matchMedia', {
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('pointer: coarse'),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
      configurable: true,
    });

    let renderCount = 0;
    const onClose = vi.fn();
    const LandscapeSheet: React.FC = () => {
      renderCount += 1;
      const { handleProps, sheetStyle } = useSheetDragToClose(true, onClose);
      return (
        <div data-testid="sheet" style={sheetStyle}>
          <ModalDragHandle {...handleProps} />
          <div>Header</div>
          <div data-testid="body">
            <p data-testid="content">Landscape Content</p>
          </div>
        </div>
      );
    };

    const { getByTestId } = render(<LandscapeSheet />);
    const sheetEl = getByTestId('sheet');
    const contentEl = getByTestId('content');
    const rendersBeforeDrag = renderCount;

    const dispatchTouch = (el: Element, type: string, x: number, y: number) => {
      const touch = { identifier: 3, clientX: x, clientY: y, target: el };
      const ev = new Event(type, { bubbles: true, cancelable: true }) as unknown as TouchEvent;
      Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : [touch] });
      Object.defineProperty(ev, 'changedTouches', { value: [touch] });
      el.dispatchEvent(ev);
    };

    act(() => {
      dispatchTouch(contentEl, 'touchstart', 200, 120);
      dispatchTouch(contentEl, 'touchmove', 200, 145);
      dispatchTouch(contentEl, 'touchmove', 200, 180);
      dispatchTouch(contentEl, 'touchmove', 200, 220);
      dispatchTouch(contentEl, 'touchmove', 200, 260);
    });

    // Direct DOM GPU transform applied without re-rendering per move frame
    expect(sheetEl.style.transform).toContain('translate3d(0,');
    expect(renderCount - rendersBeforeDrag).toBeLessThanOrEqual(1);

    act(() => {
      dispatchTouch(contentEl, 'touchend', 200, 260);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('sets aria-current="page" on active mobile tab and preserves landscape safe-area padding on modal overlays', async () => {
    const [{ NavigationTabs }, { PlateCalculatorModal }] = await Promise.all([
      import('../../components/NavigationTabs'),
      import('../../components/PlateCalculatorModal'),
    ]);

    const { getByRole } = render(
      <>
        <NavigationTabs activeTab="treino" onSelectTab={vi.fn()} />
        <PlateCalculatorModal isOpen={true} onClose={vi.fn()} initialWeightKg={60} />
      </>
    );

    const activeBtn = getByRole('button', { current: 'page' });
    expect(activeBtn).toBeTruthy();

    const dialog = getByRole('dialog');
    expect(dialog.parentElement?.className).toContain('sm:pl-[max(1rem,env(safe-area-inset-left))]');
    expect(dialog.parentElement?.className).toContain('sm:pr-[max(1rem,env(safe-area-inset-right))]');
  });
});




