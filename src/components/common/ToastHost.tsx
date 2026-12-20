/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useSyncExternalStore } from 'react';
import { dismissToast, getCurrentToast, subscribeToToast } from '../../utils/toastManager';

export const ToastHost: React.FC = React.memo(() => {
  const toast = useSyncExternalStore(subscribeToToast, getCurrentToast, () => null);

  if (!toast) return null;

  return (
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      className="fixed top-[calc(1rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[70] bg-emerald-500 text-slate-950 font-bold text-xs sm:text-sm pl-4 pr-3 py-2.5 rounded-xl shadow-xl shadow-emerald-500/25 border border-emerald-400/50 max-w-[calc(100vw-2rem)] flex items-center gap-3 animate-toastIn"
    >
      <span className="truncate">{toast.message}</span>
      {toast.actionLabel && toast.onAction && (
        <button
          type="button"
          onClick={() => {
            const fn = toast.onAction;
            dismissToast();
            fn?.();
          }}
          className="px-2.5 py-1 rounded-lg bg-slate-950/90 hover:bg-slate-950 text-emerald-300 font-black text-xs shrink-0 cursor-pointer active:scale-95 transition-transform"
        >
          {toast.actionLabel}
        </button>
      )}
    </div>
  );
});
