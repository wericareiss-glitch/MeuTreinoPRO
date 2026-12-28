// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { subscribeToAppResume, installBackgroundPauseObserver } from '../appLifecycle';
import { shouldAllowPrefetch } from '../prefetchViews';
import { requestPersistentStorage } from '../storage';

describe('appLifecycle', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete document.documentElement.dataset.appHidden;
  });

  it('triggers onResume on pageshow, focus, resume, and visible visibilitychange while deduplicating bursts', () => {
    const onResume = vi.fn();
    let fakeNow = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);

    const unsubscribe = subscribeToAppResume(onResume);

    window.dispatchEvent(new Event('pageshow'));
    expect(onResume).toHaveBeenCalledTimes(1);

    // Burst event within 32ms is deduplicated
    fakeNow += 10;
    window.dispatchEvent(new Event('focus'));
    expect(onResume).toHaveBeenCalledTimes(1);

    // Subsequent resume event after burst window fires immediately
    fakeNow += 50;
    document.dispatchEvent(new Event('resume'));
    expect(onResume).toHaveBeenCalledTimes(2);

    fakeNow += 50;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(onResume).toHaveBeenCalledTimes(3);

    unsubscribe();
    fakeNow += 100;
    window.dispatchEvent(new Event('pageshow'));
    expect(onResume).toHaveBeenCalledTimes(3);
  });

  it('toggles data-app-hidden on documentElement during freeze/pagehide and cleans up on resume/unmount', () => {
    const cleanup = installBackgroundPauseObserver();
    expect(document.documentElement.dataset.appHidden).toBeUndefined();

    document.dispatchEvent(new Event('freeze'));
    expect(document.documentElement.dataset.appHidden).toBe('true');

    document.dispatchEvent(new Event('resume'));
    expect(document.documentElement.dataset.appHidden).toBeUndefined();

    window.dispatchEvent(new Event('pagehide'));
    expect(document.documentElement.dataset.appHidden).toBe('true');

    cleanup();
    expect(document.documentElement.dataset.appHidden).toBeUndefined();
  });
});

describe('shouldAllowPrefetch', () => {
  const originalConnectionDescriptor = Object.getOwnPropertyDescriptor(navigator, 'connection');
  const originalOnLineDescriptor = Object.getOwnPropertyDescriptor(navigator, 'onLine');

  afterEach(() => {
    if (originalConnectionDescriptor) {
      Object.defineProperty(navigator, 'connection', originalConnectionDescriptor);
    } else {
      delete (navigator as Navigator & { connection?: unknown }).connection;
    }
    if (originalOnLineDescriptor) {
      Object.defineProperty(navigator, 'onLine', originalOnLineDescriptor);
    }
  });

  it('blocks prefetch when offline or Save-Data / 2G is enabled', () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    expect(shouldAllowPrefetch('intent')).toBe(false);

    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    Object.defineProperty(navigator, 'connection', {
      value: { saveData: true, effectiveType: '4g' },
      configurable: true,
    });
    expect(shouldAllowPrefetch('intent')).toBe(false);
    expect(shouldAllowPrefetch('idle')).toBe(false);

    Object.defineProperty(navigator, 'connection', {
      value: { saveData: false, effectiveType: '2g' },
      configurable: true,
    });
    expect(shouldAllowPrefetch('intent')).toBe(false);
  });

  it('blocks speculative idle prefetch on weak congested cellular while allowing direct tab intent on 4G', () => {
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    Object.defineProperty(navigator, 'connection', {
      value: { saveData: false, effectiveType: '4g', downlink: 0.4, rtt: 750 },
      configurable: true,
    });
    expect(shouldAllowPrefetch('idle')).toBe(false);
    expect(shouldAllowPrefetch('intent')).toBe(true);

    Object.defineProperty(navigator, 'connection', {
      value: { saveData: false, effectiveType: '4g', downlink: 8, rtt: 60 },
      configurable: true,
    });
    expect(shouldAllowPrefetch('idle')).toBe(true);
  });
});

describe('requestPersistentStorage', () => {
  const originalStorageDescriptor = Object.getOwnPropertyDescriptor(navigator, 'storage');

  afterEach(() => {
    if (originalStorageDescriptor) {
      Object.defineProperty(navigator, 'storage', originalStorageDescriptor);
    } else {
      Reflect.deleteProperty(navigator, 'storage');
    }
  });

  it('requests navigator.storage.persist safely when not yet persisted', async () => {
    const persisted = vi.fn().mockResolvedValue(false);
    const persist = vi.fn().mockResolvedValue(true);
    Object.defineProperty(navigator, 'storage', {
      value: { persisted, persist },
      configurable: true,
    });

    const result = await requestPersistentStorage();
    expect(result).toBe(true);
    expect(persisted).toHaveBeenCalledTimes(1);
    expect(persist).toHaveBeenCalledTimes(1);

    // Subsequent call returns cached true without re-prompting browser API
    const second = await requestPersistentStorage();
    expect(second).toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);
  });
});
