/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { 
  Share2, 
  Volume2, 
  VolumeX, 
  Dumbbell, 
  User, 
  Home, 
  Zap, 
  TrendingUp, 
  Activity, 
  X, 
  Sliders,
  ChevronRight,
  Sparkles,
  Calendar,
  ArrowLeft
} from 'lucide-react';
import { UserProfile } from '../types/workout';
import { TabType } from '../types/navigation';
import { useI18n } from '../utils/i18n';
import { formatWeight, useWeightUnit } from '../utils/weightUnit';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeToggle } from './ThemeToggle';
import { ActionSheet, ActionSheetItem } from './common/ActionSheet';
import {
  prefetchHomeView,
  prefetchActiveWorkoutView,
  prefetchProfileView,
  prefetchWorkoutListView,
} from '../utils/prefetchViews';

interface HeaderProps {
  user: UserProfile | null;
  activeTab: TabType;
  onSelectTab: (tab: TabType) => void;
  onOpenProfile: () => void;
  onOpenVolumeBudget: () => void;
  onOpenHistory: () => void;
  onOpenAnalytics?: () => void;
  onOpenMeasurements?: () => void;
  onShare: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  activeSetsCount: number;
  completedSetsCount: number;
  hasActiveWorkout?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  user,
  activeTab,
  onSelectTab,
  onOpenProfile,
  onOpenVolumeBudget,
  onOpenHistory,
  onOpenAnalytics,
  onOpenMeasurements,
  onShare,
  isMuted,
  onToggleMute,
  activeSetsCount,
  completedSetsCount,
  hasActiveWorkout = false,
}) => {
  const { t, tr } = useI18n();
  const [weightUnit] = useWeightUnit();
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  const desktopMenuRef = useRef<HTMLDivElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onScroll = () => {
      const next = (window.scrollY || 0) > 8;
      setIsScrolled((prev) => (prev === next ? prev : next));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Registra listeners globais apenas enquanto algum dropdown desktop/tablet estiver aberto
  useEffect(() => {
    if (!toolsMenuOpen && !profileMenuOpen) return;

    const handlePointerDownOutside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (toolsMenuOpen && desktopMenuRef.current && !desktopMenuRef.current.contains(target)) {
        setToolsMenuOpen(false);
      }
      if (profileMenuOpen && profileMenuRef.current && !profileMenuRef.current.contains(target)) {
        setProfileMenuOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setToolsMenuOpen(false);
        setProfileMenuOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDownOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDownOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [toolsMenuOpen, profileMenuOpen]);

  // Fecha menus automaticamente ao entrar no treino ativo (Modo Foco)
  useEffect(() => {
    if (activeTab === 'treino_ativo') {
      setToolsMenuOpen(false);
      setMobileToolsOpen(false);
      setProfileMenuOpen(false);
    }
  }, [activeTab]);

  const handleDesktopNavClick = (tab: TabType) => {
    onSelectTab(tab);
  };

  return (
    <header
      className={`sticky top-0 z-50 w-full max-w-full overflow-x-clip bg-[#0d1424]/[0.97] sm:bg-[#0d1424]/92 sm:backdrop-blur-xl border-b transition-[border-color,box-shadow] duration-200 pt-safe-top ${
        isScrolled
          ? 'border-slate-800/90 shadow-[0_6px_20px_-6px_rgba(0,0,0,0.45)]'
          : 'border-slate-800/35 sm:border-slate-800/80 shadow-none'
      } ${
        activeTab === 'treino_ativo' ? 'hidden sm:block' : ''
      }`}
    >
      <div className="max-w-6xl mx-auto w-full min-w-0 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-6">
        {/* Zona 1: Marca (1 linha limpa) */}
        <button
          type="button"
          onClick={() => handleDesktopNavClick('inicio')}
          className="min-h-[44px] flex items-center gap-2.5 shrink-0 cursor-pointer group text-left whitespace-nowrap touch-manipulation"
          title={t.nav.goHomeTitle}
        >
          <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-emerald-500/12 border border-emerald-500/30 group-hover:border-emerald-400/60 flex items-center justify-center text-emerald-400 transition-colors">
            <Dumbbell className="w-4 h-4 sm:w-[18px] sm:h-[18px] stroke-[2.25]" />
          </span>
          <span className="font-extrabold text-[15px] sm:text-base text-white tracking-tight whitespace-nowrap">
            {t.appTitle}
          </span>
        </button>

        {/* Zona 2: Navegação Principal Unificada no Desktop / Tablet (Tipografia limpa + linha ativa) */}
        {activeTab !== 'treino_ativo' && (
          <nav
            aria-label={tr('Navegação principal', 'Main navigation', 'Navegación principal')}
            className="hidden md:flex items-center gap-6 lg:gap-8 h-full"
          >
            {(
              [
                { id: 'inicio' as TabType, label: t.tabHome, icon: Home },
                { id: 'treino' as TabType, label: t.tabWorkout, icon: Dumbbell },
                ...(hasActiveWorkout
                  ? [
                      {
                        id: 'treino_ativo' as TabType,
                        label: t.tabActiveWorkout,
                        icon: Zap,
                        highlight: true,
                        progress: activeSetsCount > 0 ? `${completedSetsCount}/${activeSetsCount}` : undefined,
                      },
                    ]
                  : []),
                { id: 'perfil' as TabType, label: t.tabProfile, icon: User },
              ] as {
                id: TabType;
                label: string;
                icon: React.ComponentType<{ className?: string }>;
                highlight?: boolean;
                progress?: string;
              }[]
            ).map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const handlePrefetch = () => {
                if (item.id === 'inicio') prefetchHomeView();
                else if (item.id === 'treino') prefetchWorkoutListView();
                else if (item.id === 'treino_ativo') prefetchActiveWorkoutView();
                else if (item.id === 'perfil') prefetchProfileView();
              };
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onMouseEnter={handlePrefetch}
                  onFocus={handlePrefetch}
                  onClick={() => handleDesktopNavClick(item.id)}
                  className={`relative h-full inline-flex items-center gap-2 px-1 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 touch-manipulation ${
                    isActive
                      ? 'text-white'
                      : item.highlight
                      ? 'text-amber-400 hover:text-amber-300'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive
                        ? 'text-emerald-400'
                        : item.highlight
                        ? 'text-amber-400'
                        : 'text-slate-500'
                    }`}
                  />
                  <span>{item.label}</span>
                  {item.progress && (
                    <span className="font-mono text-xs tabular-nums text-amber-300/90">
                      {item.progress}
                    </span>
                  )}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-emerald-400 animate-fadeIn"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {/* Zona 3: Ações Contextuais */}
        <div className="flex items-center gap-2 shrink-0">
          {activeTab === 'treino_ativo' ? (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-amber-300/90 tracking-tight px-2 hidden sm:inline whitespace-nowrap">
                {t.nav.focusMode}
              </span>

              <button
                type="button"
                onClick={onToggleMute}
                className={`min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] p-2 rounded-xl border transition-colors cursor-pointer active:scale-95 flex items-center justify-center touch-manipulation ${
                  isMuted
                    ? 'bg-red-500/10 text-red-400 border-red-500/30 hover:bg-red-500/20'
                    : 'bg-slate-800/80 text-emerald-400 border-slate-700/80 hover:border-emerald-500/40'
                }`}
                title={isMuted ? t.nav.enableSounds : t.nav.muteSounds}
                aria-label={isMuted ? t.nav.enableSounds : t.nav.muteSounds}
              >
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <div className="hidden sm:block">
                <ThemeToggle variant="compact" />
              </div>

              <button
                type="button"
                onClick={() => onSelectTab('treino')}
                className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-100 border border-slate-700/80 text-xs font-semibold transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0 touch-manipulation"
                title={t.nav.pauseWorkoutTitle}
                aria-label={t.nav.pauseWorkout}
              >
                <ArrowLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span className="hidden sm:inline">{t.nav.pauseWorkout}</span>
              </button>
            </div>
          ) : (
            <>
              <ThemeToggle variant="compact" />

              {/* Botão de Ferramentas Mobile (paridade total com o menu Desktop via ActionSheet ergonômico) */}
              <button
                type="button"
                onClick={() => setMobileToolsOpen(true)}
                className="md:hidden min-h-[44px] min-w-[44px] p-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700/80 flex items-center justify-center transition-colors cursor-pointer active:scale-95 shrink-0 touch-manipulation"
                title={t.nav.toolsAndFeatures}
                aria-label={t.nav.toolsAndFeatures}
              >
                <Sliders className="w-4 h-4 text-emerald-400" />
              </button>

              {/* Controles Desktop */}
              <div className="hidden md:flex items-center gap-2">

            {/* Menu Dropdown do Perfil */}
            {user && (
              <div className="relative" ref={profileMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen((prev) => !prev);
                    setToolsMenuOpen(false);
                  }}
                  className={`min-h-[40px] flex items-center gap-2 py-1.5 px-3 rounded-xl text-xs font-bold border transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-95 shrink-0 touch-manipulation ${
                    profileMenuOpen
                      ? 'bg-slate-700 text-white border-slate-500 shadow-md'
                      : 'bg-slate-800/90 hover:bg-slate-800 text-slate-200 hover:text-white border-slate-750'
                  }`}
                  title={t.nav.profileMenu}
                  aria-label={t.nav.profileMenu}
                  aria-haspopup="menu"
                  aria-expanded={profileMenuOpen}
                >
                  <div className="w-5 h-5 rounded-lg bg-slate-700 text-slate-200 border border-slate-600 flex items-center justify-center font-bold text-[11px] shrink-0">
                    {user.name.charAt(0).toUpperCase()}
                  </div>
                  <span className="truncate max-w-[100px]">{user.name.split(' ')[0]}</span>
                  <ChevronRight className={`w-3 h-3 text-slate-400 transition-transform ${profileMenuOpen ? 'rotate-90' : ''}`} />
                </button>

                {profileMenuOpen && (
                  <div
                    className="absolute top-full mt-2 right-0 w-72 menu-dropdown-surface border border-theme-menu rounded-2xl shadow-2xl p-3 z-50 animate-fadeIn space-y-2.5"
                    style={{ overscrollBehavior: 'contain' }}
                  >
                    {/* Header & Resumo limpo do Perfil */}
                    <div className="pb-2.5 border-b border-theme-menu-subtle space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-theme-surface-secondary text-theme-heading border border-theme-subtle flex items-center justify-center font-bold text-sm shrink-0">
                            {user.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <h4 className="font-bold text-xs text-theme-heading truncate">{user.name}</h4>
                            <p className="text-[11px] text-theme-menu-muted font-mono truncate">@{user.username}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setProfileMenuOpen(false)}
                          aria-label={t.common.close}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center p-1.5 rounded-lg menu-item-btn shrink-0 cursor-pointer active:scale-95 touch-manipulation"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="text-[11px] text-theme-menu-muted space-y-0.5 pl-0.5">
                        <p className="truncate">
                          {user.level === 'beginner'
                            ? t.nav.levelBeginner
                            : user.level === 'intermediate'
                            ? t.nav.levelIntermediate
                            : t.nav.levelAdvanced}{' '}
                          ·{' '}
                          {user.focus === 'glutes'
                            ? t.nav.focusGlutes
                            : user.focus === 'strength'
                            ? t.nav.focusStrength
                            : user.focus === 'v_taper'
                            ? t.nav.focusVTaper
                            : t.nav.focusBalanced}{' '}
                          · {user.frequency || 4}x/{t.nav.perWeek}
                        </p>
                        <p className="font-mono tabular-nums text-theme-heading font-semibold">
                          {formatWeight(user.weightKg, weightUnit, { space: true })} · {user.heightM > 3 ? Math.round(user.heightM) : Math.round(user.heightM * 100)} cm
                        </p>
                      </div>
                    </div>

                    {/* Ações do Menu de Perfil */}
                    <div className="space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          onOpenProfile();
                        }}
                        className="w-full min-h-[44px] flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold menu-item-btn text-left cursor-pointer group active:scale-[0.98] touch-manipulation"
                      >
                        <div className="flex items-center gap-2">
                          <User className="w-3.5 h-3.5 menu-item-icon" />
                          <span>{t.nav.viewFullProfile}</span>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          onOpenVolumeBudget();
                        }}
                        className="w-full min-h-[44px] flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold menu-item-btn text-left cursor-pointer group active:scale-[0.98] touch-manipulation"
                      >
                        <div className="flex items-center gap-2">
                          <Sparkles className="w-3.5 h-3.5 menu-item-icon" />
                          <span>{t.nav.setTargets} ({user.weeklyBudget} {t.common.setsShort})</span>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Menu Desktop de Ferramentas */}
            <div className="relative" ref={desktopMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setToolsMenuOpen((prev) => !prev);
                  setProfileMenuOpen(false);
                }}
                className={`min-h-[40px] py-1.5 px-3 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-95 shadow-sm touch-manipulation ${
                  toolsMenuOpen
                    ? 'bg-slate-700 text-white border-slate-500 shadow-md'
                    : 'bg-slate-800/90 text-slate-200 hover:text-white border-slate-700 hover:border-slate-600'
                }`}
                title={t.nav.toolsAndFeatures}
                aria-label={t.nav.toolsAndFeatures}
                aria-haspopup="menu"
                aria-expanded={toolsMenuOpen}
              >
                <Sliders className="w-3.5 h-3.5 text-slate-400" />
                <span>{t.nav.toolsMenu}</span>
              </button>

              {toolsMenuOpen && (
                <div
                  className="absolute top-full mt-2 right-0 w-80 max-w-[calc(100vw-20px)] menu-dropdown-surface border border-theme-menu rounded-2xl shadow-2xl p-2.5 z-50 animate-fadeIn space-y-2 max-h-[82dvh] overflow-y-auto overscroll-contain"
                >
                  <div className="px-2 py-1 border-b border-theme-menu-subtle flex items-center justify-between text-xs font-semibold text-theme-menu-muted">
                    <span>{t.nav.toolsAndFeatures}</span>
                    <button
                      type="button"
                      onClick={() => setToolsMenuOpen(false)}
                      aria-label={t.common.close}
                      className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-lg menu-item-btn cursor-pointer active:scale-95 touch-manipulation"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Análise & Acompanhamento */}
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-theme-menu-muted px-2 block">
                      {t.nav.analysisAndTracking}
                    </span>

                    {onOpenAnalytics && (
                      <button
                        type="button"
                        onClick={() => {
                          setToolsMenuOpen(false);
                          onOpenAnalytics();
                        }}
                        className="w-full min-h-[44px] flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold menu-item-btn text-left cursor-pointer group active:scale-[0.98] touch-manipulation"
                      >
                        <TrendingUp className="w-4 h-4 menu-item-icon shrink-0" />
                        <div className="flex-1 min-w-0">
                          <span className="block font-bold">{t.nav.evolutionCharts}</span>
                          <span className="block text-[11px] text-theme-menu-muted truncate">{t.nav.evolutionChartsDesc}</span>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 opacity-60 shrink-0" />
                      </button>
                    )}

                    {onOpenMeasurements && (
                      <button
                        type="button"
                        onClick={() => {
                          setToolsMenuOpen(false);
                          onOpenMeasurements();
                        }}
                        className="w-full min-h-[44px] flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold menu-item-btn text-left cursor-pointer group active:scale-[0.98] touch-manipulation"
                      >
                        <Activity className="w-4 h-4 menu-item-icon shrink-0" />
                        <div className="flex-1 min-w-0">
                          <span className="block font-bold">{t.nav.bodyMeasurements}</span>
                          <span className="block text-[11px] text-theme-menu-muted truncate">{t.nav.bodyMeasurementsDesc}</span>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 opacity-60 shrink-0" />
                      </button>
                    )}
                  </div>

                  {/* Treino & Utilitários */}
                  <div className="pt-1.5 border-t border-theme-menu-subtle space-y-1">
                    <span className="text-[11px] font-semibold text-theme-menu-muted px-2 block">
                      {t.nav.workoutAndLoads}
                    </span>

                    {onOpenHistory && (
                      <button
                        type="button"
                        onClick={() => {
                          setToolsMenuOpen(false);
                          onOpenHistory();
                        }}
                        className="w-full min-h-[44px] flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold menu-item-btn text-left cursor-pointer group active:scale-[0.98] touch-manipulation"
                      >
                        <Calendar className="w-4 h-4 menu-item-icon shrink-0" />
                        <div className="flex-1 min-w-0">
                          <span className="block font-bold">{t.nav.workoutHistory}</span>
                          <span className="block text-[11px] text-theme-menu-muted truncate">{t.nav.workoutHistoryDesc}</span>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 opacity-60 shrink-0" />
                      </button>
                    )}
                  </div>

                  {/* Preferências */}
                  <div className="pt-1.5 border-t border-theme-menu-subtle space-y-1">
                    <span className="text-[11px] font-semibold text-theme-menu-muted px-2 block">
                      {t.nav.preferences}
                    </span>

                    <ThemeToggle variant="full" />

                    <button
                      type="button"
                      onClick={() => onToggleMute()}
                      className="w-full min-h-[44px] flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold menu-item-btn text-left cursor-pointer group active:scale-[0.98] touch-manipulation"
                    >
                      <div className="flex items-center gap-2.5">
                        {isMuted ? <VolumeX className="w-4 h-4 menu-item-icon" /> : <Volume2 className="w-4 h-4 menu-item-icon" />}
                        <span>{t.nav.soundEffects}</span>
                      </div>
                      <span className="text-[11px] font-mono font-bold text-theme-menu-muted">
                        {isMuted ? t.nav.offLabel : t.nav.onLabel}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        onShare();
                      }}
                      className="w-full min-h-[44px] flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold menu-item-btn text-left cursor-pointer group active:scale-[0.98] touch-manipulation"
                    >
                      <Share2 className="w-4 h-4 menu-item-icon shrink-0" />
                      <span>{t.nav.shareApp}</span>
                    </button>
                  </div>

                  <div className="pt-2 border-t border-theme-menu-subtle">
                    <PWAInstallButton variant="full" className="w-full py-2 text-xs" />
                  </div>
                </div>
              )}
            </div>
          </div>

            </>
          )}
        </div>
      </div>

      {/* ActionSheet Mobile de Ferramentas e Atalhos */}
      <ActionSheet
        isOpen={mobileToolsOpen}
        onClose={() => setMobileToolsOpen(false)}
        title={t.nav.toolsAndFeatures}
        subtitle={user ? `${user.name} · @${user.username}` : t.appTitle}
        icon={<Sliders className="w-5 h-5 text-emerald-400" />}
        closeLabel={t.common.close}
      >
        {onOpenAnalytics && (
          <ActionSheetItem
            onClick={() => {
              setMobileToolsOpen(false);
              onOpenAnalytics();
            }}
            icon={<TrendingUp className="w-4 h-4" />}
            title={t.nav.evolutionCharts}
            description={t.nav.evolutionChartsDesc}
            variant="accent"
          />
        )}

        {onOpenMeasurements && (
          <ActionSheetItem
            onClick={() => {
              setMobileToolsOpen(false);
              onOpenMeasurements();
            }}
            icon={<Activity className="w-4 h-4" />}
            title={t.nav.bodyMeasurements}
            description={t.nav.bodyMeasurementsDesc}
          />
        )}

        {onOpenHistory && (
          <ActionSheetItem
            onClick={() => {
              setMobileToolsOpen(false);
              onOpenHistory();
            }}
            icon={<Calendar className="w-4 h-4" />}
            title={t.nav.workoutHistory}
            description={t.nav.workoutHistoryDesc}
          />
        )}

        {user && (
          <ActionSheetItem
            onClick={() => {
              setMobileToolsOpen(false);
              onOpenVolumeBudget();
            }}
            icon={<Sparkles className="w-4 h-4" />}
            title={`${t.nav.setTargets} (${user.weeklyBudget} ${t.common.setsShort})`}
            description={t.nav.profileData}
          />
        )}

        <ActionSheetItem
          onClick={() => onToggleMute()}
          icon={isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          title={t.nav.soundEffects}
          badge={isMuted ? t.nav.offLabel : t.nav.onLabel}
        />

        <ActionSheetItem
          onClick={() => {
            setMobileToolsOpen(false);
            onShare();
          }}
          icon={<Share2 className="w-4 h-4" />}
          title={t.nav.shareApp}
        />

        <div className="pt-2 border-t border-theme-menu-subtle">
          <PWAInstallButton variant="full" className="w-full py-2.5 text-xs" />
        </div>
      </ActionSheet>
    </header>
  );
};
