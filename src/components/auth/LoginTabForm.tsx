/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  Cloud,
  Fingerprint,
  Lock,
  LogIn,
  ScanFace,
  Upload,
  User,
} from 'lucide-react';
import { UserProfile } from '../../types/workout';
import { EncryptedBackupEnvelope } from '../../utils/backupCrypto';
import { BiometricAvailability, StoredBiometricCredential } from '../../utils/biometricAuth';
import { useI18n } from '../../utils/i18n';

export interface SavedDeviceProfileItem {
  user: UserProfile;
  hasPassword: boolean;
  hasBioLock: boolean;
  isGoogleProfile: boolean;
  isProtected: boolean;
}

interface LoginTabFormProps {
  loginUsername: string;
  loginPassword: string;
  enableBiometricOnLogin: boolean;
  isBiometricLoading: boolean;
  biometricAvailability: BiometricAvailability;
  savedCredentials: StoredBiometricCredential[];
  savedDeviceProfiles: SavedDeviceProfileItem[];
  pendingPinUser: UserProfile | null;
  pinLoginInput: string;
  isVerifyingPin: boolean;
  pendingEncryptedBackup: EncryptedBackupEnvelope | null;
  backupDecryptPassword: string;
  isDecryptingBackup: boolean;
  onLoginUsernameChange: (val: string) => void;
  onLoginPasswordChange: (val: string) => void;
  onEnableBiometricChange: (val: boolean) => void;
  onSubmit: (e: React.FormEvent) => void;
  onBiometricQuickLogin: (targetUserId?: string, fallbackProfile?: UserProfile) => void;
  onSelectSavedProfile: (item: SavedDeviceProfileItem) => void;
  onPinInputChange: (val: string) => void;
  onCancelPin: () => void;
  onPinUnlock: () => void;
  onImportBackup: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onBackupPasswordChange: (val: string) => void;
  onCancelBackupDecrypt: () => void;
  onDecryptBackup: (e: React.FormEvent) => void;
}

