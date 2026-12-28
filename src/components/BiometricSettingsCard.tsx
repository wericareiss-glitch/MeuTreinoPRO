/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Fingerprint,
  ScanFace,
  Lock,
  Unlock,
  Check,
  AlertCircle,
  Trash2,
  Smartphone,
  Clock,
  Hash,
} from 'lucide-react';
import { UserProfile } from '../types/workout';
import {
  checkBiometricAvailability,
  getUserBiometricCredentials,
  registerBiometricCredential,
  authenticateWithBiometrics,
  removeUserBiometricCredentials,
  isBiometricAppLockEnabled,
  setBiometricAppLockEnabled,
  markBiometricSessionUnlocked,
  getAppLockTimeoutMinutes,
  setAppLockTimeoutMinutes,
  hasUserPinConfigured,
  setUserPin,
  removeUserPin,
  onBiometricChange,
  StoredBiometricCredential,
  BiometricAvailability,
  AutoLockTimeoutMinutes,
} from '../utils/biometricAuth';
import { useI18n } from '../utils/i18n';

interface BiometricSettingsCardProps {
  user: UserProfile;
  variant?: 'full' | 'compact';
  onLockAppNow?: () => void;
}

export const BiometricSettingsCard: React.FC<BiometricSettingsCardProps> = ({
  user,
  variant = 'full',
  onLockAppNow,
}) => {
  const { tr, dateLocale } = useI18n();
  const isMountedRef = useRef(true);
  const activeUserIdRef = useRef(user.id);
  activeUserIdRef.current = user.id;
  const [availability, setAvailability] = useState<BiometricAvailability>({
    isWebAuthnSupported: false,
    isPlatformAuthenticatorAvailable: false,
    biometricLabel: tr('Face ID / Impressão Digital', 'Face ID / Fingerprint', 'Face ID / Huella Digital'),
  });
  const [credentials, setCredentials] = useState<StoredBiometricCredential[]>(() =>
    getUserBiometricCredentials(user.id)
  );
  const [hasPin, setHasPin] = useState<boolean>(() => hasUserPinConfigured(user.id));
  const [appLockEnabled, setAppLockEnabled] = useState<boolean>(() =>
    isBiometricAppLockEnabled(user.id)
  );
  const [lockTimeout, setLockTimeout] = useState<AutoLockTimeoutMinutes>(() =>
    getAppLockTimeoutMinutes(user.id)
  );
  const [pinDraft, setPinDraft] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [showPinForm, setShowPinForm] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; isError: boolean } | null>(null);

  const refreshState = useCallback(() => {
    setCredentials(getUserBiometricCredentials(user.id));
    setHasPin(hasUserPinConfigured(user.id));
    setAppLockEnabled(isBiometricAppLockEnabled(user.id));
    setLockTimeout(getAppLockTimeoutMinutes(user.id));
  }, [user.id]);

  useEffect(() => {
    isMountedRef.current = true;
    checkBiometricAvailability().then((res) => {
      if (isMountedRef.current) setAvailability(res);
    });
    refreshState();
    const unsubscribe = onBiometricChange(refreshState);
    return () => {
      isMountedRef.current = false;
      unsubscribe();
    };
  }, [refreshState]);

  useEffect(() => {
    setPinDraft('');
    setPinConfirm('');
    setShowPinForm(false);
    setStatusMsg(null);
    setIsBusy(false);
  }, [user.id]);

  const isEnrolled = credentials.length > 0;
  const hasAnyLockMethod = isEnrolled || hasPin;

  const handleEnrollBiometrics = async () => {
    const targetUserId = user.id;
    setIsBusy(true);
    setStatusMsg(null);
    const res = await registerBiometricCredential(user);
    if (!isMountedRef.current || activeUserIdRef.current !== targetUserId) return;
    setIsBusy(false);

    if (!res.success) {
      setStatusMsg({
        text: res.error || tr('Não foi possível ativar a biometria.', 'Could not enable biometrics.', 'No se pudo activar la biometría.'),
        isError: true,
      });
      return;
    }

    refreshState();
    setStatusMsg({
      text: tr(
        `${availability.biometricLabel} ativado com sucesso! Agora você pode desbloquear o app sem digitar senha.`,
        `${availability.biometricLabel} enabled! You can now unlock the app without typing a password.`,
        `¡${availability.biometricLabel} activado! Ahora puedes desbloquear la app sin contraseña.`
      ),
      isError: false,
    });
  };

  const handleTestBiometrics = async () => {
    const targetUserId = user.id;
    setIsBusy(true);
    setStatusMsg(null);
    const res = await authenticateWithBiometrics({ userId: targetUserId });
    if (!isMountedRef.current || activeUserIdRef.current !== targetUserId) return;
    setIsBusy(false);

    if (!res.success) {
      setStatusMsg({
        text: res.error || tr('Falha na leitura biométrica.', 'Biometric scan failed.', 'Error en la lectura biométrica.'),
        isError: true,
      });
      return;
    }

    refreshState();
    setStatusMsg({
      text: tr('Identidade confirmada por biometria com sucesso!', 'Identity verified via biometrics!', '¡Identidad confirmada por biometría!'),
      isError: false,
    });
  };

  const handleRemoveBiometrics = () => {
    removeUserBiometricCredentials(user.id);
    refreshState();
    setStatusMsg({
      text: tr('Credencial biométrica removida deste aparelho.', 'Biometric credential removed from this device.', 'Credencial biométrica eliminada de este dispositivo.'),
      isError: false,
    });
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    if (!/^\d{4,6}$/.test(pinDraft)) {
      setStatusMsg({
        text: tr('O PIN deve ter de 4 a 6 números.', 'PIN must be 4 to 6 digits.', 'El PIN debe tener de 4 a 6 dígitos.'),
        isError: true,
      });
      return;
    }
    if (pinDraft !== pinConfirm) {
      setStatusMsg({
        text: tr('Os dois PINs digitados não coincidem.', 'PIN entries do not match.', 'Los dos PIN ingresados no coinciden.'),
        isError: true,
      });
      return;
    }
    const targetUserId = user.id;
    setIsBusy(true);
    const res = await setUserPin(targetUserId, pinDraft);
    if (!isMountedRef.current || activeUserIdRef.current !== targetUserId) return;
    setIsBusy(false);
    if (!res.success) {
      setStatusMsg({
        text: res.error || tr('Não foi possível salvar o PIN.', 'Could not save PIN.', 'No se pudo guardar el PIN.'),
        isError: true,
      });
      return;
    }
    setPinDraft('');
    setPinConfirm('');
    setShowPinForm(false);
    refreshState();
    setStatusMsg({
      text: tr('PIN salvo com criptografia local e bloqueio automático ativado!', 'PIN saved with local encryption and auto-lock enabled!', '¡PIN guardado con cifrado local y bloqueo automático activado!'),
      isError: false,
    });
  };

  const handleRemovePin = () => {
    removeUserPin(user.id);
    setShowPinForm(false);
    setPinDraft('');
    setPinConfirm('');
    refreshState();
    setStatusMsg({
      text: tr('PIN local removido deste dispositivo.', 'Local PIN removed from this device.', 'PIN local eliminado de este dispositivo.'),
      isError: false,
    });
  };

  const handleChangeTimeout = (minutes: AutoLockTimeoutMinutes) => {
    setAppLockTimeoutMinutes(user.id, minutes);
    setLockTimeout(minutes);
    setStatusMsg({
      text:
        minutes === 0
          ? tr('Bloqueio automático configurado para imediato ao sair do app.', 'Auto-lock set to immediately upon leaving the app.', 'Bloqueo automático configurado de inmediato al salir.')
          : tr(`Bloqueio automático configurado para ${minutes} min em segundo plano.`, `Auto-lock set to ${minutes} min in background.`, `Bloqueo automático configurado a ${minutes} min en segundo plano.`),
      isError: false,
    });
  };

  const handleToggleAppLock = () => {
    const next = !appLockEnabled;
    setBiometricAppLockEnabled(user.id, next);
    setAppLockEnabled(next);
    setStatusMsg({
      text: next
        ? tr('Bloqueio automático ativado ao abrir ou voltar para o aplicativo.', 'Automatic lock enabled on app launch and resume.', 'Bloqueo automático activado al abrir o volver a la app.')
        : tr('Bloqueio automático ao abrir o aplicativo desativado.', 'Automatic lock on app launch disabled.', 'Bloqueo automático al abrir la app desactivado.'),
      isError: false,
    });
  };

  const handleLockImmediately = () => {
    if (!hasAnyLockMethod) return;
    setBiometricAppLockEnabled(user.id, true);
    markBiometricSessionUnlocked(user.id, false);
    if (onLockAppNow) {
      onLockAppNow();
    }
  };

  const timeoutOptions: Array<{ value: AutoLockTimeoutMinutes; label: string }> = [
    { value: 0, label: tr('Imediato', 'Immediate', 'Inmediato') },
    { value: 1, label: '1 min' },
    { value: 5, label: '5 min' },
    { value: 15, label: '15 min' },
  ];

  if (variant === 'compact') {
    return (
      <div className="p-3.5 rounded-2xl bg-[#0b1220] border border-emerald-500/30 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              <Fingerprint className="w-4 h-4" />
            </div>
            <div>
              <span className="text-xs font-extrabold text-white block">
                {tr('Acesso Rápido por', 'Quick Access via', 'Acceso Rápido con')} {availability.biometricLabel}
              </span>
              <span className="text-[11px] text-slate-400 block">
                {isEnrolled
                  ? tr('Biometria ativa neste aparelho — Entre sem digitar senha', 'Biometrics active on this device — Sign in without a password', 'Biometría activa en este dispositivo — Entra sin contraseña')
                  : tr('Desbloqueie o app usando seu rosto ou impressão digital', 'Unlock the app using your face or fingerprint', 'Desbloquea la app usando tu rostro o huella digital')}
              </span>
            </div>
          </div>

          {isEnrolled ? (
            <span className="text-xs font-semibold text-emerald-400 shrink-0">
              {tr('Ativo', 'Active', 'Activo')}
            </span>
          ) : (
            <button
              type="button"
              disabled={isBusy || !availability.isWebAuthnSupported}
              onClick={handleEnrollBiometrics}
              className="min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 transition-colors cursor-pointer shrink-0 active:scale-95 touch-manipulation"
            >
              {isBusy ? tr('Ativando...', 'Enabling...', 'Activando...') : tr('Ativar', 'Enable', 'Activar')}
            </button>
          )}
        </div>

        {statusMsg && (
          <div
            className={`p-2 rounded-xl text-[11px] flex items-center gap-1.5 ${
              statusMsg.isError
                ? 'bg-rose-950/40 border border-rose-800/50 text-rose-300'
                : 'bg-emerald-950/40 border border-emerald-800/50 text-emerald-300'
            }`}
          >
            {statusMsg.isError ? (
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
            ) : (
              <Check className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        {hasAnyLockMethod && (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80 flex-wrap">
            <button
              type="button"
              onClick={handleToggleAppLock}
              className={`min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 rounded-xl text-xs sm:text-[11px] font-bold border flex items-center gap-1.5 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-95 touch-manipulation ${
                appLockEnabled
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-slate-900 text-slate-400 border-slate-800'
              }`}
            >
              <Lock className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
              <span>{appLockEnabled ? tr('Pedir ao abrir: Sim', 'Prompt on launch: Yes', 'Pedir al abrir: Sí') : tr('Pedir ao abrir: Não', 'Prompt on launch: No', 'Pedir al abrir: No')}</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleLockImmediately}
                className="min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 rounded-xl text-xs sm:text-[11px] font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors cursor-pointer active:scale-95 touch-manipulation"
              >
                {tr('Bloquear Agora', 'Lock Now', 'Bloquear Ahora')}
              </button>
              {isEnrolled && (
                <button
                  type="button"
                  onClick={handleRemoveBiometrics}
                  className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-9 sm:h-9 sm:min-w-0 sm:min-h-0 flex items-center justify-center rounded-xl text-rose-400 hover:bg-rose-950/40 transition-colors cursor-pointer active:scale-95 touch-manipulation"
                  title={tr('Remover biometria', 'Remove biometrics', 'Eliminar biometría')}
                  aria-label={tr('Remover biometria', 'Remove biometrics', 'Eliminar biometría')}
                >
                  <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="bg-[#0e1628] border border-slate-800/80 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-slate-800/75">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/12 text-emerald-400 border border-emerald-500/25 flex items-center justify-center shrink-0">
            <Fingerprint className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-bold text-white tracking-tight">
                {tr('Biometria, PIN e Bloqueio Automático', 'Biometrics, PIN & Auto-Lock', 'Biometría, PIN y Bloqueo Automático')}
              </h2>
              <span aria-hidden="true" className="text-slate-600 text-xs">·</span>
              <span
                className={`text-xs font-semibold ${
                  hasAnyLockMethod ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                {hasAnyLockMethod ? tr('Protegido', 'Protected', 'Protegido') : tr('Opcional', 'Optional', 'Opcional')}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {tr(
                'Proteja seus treinos e medidas com biometria, PIN local e rebloqueio automático ao sair do app.',
                'Protect your workouts and body measurements with biometrics, local PIN, and background auto-lock.',
                'Protege tus entrenos y medidas con biometría, PIN local y bloqueo automático en segundo plano.'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {!isEnrolled ? (
            <button
              type="button"
              disabled={isBusy || !availability.isWebAuthnSupported}
              onClick={handleEnrollBiometrics}
              className="min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] touch-manipulation"
            >
              <ScanFace className="w-4 h-4" />
              <span>{isBusy ? tr('Aguardando...', 'Waiting...', 'Esperando...') : tr('Ativar Biometria', 'Enable Biometrics', 'Activar Biometría')}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={handleTestBiometrics}
              className="min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl font-bold text-xs bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 flex items-center gap-1.5 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-95 touch-manipulation"
            >
              <Fingerprint className="w-4 h-4" />
              <span>{isBusy ? tr('Verificando...', 'Verifying...', 'Verificando...') : tr('Testar Sensor', 'Test Sensor', 'Probar Sensor')}</span>
            </button>
          )}
          {hasAnyLockMethod && (
            <button
              type="button"
              onClick={handleLockImmediately}
              className="min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl font-bold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-95 touch-manipulation"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{tr('Bloquear Agora', 'Lock Now', 'Bloquear Ahora')}</span>
            </button>
          )}
        </div>
      </div>

      {statusMsg && (
        <div
          className={`p-3 rounded-2xl text-xs flex items-center gap-2 border ${
            statusMsg.isError
              ? 'bg-rose-950/40 border-rose-800/60 text-rose-300'
              : 'bg-emerald-950/40 border-emerald-800/60 text-emerald-300'
          }`}
        >
          {statusMsg.isError ? (
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          ) : (
            <Check className="w-4 h-4 shrink-0 text-emerald-400" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Card 1: Status da Biometria */}
        <div className="p-4 rounded-2xl bg-[#0a101d] border border-slate-800 flex flex-col justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
              <Smartphone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-white">
                {isEnrolled ? tr('Biometria Vinculada', 'Biometrics Linked', 'Biometría Vinculada') : availability.biometricLabel}
              </h3>
              <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                {isEnrolled
                  ? tr(
                      `Sua chave (${credentials[0]?.deviceLabel}) está ativa neste aparelho.`,
                      `Your key (${credentials[0]?.deviceLabel}) is active on this device.`,
                      `Tu clave (${credentials[0]?.deviceLabel}) está activa en este dispositivo.`
                    )
                  : tr(
                      'Sua digital ou rosto nunca sai do aparelho. O sistema valida sua identidade localmente.',
                      'Your fingerprint or face never leaves your device. The OS verifies your identity locally.',
                      'Tu huella o rostro nunca sale del dispositivo. El sistema valida tu identidad localmente.'
                    )}
              </p>
            </div>
          </div>

          {isEnrolled && (
            <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 text-[11px]">
              <span className="text-slate-500 font-mono tabular-nums">
                {tr('Último uso:', 'Last used:', 'Último uso:')}{' '}
                {new Date(credentials[0].lastUsedAt).toLocaleDateString(dateLocale, {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
              <button
                type="button"
                onClick={handleRemoveBiometrics}
                className="min-h-[44px] sm:min-h-[32px] px-3 sm:px-2 py-1 -mr-2 sm:mr-0 rounded-xl sm:rounded-lg text-rose-400 hover:text-rose-300 hover:bg-rose-950/30 font-bold flex items-center gap-1 cursor-pointer transition-colors active:scale-95 touch-manipulation"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{tr('Desativar', 'Disable', 'Desactivar')}</span>
              </button>
            </div>
          )}
        </div>

        {/* Card 2: PIN Local de Acesso (Alternativa à Biometria) */}
        <div className="p-4 rounded-2xl bg-[#0a101d] border border-slate-800 flex flex-col justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20 shrink-0">
              <Hash className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-white">
                {tr('PIN de Acesso Local (4–6 dígitos)', 'Local Access PIN (4–6 digits)', 'PIN de Acceso Local (4–6 dígitos)')}
              </h3>
              <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                {hasPin
                  ? tr(
                      'PIN ativo neste aparelho como alternativa rápida se o Face ID ou digital falhar.',
                      'PIN active on this device as a quick fallback if Face ID or fingerprint fails.',
                      'PIN activo en este dispositivo como respaldo si falla Face ID o la huella.'
                    )
                  : tr(
                      'Crie um código numérico local protegido por criptografia — funciona mesmo sem sensor biométrico.',
                      'Create an encrypted numeric PIN — works even on devices without a biometric sensor.',
                      'Crea un código numérico cifrado — funciona incluso sin sensor biométrico.'
                    )}
              </p>
            </div>
          </div>

          {showPinForm ? (
            <form onSubmit={handleSavePin} className="space-y-2 pt-2 border-t border-slate-800/80">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="new-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  maxLength={6}
                  value={pinDraft}
                  onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={tr('Novo PIN', 'New PIN', 'Nuevo PIN')}
                  className="w-full min-h-[44px] sm:min-h-[40px] bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs text-white text-center font-mono tracking-widest focus:outline-none focus:border-emerald-500"
                />
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="new-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="done"
                  maxLength={6}
                  value={pinConfirm}
                  onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={tr('Confirmar PIN', 'Confirm PIN', 'Confirmar PIN')}
                  className="w-full min-h-[44px] sm:min-h-[40px] bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs text-white text-center font-mono tracking-widest focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowPinForm(false);
                    setPinDraft('');
                    setPinConfirm('');
                  }}
                  className="min-h-[44px] sm:min-h-[36px] px-4 sm:px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-bold bg-slate-800 text-slate-300 cursor-pointer active:scale-95 touch-manipulation"
                >
                  {tr('Cancelar', 'Cancel', 'Cancelar')}
                </button>
                <button
                  type="submit"
                  disabled={isBusy || pinDraft.length < 4}
                  className="min-h-[44px] sm:min-h-[36px] px-4 sm:px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-black bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 cursor-pointer active:scale-95 touch-manipulation"
                >
                  {tr('Salvar PIN', 'Save PIN', 'Guardar PIN')}
                </button>
              </div>
            </form>
          ) : (
            <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 gap-2">
              <span className="text-[11px] font-bold text-slate-400">
                {hasPin ? tr('PIN configurado', 'PIN configured', 'PIN configurado') : tr('Sem PIN configurado', 'No PIN set', 'Sin PIN configurado')}
              </span>
              <div className="flex items-center gap-2">
                {hasPin && (
                  <button
                    type="button"
                    onClick={handleRemovePin}
                    className="min-h-[44px] sm:min-h-[36px] px-3 py-2 sm:py-1.5 rounded-xl text-rose-400 hover:text-rose-300 text-xs sm:text-[11px] font-bold cursor-pointer active:scale-95 touch-manipulation"
                  >
                    {tr('Remover', 'Remove', 'Quitar')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowPinForm(true)}
                  className="min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-2 sm:py-1.5 rounded-xl text-xs font-extrabold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer transition-colors active:scale-95 touch-manipulation"
                >
                  {hasPin ? tr('Alterar PIN', 'Change PIN', 'Cambiar PIN') : tr('Criar PIN', 'Set PIN', 'Crear PIN')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Card 3: Bloqueio Automático & Tempo de Inatividade */}
      <div className="p-4 rounded-2xl bg-[#0a101d] border border-slate-800 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`p-2 rounded-xl border shrink-0 ${
                appLockEnabled
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                  : 'bg-slate-800/80 text-slate-400 border-slate-700'
              }`}
            >
              {appLockEnabled ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="text-xs font-bold text-white">
                {tr('Bloqueio Automático ao Abrir ou Voltar', 'Auto-Lock on Launch & Resume', 'Bloqueo Automático al Abrir o Volver')}
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                {tr(
                  'Rebloqueia a tela automaticamente se você minimizar o app pelo tempo escolhido abaixo.',
                  'Automatically re-locks the screen when the app stays in background for the chosen duration.',
                  'Bloquea automáticamente la pantalla al minimizar la app durante el tiempo elegido.'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={!hasAnyLockMethod}
            onClick={handleToggleAppLock}
            className={`min-h-[44px] sm:min-h-[38px] px-4 sm:px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-extrabold transition-[background-color,border-color,color,transform,opacity] cursor-pointer disabled:opacity-40 shrink-0 active:scale-95 touch-manipulation ${
              appLockEnabled
                ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
            }`}
          >
            {appLockEnabled ? tr('Ativado', 'Enabled', 'Activado') : tr('Ativar Bloqueio', 'Enable Lock', 'Activar Bloqueo')}
          </button>
        </div>

        {hasAnyLockMethod && appLockEnabled && (
          <div className="pt-3 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-300">
              <Clock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>{tr('Rebloquear após sair do app:', 'Re-lock after leaving app:', 'Bloquear tras salir de la app:')}</span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {timeoutOptions.map((opt) => {
                const active = lockTimeout === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleChangeTimeout(opt.value)}
                    aria-pressed={active}
                    className={`min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-bold border transition-colors cursor-pointer active:scale-95 touch-manipulation ${
                      active
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/45'
                        : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
