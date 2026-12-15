import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useI18n } from '../utils/i18n';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { t } = useI18n();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-16 sm:top-20 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-2rem)] flex items-center gap-2 rounded-xl bg-slate-900/95 border border-amber-500/50 px-3.5 py-2 text-xs font-bold text-amber-300 shadow-xl backdrop-blur-md animate-fadeIn pointer-events-none"
    >
      <span className="h-2 w-2 rounded-full bg-amber-400 animate-ping shrink-0" />
      <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span className="truncate">{t.common.offlineBadge}</span>
    </div>
  );
};
