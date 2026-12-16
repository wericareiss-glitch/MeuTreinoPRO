/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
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
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeToggle } from './ThemeToggle';
import { ActionSheet, ActionSheetItem } from './common/ActionSheet';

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
  const { t } = useI18n();
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const desktopMenuRef = useRef<HTMLDivElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  // Fecha menus ao clicar fora ou pressionar Escape
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (desktopMenuRef.current && !desktopMenuRef.current.contains(target)) {
        setToolsMenuOpen(false);
      }
      if (profileMenuRef.current && !profileMenuRef.current.contains(target)) {
        setProfileMenuOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setToolsMenuOpen(false);
        setProfileMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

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
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <header className="sticky top-0 z-50 w-full max-w-full overflow-x-clip bg-[#0d1424]/92 backdrop-blur-xl border-b border-slate-800/80 pt-safe-top">
      <div className="max-w-6xl mx-auto w-full min-w-0 px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-6">
        {/* Zona 1: Marca (1 linha limpa) */}
        <button
          type="button"
          onClick={() => handleDesktopNavClick('inicio')}
          className="flex items-center gap-2.5 shrink-0 cursor-pointer group text-left whitespace-nowrap"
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
            aria-label="Navegação principal"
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
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleDesktopNavClick(item.id)}
                  className={`relative h-full inline-flex items-center gap-2 px-1 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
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
                    <motion.span
                      layoutId="desktopHeaderTabIndicator"
                      className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-emerald-400"
                      transition={{ type: 'spring', stiffness: 460, damping: 36 }}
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
              <span className="text-xs font-semibold text-amber-300/90 tracking-tight px-2 hidden xs:inline whitespace-nowrap">
                {t.nav.focusMode}
              </span>

              <button
                type="button"
                onClick={onToggleMute}
                className={`min-h-[38px] min-w-[38px] p-2 rounded-xl border transition-colors cursor-pointer active:scale-95 flex items-center justify-center ${
                  isMuted
                    ? 'bg-red-500/10 text-red-400 border-red-500/30 hover:bg-red-500/20'
                    : 'bg-slate-800/80 text-emerald-400 border-slate-700/80 hover:border-emerald-500/40'
                }`}
                title={isMuted ? t.nav.enableSounds : t.nav.muteSounds}
                aria-label={isMuted ? t.nav.enableSounds : t.nav.muteSounds}
              >
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <ThemeToggle variant="compact" />

              <button
                type="button"
                onClick={() => onSelectTab('treino')}
                className="min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-100 border border-slate-700/80 text-xs font-semibold transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
                title={t.nav.pauseWorkoutTitle}
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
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
                className="md:hidden min-h-[40px] min-w-[40px] p-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700/80 flex items-center justify-center transition-colors cursor-pointer active:scale-95 shrink-0"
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
                  className={`flex items-center gap-2 py-1.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer shrink-0 ${
                    profileMenuOpen
                      ? 'bg-slate-700 text-white border-slate-500 shadow-md'
                      : 'bg-slate-800/90 hover:bg-slate-800 text-slate-200 hover:text-white border-slate-750'
                  }`}
                  title={t.nav.profileMenu}
                  aria-label={t.nav.profileMenu}
                >
                  <div className="w-5 h-5 rounded-lg bg-slate-700 text-slate-200 border border-slate-600 flex items-center justify-center font-black text-[10px] shrink-0">
                    {user.name.charAt(0).toUpperCase()}
                  </div>
                  <span className="truncate max-w-[100px]">{user.name.split(' ')[0]}</span>
                  <ChevronRight className={`w-3 h-3 text-slate-400 transition-transform ${profileMenuOpen ? 'rotate-90' : ''}`} />
                </button>

                {profileMenuOpen && (
                  <div 
                    className="absolute top-full mt-2 right-0 w-80 menu-dropdown-surface border border-theme-menu rounded-2xl shadow-2xl p-3 z-50 animate-fadeIn space-y-3"
                    style={{ overscrollBehavior: 'contain' }}
                  >
                    {/* Header do Perfil */}
                    <div className="flex items-center justify-between pb-2 border-b border-theme-menu-subtle">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-theme-surface-secondary text-theme-heading border border-theme-subtle flex items-center justify-center font-black text-sm">
                          {user.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <h4 className="font-extrabold text-xs text-theme-heading truncate">{user.name}</h4>
                          <p className="text-[10px] text-theme-menu-muted font-mono truncate">@{user.username}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setProfileMenuOpen(false)}
                        className="p-1 rounded-lg menu-item-btn"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Dados do Perfil */}
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-bold text-theme-menu-muted uppercase tracking-wider block">
                        {t.nav.profileData}
                      </span>
                      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                        <div className="p-2 rounded-xl bg-theme-surface-secondary border border-theme-subtle">
                          <span className="text-[9px] text-theme-menu-muted block">{t.nav.biologicalSex}</span>
                          <span className="font-bold text-theme-heading">
                            {user.gender === 'male' ? `👨 ${t.nav.male}` : `👩 ${t.nav.female}`}
                          </span>
                        </div>
                        <div className="p-2 rounded-xl bg-theme-surface-secondary border border-theme-subtle">
                          <span className="text-[9px] text-theme-menu-muted block">{t.nav.level}</span>
                          <span className="font-bold text-theme-heading capitalize">
                            {user.level === 'beginner'
                              ? t.nav.levelBeginner
                              : user.level === 'intermediate'
                              ? t.nav.levelIntermediate
                              : t.nav.levelAdvanced}
                          </span>
                        </div>
                        <div className="p-2 rounded-xl bg-theme-surface-secondary border border-theme-subtle">
                          <span className="text-[9px] text-theme-menu-muted block">{t.nav.trainingFocus}</span>
                          <span className="font-bold text-theme-heading truncate block">
                            {user.focus === 'glutes'
                              ? `🍑 ${t.nav.focusGlutes}`
                              : user.focus === 'strength'
                              ? `🏋️ ${t.nav.focusStrength}`
                              : user.focus === 'v_taper'
                              ? `🔱 ${t.nav.focusVTaper}`
                              : `⚖️ ${t.nav.focusBalanced}`}
                          </span>
                        </div>
                        <div className="p-2 rounded-xl bg-theme-surface-secondary border border-theme-subtle">
                          <span className="text-[9px] text-theme-menu-muted block">{t.nav.frequency}</span>
                          <span className="font-bold text-theme-heading">
                            {user.frequency || 4}x / {t.nav.perWeek}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between p-2 rounded-xl bg-theme-surface-secondary border border-theme-subtle text-xs">
                        <span className="text-theme-menu-muted">{t.nav.weightAndHeight}</span>
                        <span className="font-mono font-bold text-theme-heading">
                          {user.weightKg} kg · {user.heightM > 3 ? Math.round(user.heightM) : Math.round(user.heightM * 100)} cm
                        </span>
                      </div>
                    </div>

                    {/* Ações do Menu de Perfil */}
                    <div className="pt-2 border-t border-theme-menu-subtle space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          onOpenProfile();
                        }}
                        className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold menu-item-btn text-left cursor-pointer group"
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
                        className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold menu-item-btn text-left cursor-pointer group"
                      >
                        <div className="flex items-center gap-2">
                          <Sparkles className="w-3.5 h-3.5 menu-item-icon" />
                          <span>{t.nav.setTargets} ({user.weeklyBudget}s)</span>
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
                className={`py-1.5 px-3 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 shadow-sm ${
                  toolsMenuOpen
                    ? 'bg-slate-700 text-white border-slate-500 shadow-md'
                    : 'bg-slate-800/90 text-slate-200 hover:text-white border-slate-700 hover:border-slate-600'
                }`}
                title={t.nav.toolsAndFeatures}
                aria-label={t.nav.toolsAndFeatures}
              >
                <Sliders className="w-3.5 h-3.5 text-slate-400" />
                <span>{t.nav.toolsMenu}</span>
              </button>

              {toolsMenuOpen && (
                <div 
                  className="absolute top-full mt-2 right-0 w-80 max-w-[calc(100vw-20px)] menu-dropdown-surface border border-theme-menu rounded-2xl shadow-2xl p-2.5 z-50 animate-fadeIn space-y-2 max-h-[82vh] overflow-y-auto"
                  style={{ overscrollBehavior: 'contain' }}
                >
                  <div className="px-2 py-1 border-b border-theme-menu-subtle flex items-center justify-between text-xs font-bold text-theme-menu-muted uppercase tracking-wider">
                    <span>{t.nav.toolsAndFeatures}</span>
                    <button
                      type="button"
                      onClick={() => setToolsMenuOpen(false)}
                      className="p-1 rounded-lg menu-item-btn"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Análise & Acompanhamento */}
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold text-theme-menu-muted uppercase tracking-wider px-2">
                      {t.nav.analysisAndTracking}
                    </span>

                    {onOpenAnalytics && (
                      <button
                        type="button"
                        onClick={() => {
                          setToolsMenuOpen(false);
                          onOpenAnalytics();
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold menu-item-btn text-left cursor-pointer group"
                      >
                        <TrendingUp className="w-4 h-4 menu-item-icon shrink-0" />
                        <div className="flex-1">
                          <span className="block font-bold">{t.nav.evolutionCharts}</span>
                          <span className="block text-[10px] text-theme-menu-muted">{t.nav.evolutionChartsDesc}</span>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                      </button>
                    )}

                    {onOpenMeasurements && (
                      <button
                        type="button"
                        onClick={() => {
                          setToolsMenuOpen(false);
                          onOpenMeasurements();
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold menu-item-btn text-left cursor-pointer group"
                      >
                        <Activity className="w-4 h-4 menu-item-icon shrink-0" />
                        <div className="flex-1">
                          <span className="block font-bold">{t.nav.bodyMeasurements}</span>
                          <span className="block text-[10px] text-theme-menu-muted">{t.nav.bodyMeasurementsDesc}</span>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                      </button>
                    )}
                  </div>

                  {/* Treino & Utilitários */}
                  <div className="pt-1.5 border-t border-theme-menu-subtle space-y-1">
                    <span className="text-[10px] font-bold text-theme-menu-muted uppercase tracking-wider px-2">
                      {t.nav.workoutAndLoads}
                    </span>

                    {onOpenHistory && (
                      <button
                        type="button"
                        onClick={() => {
                          setToolsMenuOpen(false);
                          onOpenHistory();
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold menu-item-btn text-left cursor-pointer group"
                      >
                        <Calendar className="w-4 h-4 menu-item-icon shrink-0" />
                        <div className="flex-1">
                          <span className="block font-bold">{t.nav.workoutHistory}</span>
                          <span className="block text-[10px] text-theme-menu-muted">{t.nav.workoutHistoryDesc}</span>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                      </button>
                    )}
                  </div>

                  {/* Preferências */}
                  <div className="pt-1.5 border-t border-theme-menu-subtle space-y-1">
                    <span className="text-[10px] font-bold text-theme-menu-muted uppercase tracking-wider px-2">
                      {t.nav.preferences}
                    </span>

                    <ThemeToggle variant="full" />

                    <button
                      type="button"
                      onClick={() => onToggleMute()}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold menu-item-btn text-left cursor-pointer group"
                    >
                      <div className="flex items-center gap-2.5">
                        {isMuted ? <VolumeX className="w-4 h-4 menu-item-icon" /> : <Volume2 className="w-4 h-4 menu-item-icon" />}
                        <span>{t.nav.soundEffects}</span>
                      </div>
                      <span className="text-[10px] font-mono font-bold text-theme-menu-muted">
                        {isMuted ? t.nav.offLabel : t.nav.onLabel}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        onShare();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold menu-item-btn text-left cursor-pointer group"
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
            title={`${t.nav.setTargets} (${user.weeklyBudget}s)`}
            description={t.nav.profileData}
          />
        )}

        <ActionSheetItem
          onClick={() => onToggleMute()}
          icon={isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          title={t.nav.soundEffects}
          description={isMuted ? t.nav.offLabel : t.nav.onLabel}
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
