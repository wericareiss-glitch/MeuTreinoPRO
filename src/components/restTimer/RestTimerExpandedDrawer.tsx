/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { RotateCcw, Volume2, VolumeX, Bell, Smartphone } from 'lucide-react';
import { soundManager } from '../../utils/audio';

interface RestTimerExpandedDrawerProps {
  totalTime: number;
  isMediaSessionSupported: boolean;
  lockscreenLabel: string;
  isIOSDevice: boolean;
  iosKeepAliveEnabled: boolean;
  isRunning: boolean;
  isMuted: boolean;
  resetLabel: string;
  pocketAlertFeedback: 'granted' | 'denied' | 'unsupported' | null;
  pocketAlertLabel: string;
  navLabels: {
    onLabel: string;
    offLabel: string;
    enableSounds: string;
    muteSounds: string;
  };
  tr: (pt: string, en: string, es: string) => string;
  onSelectPreset: (secs: number) => void;
  onToggleIosKeepAlive: (next: boolean) => void;
  onReset: () => void;
  onToggleMute: () => void;
  onRequestPocketAlert: () => void;
}

export const RestTimerExpandedDrawer: React.FC<RestTimerExpandedDrawerProps> = ({
  totalTime,
  isMediaSessionSupported,
  lockscreenLabel,
  isIOSDevice,
  iosKeepAliveEnabled,
  isRunning,
  isMuted,
  resetLabel,
  pocketAlertFeedback,
  pocketAlertLabel,
  navLabels,
  tr,
  onSelectPreset,
  onToggleIosKeepAlive,
  onReset,
  onToggleMute,
  onRequestPocketAlert,
}) => {
  return (
    <div className="mt-2.5 pt-2.5 border-t border-slate-800/80 space-y-2.5 animate-fadeIn">
      {/* Presets de Tempo em grade limpa 5 colunas */}
      <div className="space-y-1.5">
        <span className="text-xs sm:text-[11px] text-slate-400 font-semibold block">
          {tr('Duração rápida', 'Quick duration', 'Duración rápida')}
        </span>
        <div className="grid grid-cols-5 gap-1.5">
          {[30, 45, 60, 90, 120].map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => onSelectPreset(sec)}
              className={`min-h-[44px] sm:min-h-[34px] px-1 py-1 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-mono font-bold tabular-nums select-none transition-colors cursor-pointer active:scale-95 touch-manipulation ${
                totalTime === sec
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-800/90 hover:bg-slate-700 text-slate-300 border border-slate-700/80'
              }`}
            >
              {sec}s
            </button>
          ))}
        </div>
      </div>

      {isMediaSessionSupported && (
        <div className="flex items-center justify-between gap-2 text-xs sm:text-[11px] text-slate-400 px-0.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Smartphone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">{lockscreenLabel}</span>
          </div>
          <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">±15s</span>
        </div>
      )}

      {isIOSDevice && (
        <div className="px-2.5 py-1.5 sm:py-2 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-2 text-xs sm:text-[11px]">
          <div className="min-w-0">
            <span className="font-semibold text-slate-200 block truncate">
              {tr('Áudio em tela bloqueada (iOS)', 'Lock-screen audio (iOS)', 'Audio pantalla bloqueada (iOS)')}
            </span>
            <span className="hidden sm:block text-slate-400 truncate">
              {tr('Desativado por padrão para não pausar sua música.', 'Off by default so your music stays playing.', 'Desactivado por defecto para no pausar tu música.')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const next = !iosKeepAliveEnabled;
              onToggleIosKeepAlive(next);
              soundManager.setIOSKeepAliveEnabled(next);
              if (next && isRunning) {
                soundManager.startBackgroundKeepAlive('rest_timer');
              }
            }}
            className={`min-h-[44px] sm:min-h-[36px] px-3 py-1 rounded-xl sm:rounded-lg font-bold shrink-0 border transition-colors cursor-pointer active:scale-95 touch-manipulation ${
              iosKeepAliveEnabled
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                : 'bg-slate-800 text-slate-400 border-slate-700'
            }`}
          >
            {iosKeepAliveEnabled ? navLabels.onLabel : navLabels.offLabel}
          </button>
        </div>
      )}

      {/* Ações Secundárias (Reset, Mute, Notificações) */}
      <div className="flex items-center justify-between flex-wrap gap-1.5 pt-2 border-t border-slate-800/60 text-xs">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onReset}
            className="min-h-[44px] sm:min-h-[36px] px-3 sm:px-2.5 py-1.5 rounded-xl sm:rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-300 border border-slate-700/80 flex items-center gap-1.5 sm:gap-1 text-xs sm:text-[11px] font-medium cursor-pointer active:scale-95 touch-manipulation"
            title={resetLabel}
          >
            <RotateCcw className="w-3.5 h-3.5 sm:w-3 sm:h-3 text-slate-400" />
            <span>{resetLabel}</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="min-h-[44px] sm:min-h-[36px] px-3 sm:px-2.5 py-1.5 rounded-xl sm:rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-300 border border-slate-700/80 flex items-center gap-1.5 sm:gap-1 text-xs sm:text-[11px] font-medium cursor-pointer active:scale-95 touch-manipulation"
            title={isMuted ? navLabels.enableSounds : navLabels.muteSounds}
          >
            {isMuted ? (
              <VolumeX className="w-3.5 h-3.5 sm:w-3 sm:h-3 text-slate-500" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 sm:w-3 sm:h-3 text-emerald-400" />
            )}
            <span>{isMuted ? navLabels.offLabel : navLabels.onLabel}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onRequestPocketAlert}
          className={`min-h-[44px] sm:min-h-[36px] px-3 sm:px-2.5 py-1.5 rounded-xl sm:rounded-lg border flex items-center gap-1.5 sm:gap-1 text-xs sm:text-[11px] font-medium cursor-pointer transition-colors active:scale-95 touch-manipulation ${
            pocketAlertFeedback === 'granted'
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
              : pocketAlertFeedback === 'denied'
              ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
              : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200 border-slate-700/80'
          }`}
          title={pocketAlertLabel}
        >
          <Bell
            className={`w-3.5 h-3.5 sm:w-3 sm:h-3 ${
              pocketAlertFeedback === 'granted'
                ? 'text-emerald-400'
                : pocketAlertFeedback === 'denied'
                ? 'text-rose-400'
                : 'text-amber-400'
            }`}
          />
          <span>{pocketAlertLabel}</span>
        </button>
      </div>
    </div>
  );
};
