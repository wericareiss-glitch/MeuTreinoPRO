/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  LogOut,
  MoreVertical,
  Sparkles,
  User,
  Heart,
} from 'lucide-react';
import { UserProfile } from '../../types/workout';
import { auth } from '../../services/firebaseAuth';
import { soundManager } from '../../utils/audio';
import { ThemeToggle } from '../ThemeToggle';
import { ActionSheet, ActionSheetItem } from '../common/ActionSheet';
import { useI18n } from '../../utils/i18n';

export interface ProfileHeaderCardProps {
  user: UserProfile;
  onLogout: () => void;
  onOpenDonation?: () => void;
  isLinkingGoogle: boolean;
  linkGoogleError: string | null;
  onConnectGoogle: () => void;
}

export const ProfileHeaderCard: React.FC<ProfileHeaderCardProps> = ({
  user,
  onLogout,
  onOpenDonation,
  isLinkingGoogle,
  linkGoogleError,
  onConnectGoogle,
}) => {
  const { tr } = useI18n();
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isGoogleLinked = Boolean(
    !user.isVisitor &&
      !user.id.startsWith('user_') &&
      !user.id.startsWith('alex_') &&
      (user.email || auth.currentUser?.uid === user.id)
  );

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

  const startLongPress = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, [role="button"]')) {
      return;
    }
    cancelLongPress();
    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      soundManager.vibrate([40, 30, 40]);
      setShowProfileMenu(true);
    }, 600);
  };

  return (
    <div
      onPointerDown={startLongPress}
      onPointerUp={cancelLongPress}
      onPointerLeave={cancelLongPress}
      onPointerCancel={cancelLongPress}
      className="relative pb-5 border-b border-slate-800/75 touch-manipulation"
    >
      {/* Botão de 3 Pontos no Topo à Direita */}
      <div className="absolute top-0 right-0 z-30">
        <button
          type="button"
          onClick={() => setShowProfileMenu(true)}
          className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-0 sm:min-h-0 rounded-xl bg-transparent hover:bg-slate-800/60 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer active:scale-95 touch-manipulation"
          title={tr('Opções do perfil', 'Profile options', 'Opciones de perfil')}
          aria-label={tr('Opções do perfil', 'Profile options', 'Opciones de perfil')}
        >
          <MoreVertical className="w-5 h-5" />
        </button>

        {/* Página / Bottom Sheet com as Opções para Fácil Acesso com Uma Mão no Mobile */}
        <ActionSheet
          isOpen={showProfileMenu}
          onClose={() => setShowProfileMenu(false)}
          title={tr('Opções do Perfil', 'Profile Options', 'Opciones de Perfil')}
          subtitle={`@${user.username} · ${user.name}`}
          icon={<User className="w-5 h-5 text-emerald-400" />}
        >
          {onOpenDonation && (
            <ActionSheetItem
              onClick={() => {
                setShowProfileMenu(false);
                onOpenDonation();
              }}
              icon={<Heart className="w-5 h-5 text-rose-400" />}
              title={tr('Apoiar o Projeto (PIX)', 'Support the Project (PIX)', 'Apoyar el Proyecto (PIX)')}
              description={tr(
                'Contribuição voluntária para manter o app no ar e sem anúncios',
                'Voluntary contribution to keep the app online and ad-free',
                'Contribución voluntaria para mantener la app activa y sin anuncios'
              )}
            />
          )}

          <ActionSheetItem
            onClick={() => {
              setShowProfileMenu(false);
              onLogout();
            }}
            icon={<LogOut className="w-5 h-5" />}
            title={tr('Desconectar', 'Sign Out', 'Cerrar Sesión')}
            description={tr(
              'Sair da sessão deste dispositivo com segurança',
              'Safely sign out of this device',
              'Salir de la sesión de este dispositivo con seguridad'
            )}
          />
        </ActionSheet>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pr-11">
        <div className="flex items-center gap-3.5">
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-emerald-500 text-slate-950 font-black text-xl sm:text-2xl flex items-center justify-center shadow-md shadow-emerald-500/20 shrink-0">
            {user.name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight truncate">
              {user.name}
            </h1>
            <p className="text-xs text-slate-400 font-mono mt-0.5 truncate">
              @{user.username}
            </p>
          </div>
        </div>

        {/* Action Zone: Theme Toggle (apenas desktop/tablet — no mobile o Header fixo já tem alternador 1-toque) */}
        <div className="hidden md:flex items-center gap-2 self-start sm:self-auto">
          <ThemeToggle variant="segmented" />
        </div>
      </div>

      {/* Local / Visitor Cloud Promotion Banner */}
      {!isGoogleLinked && (
        <div className="mt-5 p-4 rounded-2xl bg-[#0c1322] border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/12 text-amber-400 border border-amber-500/25 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-bold text-white">
                {user.isVisitor
                  ? tr(
                      'Você está como Visitante (Sessão Offline)',
                      'Browsing as Guest (Offline Session)',
                      'Estás como Visitante (Sesión Offline)'
                    )
                  : tr(
                      'Conta Local (Sem Backup na Nuvem)',
                      'Local Account (No Cloud Backup)',
                      'Cuenta Local (Sin Respaldo en la Nube)'
                    )}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                {tr(
                  'Conecte sua Conta Google para salvar seus treinos e metas na nuvem com segurança.',
                  'Connect your Google Account to securely back up your workouts and goals in the cloud.',
                  'Conecta tu Cuenta de Google para guardar tus entrenos y metas en la nube con seguridad.'
                )}
              </p>
              {linkGoogleError && (
                <div className="mt-2 p-2.5 rounded-xl bg-rose-950/60 border border-rose-800/60 text-xs text-rose-300">
                  <p className="font-semibold text-rose-200">{linkGoogleError}</p>
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={isLinkingGoogle}
            onClick={onConnectGoogle}
            className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl font-bold text-xs bg-white hover:bg-slate-100 text-slate-900 transition-colors shadow-sm active:scale-95 cursor-pointer shrink-0 flex items-center justify-center gap-2 disabled:opacity-60 touch-manipulation"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
            </svg>
            <span>
              {isLinkingGoogle
                ? tr('Conectando...', 'Connecting...', 'Conectando...')
                : tr('Salvar na Nuvem', 'Back Up to Cloud', 'Guardar en la Nube')}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};
