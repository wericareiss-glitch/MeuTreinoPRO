/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { Home, Dumbbell, User, Zap, LogOut } from 'lucide-react';
import { TabType } from '../types/navigation';
import { useI18n } from '../utils/i18n';
import { soundManager } from '../utils/audio';
import { ActionSheet } from './common/ActionSheet';
import { useVirtualKeyboardOpen } from '../hooks/useVirtualKeyboard';
import { dismissActiveKeyboard } from '../utils/mobileInput';
import {
  prefetchActiveWorkoutView,
  prefetchProfileView,
  prefetchWorkoutListView,
} from '../utils/prefetchViews';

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
  const { t, tr } = useI18n();
  const isKeyboardOpen = useVirtualKeyboardOpen();
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const isLongPressTriggeredRef = useRef(false);

  const cancelLongPress = () => {
    longPressStartRef.current = null;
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

  const startLongPress = (tabId: TabType, e: React.PointerEvent<HTMLButtonElement>) => {
    if (tabId !== 'perfil') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    cancelLongPress();
    longPressStartRef.current = { x: e.clientX, y: e.clientY };
    isLongPressTriggeredRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      longPressStartRef.current = null;
      isLongPressTriggeredRef.current = true;
      soundManager.vibrate([40, 30, 40]);
      setShowLogoutConfirm(true);
    }, 600);
  };

  const handleLongPressMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const start = longPressStartRef.current;
    if (!start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) {
      cancelLongPress();
    }
  };

  const handleTabClick = (tabId: TabType) => {
    if (tabId === 'perfil' && isLongPressTriggeredRef.current) {
      isLongPressTriggeredRef.current = false;
      return;
    }
    dismissActiveKeyboard();
    soundManager.vibrate(10);
    onSelectTab(tabId);
  };

  // Mobile Tabs (Clean, large thumb targets)
  const mobileTabs = hasActiveWorkout
    ? [
        { id: 'inicio' as TabType, label: t.tabHome, icon: Home, badge: null },
        { id: 'treino' as TabType, label: t.tabWorkout, icon: Dumbbell, badge: null },
        {
          id: 'treino_ativo' as TabType,
          label: tr('Ativo', 'Active', 'Activo'),
          ariaLabel: t.tabActiveWorkout,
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

  // Na aba treino ativo, todos os menus e abas de navegação ficam ocultos para foco total
  if (activeTab === 'treino_ativo') {
    return null;
  }

  return (
    <>
      {/* Mobile Sticky Bottom Navigation Dock (Thumb-Optimized, Compact) */}
      <nav
        aria-label={t.nav.mobileNavAria}
        aria-hidden={isKeyboardOpen || undefined}
        className={`md:hidden fixed bottom-0 left-0 right-0 z-40 max-w-full overflow-x-clip bg-[#090f1d]/[0.97] border-t border-slate-800/80 pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1 pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] shadow-[0_-8px_24px_rgba(0,0,0,0.35)] touch-manipulation transition-transform duration-150 ${
          isKeyboardOpen ? 'translate-y-full pointer-events-none' : 'translate-y-0'
        }`}
      >
        <div className={`grid ${hasActiveWorkout ? 'grid-cols-4' : 'grid-cols-3'} gap-1 max-w-md mx-auto`}>
          {mobileTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const isHighlight = 'isHighlight' in tab && tab.isHighlight;
            const handlePrefetch = () => {
              if (tab.id === 'treino') prefetchWorkoutListView();
              else if (tab.id === 'treino_ativo') prefetchActiveWorkoutView();
              else if (tab.id === 'perfil') prefetchProfileView();
            };

            return (
              <button
                key={tab.id}
                onMouseEnter={handlePrefetch}
                onTouchStart={handlePrefetch}
                type="button"
                tabIndex={isKeyboardOpen ? -1 : undefined}
                aria-current={isActive ? 'page' : undefined}
                aria-label={'ariaLabel' in tab && tab.ariaLabel ? tab.ariaLabel : tab.label}
                onClick={() => handleTabClick(tab.id)}
                onPointerDown={(e) => startLongPress(tab.id, e)}
                onPointerMove={handleLongPressMove}
                onPointerUp={cancelLongPress}
                onPointerLeave={cancelLongPress}
                onPointerCancel={cancelLongPress}
                onContextMenu={(e) => {
                  if (tab.id === 'perfil') e.preventDefault();
                }}
                className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-2xl transition-colors relative overflow-hidden cursor-pointer touch-manipulation select-none min-h-[48px] ${
                  isActive
                    ? 'text-emerald-300'
                    : isHighlight
                    ? 'text-amber-300'
                    : 'text-slate-400 hover:text-slate-200 active:scale-95'
                }`}
              >
                {isActive && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-1.5 inset-y-0.5 bg-emerald-500/12 rounded-xl animate-fadeIn"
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
                    <span className="ml-1 text-[11px] font-mono font-bold tabular-nums text-amber-300">
                      {tab.badge}
                    </span>
                  )}
                </div>

                <span
                  className={`text-[11px] font-semibold mt-0.5 tracking-tight truncate max-w-full relative z-10 ${
                    isActive
                      ? 'text-emerald-300 font-bold'
                      : isHighlight
                      ? 'text-amber-300 font-bold'
                      : 'text-slate-400'
                  }`}
                >
                  {tab.label}
                </span>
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
              className="flex-1 min-h-[44px] py-2.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer active:scale-95 touch-manipulation"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowLogoutConfirm(false);
                onLogout?.();
              }}
              className="flex-1 min-h-[44px] py-2.5 rounded-xl text-xs font-black bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer shadow-lg shadow-rose-600/30 flex items-center justify-center gap-1.5 active:scale-95 touch-manipulation"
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
