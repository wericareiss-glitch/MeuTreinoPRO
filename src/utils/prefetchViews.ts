/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

const prefetched = new Set<string>();

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
}

/**
 * Avalia se o pré-carregamento especulativo é seguro para a conexão atual do celular
 * (respeita modo offline, aba em segundo plano, Economia de Dados e 2G/4G congestionado).
 */
export function shouldAllowPrefetch(mode: 'idle' | 'intent' = 'intent'): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (navigator.onLine === false) return false;
  if (typeof document !== 'undefined' && document.hidden) return false;

  const nav = navigator as Navigator & { connection?: NetworkInformationLike };
  const conn = nav.connection;
  if (!conn) return true;

  if (conn.saveData) return false;

  const effectiveType = (conn.effectiveType || '').toLowerCase();
  if (effectiveType === 'slow-2g' || effectiveType === '2g') {
    return false;
  }

  if (mode === 'idle') {
    if (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 0.7) {
      return false;
    }
    if (typeof conn.rtt === 'number' && conn.rtt > 600) {
      return false;
    }
    if (effectiveType === '3g' && typeof conn.downlink === 'number' && conn.downlink < 1.2) {
      return false;
    }
  }

  return true;
}

function runOnce(key: string, loader: () => Promise<unknown>, mode: 'idle' | 'intent' = 'intent'): void {
  if (prefetched.has(key)) return;
  if (!shouldAllowPrefetch(mode)) return;
  prefetched.add(key);
  loader().catch(() => {
    prefetched.delete(key);
  });
}

export function prefetchHomeView(mode: 'idle' | 'intent' = 'intent'): void {
  runOnce('home_view', () => import('../components/HomeView'), mode);
}

export function prefetchWorkoutListView(mode: 'idle' | 'intent' = 'intent'): void {
  runOnce('workout_list', () => import('../components/WorkoutListView'), mode);
}

export function prefetchActiveWorkoutView(mode: 'idle' | 'intent' = 'intent'): void {
  runOnce('active_workout', () => import('../components/ActiveWorkoutView'), mode);
  runOnce('rest_timer_dock', () => import('../components/RestTimerDock'), mode);
}

export function prefetchProfileView(mode: 'idle' | 'intent' = 'intent'): void {
  runOnce('profile_view', () => import('../components/ProfileView'), mode);
}

export function scheduleIdleViewPrefetch(hasActiveWorkout: boolean): () => void {
  if (!shouldAllowPrefetch('idle')) return () => {};

  let cancelled = false;
  let idleId: number | null = null;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  const task = () => {
    if (cancelled || !shouldAllowPrefetch('idle')) return;
    prefetchWorkoutListView('idle');
    if (hasActiveWorkout) {
      prefetchActiveWorkoutView('idle');
      prefetchHomeView('idle');
    }
  };

  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };

  if (typeof win.requestIdleCallback === 'function') {
    idleId = win.requestIdleCallback(task, { timeout: 2200 });
  } else {
    timeoutId = setTimeout(task, 1400);
  }

  return () => {
    cancelled = true;
    if (idleId !== null && typeof win.cancelIdleCallback === 'function') {
      win.cancelIdleCallback(idleId);
    }
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
  };
}
