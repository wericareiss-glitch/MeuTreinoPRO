/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Home, Dumbbell, User, Zap, LogOut } from 'lucide-react';
import { TabType } from '../types/navigation';
import { useI18n } from '../utils/i18n';
import { soundManager } from '../utils/audio';
import { ActionSheet } from './common/ActionSheet';

interface NavigationTabsProps {
  activeTab: TabType;
  onSelectTab: (tab: TabType) => void;
  onLogout?: () => void;
  activeSetsCount?: number;
  completedSetsCount?: number;
  sessionsCount?: number;
  hasActiveWorkout?: boolean;
}

export const NavigationTabs: React.FC<NavigationTabsProps> = ({
  activeTab,
  onSelectTab,
  onLogout,
  activeSetsCount = 0,
  completedSetsCount = 0,
  hasActiveWorkout = false,
}) => {
  const { t } = useI18n();
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isLongPressTriggeredRef = useRef(false);

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cancelLongPress();
    };
  }, []);

  useEffect(() => {
    if (activeTab === 'treino_ativo') {
      cancelLongPress();
    }
  }, [activeTab]);

  const startLongPress = (tabId: TabType) => {
    if (tabId !== 'perfil') return;
    cancelLongPress();
    isLongPressTriggeredRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      isLongPressTriggeredRef.current = true;
      soundManager.vibrate([40, 30, 40]);
      setShowLogoutConfirm(true);
    }, 600);
  };

  const handleTabClick = (tabId: TabType) => {
    if (tabId === 'perfil' && isLongPressTriggeredRef.current) {
      isLongPressTriggeredRef.current = false;
      return;
    }
    soundManager.vibrate(10);
    onSelectTab(tabId);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Mobile Tabs (Clean, large thumb targets)
  const mobileTabs = hasActiveWorkout
    ? [
        { id: 'inicio' as TabType, label: t.tabHome, icon: Home, badge: null },
        { id: 'treino' as TabType, label: t.tabWorkout, icon: Dumbbell, badge: null },
        {
          id: 'treino_ativo' as TabType,
          label: t.tabActiveWorkout,
          icon: Zap,
          badge: activeSetsCount > 0 ? `${completedSetsCount}/${activeSetsCount}` : null,
          isHighlight: true,
        },
        { id: 'perfil' as TabType, label: t.tabProfile, icon: User, badge: null },
      ]
    : [
        { id: 'inicio' as TabType, label: t.tabHome, icon: Home, badge: null },
        { id: 'treino' as TabType, label: t.tabWorkout, icon: Dumbbell, badge: null },
        { id: 'perfil' as TabType, label: t.tabProfile, icon: User, badge: null },
      ];

  const workoutProgressPct =
    activeSetsCount > 0 ? Math.min(100, Math.round((completedSetsCount / activeSetsCount) * 100)) : 0;

  // Na aba treino ativo, todos os menus e abas de navegação ficam ocultos para foco total
  if (activeTab === 'treino_ativo') {
    return null;
  }

  return (
    <>
      {/* Mobile Sticky Bottom Navigation Dock (Thumb-Optimized, Compact) */}
      <nav
        aria-label={t.nav.mobileNavAria}
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 max-w-full overflow-x-clip bg-[#090f1d]/94 backdrop-blur-xl border-t border-slate-800/80 pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1 px-2 shadow-[0_-8px_24px_rgba(0,0,0,0.35)] touch-manipulation"
      >
        <div className={`grid ${hasActiveWorkout ? 'grid-cols-4' : 'grid-cols-3'} gap-1 max-w-md mx-auto`}>
          {mobileTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const isHighlight = 'isHighlight' in tab && tab.isHighlight;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabClick(tab.id)}
                onPointerDown={() => startLongPress(tab.id)}
                onPointerUp={cancelLongPress}
                onPointerLeave={cancelLongPress}
                onPointerCancel={cancelLongPress}
                className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-2xl transition-colors relative overflow-hidden cursor-pointer touch-manipulation min-h-[48px] ${
                  isActive
                    ? 'text-emerald-300'
                    : isHighlight
                    ? 'text-amber-300'
                    : 'text-slate-400 hover:text-slate-200 active:scale-95'
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="mobileActiveTabBg"
                    className="absolute inset-x-1.5 inset-y-0.5 bg-emerald-500/12 rounded-xl"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                  />
                )}
                {isActive && (
                  <motion.div
                    layoutId="mobileActiveTabPill"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-[2.5px] rounded-full bg-emerald-400 z-10"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                  />
                )}

                <div className="relative z-10 flex items-center justify-center">
                  <Icon
                    className={`w-[21px] h-[21px] ${
                      isActive
                        ? 'stroke-[2.4] text-emerald-400'
                        : isHighlight
                        ? 'text-amber-400 fill-amber-400/20'
                        : 'text-slate-400'
                    }`}
                  />
                  {tab.badge !== null && tab.badge !== undefined && (
                    <span className="ml-1 text-[9px] font-mono font-bold tabular-nums text-amber-300">
                      {tab.badge}
                    </span>
                  )}
                </div>

                <span
                  className={`text-[10.5px] font-semibold mt-0.5 tracking-tight truncate max-w-full relative z-10 ${
                    isActive
                      ? 'text-emerald-300 font-bold'
                      : isHighlight
                      ? 'text-amber-300 font-bold'
                      : 'text-slate-400'
                  }`}
                >
                  {tab.label}
                </span>

                {/* Mini Progress Bar on Treino Ativo Tab */}
                {tab.id === 'treino_ativo' && activeSetsCount > 0 && (
                  <span className="absolute bottom-0.5 left-3 right-3 h-[2px] bg-slate-800 rounded-full overflow-hidden z-10">
                    <span
                      className="block h-full bg-emerald-400 transition-all duration-300"
                      style={{ width: `${workoutProgressPct}%` }}
                    />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Opção de Desconectar ao Segurar a Aba Perfil por 0.6s */}
      <ActionSheet
        isOpen={showLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
        title={t.nav.logoutSheetTitle}
        subtitle={t.nav.logoutSheetSubtitle}
        icon={<LogOut className="w-5 h-5 text-rose-400" />}
      >
        <div className="p-4 sm:p-5 space-y-4">
          <p className="text-xs text-slate-300 leading-relaxed">
            {t.nav.logoutSheetConfirmText}
          </p>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setShowLogoutConfirm(false)}
              className="flex-1 py-2.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowLogoutConfirm(false);
                onLogout?.();
              }}
              className="flex-1 py-2.5 rounded-xl text-xs font-black bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer shadow-lg shadow-rose-600/30 flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-4 h-4" />
              <span>{t.nav.logoutConfirmBtn}</span>
            </button>
          </div>
        </div>
      </ActionSheet>
    </>
  );
};
