import React, { useState, useEffect, useMemo, useId } from 'react';
import {
  LogIn,
  UserPlus,
  Dumbbell,
  Zap,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import { UserProfile, GenderOption, LevelOption, FocusOption, SplitOption } from '../types/workout';
import { authStorage, calculateDefaultBudget } from '../utils/auth';
import { safeJsonParse } from '../utils/storage';
import {
  MAX_BACKUP_FILE_BYTES,
  EncryptedBackupEnvelope,
  isEncryptedBackupEnvelope,
  decryptBackupEnvelope,
} from '../utils/backupCrypto';
import { auth } from '../services/firebaseAuth';
import {
  checkBiometricAvailability,
  getStoredBiometricCredentials,
  authenticateWithBiometrics,
  registerBiometricCredential,
  markBiometricSessionUnlocked,
  isBiometricAppLockEnabled,
  hasUserBiometricEnabled,
  hasUserPinConfigured,
  verifyUserPin,
  StoredBiometricCredential,
  BiometricAvailability,
} from '../utils/biometricAuth';
import { useI18n } from '../utils/i18n';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { executeGoogleSignInFlow } from './auth/googleSignInFlow';
import { LoginTabForm, SavedDeviceProfileItem } from './auth/LoginTabForm';
import { RegisterTabForm } from './auth/RegisterTabForm';

interface AuthModalProps {
  isOpen: boolean;
  onSuccess: (user: UserProfile) => void;
  onClose?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onSuccess, onClose }) => {
  const { tr } = useI18n();
  const titleId = useId();
  useModalBodyLock(isOpen, { onClose });
  const [tab, setTab] = useState<'login' | 'register'>(() => {
    return authStorage.hasRegisteredUsers() ? 'login' : 'register';
  });
  const [error, setError] = useState<string | null>(null);

  // Login form
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [enableBiometricOnLogin, setEnableBiometricOnLogin] = useState(false);
  const [enableBiometricOnRegister, setEnableBiometricOnRegister] = useState(false);
  const [isBiometricLoading, setIsBiometricLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [pendingEncryptedBackup, setPendingEncryptedBackup] = useState<EncryptedBackupEnvelope | null>(null);
  const [backupDecryptPassword, setBackupDecryptPassword] = useState('');
  const [isDecryptingBackup, setIsDecryptingBackup] = useState(false);
  const [pendingPinUser, setPendingPinUser] = useState<UserProfile | null>(null);
  const [pinLoginInput, setPinLoginInput] = useState('');
  const [isVerifyingPin, setIsVerifyingPin] = useState(false);

  const [biometricAvailability, setBiometricAvailability] = useState<BiometricAvailability>({
    isWebAuthnSupported: false,
    isPlatformAuthenticatorAvailable: false,
    biometricLabel: tr('Face ID / Impressão Digital', 'Face ID / Fingerprint', 'Face ID / Huella Digital'),
  });
  const [savedCredentials, setSavedCredentials] = useState<StoredBiometricCredential[]>(() =>
    getStoredBiometricCredentials()
  );

  // Register form (2-step wizard)
  const [regStep, setRegStep] = useState<1 | 2>(1);
  const [regName, setRegName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regWeight, setRegWeight] = useState('72');
  const [regHeight, setRegHeight] = useState('175');

  const [regGender, setRegGender] = useState<GenderOption>('male');
  const [regLevel, setRegLevel] = useState<LevelOption>('beginner');
  const [regFocus, setRegFocus] = useState<FocusOption>('balanced');
  const [regFrequency, setRegFrequency] = useState<number>(4);
  const [regSplit, setRegSplit] = useState<SplitOption>('upper_lower');

  useEffect(() => {
    if (!isOpen) {
      setError(null);
      setLoginPassword('');
      setRegStep(1);
      setPendingEncryptedBackup(null);
      setBackupDecryptPassword('');
      setPendingPinUser(null);
      setPinLoginInput('');
      return;
    }
    let mounted = true;
    setError(null);
    setPendingPinUser(null);
    setPinLoginInput('');
    setSavedCredentials(getStoredBiometricCredentials());
    checkBiometricAvailability().then((res) => {
      if (mounted) setBiometricAvailability(res);
    });
    return () => {
      mounted = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pendingEncryptedBackup) {
        setPendingEncryptedBackup(null);
        setBackupDecryptPassword('');
        return;
      }
      if (pendingPinUser) {
        setPendingPinUser(null);
        setPinLoginInput('');
        return;
      }
      if (onClose) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, pendingEncryptedBackup, pendingPinUser, onClose]);

  const savedDeviceProfiles = useMemo<SavedDeviceProfileItem[]>(() => {
    if (!isOpen) return [];
    return authStorage
      .getUsers()
      .filter((u) => !u.isVisitor)
      .map((u) => {
        const hasPassword = authStorage.userHasPassword(u.id);
        const hasBioLock = isBiometricAppLockEnabled(u.id);
        const isGoogleProfile =
          Boolean(u.email) && !u.isVisitor && !u.id.startsWith('user_') && !hasPassword;
        return {
          user: u,
          hasPassword,
          hasBioLock,
          isGoogleProfile,
          isProtected: hasPassword || hasBioLock,
        };
      });
  }, [isOpen, tab]);

  if (!isOpen) return null;

  const handleQuickGuest = () => {
    const guest = authStorage.createGuestUser();
    onSuccess(guest);
  };

  const isGoogleLinkedProfile = (u: UserProfile) =>
    Boolean(u.email) && !u.isVisitor && !u.id.startsWith('user_') && !authStorage.userHasPassword(u.id);

  const handleImportBackupAuth = (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    if (!file) return;
    if (file.size > MAX_BACKUP_FILE_BYTES) {
      setError(tr('Arquivo de backup muito grande (máximo 5 MB).', 'Backup file too large (max 5 MB).', 'Archivo de respaldo demasiado grande (máx. 5 MB).'));
      inputEl.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = safeJsonParse<Record<string, unknown>>(event.target?.result as string);
        if (isEncryptedBackupEnvelope(parsed)) {
          setError(null);
          setPendingEncryptedBackup(parsed);
          setBackupDecryptPassword('');
          return;
        }
        const res = authStorage.importBackupFile(parsed);
        if (res.error) {
          setError(res.error);
        } else if (res.user) {
          markBiometricSessionUnlocked(res.user.id, true);
          onSuccess(res.user);
        }
      } catch {
        setError(tr('Arquivo de backup inválido ou corrompido.', 'Invalid or corrupted backup file.', 'Archivo de respaldo inválido o dañado.'));
      } finally {
        inputEl.value = '';
      }
    };
    reader.onerror = () => {
      setError(tr('Não foi possível ler o arquivo de backup.', 'Could not read the backup file.', 'No se pudo leer el archivo de respaldo.'));
      inputEl.value = '';
    };
    reader.readAsText(file);
  };

  const handleDecryptAuthBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingEncryptedBackup) return;
    setError(null);
    setIsDecryptingBackup(true);
    try {
      const plainJson = await decryptBackupEnvelope(pendingEncryptedBackup, backupDecryptPassword);
      const parsed = safeJsonParse<Record<string, unknown>>(plainJson);
      const res = authStorage.importBackupFile(parsed);
      if (res.error) {
        setError(res.error);
      } else if (res.user) {
        setPendingEncryptedBackup(null);
        setBackupDecryptPassword('');
        markBiometricSessionUnlocked(res.user.id, true);
        onSuccess(res.user);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : undefined;
      setError(msg || tr('Senha incorreta ou backup inválido.', 'Wrong passphrase or invalid backup.', 'Contraseña incorrecta o respaldo inválido.'));
    } finally {
      setIsDecryptingBackup(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setIsGoogleLoading(true);
    try {
      const result = await executeGoogleSignInFlow(tr);
      if (result.error) {
        setError(result.error);
      } else if (result.user) {
        onSuccess(result.user);
      }
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleBiometricQuickLogin = async (targetUserId?: string, fallbackProfile?: UserProfile) => {
    setError(null);
    const hasBio = targetUserId ? hasUserBiometricEnabled(targetUserId) : savedCredentials.length > 0;
    const hasPin = targetUserId ? hasUserPinConfigured(targetUserId) : false;

    if (targetUserId && !hasBio && hasPin) {
      const targetUser =
        fallbackProfile || authStorage.getUsers().find((u) => u.id === targetUserId) || null;
      if (targetUser) {
        setPendingPinUser(targetUser);
        setPinLoginInput('');
        return;
      }
    }

    setIsBiometricLoading(true);
    const res = await authenticateWithBiometrics({
      userId: targetUserId,
      username: !targetUserId && loginUsername.trim() ? loginUsername.trim() : undefined,
    });
    setIsBiometricLoading(false);

    if (!res.success || !res.user) {
      if (targetUserId && hasPin) {
        const targetUser =
          fallbackProfile || authStorage.getUsers().find((u) => u.id === targetUserId) || null;
        if (targetUser) {
          setPendingPinUser(targetUser);
          setPinLoginInput('');
        }
      }
      setError(res.error || tr('Não foi possível validar sua biometria.', 'Could not verify your biometrics.', 'No se pudo verificar tu biometría.'));
      return;
    }

    setPendingPinUser(null);
    setPinLoginInput('');
    markBiometricSessionUnlocked(res.user.id, true);
    onSuccess(res.user);
  };

  const handlePinProfileUnlock = async () => {
    if (!pendingPinUser) return;
    setError(null);
    if (!/^\d{4,6}$/.test(pinLoginInput)) {
      setError(tr('Digite seu PIN de 4 a 6 dígitos.', 'Enter your 4 to 6 digit PIN.', 'Ingresa tu PIN de 4 a 6 dígitos.'));
      return;
    }
    setIsVerifyingPin(true);
    const res = await verifyUserPin(pendingPinUser.id, pinLoginInput);
    setIsVerifyingPin(false);

    if (res.valid) {
      const unlockedUser = pendingPinUser;
      setPendingPinUser(null);
      setPinLoginInput('');
      authStorage.setActiveUserId(unlockedUser.id);
      markBiometricSessionUnlocked(unlockedUser.id, true);
      onSuccess(unlockedUser);
      return;
    }

    setPinLoginInput('');
    if (res.blocked && res.remainingSec) {
      setError(
        tr(
          `Muitas tentativas incorretas. Aguarde ${res.remainingSec}s para tentar novamente.`,
          `Too many failed attempts. Wait ${res.remainingSec}s to try again.`,
          `Demasiados intentos fallidos. Espera ${res.remainingSec}s para intentarlo de nuevo.`
        )
      );
    } else {
      setError(tr('PIN incorreto. Tente novamente.', 'Incorrect PIN. Please try again.', 'PIN incorrecto. Inténtalo de nuevo.'));
    }
  };

  const handleSelectSavedProfile = ({ user: u, hasPassword, hasBioLock, isGoogleProfile }: SavedDeviceProfileItem) => {
    setError(null);
    if (hasPassword) {
      setLoginUsername(u.username);
      setLoginPassword('');
      setError(
        tr(
          `O perfil @${u.username} é protegido. Digite sua senha ou use a biometria para entrar.`,
          `Profile @${u.username} is protected. Enter your password or use biometrics to sign in.`,
          `El perfil @${u.username} está protegido. Ingresa tu contraseña o usa biometría para entrar.`
        )
      );
      return;
    }
    if (isGoogleProfile && auth.currentUser?.uid !== u.id) {
      void handleGoogleSignIn();
      return;
    }
    if (hasBioLock) {
      void handleBiometricQuickLogin(u.id, u);
      return;
    }
    authStorage.setActiveUserId(u.id);
    onSuccess(u);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanUsername = loginUsername.trim().toLowerCase();
    if (!cleanUsername) {
      setError(tr('Informe seu nome de usuário.', 'Enter your username.', 'Ingresa tu nombre de usuario.'));
      return;
    }
    const accountInfo = authStorage.getLoginAccountInfo(cleanUsername);
    if (!accountInfo) {
      setError(tr('Usuário não encontrado neste aparelho.', 'User not found on this device.', 'Usuario no encontrado en este dispositivo.'));
      return;
    }

    const { user: sanitizedFound, hasPassword } = accountInfo;
    if (hasPassword) {
      const res = authStorage.login(cleanUsername, loginPassword);
      if (res.error) {
        setError(res.error);
        return;
      }
      if (res.user) {
        markBiometricSessionUnlocked(res.user.id, true);
        if (enableBiometricOnLogin && biometricAvailability.isWebAuthnSupported) {
          await registerBiometricCredential(res.user);
        }
        onSuccess(res.user);
      }
      return;
    }

    if (isGoogleLinkedProfile(sanitizedFound) && auth.currentUser?.uid !== sanitizedFound.id) {
      await handleGoogleSignIn();
      return;
    }

    if (isBiometricAppLockEnabled(sanitizedFound.id)) {
      await handleBiometricQuickLogin(sanitizedFound.id, sanitizedFound);
      return;
    }

    authStorage.setActiveUserId(sanitizedFound.id);
    if (enableBiometricOnLogin && biometricAvailability.isWebAuthnSupported) {
      await registerBiometricCredential(sanitizedFound);
    }
    onSuccess(sanitizedFound);
  };

  const validateRegisterStep1 = (): boolean => {
    setError(null);
    if (regName.trim().length < 2) {
      setError(tr('Informe seu nome (mínimo 2 caracteres).', 'Enter your name (min 2 characters).', 'Ingresa tu nombre (mínimo 2 caracteres).'));
      return false;
    }
    if (regUsername.trim().length < 3) {
      setError(tr('Escolha um nome de usuário com pelo menos 3 caracteres.', 'Choose a username with at least 3 characters.', 'Elige un nombre de usuario de al menos 3 caracteres.'));
      return false;
    }
    const parsedWeight = parseFloat(regWeight.replace(',', '.'));
    const parsedHeight = parseInt(regHeight, 10);
    if (!Number.isFinite(parsedWeight) || parsedWeight < 20 || parsedWeight > 300) {
      setError(tr('Informe um peso corporal válido entre 20 kg e 300 kg.', 'Enter a valid body weight between 20 kg and 300 kg.', 'Ingresa un peso corporal válido entre 20 kg y 300 kg.'));
      return false;
    }
    if (!Number.isFinite(parsedHeight) || parsedHeight < 100 || parsedHeight > 250) {
      setError(tr('Informe uma altura válida entre 100 cm e 250 cm.', 'Enter a valid height between 100 cm and 250 cm.', 'Ingresa una altura válida entre 100 cm y 250 cm.'));
      return false;
    }
    return true;
  };

  const executeRegister = async () => {
    if (!validateRegisterStep1()) {
      setRegStep(1);
      return;
    }

    const parsedWeight = parseFloat(regWeight.replace(',', '.'));
    const parsedHeight = parseInt(regHeight, 10);
    const calculatedBudget = calculateDefaultBudget(regLevel, regGender);

    const res = authStorage.register({
      name: regName,
      username: regUsername,
      password: '',
      weightKg: parsedWeight,
      heightM: parsedHeight,
      gender: regGender,
      level: regLevel,
      focus: regFocus,
      frequency: regFrequency,
      preferredSplit: regSplit,
      exercisesPerMuscle: 1,
      weeklyBudget: calculatedBudget,
    });

    if (res.error) {
      setError(res.error);
      return;
    }

    if (res.user) {
      markBiometricSessionUnlocked(res.user.id, true);
      if (enableBiometricOnRegister && biometricAvailability.isWebAuthnSupported) {
        await registerBiometricCredential(res.user);
      }
      onSuccess(res.user);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (regStep === 1) {
      if (validateRegisterStep1()) {
        setRegStep(2);
      }
      return;
    }
    await executeRegister();
  };

  const handleFrequencyChange = (freq: number) => {
    setRegFrequency(freq);
    if (freq === 2) setRegSplit('upper_lower');
    else if (freq === 3) setRegSplit('ppl');
    else if (freq === 4) setRegSplit('upper_lower');
    else if (freq === 5) setRegSplit('abcde');
    else setRegSplit('ppl');
  };

  const isIOSStandalone =
    typeof window !== 'undefined' &&
    (/iphone|ipad|ipod/i.test(window.navigator.userAgent) ||
      (/macintosh/i.test(window.navigator.userAgent) && window.navigator.maxTouchPoints > 1)) &&
    ((window.navigator as unknown as { standalone?: boolean }).standalone === true ||
      window.matchMedia('(display-mode: standalone)').matches);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-center justify-center pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] bg-black/90 sm:bg-black/85 sm:backdrop-blur-md animate-fadeIn"
    >
      <div className="bg-[#101828] border border-[#1e2c45] rounded-3xl w-full max-w-lg max-h-[92dvh] overflow-y-auto overscroll-contain p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 shadow-2xl relative">
        {/* Brand Header */}
        <div className="text-center mb-4">
          <div className="w-10 h-10 mx-auto rounded-2xl bg-emerald-500 flex items-center justify-center text-slate-950 mb-2">
            <Dumbbell className="w-5 h-5 stroke-[2.5]" />
          </div>
          <h2 id={titleId} className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
            MeuTreino Pro
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {tr('Treinos e cargas sob medida para o seu objetivo', 'Workouts and loads tailored to your goal', 'Entrenos y cargas a medida para tu objetivo')}
          </p>
        </div>

        {/* Google One-Click Login & Guest Quick Access */}
        <div className="mb-4 space-y-2">
          {typeof window !== 'undefined' && window.self !== window.top && (
            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[11px] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="font-bold text-amber-300 block">{tr('Login com Google', 'Google Sign-In', 'Iniciar sesión con Google')}</span>
                <span className="text-[11px] text-amber-200/80">{tr('Abra em uma nova aba para entrar com sua conta Google.', 'Open in a new tab to sign in with your Google account.', 'Abre en una nueva pestaña para entrar con tu cuenta de Google.')}</span>
              </div>
              <a
                href={typeof window !== 'undefined' ? window.location.href : '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] sm:min-h-[32px] py-1.5 sm:py-1 px-3 sm:px-2.5 rounded-xl sm:rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-[11px] shrink-0 inline-flex items-center gap-1 active:scale-95 touch-manipulation"
              >
                <ExternalLink className="w-3 h-3" />
                <span>{tr('Abrir Nova Aba', 'Open New Tab', 'Abrir Nueva Pestaña')}</span>
              </a>
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isGoogleLoading}
            className="w-full min-h-[46px] sm:min-h-[44px] py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs flex items-center justify-center gap-2.5 transition-colors cursor-pointer shadow-sm active:scale-[0.98] disabled:opacity-60 touch-manipulation"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
            </svg>
            <span>
              {isGoogleLoading
                ? tr('Conectando ao Google...', 'Connecting to Google...', 'Conectando con Google...')
                : tr('Continuar com Google', 'Continue with Google', 'Continuar con Google')}
            </span>
          </button>

          {isIOSStandalone && (
            <p className="text-[11px] text-slate-500 text-center truncate px-1">
              {tr(
                'No iPhone instalado, o Google abre no Safari.',
                'On installed iOS apps, Google sign-in opens Safari.',
                'En iPhone instalado, Google se abre en Safari.'
              )}
            </p>
          )}

          <button
            type="button"
            onClick={handleQuickGuest}
            className="w-full min-h-[44px] py-2 px-4 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/80 text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-[0.98] touch-manipulation"
          >
            <Zap className="w-3.5 h-3.5 text-emerald-400" />
            <span>{tr('Testar sem conta (visitante)', 'Try without an account (guest)', 'Probar sin cuenta (invitado)')}</span>
          </button>
        </div>

        {/* Segmented Tab Control */}
        <div className="grid grid-cols-2 p-1 bg-[#0b1220] rounded-xl border border-slate-800 mb-4">
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setRegStep(1);
              setError(null);
            }}
            className={`min-h-[44px] sm:min-h-[38px] py-2 text-xs font-bold rounded-lg transition-[background-color,border-color,color,transform,opacity] flex items-center justify-center gap-1.5 select-none cursor-pointer active:scale-95 touch-manipulation ${
              tab === 'login'
                ? 'bg-emerald-500 text-slate-950 font-extrabold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{tr('Entrar', 'Sign In', 'Entrar')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setRegStep(1);
              setError(null);
            }}
            className={`min-h-[44px] sm:min-h-[38px] py-2 text-xs font-bold rounded-lg transition-[background-color,border-color,color,transform,opacity] flex items-center justify-center gap-1.5 select-none cursor-pointer active:scale-95 touch-manipulation ${
              tab === 'register'
                ? 'bg-emerald-500 text-slate-950 font-extrabold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{tr('Criar Perfil', 'Create Profile', 'Crear Perfil')}</span>
          </button>
        </div>

        {/* Error message */}
        {error && (
          <div className="p-3.5 mb-4 rounded-2xl bg-rose-950/40 border border-rose-900/60 text-rose-300 text-xs space-y-2.5">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
              <div className="flex-1 min-w-0">
                <span className="font-semibold text-rose-200">{error}</span>
              </div>
            </div>

            <div className="pt-1 flex flex-wrap gap-2">
              {typeof window !== 'undefined' && window.self !== window.top && (
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] sm:min-h-[36px] py-1.5 px-3 rounded-xl sm:rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-[11px] flex items-center gap-1.5 transition-[background-color,border-color,color,transform,opacity] cursor-pointer shadow active:scale-95 touch-manipulation"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{tr('Abrir em Nova Aba', 'Open in New Tab', 'Abrir en Nueva Pestaña')}</span>
                </a>
              )}

              <button
                type="button"
                onClick={handleQuickGuest}
                className="min-h-[44px] sm:min-h-[36px] py-1.5 px-3 rounded-xl sm:rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 font-bold text-xs sm:text-[11px] flex items-center gap-1.5 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-95 touch-manipulation"
              >
                <Zap className="w-3.5 h-3.5 text-emerald-400" />
                <span>{tr('Continuar como Visitante', 'Continue as Guest', 'Continuar como Invitado')}</span>
              </button>
            </div>
          </div>
        )}

        {tab === 'login' ? (
          <LoginTabForm
            loginUsername={loginUsername}
            loginPassword={loginPassword}
            enableBiometricOnLogin={enableBiometricOnLogin}
            isBiometricLoading={isBiometricLoading}
            biometricAvailability={biometricAvailability}
            savedCredentials={savedCredentials}
            savedDeviceProfiles={savedDeviceProfiles}
            pendingPinUser={pendingPinUser}
            pinLoginInput={pinLoginInput}
            isVerifyingPin={isVerifyingPin}
            pendingEncryptedBackup={pendingEncryptedBackup}
            backupDecryptPassword={backupDecryptPassword}
            isDecryptingBackup={isDecryptingBackup}
            onLoginUsernameChange={setLoginUsername}
            onLoginPasswordChange={setLoginPassword}
            onEnableBiometricChange={setEnableBiometricOnLogin}
            onSubmit={handleLogin}
            onBiometricQuickLogin={handleBiometricQuickLogin}
            onSelectSavedProfile={handleSelectSavedProfile}
            onPinInputChange={setPinLoginInput}
            onCancelPin={() => {
              setPendingPinUser(null);
              setPinLoginInput('');
              setError(null);
            }}
            onPinUnlock={handlePinProfileUnlock}
            onImportBackup={handleImportBackupAuth}
            onBackupPasswordChange={setBackupDecryptPassword}
            onCancelBackupDecrypt={() => {
              setPendingEncryptedBackup(null);
              setBackupDecryptPassword('');
            }}
            onDecryptBackup={handleDecryptAuthBackup}
          />
        ) : (
          <RegisterTabForm
            regStep={regStep}
            regName={regName}
            regUsername={regUsername}
            regWeight={regWeight}
            regHeight={regHeight}
            regGender={regGender}
            regLevel={regLevel}
            regFocus={regFocus}
            regFrequency={regFrequency}
            regSplit={regSplit}
            enableBiometricOnRegister={enableBiometricOnRegister}
            biometricAvailability={biometricAvailability}
            onNameChange={setRegName}
            onUsernameChange={setRegUsername}
            onWeightChange={setRegWeight}
            onHeightChange={setRegHeight}
            onGenderChange={setRegGender}
            onLevelChange={setRegLevel}
            onFocusChange={setRegFocus}
            onFrequencyChange={handleFrequencyChange}
            onSplitChange={setRegSplit}
            onEnableBiometricChange={setEnableBiometricOnRegister}
            onBackToStep1={() => {
              setError(null);
              setRegStep(1);
            }}
            onExecuteQuickRegister={executeRegister}
            onSubmit={handleRegister}
          />
        )}
      </div>
    </div>
  );
};
