/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  History,
  Layers,
  Smartphone,
  User,
} from 'lucide-react';
import type { IntegrityReport } from '../../services/dataIntegritySync';

interface SyncIntegrityDetailsPanelProps {
  integrityReport: IntegrityReport | null;
  showDetails: boolean;
  onToggleDetails: () => void;
  isCloudConnected: boolean;
  tr: (pt: string, en: string, es: string) => string;
}

export const SyncIntegrityDetailsPanel: React.FC<SyncIntegrityDetailsPanelProps> = ({
  integrityReport,
  showDetails,
  onToggleDetails,
  isCloudConnected,
  tr,
}) => {
  return (
    <>
      <button
        type="button"
        onClick={onToggleDetails}
        aria-expanded={showDetails}
        className="w-full min-h-[44px] sm:min-h-[38px] flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/50 hover:bg-slate-900 border border-slate-800/80 text-xs text-slate-400 hover:text-slate-200 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-[0.99] touch-manipulation"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Activity className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>{tr('Resumo da Sincronização', 'Sync Summary', 'Resumen de Sincronización')}</span>
          {integrityReport && (
            <>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span
                className={`text-[11px] font-mono tabular-nums font-semibold ${
                  integrityReport.status === 'error' ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {integrityReport.status === 'error'
                  ? tr('Erro', 'Error', 'Error')
                  : integrityReport.status === 'healthy'
                  ? tr('Sincronizado', 'Synced', 'Sincronizado')
                  : tr(
                      `${integrityReport.discrepanciesResolved} atualizados`,
                      `${integrityReport.discrepanciesResolved} updated`,
                      `${integrityReport.discrepanciesResolved} actualizados`
                    )}
              </span>
            </>
          )}
        </span>
        {showDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      </button>

      {showDetails && (
        <div className="mt-3 p-4 rounded-2xl bg-slate-950/60 border border-slate-800/80 space-y-3 animate-fadeIn text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-400 mb-1">
                <History className="w-3.5 h-3.5 text-emerald-400" />
                <span className="font-semibold text-[11px]">{tr('Treinos', 'Workouts', 'Entrenos')}</span>
              </div>
              <div className="text-slate-200 font-mono tabular-nums text-xs">
                {integrityReport?.details.sessions.mergedTotal ?? '—'}
                <span className="text-[11px] text-slate-400 block">
                  {integrityReport?.details.sessions.localCount ?? 0} loc / {integrityReport?.details.sessions.remoteCount ?? 0}{' '}
                  {tr('nuvem', 'cloud', 'nube')}
                </span>
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-400 mb-1">
                <Layers className="w-3.5 h-3.5 text-slate-300" />
                <span className="font-semibold text-[11px]">{tr('Rotinas', 'Routines', 'Rutinas')}</span>
              </div>
              <div className="text-slate-200 font-mono tabular-nums text-xs">
                {integrityReport?.details.routines.mergedTotal ?? '—'}
                <span className="text-[11px] text-slate-400 block">
                  {integrityReport?.details.routines.localCount ?? 0} loc / {integrityReport?.details.routines.remoteCount ?? 0}{' '}
                  {tr('nuvem', 'cloud', 'nube')}
                </span>
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-400 mb-1">
                <Activity className="w-3.5 h-3.5 text-amber-400" />
                <span className="font-semibold text-[11px]">{tr('Medidas', 'Measures', 'Medidas')}</span>
              </div>
              <div className="text-slate-200 font-mono tabular-nums text-xs">
                {integrityReport?.details.measurements.mergedTotal ?? '—'}
                <span className="text-[11px] text-slate-400 block">
                  {integrityReport?.details.measurements.localCount ?? 0} loc / {integrityReport?.details.measurements.remoteCount ?? 0}{' '}
                  {tr('nuvem', 'cloud', 'nube')}
                </span>
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-400 mb-1">
                <User className="w-3.5 h-3.5 text-emerald-400" />
                <span className="font-semibold text-[11px]">{tr('Perfil', 'Profile', 'Perfil')}</span>
              </div>
              <div className="text-emerald-400 font-medium text-[11px]">
                {!integrityReport
                  ? '—'
                  : integrityReport.details.profile.status === 'in_sync'
                  ? tr('Sincronizado', 'Synced', 'Sincronizado')
                  : integrityReport.details.profile.status === 'merged_to_local'
                  ? tr('Atualizado', 'Updated', 'Actualizado')
                  : tr('Alinhado', 'Aligned', 'Alineado')}
              </div>
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 text-[11px] text-slate-400 flex items-start gap-2">
            <Smartphone className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <span className="text-slate-200 font-semibold block mb-0.5">
                {isCloudConnected
                  ? tr('Sincronização Multi-Dispositivo Ativa', 'Multi-Device Sync Active', 'Sincronización Multidispositivo Activa')
                  : tr('Armazenamento Local Ativo', 'Local Storage Active', 'Almacenamiento Local Activo')}
              </span>
              {isCloudConnected
                ? tr(
                    'O aplicativo sincroniza automaticamente seus treinos ao reconectar à internet, permitindo usar o celular na academia e o computador em casa sem perder nenhuma série.',
                    'The app automatically syncs your workouts when reconnecting to the internet, letting you train on mobile and review on desktop without losing a single set.',
                    'La app sincroniza automáticamente tus entrenamientos al reconectarte a internet, permitiéndote entrenar en el móvil y revisar en el ordenador sin perder ninguna serie.'
                  )
                : tr(
                    'Seus treinos estão salvos com segurança neste aparelho. Conecte uma conta Google para ativar a sincronização automática na nuvem.',
                    'Your workouts are safely saved on this device. Connect a Google account to enable automatic cloud sync.',
                    'Tus entrenamientos están guardados de forma segura en este dispositivo. Conecta una cuenta de Google para activar la sincronización automática en la nube.'
                  )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
