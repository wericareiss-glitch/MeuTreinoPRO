import React, { useEffect, useRef, useState } from 'react';
import { WifiOff, CloudCheck } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useI18n } from '../utils/i18n';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { t, tr } = useI18n();
  const wasOfflineRef = useRef<boolean>(false);
  const [showReconnected, setShowReconnected] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (!isOnline) {
      wasOfflineRef.current = true;
      setShowReconnected(false);
    } else if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      setShowReconnected(true);
      timer = setTimeout(() => setShowReconnected(false), 3200);
    }
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [isOnline]);

  if (isOnline && !showReconnected) return null;

  if (showReconnected) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed top-[calc(4rem+env(safe-area-inset-top))] sm:top-[calc(5rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-2rem)] flex items-center gap-2 rounded-xl bg-emerald-950/95 border border-emerald-500/50 px-3.5 py-2 text-xs font-bold text-emerald-300 shadow-xl backdrop-blur-md animate-fadeIn pointer-events-none"
      >
        <CloudCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span className="truncate">
          {tr('Conexão restabelecida · sincronizando', 'Back online · syncing', 'Conexión restablecida · sincronizando')}
        </span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-[calc(4rem+env(safe-area-inset-top))] sm:top-[calc(5rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-2rem)] flex items-center gap-2 rounded-xl bg-slate-900/95 border border-amber-500/50 px-3.5 py-2 text-xs font-bold text-amber-300 shadow-xl backdrop-blur-md animate-fadeIn pointer-events-none"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span className="truncate">{t.common.offlineBadge}</span>
    </div>
  );
};
