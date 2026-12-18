/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { WifiOff, CloudCheck, RefreshCw, GitMerge, X } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useI18n } from '../utils/i18n';
import { dismissSyncConflictNotice, useSyncStatus } from '../utils/syncStatus';

interface OfflineIndicatorProps {
  userId?: string | null;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ userId = null }) => {
  const isOnline = useOnlineStatus();
  const { t, tr } = useI18n();
  const syncStatus = useSyncStatus(userId);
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

  // Auto-oculta aviso de merge após 9s para não poluir a tela de treino
  useEffect(() => {
    if (syncStatus.conflictCount <= 0) return;
    const timer = setTimeout(() => {
      dismissSyncConflictNotice();
    }, 9000);
    return () => clearTimeout(timer);
  }, [syncStatus.conflictCount]);

  // 1. Offline (com contador real da fila pendente)
  if (!isOnline) {
    const pendingText =
      syncStatus.pendingCount > 0
        ? tr(
            ` · ${syncStatus.pendingCount} ${syncStatus.pendingCount === 1 ? 'alteração pendente' : 'alterações pendentes'}`,
            ` · ${syncStatus.pendingCount} pending ${syncStatus.pendingCount === 1 ? 'change' : 'changes'}`,
            ` · ${syncStatus.pendingCount} ${syncStatus.pendingCount === 1 ? 'cambio pendiente' : 'cambios pendientes'}`
          )
        : '';

    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed top-[calc(4rem+env(safe-area-inset-top))] sm:top-[calc(5rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-2rem)] flex items-center gap-2 rounded-xl bg-slate-900/95 border border-amber-500/50 px-3.5 py-2 text-xs font-bold text-amber-300 shadow-xl backdrop-blur-md animate-fadeIn pointer-events-none"
      >
        <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span className="truncate">
          {t.common.offlineBadge}
          {pendingText}
        </span>
      </div>
    );
  }

  // 2. Reconectado / Sincronizando alterações pendentes ou retentando com backoff
  if (showReconnected || (syncStatus.isSyncing && (syncStatus.pendingCount > 0 || syncStatus.retryAttempt > 0))) {
    const label =
      syncStatus.retryAttempt > 0
        ? tr(
            `Reconectando nuvem (${syncStatus.retryAttempt}/${syncStatus.maxRetries})...`,
            `Retrying cloud sync (${syncStatus.retryAttempt}/${syncStatus.maxRetries})...`,
            `Reintentando nube (${syncStatus.retryAttempt}/${syncStatus.maxRetries})...`
          )
        : syncStatus.pendingCount > 0
          ? tr(
              `Sincronizando ${syncStatus.pendingCount} ${syncStatus.pendingCount === 1 ? 'alteração' : 'alterações'}...`,
              `Syncing ${syncStatus.pendingCount} ${syncStatus.pendingCount === 1 ? 'change' : 'changes'}...`,
              `Sincronizando ${syncStatus.pendingCount} ${syncStatus.pendingCount === 1 ? 'cambio' : 'cambios'}...`
            )
          : tr(
              'Conexão restabelecida · sincronizando',
              'Back online · syncing',
              'Conexión restablecida · sincronizando'
            );

    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed top-[calc(4rem+env(safe-area-inset-top))] sm:top-[calc(5rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-2rem)] flex items-center gap-2 rounded-xl bg-emerald-950/95 border border-emerald-500/50 px-3.5 py-2 text-xs font-bold text-emerald-300 shadow-xl backdrop-blur-md animate-fadeIn pointer-events-none"
      >
        {syncStatus.isSyncing ? (
          <RefreshCw className="w-3.5 h-3.5 text-emerald-400 shrink-0 animate-spin" />
        ) : (
          <CloudCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        )}
        <span className="truncate">{label}</span>
      </div>
    );
  }

  // 3. Aviso claro quando edições offline de outro dispositivo foram reconciliadas
  if (syncStatus.conflictCount > 0) {
    const mergeMessage =
      syncStatus.conflictSummary ||
      tr(
        `${syncStatus.conflictCount} ${syncStatus.conflictCount === 1 ? 'alteração de outro dispositivo foi mesclada' : 'alterações de outro dispositivo foram mescladas'}.`,
        `${syncStatus.conflictCount} ${syncStatus.conflictCount === 1 ? 'update from another device was merged' : 'updates from another device were merged'}.`,
        `${syncStatus.conflictCount} ${syncStatus.conflictCount === 1 ? 'cambio de otro dispositivo fue combinado' : 'cambios de otro dispositivo fueron combinados'}.`
      );

    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed top-[calc(4rem+env(safe-area-inset-top))] sm:top-[calc(5rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-1.5rem)] flex items-center gap-2.5 rounded-xl bg-[#0e1628]/95 border border-sky-500/45 pl-3.5 pr-1.5 py-1.5 text-xs font-semibold text-sky-200 shadow-xl backdrop-blur-md animate-fadeIn"
      >
        <GitMerge className="w-3.5 h-3.5 text-sky-400 shrink-0" />
        <span className="truncate">{mergeMessage}</span>
        <button
          type="button"
          onClick={dismissSyncConflictNotice}
          aria-label={t.common.close}
          className="min-w-[36px] min-h-[36px] rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return null;
};
