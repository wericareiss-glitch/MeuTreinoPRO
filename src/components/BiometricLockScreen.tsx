/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Fingerprint,
  ScanFace,
  Lock,
  KeyRound,
  LogOut,
  AlertCircle,
  Dumbbell,
  ShieldCheck,
  Hash,
} from 'lucide-react';
import { UserProfile } from '../types/workout';
import {
  authenticateWithBiometrics,
  getDeviceBiometricLabel,
  hasUserBiometricEnabled,
  hasUserPinConfigured,
  markBiometricSessionUnlocked,
  verifyUserPin,
} from '../utils/biometricAuth';
import { authStorage } from '../utils/auth';
import { useI18n } from '../utils/i18n';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface BiometricLockScreenProps {
  user: UserProfile;
  onUnlocked: () => void;
  onSwitchAccount: () => void;
}

type UnlockMode = 'biometric' | 'pin' | 'password';

export const BiometricLockScreen: React.FC<BiometricLockScreenProps> = ({
  user,
  onUnlocked,
  onSwitchAccount,
}) => {
  const { tr } = useI18n();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);
  const hasBiometrics = hasUserBiometricEnabled(user.id);
  const hasPin = hasUserPinConfigured(user.id);
  const hasPassword = !user.isVisitor && authStorage.userHasPassword(user.id);

  const [unlockMode, setUnlockMode] = useState<UnlockMode>(() => {
    if (hasBiometrics) return 'biometric';
    if (hasPin) return 'pin';
    return 'password';
  });
  const [isScanning, setIsScanning] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [isVerifyingPin, setIsVerifyingPin] = useState(false);
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const biometricLabel = getDeviceBiometricLabel();
  const isMountedRef = useRef(true);
  const activeUserIdRef = useRef(user.id);
  const scanningRef = useRef(false);
  const verifyingPinRef = useRef(false);
  activeUserIdRef.current = user.id;

  // Trava scroll de fundo e aplica focus trap sem registrar botão Voltar (impede bypass da tela de bloqueio)
  useModalBodyLock(true, { trapFocus: true });

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const nextHasBiometrics = hasUserBiometricEnabled(user.id);
    const nextHasPin = hasUserPinConfigured(user.id);
    scanningRef.current = false;
    verifyingPinRef.current = false;
    setUnlockMode(nextHasBiometrics ? 'biometric' : nextHasPin ? 'pin' : 'password');
    setIsScanning(false);
    setPinInput('');
    setIsVerifyingPin(false);
    setPassword('');
    setErrorMsg(null);
  }, [user.id]);

  const handleBiometricUnlock = useCallback(async () => {
    if (scanningRef.current) return;
    scanningRef.current = true;
    const targetUserId = user.id;
    setIsScanning(true);
    setErrorMsg(null);
    try {
      const res = await authenticateWithBiometrics({ userId: targetUserId });
      if (!isMountedRef.current || activeUserIdRef.current !== targetUserId) return;
      setIsScanning(false);

      if (res.success) {
        markBiometricSessionUnlocked(targetUserId, true);
        onUnlocked();
        return;
      }

      if (res.error) {
        setErrorMsg(res.error);
      }
    } finally {
      scanningRef.current = false;
      if (isMountedRef.current && activeUserIdRef.current === targetUserId) {
        setIsScanning(false);
      }
    }
  }, [user.id, onUnlocked]);

  const handlePinUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyingPinRef.current) return;
    setErrorMsg(null);
    const cleanPin = pinInput.replace(/\D/g, '');
    if (cleanPin.length < 4 || cleanPin.length > 6) {
      setErrorMsg(
        tr(
          'Digite seu PIN de 4 a 6 números.',
          'Enter your 4 to 6-digit PIN.',
          'Ingresa tu PIN de 4 a 6 dígitos.'
        )
      );
      return;
    }
    const targetUserId = user.id;
    verifyingPinRef.current = true;
    setIsVerifyingPin(true);
    try {
      const res = await verifyUserPin(targetUserId, cleanPin);
      if (!isMountedRef.current || activeUserIdRef.current !== targetUserId) return;
      setIsVerifyingPin(false);

      if (res.blocked) {
        setErrorMsg(
          tr(
            `Muitas tentativas incorretas. Aguarde ${res.remainingSec || 30}s para tentar novamente.`,
            `Too many failed attempts. Wait ${res.remainingSec || 30}s to try again.`,
            `Demasiados intentos fallidos. Espera ${res.remainingSec || 30}s para intentar de nuevo.`
          )
        );
        return;
      }
      if (!res.valid) {
        setPinInput('');
        setErrorMsg(
          tr(
            'PIN incorreto. Tente novamente.',
            'Incorrect PIN. Try again.',
            'PIN incorrecto. Inténtalo de nuevo.'
          )
        );
        return;
      }
      markBiometricSessionUnlocked(targetUserId, true);
      onUnlocked();
    } finally {
      verifyingPinRef.current = false;
      if (isMountedRef.current && activeUserIdRef.current === targetUserId) {
        setIsVerifyingPin(false);
      }
    }
  };

  const handlePasswordUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!hasPassword) {
      setErrorMsg(
        tr(
          'Este perfil não possui senha cadastrada. Use sua biometria, PIN ou troque de conta.',
          'This profile has no password set. Use biometrics, PIN, or switch accounts.',
          'Este perfil no tiene contraseña. Usa biometría, PIN o cambia de cuenta.'
        )
      );
      return;
    }
    const status = authStorage.verifyUserPasswordWithStatus(user.id, password);
    if (status.blocked) {
      setErrorMsg(
        tr(
          `Muitas tentativas incorretas. Aguarde ${status.remainingSec}s antes de tentar novamente.`,
          `Too many failed attempts. Wait ${status.remainingSec}s before trying again.`,
          `Demasiados intentos fallidos. Espera ${status.remainingSec}s antes de reintentar.`
        )
      );
      return;
    }
    if (!status.valid) {
      setErrorMsg(
        tr(
          'Senha incorreta. Tente novamente.',
          'Incorrect password. Try again.',
          'Contraseña incorrecta. Inténtalo de nuevo.'
        )
      );
      return;
    }
    markBiometricSessionUnlocked(user.id, true);
    onUnlocked();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tr('Sessão Protegida', 'Protected Session', 'Sesión Protegida')}
      className="fixed inset-0 z-[90] min-h-dvh flex items-center justify-center pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] bg-[#070b14]/96 sm:backdrop-blur-xl overflow-y-auto overscroll-contain animate-fadeIn"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-sm max-h-[min(calc(100dvh-2rem),calc(var(--vvh,100dvh)-2rem))] overflow-y-auto overscroll-contain bg-[#101828] border border-slate-800 rounded-3xl p-6 sm:p-7 shadow-xl text-center relative outline-none"
      >
        {/* Brand & Athlete Header */}
        <div className="relative z-10 flex flex-col items-center">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mb-3">
            <Dumbbell className="w-6 h-6 stroke-[2.2]" />
          </div>

          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 mb-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{tr('Sessão Protegida', 'Protected Session', 'Sesión Protegida')}</span>
          </span>

          <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
            {tr('Olá', 'Hello', 'Hola')}, {user.name.split(' ')[0]}
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            {unlockMode === 'biometric'
              ? `${tr('Use seu', 'Use your', 'Usa tu')} ${biometricLabel} ${tr('para desbloquear o MeuTreino Pro.', 'to unlock MeuTreino Pro.', 'para desbloquear MeuTreino Pro.')}`
              : unlockMode === 'pin'
              ? tr('Digite seu PIN de acesso para continuar.', 'Enter your access PIN to continue.', 'Ingresa tu PIN de acceso para continuar.')
              : tr('Digite a senha do seu perfil para continuar.', 'Enter your profile password to continue.', 'Ingresa la contraseña de tu perfil para continuar.')}
          </p>
        </div>

        {/* Biometric Mode */}
        {unlockMode === 'biometric' && hasBiometrics && (
          <div className="my-6 flex flex-col items-center space-y-4 relative z-10">
            <button
              type="button"
              disabled={isScanning}
              onClick={handleBiometricUnlock}
              className={`w-24 h-24 rounded-3xl border-2 flex flex-col items-center justify-center gap-1.5 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-95 shadow-lg touch-manipulation ${
                isScanning
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 animate-pulse shadow-emerald-500/20'
                  : 'bg-[#0b1220] hover:bg-emerald-500/15 border-emerald-500/45 text-emerald-400 shadow-emerald-500/10'
              }`}
              title={`${tr('Toque para desbloquear com', 'Tap to unlock with', 'Toca para desbloquear con')} ${biometricLabel}`}
            >
              <Fingerprint className="w-11 h-11 stroke-[1.8]" />
              <span className="text-xs font-semibold">
                {isScanning ? tr('Lendo...', 'Scanning...', 'Leyendo...') : tr('Tocar', 'Tap', 'Tocar')}
              </span>
            </button>

            <button
              type="button"
              disabled={isScanning}
              onClick={handleBiometricUnlock}
              className="w-full min-h-[44px] py-3 px-4 rounded-2xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 shadow-md shadow-emerald-500/15 flex items-center justify-center gap-2 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-95 touch-manipulation"
            >
              <ScanFace className="w-4 h-4" />
              <span>
                {isScanning
                  ? tr('Verificando Biometria...', 'Verifying Biometrics...', 'Verificando Biometría...')
                  : `${tr('Desbloquear com', 'Unlock with', 'Desbloquear con')} ${biometricLabel}`}
              </span>
            </button>
          </div>
        )}

        {/* PIN Mode */}
        {unlockMode === 'pin' && hasPin && (
          <form onSubmit={handlePinUnlock} className="my-5 space-y-3 text-left relative z-10">
            <div>
              <label className="text-[11px] font-bold text-slate-300 block mb-1.5 text-center">
                {tr('PIN de Acesso (4 a 6 dígitos)', 'Access PIN (4 to 6 digits)', 'PIN de Acceso (4 a 6 dígitos)')}
              </label>
              <div className="relative flex items-center">
                <Hash className="w-4 h-4 text-slate-500 absolute left-3.5" />
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  enterKeyHint="done"
                  autoComplete="one-time-code"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={6}
                  autoFocus
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••"
                  className="w-full bg-[#0b1220] border border-slate-700 rounded-xl pl-10 pr-4 py-3 text-center text-lg font-mono tracking-[0.45em] text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isVerifyingPin || pinInput.length < 4}
              className="w-full min-h-[44px] py-3 px-4 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 shadow-md shadow-emerald-500/15 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-95 touch-manipulation"
            >
              {isVerifyingPin
                ? tr('Verificando PIN...', 'Verifying PIN...', 'Verificando PIN...')
                : tr('Desbloquear com PIN', 'Unlock with PIN', 'Desbloquear con PIN')}
            </button>
          </form>
        )}

        {/* Legacy Password Mode */}
        {unlockMode === 'password' && (
          <form onSubmit={handlePasswordUnlock} className="my-5 space-y-3 text-left relative z-10">
            <div>
              <label className="text-[11px] font-bold text-slate-300 block mb-1">
                {tr('Senha do Perfil', 'Profile Password', 'Contraseña del Perfil')}
              </label>
              <div className="relative flex items-center">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3" />
                <input
                  type="password"
                  required
                  autoFocus
                  autoComplete="current-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="done"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={tr('Digite sua senha...', 'Enter your password...', 'Escribe tu contraseña...')}
                  className="w-full min-h-[44px] bg-[#0b1220] border border-slate-700 rounded-xl pl-9 pr-3 py-2.5 text-[16px] sm:text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full min-h-[44px] py-3 px-4 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-md shadow-emerald-500/15 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-95 touch-manipulation"
            >
              {tr('Desbloquear com Senha', 'Unlock with Password', 'Desbloquear con Contraseña')}
            </button>
          </form>
        )}

        {errorMsg && (
          <div className="p-3 mb-4 rounded-xl bg-rose-950/40 border border-rose-800/60 text-rose-300 text-xs flex items-center gap-2 text-left relative z-10">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Footer Actions: Mode Switchers & Switch Account (alvos ergonômicos >= 44px) */}
        <div className="pt-2 border-t border-slate-800/90 flex items-center justify-between gap-1.5 flex-wrap text-xs relative z-10">
          <div className="flex items-center gap-1 flex-wrap">
            {hasBiometrics && unlockMode !== 'biometric' && (
              <button
                type="button"
                onClick={() => {
                  setUnlockMode('biometric');
                  setErrorMsg(null);
                }}
                className="min-h-[44px] px-2.5 py-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/5 font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-colors touch-manipulation"
              >
                <Fingerprint className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{tr('Biometria', 'Biometrics', 'Biometría')}</span>
              </button>
            )}

            {hasPin && unlockMode !== 'pin' && (
              <button
                type="button"
                onClick={() => {
                  setUnlockMode('pin');
                  setPinInput('');
                  setErrorMsg(null);
                }}
                className="min-h-[44px] px-2.5 py-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/5 font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-colors touch-manipulation"
              >
                <Hash className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{tr('Usar PIN', 'Use PIN', 'Usar PIN')}</span>
              </button>
            )}

            {hasPassword && unlockMode !== 'password' && (
              <button
                type="button"
                onClick={() => {
                  setUnlockMode('password');
                  setErrorMsg(null);
                }}
                className="min-h-[44px] px-2.5 py-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/5 font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-colors touch-manipulation"
              >
                <KeyRound className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{tr('Senha', 'Password', 'Contraseña')}</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onSwitchAccount}
            className="min-h-[44px] px-2.5 py-2 rounded-xl text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 font-bold inline-flex items-center gap-1.5 ml-auto cursor-pointer active:scale-95 transition-colors touch-manipulation"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>{tr('Trocar Conta', 'Switch Account', 'Cambiar Cuenta')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
