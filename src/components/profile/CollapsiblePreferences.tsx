/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, useState } from 'react';
import {
  Sparkles,
  ChevronDown,
  ChevronUp,
  Fingerprint,
  Cloud,
  Bell,
  Globe,
  Check,
  Loader2,
} from 'lucide-react';
import { UserProfile, WorkoutSessionSummary } from '../../types/workout';
import { ThemeToggle } from '../ThemeToggle';
import { useI18n, LanguagePreference } from '../../utils/i18n';
import { soundManager } from '../../utils/audio';

const BiometricSettingsCard = React.lazy(() =>
  import('../BiometricSettingsCard').then((m) => ({ default: m.BiometricSettingsCard }))
);
const FirebaseSyncCard = React.lazy(() =>
  import('../FirebaseSyncCard').then((m) => ({ default: m.FirebaseSyncCard }))
);
const ProfilePushNotificationManager = React.lazy(() =>
  import('../ProfilePushNotificationManager').then((m) => ({
    default: m.ProfilePushNotificationManager,
  }))
);

const PrefPanelSkeleton: React.FC = () => (
  <div className="h-28 rounded-xl bg-slate-900/60 border border-slate-800/80 animate-pulse" />
);

export interface CollapsiblePreferencesProps {
  user: UserProfile;
  sessions: WorkoutSessionSummary[];
  onLockAppNow?: () => void;
  footerRow?: React.ReactNode;
  externalRowOpen?: boolean;
  onOpenPrefChange?: (isOpen: boolean) => void;
  isEssential?: boolean;
  onSwitchToAdvanced?: () => void;
}

type PrefSection = 'language' | 'theme' | 'biometric' | 'cloud' | 'notifications';

