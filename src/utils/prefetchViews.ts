/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

const prefetched = new Set<string>();

function runOnce(key: string, loader: () => Promise<unknown>): void {
  if (prefetched.has(key)) return;
  prefetched.add(key);
  loader().catch(() => {
    prefetched.delete(key);
  });
}

export function prefetchWorkoutListView(): void {
  runOnce('workout_list', () => import('../components/WorkoutListView'));
}

export function prefetchActiveWorkoutView(): void {
  runOnce('active_workout', () => import('../components/ActiveWorkoutView'));
  runOnce('rest_timer_dock', () => import('../components/RestTimerDock'));
}

export function prefetchProfileView(): void {
  runOnce('profile_view', () => import('../components/ProfileView'));
}

export function scheduleIdleViewPrefetch(hasActiveWorkout: boolean): () => void {
  if (typeof window === 'undefined') return () => {};
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  if (nav.connection?.saveData || nav.connection?.effectiveType === 'slow-2g' || nav.connection?.effectiveType === '2g') {
    return () => {};
  }

  let cancelled = false;
  let idleId: number | null = null;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  const task = () => {
    if (cancelled) return;
    prefetchWorkoutListView();
    if (hasActiveWorkout) {
      prefetchActiveWorkoutView();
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
