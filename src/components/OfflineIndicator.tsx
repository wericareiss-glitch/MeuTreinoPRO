/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  WifiOff,
  CloudCheck,
  RefreshCw,
  GitMerge,
  X,
  ChevronDown,
  ChevronUp,
  Smartphone,
  Cloud,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useVirtualKeyboardOpen } from '../hooks/useVirtualKeyboard';
import { useI18n } from '../utils/i18n';
import {
  clearPendingSyncConflict,
  dismissSyncConflictNotice,
  useSyncStatus,
} from '../utils/syncStatus';
import type { SyncConflictResolution } from '../utils/syncConflict';

interface OfflineIndicatorProps {
  userId?: string | null;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ userId = null }) => {
  const isOnline = useOnlineStatus();
  const isKeyboardOpen = useVirtualKeyboardOpen();
  const { t, tr } = useI18n();
  const syncStatus = useSyncStatus(userId);
  const wasOfflineRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);
  const resolvingRef = useRef<boolean>(false);
  const [showReconnected, setShowReconnected] = useState(false);
  const [showConflictOptions, setShowConflictOptions] = useState(false);
  const [resolvingMode, setResolvingMode] = useState<SyncConflictResolution | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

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

  // Reset expanded options whenever the pending conflict clears
  useEffect(() => {
    if (!syncStatus.pendingConflict) {
      setShowConflictOptions(false);
      setResolvingMode(null);
    }
  }, [syncStatus.pendingConflict]);

  // Auto-oculta aviso de merge após 9s para não poluir a tela de treino
  useEffect(() => {
    if (syncStatus.conflictCount <= 0) return;
    const timer = setTimeout(() => {
      dismissSyncConflictNotice();
    }, 9000);
    return () => clearTimeout(timer);
  }, [syncStatus.conflictCount]);

  const handleResolveConflict = async (resolution: SyncConflictResolution) => {
    const targetUserId = syncStatus.pendingConflict?.userId || userId;
    if (!targetUserId || resolvingRef.current) return;
    resolvingRef.current = true;
    setResolvingMode(resolution);
    try {
      const { verifyAndMergeDatabase } = await import('../services/dataIntegritySync');
      await verifyAndMergeDatabase(targetUserId, { force: true, resolution });
      if (isMountedRef.current) {
        setShowConflictOptions(false);
      }
    } catch {
      // Errors are surfaced via syncStatus
    } finally {
      resolvingRef.current = false;
      if (isMountedRef.current) {
        setResolvingMode(null);
      }
    }
  };

  // 1. Offline (com contador real da fila pendente)
  if (!isOnline) {
    if (isKeyboardOpen) return null;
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
        className="fixed top-[calc(4rem+env(safe-area-inset-top))] sm:top-[calc(5rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-40 max-w-[min(calc(100vw-1.5rem),26rem)] flex items-center gap-2 rounded-xl bg-slate-900/[0.98] sm:bg-slate-900/95 border border-amber-500/50 px-3.5 py-2 text-xs font-bold text-amber-300 shadow-xl sm:backdrop-blur-md animate-fadeIn pointer-events-none"
      >
        <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span className="line-clamp-2 break-words leading-snug">
          {t.common.offlineBadge}
          {pendingText}
        </span>
      </div>
    );
  }

  // 2. Aviso discreto de conflito inteligente (alterações locais pendentes + dados mais novos na nuvem)
  const activeConflict =
    syncStatus.pendingConflict && (!userId || syncStatus.pendingConflict.userId === userId)
      ? syncStatus.pendingConflict
      : null;

  if (activeConflict) {
    if (isKeyboardOpen) return null;
    const localCount = activeConflict.localPendingCount;
    const remoteCount = activeConflict.remoteNewerCount;
    const metaText = tr(
      `${localCount} ${localCount === 1 ? 'pendente aqui' : 'pendentes aqui'} · ${remoteCount} ${remoteCount === 1 ? 'mais novo na nuvem' : 'mais novos na nuvem'}`,
      `${localCount} pending here · ${remoteCount} newer in cloud`,
      `${localCount} ${localCount === 1 ? 'pendiente aquí' : 'pendientes aquí'} · ${remoteCount} ${remoteCount === 1 ? 'más nuevo en la nube' : 'más nuevos en la nube'}`
    );

    return (
      <div
        role="region"
        aria-label={tr(
          'Sincronização entre dispositivos',
          'Multi-device sync conflict',
          'Sincronización entre dispositivos'
        )}
        className="fixed top-[calc(3.75rem+env(safe-area-inset-top))] sm:top-[calc(4.75rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-40 w-[calc(100vw-1.5rem)] max-w-md rounded-2xl bg-[#0e1628]/[0.98] sm:bg-[#0e1628]/95 border border-amber-500/40 px-3 py-2 shadow-2xl sm:backdrop-blur-md animate-fadeIn"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 flex items-center justify-center shrink-0">
              <GitMerge className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white line-clamp-2 break-words leading-snug">
                {tr(
                  'Dados locais e nuvem divergiram',
                  'Local & cloud changes found',
                  'Cambios locales y en la nube'
                )}
              </p>
              <p className="text-[11px] text-slate-300 line-clamp-2 break-words leading-snug font-mono tabular-nums">
                {metaText}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={resolvingMode !== null}
              onClick={() => handleResolveConflict('smart_merge')}
              className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-colors disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 active:scale-95 touch-manipulation"
            >
              {resolvingMode === 'smart_merge' && (
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
              )}
              <span>{tr('Mesclar', 'Merge', 'Combinar')}</span>
            </button>

            <button
              type="button"
              disabled={resolvingMode !== null}
              onClick={() => setShowConflictOptions((prev) => !prev)}
              aria-expanded={showConflictOptions}
              aria-label={tr('Mais opções de sincronização', 'More sync options', 'Más opciones de sincronización')}
              className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[38px] rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer shrink-0 active:scale-95 touch-manipulation"
            >
              {showConflictOptions ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              disabled={resolvingMode !== null}
              onClick={clearPendingSyncConflict}
              aria-label={t.common.close}
              className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[38px] rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer shrink-0 active:scale-95 touch-manipulation"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {showConflictOptions && (
          <div className="mt-2 pt-2 border-t border-slate-800/80 space-y-2 animate-fadeIn">
            <p className="text-[11px] text-slate-400 leading-relaxed">
              {activeConflict.hasLocalPendingSessions
                ? tr(
                    'Mesclar mantém seu treino feito offline intacto junto com as novidades da nuvem.',
                    'Merge keeps your offline workout intact alongside newer cloud updates.',
                    'Combinar mantiene tu entreno offline intacto junto con los cambios de la nube.'
                  )
                : tr(
                    'Escolha combinar as alterações dos dois aparelhos ou priorizar uma das cópias.',
                    'Choose to combine changes from both devices or prioritize one copy.',
                    'Elige combinar cambios de ambos dispositivos o priorizar una copia.'
                  )}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={resolvingMode !== null}
                onClick={() => handleResolveConflict('keep_local')}
                className="flex-1 min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation"
              >
                {resolvingMode === 'keep_local' ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Smartphone className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                )}
                <span>{tr('Manter local', 'Keep local', 'Mantener local')}</span>
              </button>

              <button
                type="button"
                disabled={resolvingMode !== null}
                onClick={() => handleResolveConflict('use_cloud')}
                className="flex-1 min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation"
              >
                {resolvingMode === 'use_cloud' ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Cloud className="w-3.5 h-3.5 shrink-0 text-sky-400" />
                )}
                <span>{tr('Usar nuvem', 'Use cloud', 'Usar nube')}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 3. Reconectado / Sincronizando alterações pendentes ou retentando com backoff
  if (showReconnected || (syncStatus.isSyncing && (syncStatus.pendingCount > 0 || syncStatus.retryAttempt > 0))) {
    if (isKeyboardOpen) return null;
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
        className="fixed top-[calc(4rem+env(safe-area-inset-top))] sm:top-[calc(5rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-40 max-w-[min(calc(100vw-1.5rem),26rem)] flex items-center gap-2 rounded-xl bg-emerald-950/[0.98] sm:bg-emerald-950/95 border border-emerald-500/50 px-3.5 py-2 text-xs font-bold text-emerald-300 shadow-xl sm:backdrop-blur-md animate-fadeIn pointer-events-none"
      >
        {syncStatus.isSyncing ? (
          <RefreshCw className="w-3.5 h-3.5 text-emerald-400 shrink-0 animate-spin" />
        ) : (
          <CloudCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        )}
        <span className="line-clamp-2 break-words leading-snug">{label}</span>
      </div>
    );
  }

  // 4. Aviso claro quando edições offline de outro dispositivo foram reconciliadas
  if (syncStatus.conflictCount > 0) {
    if (isKeyboardOpen) return null;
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
        className="fixed top-[calc(4rem+env(safe-area-inset-top))] sm:top-[calc(5rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-40 max-w-[min(calc(100vw-1.5rem),28rem)] flex items-center gap-2.5 rounded-xl bg-[#0e1628]/95 border border-sky-500/45 pl-3.5 pr-1 py-1 sm:pr-1.5 sm:py-1.5 text-xs font-semibold text-sky-200 shadow-xl sm:backdrop-blur-md animate-fadeIn"
      >
        <GitMerge className="w-3.5 h-3.5 text-sky-400 shrink-0" />
        <span className="line-clamp-2 break-words leading-snug">{mergeMessage}</span>
        <button
          type="button"
          onClick={dismissSyncConflictNotice}
          aria-label={t.common.close}
          className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-9 sm:h-9 sm:min-w-[36px] sm:min-h-[36px] rounded-xl sm:rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center shrink-0 transition-colors cursor-pointer active:scale-95 touch-manipulation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return null;
};