export const CollapsiblePreferences: React.FC<CollapsiblePreferencesProps> = ({
  user,
  sessions,
  onLockAppNow,
  footerRow,
  externalRowOpen = false,
  onOpenPrefChange,
  isEssential = false,
  onSwitchToAdvanced,
}) => {
  const { t, tr, language, languagePreference, setLanguagePreference, isLoadingLanguage } = useI18n();
  const [openPref, setOpenPref] = useState<PrefSection | null>(null);

  React.useEffect(() => {
    if (isEssential && (openPref === 'biometric' || openPref === 'notifications')) {
      setOpenPref(null);
    }
  }, [isEssential, openPref]);

  React.useEffect(() => {
    if (externalRowOpen && openPref !== null) {
      setOpenPref(null);
    }
  }, [externalRowOpen, openPref]);

  React.useEffect(() => {
    setOpenPref(null);
  }, [user.id]);

  const togglePref = (key: PrefSection) => {
    soundManager.vibrate(8);
    const next = openPref === key ? null : key;
    setOpenPref(next);
    onOpenPrefChange?.(next !== null);
  };

  const languageOptions: Array<{ id: LanguagePreference; label: string; desc?: string }> = [
    { id: 'auto', label: t.profile.prefLanguageAuto, desc: t.profile.prefLanguageAutoDesc },
    { id: 'pt', label: t.portuguese },
    { id: 'en', label: t.english },
    { id: 'es', label: t.spanish },
  ];

  const activeLanguageLabel =
    language === 'en' ? t.english : language === 'es' ? t.spanish : t.portuguese;

  return (
    <div className="native-list-group bg-[#0e1628] border border-slate-800/80 rounded-2xl divide-y divide-slate-800/75 overflow-hidden shadow-sm">
      {/* 0. Idioma do Aplicativo */}
      <div>
        <button
          type="button"
          aria-expanded={openPref === 'language'}
          onClick={() => togglePref('language')}
          className="w-full min-h-[56px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 active:bg-slate-800/55 transition-colors cursor-pointer touch-manipulation"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-800/80 text-emerald-400 border border-slate-700/75 flex items-center justify-center shrink-0">
              <Globe className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-bold text-white truncate">
                {t.profile.prefLanguageTitle}
              </h3>
              <p className="text-[11px] text-slate-400 truncate mt-0.5">
                {t.profile.prefLanguageSubtitle} · {activeLanguageLabel}
              </p>
            </div>
          </div>
          <div className="text-slate-400 shrink-0 p-1">
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                openPref === 'language' ? 'rotate-180 text-slate-200' : ''
              }`}
            />
          </div>
        </button>

        {openPref === 'language' && (
          <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-slate-800/70 bg-[#0a101d]/60 animate-accordionOpen">
            <div className="space-y-2">
              <p className="text-[11px] text-slate-400">
                {t.languageSectionSubtitle}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {languageOptions.map((opt) => {
                  const isSelected = languagePreference === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLanguagePreference(opt.id)}
                      aria-pressed={isSelected}
                      className={`min-h-[44px] p-3 rounded-xl border text-left transition-[background-color,border-color,color,transform,opacity] flex items-center justify-between gap-2 cursor-pointer active:scale-[0.98] touch-manipulation ${
                        isSelected
                          ? 'bg-emerald-500/15 border-emerald-500/50 text-white shadow-sm'
                          : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="text-xs font-extrabold block truncate">{opt.label}</span>
                        {opt.desc && (
                          <span className="text-[11px] text-slate-400 block truncate">{opt.desc}</span>
                        )}
                      </div>
                      {isSelected && (
                        <span className="p-1 rounded-full bg-emerald-500 text-slate-950 shrink-0">
                          {isLoadingLanguage ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Check className="w-3 h-3 stroke-[3]" />
                          )}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-400 pt-1">
                {t.profile.prefLanguageCurrent}{' '}
                <strong className="text-white">{activeLanguageLabel}</strong>
              </p>
            </div>
          </div>
        )}
      </div>

      {/* 1. Aparência & Tema Visual */}
      <div>
        <button
          type="button"
          aria-expanded={openPref === 'theme'}
          onClick={() => togglePref('theme')}
          className="w-full min-h-[56px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 active:bg-slate-800/55 transition-colors cursor-pointer touch-manipulation"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-800/80 text-amber-400 border border-slate-700/75 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-bold text-white truncate">
                {t.profile.prefThemeTitle}
              </h3>
              <p className="text-[11px] text-slate-400 truncate mt-0.5">
                {t.profile.prefThemeSubtitle}
              </p>
            </div>
          </div>
          <div className="text-slate-400 shrink-0 p-1">
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                openPref === 'theme' ? 'rotate-180 text-slate-200' : ''
              }`}
            />
          </div>
        </button>

        {openPref === 'theme' && (
          <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-slate-800/70 bg-[#0a101d]/60 animate-accordionOpen">
            <ThemeToggle variant="profile-card" />
          </div>
        )}
      </div>

      {/* 2. Desbloqueio Biométrico (Modo Avançado) */}
      {!isEssential && (
        <div>
          <button
            type="button"
            aria-expanded={openPref === 'biometric'}
            onClick={() => togglePref('biometric')}
            className="w-full min-h-[56px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 active:bg-slate-800/55 transition-colors cursor-pointer touch-manipulation"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-slate-800/80 text-emerald-400 border border-slate-700/75 flex items-center justify-center shrink-0">
                <Fingerprint className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-bold text-white truncate">
                  {t.profile.prefBiometricTitle}
                </h3>
                <p className="text-[11px] text-slate-400 truncate mt-0.5">
                  {t.profile.prefBiometricSubtitle}
                </p>
              </div>
            </div>
            <div className="text-slate-400 shrink-0 p-1">
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                  openPref === 'biometric' ? 'rotate-180 text-slate-200' : ''
                }`}
              />
            </div>
          </button>

          {openPref === 'biometric' && (
            <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-slate-800/70 bg-[#0a101d]/60 animate-accordionOpen">
              <Suspense fallback={<PrefPanelSkeleton />}>
                <BiometricSettingsCard user={user} variant="full" onLockAppNow={onLockAppNow} />
              </Suspense>
            </div>
          )}
        </div>
      )}

      {/* 3. Integridade & Nuvem */}
      <div>
        <button
          type="button"
          aria-expanded={openPref === 'cloud'}
          onClick={() => togglePref('cloud')}
          className="w-full min-h-[56px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 active:bg-slate-800/55 transition-colors cursor-pointer touch-manipulation"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-800/80 text-emerald-400 border border-slate-700/75 flex items-center justify-center shrink-0">
              <Cloud className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-bold text-white truncate">
                {t.profile.prefCloudTitle}
              </h3>
              <p className="text-[11px] text-slate-400 truncate mt-0.5">
                {t.profile.prefCloudSubtitle}
              </p>
            </div>
          </div>
          <div className="text-slate-400 shrink-0 p-1">
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                openPref === 'cloud' ? 'rotate-180 text-slate-200' : ''
              }`}
            />
          </div>
        </button>

        {openPref === 'cloud' && (
          <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-slate-800/70 bg-[#0a101d]/60 animate-accordionOpen">
            <Suspense fallback={<PrefPanelSkeleton />}>
              <FirebaseSyncCard user={user} />
            </Suspense>
          </div>
        )}
      </div>

      {/* 4. Lembretes e Alertas de Treino (Modo Avançado) */}
      {!isEssential && (
        <div>
          <button
            type="button"
            aria-expanded={openPref === 'notifications'}
            onClick={() => togglePref('notifications')}
            className="w-full min-h-[56px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 active:bg-slate-800/55 transition-colors cursor-pointer touch-manipulation"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-slate-800/80 text-amber-400 border border-slate-700/75 flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-bold text-white truncate">
                  {t.profile.prefNotificationsTitle}
                </h3>
                <p className="text-[11px] text-slate-400 truncate mt-0.5">
                  {t.profile.prefNotificationsSubtitle}
                </p>
              </div>
            </div>
            <div className="text-slate-400 shrink-0 p-1">
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                  openPref === 'notifications' ? 'rotate-180 text-slate-200' : ''
                }`}
              />
            </div>
          </button>

          {openPref === 'notifications' && (
            <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-slate-800/70 bg-[#0a101d]/60 animate-accordionOpen">
              <Suspense fallback={<PrefPanelSkeleton />}>
                <ProfilePushNotificationManager
                  userId={user.id}
                  userName={user.name}
                  sessions={sessions}
                />
              </Suspense>
            </div>
          )}
        </div>
      )}

      {footerRow}

      {isEssential && onSwitchToAdvanced && (
        <div className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 bg-[#0a101d]/50">
          <span className="text-xs text-slate-400">
            {tr(
              'Biometria, lembretes avançados e backup ficam ocultos no modo Essencial.',
              'Biometrics, advanced reminders and backup are hidden in Essential mode.',
              'Biometría, recordatorios avanzados y respaldo están ocultos en modo Esencial.'
            )}
          </span>
          <button
            type="button"
            onClick={onSwitchToAdvanced}
            className="min-h-[44px] sm:min-h-[34px] px-3 sm:px-2 -mr-2 rounded-xl text-xs font-bold text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10 cursor-pointer whitespace-nowrap shrink-0 transition-colors active:scale-95 touch-manipulation"
          >
            {tr('Ver tudo', 'Show all', 'Ver todo')}
          </button>
        </div>
      )}
    </div>
  );
};