export const LoginTabForm: React.FC<LoginTabFormProps> = ({
  loginUsername,
  loginPassword,
  enableBiometricOnLogin,
  isBiometricLoading,
  biometricAvailability,
  savedCredentials,
  savedDeviceProfiles,
  pendingPinUser,
  pinLoginInput,
  isVerifyingPin,
  pendingEncryptedBackup,
  backupDecryptPassword,
  isDecryptingBackup,
  onLoginUsernameChange,
  onLoginPasswordChange,
  onEnableBiometricChange,
  onSubmit,
  onBiometricQuickLogin,
  onSelectSavedProfile,
  onPinInputChange,
  onCancelPin,
  onPinUnlock,
  onImportBackup,
  onBackupPasswordChange,
  onCancelBackupDecrypt,
  onDecryptBackup,
}) => {
  const { tr } = useI18n();

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {/* Acesso Rápido Biométrico (Face ID / Impressão Digital) */}
      {biometricAvailability.isWebAuthnSupported && savedCredentials.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-[#0b1324] border border-emerald-500/30 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                <Fingerprint className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-white block">
                  {tr('Acesso Rápido sem Senha', 'Passwordless Quick Access', 'Acceso Rápido sin Contraseña')}
                </span>
                <span className="text-[11px] text-emerald-300/90 block">
                  {tr(
                    `Desbloqueie com ${biometricAvailability.biometricLabel}`,
                    `Unlock with ${biometricAvailability.biometricLabel}`,
                    `Desbloquea con ${biometricAvailability.biometricLabel}`
                  )}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2">
            {savedCredentials.map((cred) => (
              <button
                key={cred.credentialId}
                type="button"
                disabled={isBiometricLoading}
                onClick={() => onBiometricQuickLogin(cred.userId)}
                className="w-full min-h-[44px] py-2.5 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-xs shadow-sm flex items-center justify-center gap-2 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-[0.98] touch-manipulation"
              >
                <ScanFace className="w-4 h-4" />
                <span>
                  {isBiometricLoading
                    ? tr('Verificando Biometria...', 'Verifying Biometrics...', 'Verificando Biometría...')
                    : tr(
                        `Entrar como ${cred.userDisplayName || cred.username} (${biometricAvailability.biometricLabel})`,
                        `Sign in as ${cred.userDisplayName || cred.username} (${biometricAvailability.biometricLabel})`,
                        `Entrar como ${cred.userDisplayName || cred.username} (${biometricAvailability.biometricLabel})`
                      )}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Perfis Salvos Neste Dispositivo */}
      {savedDeviceProfiles.length > 0 && (
        <div className="space-y-2">
          <label className="text-[11px] font-bold text-slate-300 block">
            {tr('Perfis Salvos Neste Aparelho', 'Saved Profiles on This Device', 'Perfiles Guardados en Este Dispositivo')}
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {savedDeviceProfiles.map((item) => {
              const { user: u, isGoogleProfile, isProtected } = item;
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => onSelectSavedProfile(item)}
                  className="min-h-[44px] p-2.5 rounded-xl bg-[#0b1220] hover:bg-emerald-500/10 border border-slate-800 hover:border-emerald-500/40 text-left flex items-center gap-2.5 transition-[background-color,border-color,color,transform,opacity] cursor-pointer group active:scale-[0.98] touch-manipulation"
                >
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 font-bold flex items-center justify-center text-xs shrink-0 group-hover:scale-105 transition-transform">
                    {u.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-bold text-white block truncate">{u.name}</span>
                    <span className="text-[11px] text-slate-400 block truncate font-mono">
                      @{u.username}{isGoogleProfile ? ' · Google' : ''}
                    </span>
                  </div>
                  {isGoogleProfile && (
                    <Cloud className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-label="Google" />
                  )}
                  {isProtected && (
                    <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-label={tr('Perfil protegido', 'Protected profile', 'Perfil protegido')} />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {pendingPinUser && (
        <div className="p-3.5 rounded-2xl bg-[#0b1220] border border-amber-500/40 space-y-2.5 animate-fadeIn">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                {tr(
                  `Desbloquear @${pendingPinUser.username} com PIN`,
                  `Unlock @${pendingPinUser.username} with PIN`,
                  `Desbloquear @${pendingPinUser.username} con PIN`
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={onCancelPin}
              className="min-h-[44px] sm:min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold text-slate-400 hover:text-white cursor-pointer active:scale-95 touch-manipulation"
            >
              {tr('Cancelar', 'Cancel', 'Cancelar')}
            </button>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="one-time-code"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="done"
              maxLength={6}
              value={pinLoginInput}
              onChange={(e) => onPinInputChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onPinUnlock();
                }
              }}
              placeholder={tr('PIN de 4 a 6 dígitos', '4 to 6 digit PIN', 'PIN de 4 a 6 dígitos')}
              className="flex-1 min-h-[44px] bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-center font-mono tracking-[0.25em] text-[16px] sm:text-sm font-bold text-white focus:outline-none focus:border-emerald-500"
              autoFocus
            />
            <button
              type="button"
              disabled={isVerifyingPin || pinLoginInput.length < 4}
              onClick={onPinUnlock}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold cursor-pointer shrink-0 active:scale-95 touch-manipulation"
            >
              {isVerifyingPin
                ? tr('Verificando...', 'Verifying...', 'Verificando...')
                : tr('Entrar com PIN', 'Sign in with PIN', 'Entrar con PIN')}
            </button>
          </div>
        </div>
      )}

      <div>
        <label className="text-xs font-semibold text-slate-300 block mb-1">
          {tr('Ou digite seu Nome de Usuário', 'Or enter your Username', 'O escribe tu Nombre de Usuario')}
        </label>
        <div className="relative flex items-center">
          <User className="w-4 h-4 text-slate-500 absolute left-3" />
          <input
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            value={loginUsername}
            onChange={(e) => onLoginUsernameChange(e.target.value)}
            placeholder="ex: alex"
            className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0b1220] border border-slate-700/80 rounded-xl pl-9 pr-3 py-2.5 text-[16px] sm:text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      <div>
        <label className="text-xs font-semibold text-slate-300 block mb-1">
          {tr('Senha (caso possua senha anterior)', 'Password (if your profile has one)', 'Contraseña (si tu perfil tiene una)')}
        </label>
        <div className="relative flex items-center gap-2">
          <div className="relative flex-1 flex items-center">
            <Lock className="w-4 h-4 text-slate-500 absolute left-3" />
            <input
              type="password"
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="done"
              value={loginPassword}
              onChange={(e) => onLoginPasswordChange(e.target.value)}
              placeholder={tr('Opcional se perfil sem senha', 'Optional for passwordless profiles', 'Opcional si el perfil no tiene contraseña')}
              className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0b1220] border border-slate-700/80 rounded-xl pl-9 pr-3 py-2.5 text-[16px] sm:text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>
          {biometricAvailability.isWebAuthnSupported && (
            <button
              type="button"
              disabled={isBiometricLoading}
              onClick={() => onBiometricQuickLogin()}
              className="min-h-[44px] min-w-[44px] sm:min-h-[42px] px-3 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 flex items-center justify-center gap-1.5 text-xs font-bold transition-[background-color,border-color,color,transform,opacity] cursor-pointer shrink-0 active:scale-95 touch-manipulation"
              title={tr(`Entrar com ${biometricAvailability.biometricLabel}`, `Sign in with ${biometricAvailability.biometricLabel}`, `Entrar con ${biometricAvailability.biometricLabel}`)}
            >
              <Fingerprint className="w-4 h-4 text-emerald-400" />
              <span className="hidden sm:inline">{tr('Biometria', 'Biometrics', 'Biometría')}</span>
            </button>
          )}
        </div>
      </div>

      {biometricAvailability.isWebAuthnSupported && savedCredentials.length === 0 && (
        <label className="min-h-[44px] flex items-center gap-2.5 p-2.5 rounded-xl bg-[#0b1220] border border-slate-800 cursor-pointer hover:border-emerald-500/40 transition-colors touch-manipulation">
          <input
            type="checkbox"
            checked={enableBiometricOnLogin}
            onChange={(e) => onEnableBiometricChange(e.target.checked)}
            className="rounded accent-emerald-500 w-5 h-5 sm:w-4 sm:h-4 shrink-0 cursor-pointer"
          />
          <div className="flex items-center gap-1.5 text-xs text-slate-300">
            <Fingerprint className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>
              {tr('Ativar', 'Enable', 'Activar')} <strong className="text-white">{biometricAvailability.biometricLabel}</strong> {tr('neste aparelho para entrar sem senha nas próximas vezes', 'on this device for passwordless sign-in', 'en este dispositivo para entrar sin contraseña')}
            </span>
          </div>
        </label>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
        <button
          type="submit"
          className="w-full min-h-[44px] py-3 px-3 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/20 transition-[background-color,border-color,color,transform,opacity] flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] touch-manipulation"
        >
          <LogIn className="w-4 h-4" />
          <span>{tr('Acessar Meu Perfil', 'Access My Profile', 'Acceder a Mi Perfil')}</span>
        </button>
        <label className="w-full min-h-[44px] py-3 px-3 rounded-xl font-bold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-[background-color,border-color,color,transform,opacity] flex items-center justify-center gap-1.5 cursor-pointer text-center active:scale-[0.98] touch-manipulation">
          <Upload className="w-4 h-4 text-emerald-400" />
          <span>{tr('Restaurar Cópia Salva', 'Restore Saved Backup', 'Restaurar Copia Guardada')}</span>
          <input
            type="file"
            accept=".json"
            onChange={onImportBackup}
            className="hidden"
          />
        </label>
      </div>

      {pendingEncryptedBackup && (
        <div className="p-3.5 rounded-2xl bg-[#0b1220] border border-emerald-500/40 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
            <Lock className="w-4 h-4 shrink-0" />
            <span>{tr('Backup Criptografado Detectado', 'Encrypted Backup Detected', 'Respaldo Cifrado Detectado')}</span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="done"
              value={backupDecryptPassword}
              onChange={(e) => onBackupPasswordChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (!isDecryptingBackup && backupDecryptPassword.trim()) {
                    onDecryptBackup(e as unknown as React.FormEvent);
                  }
                }
              }}
              placeholder={tr('Digite a senha do backup...', 'Enter backup passphrase...', 'Ingresa la contraseña del respaldo...')}
              className="flex-1 min-h-[44px] sm:min-h-[42px] bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs text-white focus:outline-none focus:border-emerald-500"
            />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onCancelBackupDecrypt}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer active:scale-95 touch-manipulation"
              >
                {tr('Cancelar', 'Cancel', 'Cancelar')}
              </button>
              <button
                type="button"
                disabled={isDecryptingBackup || !backupDecryptPassword.trim()}
                onClick={(e) => onDecryptBackup(e as unknown as React.FormEvent)}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold cursor-pointer active:scale-95 touch-manipulation"
              >
                {isDecryptingBackup ? tr('Abrindo...', 'Unlocking...', 'Abriendo...') : tr('Desbloquear', 'Unlock', 'Desbloquear')}
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
};
