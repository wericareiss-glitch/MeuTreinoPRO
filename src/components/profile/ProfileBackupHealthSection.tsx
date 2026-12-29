/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  Lock,
  ChevronDown,
  Download,
  Upload,
  Trash2,
  History,
  Database,
  Activity,
  Bluetooth,
  HeartPulse,
  FileSpreadsheet,
} from 'lucide-react';
import { UserProfile, WorkoutSessionSummary } from '../../types/workout';
import { useI18n } from '../../utils/i18n';
import { heartRateBleManager, isWebBluetoothSupported } from '../../utils/heartRateBle';
import { downloadTcxFile } from '../../utils/healthExport';

export interface ProfileBackupHealthSectionProps {
  user: UserProfile;
  sessions: WorkoutSessionSummary[];
  isOpen: boolean;
  onToggle: () => void;
  onExportBackup?: (password?: string) => void | Promise<void>;
  onImportBackup?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onViewSummary?: (session: WorkoutSessionSummary) => void;
  onClearHistory?: () => void;
  onOpenCsvImport: () => void;
}

export const ProfileBackupHealthSection: React.FC<ProfileBackupHealthSectionProps> = ({
  user,
  sessions,
  isOpen,
  onToggle,
  onExportBackup,
  onImportBackup,
  onViewSummary,
  onClearHistory,
  onOpenCsvImport,
}) => {
  const { t, tr, language } = useI18n();
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [showEncryptedExportForm, setShowEncryptedExportForm] = useState(false);
  const [backupPassword, setBackupPassword] = useState('');
  const [backupPasswordError, setBackupPasswordError] = useState<string | null>(null);
  const [hrState, setHrState] = useState(() => heartRateBleManager.getSnapshot());
  const [healthFeedback, setHealthFeedback] = useState<{
    text: string;
    type: 'success' | 'error';
  } | null>(null);
  const healthFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return heartRateBleManager.subscribe(setHrState);
  }, []);

  useEffect(() => {
    return () => {
      if (healthFeedbackTimerRef.current) {
        clearTimeout(healthFeedbackTimerRef.current);
      }
    };
  }, []);

  const showHealthFeedback = (msg: string | null, type: 'success' | 'error' = 'success') => {
    if (healthFeedbackTimerRef.current) {
      clearTimeout(healthFeedbackTimerRef.current);
      healthFeedbackTimerRef.current = null;
    }
    setHealthFeedback(msg ? { text: msg, type } : null);
    if (msg) {
      healthFeedbackTimerRef.current = setTimeout(() => {
        healthFeedbackTimerRef.current = null;
        setHealthFeedback(null);
      }, 5000);
    }
  };

  useEffect(() => {
    setConfirmClearHistory(false);
    setShowEncryptedExportForm(false);
    setBackupPassword('');
    setBackupPasswordError(null);
    showHealthFeedback(null);
  }, [user.id]);

  return (
    <div>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={onToggle}
        className="w-full min-h-[56px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 active:bg-slate-800/55 transition-colors cursor-pointer touch-manipulation"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-slate-800/80 text-slate-300 border border-slate-700/75 flex items-center justify-center shrink-0">
            <Database className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-white truncate">
              {t.profile.archiveTitle}
            </h3>
            <p className="text-[11px] text-slate-400 truncate mt-0.5">
              {sessions.length} {sessions.length === 1 ? t.home.workoutSingular : t.home.workoutPlural} · JSON / CSV (Strong & Hevy)
            </p>
          </div>
        </div>
        <div className="text-slate-400 shrink-0 p-1">
          <ChevronDown
            className={`w-4 h-4 transition-transform duration-200 ${
              isOpen ? 'rotate-180 text-slate-200' : ''
            }`}
          />
        </div>
      </button>

      {isOpen && (
        <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-slate-800/70 bg-[#0a101d]/60 space-y-3 animate-accordionOpen">
          <div className="flex flex-wrap items-center gap-2">
            {onExportBackup && (
              <>
                <button
                  type="button"
                  onClick={() => onExportBackup()}
                  className="min-h-[44px] sm:min-h-[38px] px-3.5 sm:px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-200 border border-slate-700/70 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors active:scale-95 touch-manipulation"
                >
                  <Download className="w-3.5 h-3.5 text-slate-400" />
                  <span>{t.profile.archiveExportBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowEncryptedExportForm((prev) => !prev);
                    setBackupPasswordError(null);
                  }}
                  className="min-h-[44px] sm:min-h-[38px] px-3.5 sm:px-3 py-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors active:scale-95 touch-manipulation"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{tr('Exportar com Senha', 'Encrypted Export', 'Exportar con Contraseña')}</span>
                </button>
              </>
            )}

            {onImportBackup && (
              <label className="min-h-[44px] sm:min-h-[38px] px-3.5 sm:px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-200 border border-slate-700/70 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors active:scale-95 touch-manipulation">
                <Upload className="w-3.5 h-3.5 text-slate-400" />
                <span>{t.profile.archiveImportBtn}</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={onImportBackup}
                  className="hidden"
                />
              </label>
            )}

            <button
              type="button"
              onClick={onOpenCsvImport}
              className="min-h-[44px] sm:min-h-[38px] px-3.5 sm:px-3 py-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors active:scale-95 touch-manipulation"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{tr('Importar Strong / Hevy (.CSV)', 'Import Strong / Hevy (.CSV)', 'Importar Strong / Hevy (.CSV)')}</span>
            </button>

            {onViewSummary && sessions.length > 0 && (
              <button
                type="button"
                onClick={() => onViewSummary(sessions[0])}
                className="min-h-[44px] sm:min-h-[38px] px-3.5 sm:px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-200 border border-slate-700/70 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors active:scale-95 touch-manipulation"
              >
                <History className="w-3.5 h-3.5 text-slate-400" />
                <span>{t.viewSummaryAndShare}</span>
              </button>
            )}

            {onClearHistory && sessions.length > 0 && !confirmClearHistory && (
              <button
                type="button"
                onClick={() => setConfirmClearHistory(true)}
                className="min-h-[44px] sm:min-h-[38px] px-3.5 sm:px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/25 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors active:scale-95 touch-manipulation"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.profile.archiveClearBtn}</span>
              </button>
            )}
          </div>

          {onExportBackup && showEncryptedExportForm && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (backupPassword.trim().length < 4) {
                  setBackupPasswordError(
                    tr(
                      'Use uma senha de pelo menos 4 caracteres.',
                      'Use a passphrase with at least 4 characters.',
                      'Usa una contraseña de al menos 4 caracteres.'
                    )
                  );
                  return;
                }
                setBackupPasswordError(null);
                await onExportBackup(backupPassword.trim());
                setBackupPassword('');
                setShowEncryptedExportForm(false);
              }}
              className="p-3 rounded-xl bg-[#09101d] border border-emerald-500/30 space-y-2"
            >
              <p className="text-[11px] text-slate-300 leading-relaxed">
                {tr(
                  'Protege seu backup (incluindo fotos e medidas) com criptografia AES-256. Guarde a senha para restaurar depois.',
                  'Protects your backup (including photos and measurements) with AES-256 encryption. Keep the passphrase safe to restore later.',
                  'Protege tu respaldo (incluyendo fotos y medidas) con cifrado AES-256. Guarda la contraseña para restaurarlo luego.'
                )}
              </p>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="password"
                  autoComplete="new-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  enterKeyHint="done"
                  value={backupPassword}
                  onChange={(e) => setBackupPassword(e.target.value)}
                  placeholder={tr('Crie uma senha (mín. 4 caracteres)', 'Create passphrase (min 4 chars)', 'Crea una contraseña (mín. 4 caracteres)')}
                  className="flex-1 min-h-[44px] sm:min-h-[42px] bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs text-white focus:outline-none focus:border-emerald-500"
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowEncryptedExportForm(false);
                      setBackupPassword('');
                      setBackupPasswordError(null);
                    }}
                    className="min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer active:scale-95 touch-manipulation"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="submit"
                    className="min-h-[44px] sm:min-h-[36px] px-4 sm:px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black cursor-pointer active:scale-95 touch-manipulation"
                  >
                    {tr('Baixar Protegido', 'Download Encrypted', 'Descargar Protegido')}
                  </button>
                </div>
              </div>
              {backupPasswordError && (
                <p className="text-[11px] text-rose-400 font-semibold">{backupPasswordError}</p>
              )}
            </form>
          )}

          {onClearHistory && confirmClearHistory && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <span className="text-xs text-rose-200 font-medium">
                {t.clearHistoryConfirm}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmClearHistory(false)}
                  className="min-h-[44px] sm:min-h-[34px] px-3.5 sm:px-3 py-1.5 rounded-xl sm:rounded-lg bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer hover:text-white active:scale-95 touch-manipulation"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClearHistory();
                    setConfirmClearHistory(false);
                  }}
                  className="min-h-[44px] sm:min-h-[34px] px-3.5 sm:px-3 py-1.5 rounded-xl sm:rounded-lg bg-rose-500 hover:bg-rose-400 text-slate-950 text-xs font-black cursor-pointer active:scale-95 touch-manipulation"
                >
                  {t.common.confirm}
                </button>
              </div>
            </div>
          )}

          {/* Saúde & Wearables: Exportação TCX (Apple Health / Health Connect / Strava) + Sensor BPM Bluetooth */}
          <div className="pt-3 border-t border-slate-800/70 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-200 inline-flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span>{tr('Saúde & Wearables', 'Health & Wearables', 'Salud y Wearables')}</span>
              </span>
              {hrState.status === 'connected' && (
                <span className="text-[11px] font-mono font-bold text-rose-400 inline-flex items-center gap-1 tabular-nums">
                  <HeartPulse className="w-3.5 h-3.5 animate-pulse" />
                  <span>{hrState.bpm ?? '--'} bpm</span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {sessions.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const ok = downloadTcxFile(sessions, user.weightKg || 75, 'meutreino-health', language);
                    if (ok) {
                      showHealthFeedback(
                        tr(
                          `${sessions.length} sessão(ões) exportada(s) em .TCX para Apple Health, Health Connect e Strava.`,
                          `${sessions.length} session(s) exported as .TCX for Apple Health, Health Connect & Strava.`,
                          `${sessions.length} sesión(es) exportada(s) en .TCX para Apple Health, Health Connect y Strava.`
                        )
                      );
                    }
                  }}
                  className="min-h-[44px] sm:min-h-[38px] px-3.5 sm:px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors active:scale-95 touch-manipulation"
                >
                  <Activity className="w-3.5 h-3.5" />
                  <span>{tr('Exportar Health / Strava (.TCX)', 'Export Health / Strava (.TCX)', 'Exportar Health / Strava (.TCX)')}</span>
                </button>
              )}

              {isWebBluetoothSupported() ? (
                <button
                  type="button"
                  disabled={hrState.status === 'connecting'}
                  onClick={async () => {
                    if (hrState.status === 'connecting') return;
                    showHealthFeedback(null);
                    if (hrState.status === 'connected') {
                      heartRateBleManager.disconnect();
                      return;
                    }
                    const res = await heartRateBleManager.connect();
                    if (
                      !res.ok &&
                      res.error !== 'cancelled' &&
                      res.error !== 'already_connecting'
                    ) {
                      showHealthFeedback(
                        tr(
                          'Não foi possível parear o sensor Bluetooth. Verifique se o dispositivo está ligado e próximo.',
                          'Could not pair Bluetooth sensor. Make sure the device is on and nearby.',
                          'No se pudo vincular el sensor Bluetooth. Verifica que esté encendido y cerca.'
                        ),
                        'error'
                      );
                    }
                  }}
                  className={`min-h-[44px] sm:min-h-[38px] px-3.5 sm:px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors border disabled:opacity-60 disabled:cursor-wait active:scale-95 touch-manipulation ${
                    hrState.status === 'connected'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35 cursor-pointer'
                      : 'bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border-sky-500/30 cursor-pointer'
                  }`}
                >
                  <Bluetooth className="w-3.5 h-3.5" />
                  <span>
                    {hrState.status === 'connected'
                      ? tr(`Conectado: ${hrState.deviceName || 'BPM'} (Desconectar)`, `Connected: ${hrState.deviceName || 'HR'} (Disconnect)`, `Conectado: ${hrState.deviceName || 'BPM'} (Desconectar)`)
                      : hrState.status === 'connecting'
                        ? tr('Conectando...', 'Connecting...', 'Conectando...')
                        : tr('Parear Sensor BPM Bluetooth', 'Pair Bluetooth HR Sensor', 'Vincular Sensor BPM Bluetooth')}
                  </span>
                </button>
              ) : (
                <span className="text-[11px] text-slate-400">
                  {tr(
                    'Sensor BPM Bluetooth ao vivo disponível no Chrome (Android/Desktop). No iOS Safari, use a exportação .TCX acima para integrar ao Apple Health.',
                    'Live Bluetooth HR pairing is available on Chrome (Android/Desktop). On iOS Safari, use .TCX export above to sync with Apple Health.',
                    'El sensor BPM Bluetooth en vivo está disponible en Chrome (Android/Escritorio). En iOS Safari usa la exportación .TCX para Apple Health.'
                  )}
                </span>
              )}
            </div>

            {healthFeedback && (
              <p
                className={`text-[11px] font-medium ${
                  healthFeedback.type === 'error' ? 'text-rose-300' : 'text-emerald-300'
                }`}
              >
                {healthFeedback.text}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
