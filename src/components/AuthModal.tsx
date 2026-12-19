import React, { useState, useEffect, useMemo } from 'react';
import { 
  LogIn, 
  UserPlus, 
  Dumbbell, 
  Lock, 
  User, 
  Scale, 
  Ruler, 
  Zap, 
  AlertCircle, 
  Target, 
  Award, 
  Check, 
  Calendar,
  Layers,
  Hash,
  Upload,
  Fingerprint,
  ScanFace,
  Cloud,
  ExternalLink,
  ArrowLeft,
  ArrowRight
} from 'lucide-react';
import { UserProfile, GenderOption, LevelOption, FocusOption, SplitOption } from '../types/workout';
import { authStorage, calculateDefaultBudget, createDefaultBudgets } from '../utils/auth';
import { safeStorage, safeJsonParse } from '../utils/storage';
import {
  MAX_BACKUP_FILE_BYTES,
  EncryptedBackupEnvelope,
  isEncryptedBackupEnvelope,
  decryptBackupEnvelope,
} from '../utils/backupCrypto';
import { auth, loginWithGoogle } from '../services/firebaseAuth';
import {
  rebuildHistoryLogsFromSessions,
  recalculateWeeklyVolumeFromSessions,
} from '../utils/sessionRebuilder';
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

interface AuthModalProps {
  isOpen: boolean;
  onSuccess: (user: UserProfile) => void;
  onClose?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onSuccess, onClose }) => {
  const { tr } = useI18n();
  useModalBodyLock(isOpen);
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

  const savedDeviceProfiles = useMemo(() => {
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
      const res = await loginWithGoogle();

      if (res.error || !res.user) {
        setError(res.error || tr('Não foi possível entrar com o Google agora.', 'Could not sign in with Google right now.', 'No se pudo iniciar sesión con Google ahora.'));
        return;
      }

      const [{ fetchUserDataFromFirebase, syncUserProfileToCloud }, { extractTimestamp }] = await Promise.all([
        import('../services/firebase'),
        import('../services/dataIntegritySync'),
      ]);

      const gUser = res.user;
      const allUsers = authStorage.getUsers();
      const existing = allUsers.find(
        (u) => u.id === gUser.uid || (u.email && u.email.toLowerCase() === gUser.email?.toLowerCase())
      );

      if (existing) {
        const wasVisitor = Boolean(existing.isVisitor);
        const preLinkLocalTs = extractTimestamp(existing);
        const linked =
          existing.id !== gUser.uid
            ? authStorage.linkGoogleAccount(existing.id, gUser)
            : existing;
        authStorage.setActiveUserId(linked.id);
        markBiometricSessionUnlocked(linked.id, true);

        // Busca o perfil mais recente da nuvem ANTES de sobrescrever no Firestore
        let remoteExisting = null;
        try {
          remoteExisting = await fetchUserDataFromFirebase(linked.id);
        } catch (cloudErr) {
          console.warn('Falha ao consultar perfil remoto no login Google:', cloudErr);
        }

        if (remoteExisting?.profile) {
          const remoteTs = extractTimestamp(remoteExisting.profile);
          if (wasVisitor || remoteTs >= preLinkLocalTs) {
            const mergedProfile: UserProfile = {
              ...linked,
              ...remoteExisting.profile,
              id: linked.id,
              email: gUser.email || remoteExisting.profile.email || linked.email,
              isVisitor: false,
              password: '',
            };
            authStorage.updateUserPreservingPassword(mergedProfile);
            onSuccess(mergedProfile);
            return;
          }
        }

        try {
          await syncUserProfileToCloud({
            ...linked,
            updatedAt: new Date().toISOString(),
          });
        } catch (syncErr) {
          console.warn('Falha ao enviar perfil ao Firestore durante login Google:', syncErr);
        }
        onSuccess(linked);
        return;
      }

      // Tenta carregar dados do Firestore caso o usuário já tenha treinos no banco online
      let remoteData = null;
      try {
        remoteData = await fetchUserDataFromFirebase(gUser.uid);
      } catch (cloudErr) {
        console.warn('Falha ao buscar dados remotos no login Google:', cloudErr);
      }

      if (remoteData?.profile) {
        const normalizedProfile: UserProfile = {
          ...remoteData.profile,
          id: gUser.uid,
          password: '',
        };
        const rawUsers = authStorage._getRawUsers().filter((u) => u.id !== gUser.uid);
        rawUsers.push(normalizedProfile);
        authStorage.saveUsers(rawUsers);
        authStorage.setActiveUserId(normalizedProfile.id);
        markBiometricSessionUnlocked(normalizedProfile.id, true);

        const restoredRoutines = remoteData.routines || [];
        if (restoredRoutines.length > 0) {
          safeStorage.set(`alex_u_${normalizedProfile.id}_routines`, restoredRoutines);
          safeStorage.set(`alex_u_${normalizedProfile.id}_has_init_routines`, true);
        }
        const restoredSessions = remoteData.sessions || [];
        if (restoredSessions.length > 0) {
          safeStorage.set(`alex_u_${normalizedProfile.id}_sessions`, restoredSessions);
          const rebuiltHistory = rebuildHistoryLogsFromSessions(restoredSessions, restoredRoutines, normalizedProfile.id);
          safeStorage.set(`alex_u_${normalizedProfile.id}_history_logs`, rebuiltHistory);
          const rebuiltWeeklyVol = recalculateWeeklyVolumeFromSessions(restoredSessions);
          safeStorage.set(`alex_u_${normalizedProfile.id}_weekly_volume`, rebuiltWeeklyVol);
        }
        if (remoteData.measurements && remoteData.measurements.length > 0) {
          safeStorage.set(`alex_u_${normalizedProfile.id}_measurements`, remoteData.measurements);
        }

        onSuccess(normalizedProfile);
        return;
      }

      // Cria novo perfil vinculado à conta Google do usuário
      const budget = calculateDefaultBudget('intermediate', 'male');
      const nowIso = new Date().toISOString();
      const newUser: UserProfile = {
        id: gUser.uid,
        name: gUser.displayName || 'Atleta',
        username: (gUser.email?.split('@')[0] || `user_${Date.now()}`).toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 30),
        email: gUser.email || '',
        password: '',
        weightKg: 75,
        heightM: 175,
        gender: 'male',
        level: 'intermediate',
        focus: 'balanced',
        frequency: 4,
        preferredSplit: 'upper_lower',
        exercisesPerMuscle: 1,
        weeklyBudget: budget,
        muscleBudgets: createDefaultBudgets(budget, 'balanced'),
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const rawUsers = authStorage._getRawUsers().filter((u) => u.id !== newUser.id);
      rawUsers.push(newUser);
      authStorage.saveUsers(rawUsers);
      authStorage.setActiveUserId(newUser.id);
      markBiometricSessionUnlocked(newUser.id, true);
      try {
        await syncUserProfileToCloud(newUser);
      } catch (syncErr) {
        console.warn('Falha ao salvar novo perfil no Firestore:', syncErr);
      }
      onSuccess(newUser);
    } catch (err) {
      console.error('Erro inesperado no login com Google:', err);
      setError(tr('Não foi possível concluir o login com Google agora. Tente novamente.', 'Could not complete Google sign-in right now. Please try again.', 'No se pudo completar el inicio de sesión con Google ahora. Inténtalo de nuevo.'));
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

    // Perfil vinculado ao Google: exige autenticação Firebase/Google quando a sessão nuvem não está ativa
    if (isGoogleLinkedProfile(sanitizedFound) && auth.currentUser?.uid !== sanitizedFound.id) {
      await handleGoogleSignIn();
      return;
    }

    // Perfil local sem senha no navegador: respeita bloqueio biométrico ou PIN se ativo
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

  const handleAdvanceRegStep = () => {
    if (validateRegisterStep1()) {
      setRegStep(2);
    }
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
      handleAdvanceRegStep();
      return;
    }
    await executeRegister();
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
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-fadeIn"
    >
      <div className="bg-[#101828] border border-[#1e2c45] rounded-3xl w-full max-w-lg max-h-[92dvh] overflow-y-auto p-5 sm:p-6 shadow-2xl relative">
        {/* Brand Header */}
        <div className="text-center mb-4">
          <div className="w-10 h-10 mx-auto rounded-2xl bg-emerald-500 flex items-center justify-center text-slate-950 mb-2">
            <Dumbbell className="w-5 h-5 stroke-[2.5]" />
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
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
                className="min-h-[32px] py-1 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] shrink-0 inline-flex items-center gap-1"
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
            className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs flex items-center justify-center gap-2.5 transition-colors cursor-pointer shadow-sm active:scale-[0.98] disabled:opacity-60"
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
            className="w-full min-h-[42px] py-2 px-4 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/80 text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-[0.98]"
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
            className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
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
            className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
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
                  className="py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] flex items-center gap-1.5 transition-all cursor-pointer shadow"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{tr('Abrir em Nova Aba', 'Open in New Tab', 'Abrir en Nueva Pestaña')}</span>
                </a>
              )}

              <button
                type="button"
                onClick={handleQuickGuest}
                className="py-1.5 px-3 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 font-bold text-[11px] flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 text-emerald-400" />
                <span>{tr('Continuar como Visitante', 'Continue as Guest', 'Continuar como Invitado')}</span>
              </button>
            </div>
          </div>
        )}

        {/* Login Tab */}
        {tab === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-4">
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
                        {tr(`Desbloqueie com ${biometricAvailability.biometricLabel}`, `Unlock with ${biometricAvailability.biometricLabel}`, `Desbloquea con ${biometricAvailability.biometricLabel}`)}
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
                      onClick={() => handleBiometricQuickLogin(cred.userId)}
                      className="w-full py-2.5 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-xs shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.98]"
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
                  {savedDeviceProfiles.map(({ user: u, hasPassword, hasBioLock, isGoogleProfile, isProtected }) => {
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => {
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
                            handleGoogleSignIn();
                            return;
                          }
                          if (hasBioLock) {
                            handleBiometricQuickLogin(u.id, u);
                            return;
                          }
                          authStorage.setActiveUserId(u.id);
                          onSuccess(u);
                        }}
                        className="p-2.5 rounded-xl bg-[#0b1220] hover:bg-emerald-500/10 border border-slate-800 hover:border-emerald-500/40 text-left flex items-center gap-2.5 transition-all cursor-pointer group"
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
                    onClick={() => {
                      setPendingPinUser(null);
                      setPinLoginInput('');
                      setError(null);
                    }}
                    className="text-[11px] font-semibold text-slate-400 hover:text-white cursor-pointer"
                  >
                    {tr('Cancelar', 'Cancel', 'Cancelar')}
                  </button>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={pinLoginInput}
                    onChange={(e) => setPinLoginInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handlePinProfileUnlock();
                      }
                    }}
                    placeholder={tr('PIN de 4 a 6 dígitos', '4 to 6 digit PIN', 'PIN de 4 a 6 dígitos')}
                    className="flex-1 bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-center font-mono tracking-[0.25em] text-sm font-bold text-white focus:outline-none focus:border-emerald-500"
                    autoFocus
                  />
                  <button
                    type="button"
                    disabled={isVerifyingPin || pinLoginInput.length < 4}
                    onClick={handlePinProfileUnlock}
                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold cursor-pointer shrink-0"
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
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="ex: alex"
                  className="w-full min-h-[42px] bg-[#0b1220] border border-slate-700/80 rounded-xl pl-9 pr-3 py-2.5 text-[16px] sm:text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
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
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder={tr('Opcional se perfil sem senha', 'Optional for passwordless profiles', 'Opcional si el perfil no tiene contraseña')}
                    className="w-full min-h-[42px] bg-[#0b1220] border border-slate-700/80 rounded-xl pl-9 pr-3 py-2.5 text-[16px] sm:text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                {biometricAvailability.isWebAuthnSupported && (
                  <button
                    type="button"
                    disabled={isBiometricLoading}
                    onClick={() => handleBiometricQuickLogin()}
                    className="px-3 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer shrink-0 active:scale-95"
                    title={tr(`Entrar com ${biometricAvailability.biometricLabel}`, `Sign in with ${biometricAvailability.biometricLabel}`, `Entrar con ${biometricAvailability.biometricLabel}`)}
                  >
                    <Fingerprint className="w-4 h-4 text-emerald-400" />
                    <span className="hidden sm:inline">{tr('Biometria', 'Biometrics', 'Biometría')}</span>
                  </button>
                )}
              </div>
            </div>

            {biometricAvailability.isWebAuthnSupported && savedCredentials.length === 0 && (
              <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#0b1220] border border-slate-800 cursor-pointer hover:border-emerald-500/40 transition-colors">
                <input
                  type="checkbox"
                  checked={enableBiometricOnLogin}
                  onChange={(e) => setEnableBiometricOnLogin(e.target.checked)}
                  className="rounded accent-emerald-500 w-4 h-4 cursor-pointer"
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
                className="w-full py-3 px-3 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/20 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>{tr('Acessar Meu Perfil', 'Access My Profile', 'Acceder a Mi Perfil')}</span>
              </button>
              <label className="w-full py-3 px-3 rounded-xl font-bold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-all flex items-center justify-center gap-1.5 cursor-pointer text-center">
                <Upload className="w-4 h-4 text-emerald-400" />
                <span>{tr('Restaurar Cópia Salva', 'Restore Saved Backup', 'Restaurar Copia Guardada')}</span>
                <input
                  type="file"
                  accept=".json"
                  onChange={handleImportBackupAuth}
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
                    value={backupDecryptPassword}
                    onChange={(e) => setBackupDecryptPassword(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (!isDecryptingBackup && backupDecryptPassword.trim()) {
                          handleDecryptAuthBackup(e as unknown as React.FormEvent);
                        }
                      }
                    }}
                    placeholder={tr('Digite a senha do backup...', 'Enter backup passphrase...', 'Ingresa la contraseña del respaldo...')}
                    className="flex-1 min-h-[42px] bg-[#070b14] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPendingEncryptedBackup(null);
                        setBackupDecryptPassword('');
                      }}
                      className="px-3 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
                    >
                      {tr('Cancelar', 'Cancel', 'Cancelar')}
                    </button>
                    <button
                      type="button"
                      disabled={isDecryptingBackup || !backupDecryptPassword.trim()}
                      onClick={(e) => handleDecryptAuthBackup(e as unknown as React.FormEvent)}
                      className="px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      {isDecryptingBackup ? tr('Abrindo...', 'Unlocking...', 'Abriendo...') : tr('Desbloquear', 'Unlock', 'Desbloquear')}
                    </button>
                  </div>
                </div>
              </div>
            )}

          </form>
        ) : (
          /* Register Tab — Fluxo Limpo em 2 Passos */
          <form onSubmit={handleRegister} className="space-y-4">
            {/* Indicador de Progresso (Passo 1 de 2 / Passo 2 de 2) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span className="text-slate-300">
                  {regStep === 1
                    ? tr('Passo 1 de 2 · Seus dados', 'Step 1 of 2 · Your details', 'Paso 1 de 2 · Tus datos')
                    : tr('Passo 2 de 2 · Personalizar treino', 'Step 2 of 2 · Customize workout', 'Paso 2 de 2 · Personalizar entreno')}
                </span>
                <span className="text-slate-500 font-mono">{regStep}/2</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <div className="h-1 rounded-full bg-emerald-500" />
                <div className={`h-1 rounded-full transition-colors ${regStep === 2 ? 'bg-emerald-500' : 'bg-slate-800'}`} />
              </div>
            </div>

            {regStep === 1 ? (
              <div className="space-y-3.5 animate-fadeIn">
                {/* Identificação */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-xs font-semibold text-slate-300 block mb-1">
                      {tr('Nome', 'Name', 'Nombre')}
                    </label>
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder={tr('Ex: Carlos ou Camila', 'e.g. Alex or Sam', 'Ej: Carlos o Camila')}
                      className="w-full min-h-[42px] bg-[#0b1220] border border-slate-700/80 rounded-xl px-3 py-2 text-[16px] sm:text-sm text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-300 block mb-1">
                      {tr('Usuário', 'Username', 'Usuario')}
                    </label>
                    <input
                      type="text"
                      required
                      value={regUsername}
                      onChange={(e) => setRegUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                      placeholder="ex: carlos_fit"
                      className="w-full min-h-[42px] bg-[#0b1220] border border-slate-700/80 rounded-xl px-3 py-2 text-[16px] sm:text-sm text-white focus:outline-none focus:border-emerald-500 font-mono"
                    />
                  </div>
                </div>

                {/* Sexo Biológico */}
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                    {tr('Sexo Biológico', 'Biological Sex', 'Sexo Biológico')}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setRegGender('male')}
                      className={`min-h-[42px] py-2 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                        regGender === 'male'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/50'
                          : 'bg-[#0b1220] text-slate-400 border-slate-800 hover:text-white'
                      }`}
                    >
                      {tr('Masculino', 'Male', 'Masculino')}
                    </button>

                    <button
                      type="button"
                      onClick={() => setRegGender('female')}
                      className={`min-h-[42px] py-2 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                        regGender === 'female'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/50'
                          : 'bg-[#0b1220] text-slate-400 border-slate-800 hover:text-white'
                      }`}
                    >
                      {tr('Feminino', 'Female', 'Femenino')}
                    </button>
                  </div>
                </div>

                {/* Peso & Altura */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-xs font-semibold text-slate-300 block mb-1 flex items-center gap-1.5">
                      <Scale className="w-3.5 h-3.5 text-slate-400" />
                      <span>{tr('Peso (kg)', 'Weight (kg)', 'Peso (kg)')}</span>
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={20}
                      max={300}
                      required
                      value={regWeight}
                      onChange={(e) => setRegWeight(e.target.value)}
                      className="w-full min-h-[42px] bg-[#0b1220] border border-slate-700/80 rounded-xl px-3 py-2 text-center text-[16px] sm:text-sm font-mono font-bold text-white focus:outline-none focus:border-emerald-500 tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-300 block mb-1 flex items-center gap-1.5">
                      <Ruler className="w-3.5 h-3.5 text-slate-400" />
                      <span>{tr('Altura (cm)', 'Height (cm)', 'Altura (cm)')}</span>
                    </label>
                    <input
                      type="number"
                      step="1"
                      min={100}
                      max={250}
                      required
                      value={regHeight}
                      onChange={(e) => setRegHeight(e.target.value)}
                      className="w-full min-h-[42px] bg-[#0b1220] border border-slate-700/80 rounded-xl px-3 py-2 text-center text-[16px] sm:text-sm font-mono font-bold text-white focus:outline-none focus:border-emerald-500 tabular-nums"
                    />
                  </div>
                </div>

                {/* Ações do Passo 1 */}
                <div className="pt-1 space-y-2">
                  <button
                    type="submit"
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
                  >
                    <span>{tr('Próximo: Personalizar treino', 'Next: Customize workout', 'Siguiente: Personalizar entreno')}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={executeRegister}
                    className="w-full min-h-[40px] py-2 px-4 rounded-xl font-semibold text-xs text-slate-300 hover:text-white bg-slate-800/70 hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    {tr('Criar agora com treino padrão recomendado', 'Create now with recommended defaults', 'Crear ahora con plan recomendado')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3.5 animate-fadeIn">
                {/* Nível de Experiência */}
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1.5 flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5 text-slate-400" />
                    <span>{tr('Nível de Experiência', 'Experience Level', 'Nivel de Experiencia')}</span>
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'beginner' as LevelOption, label: tr('Iniciante', 'Beginner', 'Principiante') },
                      { id: 'intermediate' as LevelOption, label: tr('Intermediário', 'Intermediate', 'Intermedio') },
                      { id: 'advanced' as LevelOption, label: tr('Avançado', 'Advanced', 'Avanzado') },
                    ].map((lvl) => (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() => setRegLevel(lvl.id)}
                        className={`min-h-[40px] py-2 px-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                          regLevel === lvl.id
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/50'
                            : 'bg-[#0b1220] text-slate-400 border-slate-800 hover:text-white'
                        }`}
                      >
                        {lvl.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Foco Principal */}
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1.5 flex items-center gap-1.5">
                    <Target className="w-3.5 h-3.5 text-slate-400" />
                    <span>{tr('Foco Principal', 'Primary Focus', 'Enfoque Principal')}</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      {
                        id: 'balanced' as FocusOption,
                        label: tr('Equilíbrio Total', 'Full Balance', 'Equilibrio Total'),
                        desc: tr('Simetria para o corpo todo', 'Whole-body symmetry', 'Simetría corporal'),
                      },
                      {
                        id: 'glutes' as FocusOption,
                        label: tr('Glúteos & Pernas', 'Glutes & Legs', 'Glúteos y Piernas'),
                        desc: tr('Ênfase em inferiores', 'Lower body emphasis', 'Énfasis en piernas'),
                      },
                      {
                        id: 'strength' as FocusOption,
                        label: tr('Força & Cargas', 'Strength & Loads', 'Fuerza y Cargas'),
                        desc: tr('Compostos e progressão', 'Compound strength lifts', 'Compuestos y fuerza'),
                      },
                      {
                        id: 'v_taper' as FocusOption,
                        label: tr('Shape em V', 'V-Taper', 'Forma en V'),
                        desc: tr('Costas, ombros e peito', 'Back, shoulders & chest', 'Espalda, hombros y pecho'),
                      },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setRegFocus(opt.id)}
                        className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          regFocus === opt.id
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/50'
                            : 'bg-[#0b1220] text-slate-300 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <span className="text-xs font-bold block">{opt.label}</span>
                        <span className="text-[11px] text-slate-400 block mt-0.5 truncate">{opt.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Frequência Semanal */}
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1.5 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      <span>{tr('Frequência Semanal', 'Weekly Frequency', 'Frecuencia Semanal')}</span>
                    </span>
                    <span className="text-xs font-mono font-bold text-emerald-400 tabular-nums">
                      {regFrequency}x/{tr('sem', 'wk', 'sem')}
                    </span>
                  </label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[2, 3, 4, 5, 6].map((freq) => (
                      <button
                        key={freq}
                        type="button"
                        onClick={() => {
                          setRegFrequency(freq);
                          if (freq === 2) setRegSplit('upper_lower');
                          else if (freq === 3) setRegSplit('ppl');
                          else if (freq === 4) setRegSplit('upper_lower');
                          else if (freq === 5) setRegSplit('abcde');
                          else setRegSplit('ppl');
                        }}
                        className={`min-h-[38px] py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer tabular-nums ${
                          regFrequency === freq
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/50'
                            : 'bg-[#0b1220] text-slate-400 border-slate-800 hover:text-white'
                        }`}
                      >
                        {freq}x
                      </button>
                    ))}
                  </div>
                </div>

                {/* Divisão de Treino */}
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1.5 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-slate-400" />
                    <span>{tr('Divisão de Treino', 'Training Split', 'División de Entreno')}</span>
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {[
                      { id: 'fullbody' as SplitOption, label: 'Full Body' },
                      { id: 'upper_lower' as SplitOption, label: 'Upper/Lower' },
                      { id: 'ppl' as SplitOption, label: 'PPL' },
                      { id: 'abcde' as SplitOption, label: 'ABCDE' },
                    ].map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setRegSplit(s.id)}
                        className={`min-h-[38px] px-2 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                          regSplit === s.id
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/50'
                            : 'bg-[#0b1220] text-slate-400 border-slate-800 hover:text-white'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                {biometricAvailability.isWebAuthnSupported && (
                  <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#0b1220] border border-slate-800 cursor-pointer hover:border-slate-700 transition-colors">
                    <input
                      type="checkbox"
                      checked={enableBiometricOnRegister}
                      onChange={(e) => setEnableBiometricOnRegister(e.target.checked)}
                      className="rounded accent-emerald-500 w-4 h-4 cursor-pointer"
                    />
                    <div className="flex items-center gap-1.5 text-xs text-slate-300">
                      <Fingerprint className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>
                        {tr('Ativar', 'Enable', 'Activar')} <strong className="text-white">{biometricAvailability.biometricLabel}</strong>
                      </span>
                    </div>
                  </label>
                )}

                {/* Ações do Passo 2 */}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setRegStep(1);
                    }}
                    className="min-h-[44px] px-3.5 py-2.5 rounded-xl font-bold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>{tr('Voltar', 'Back', 'Volver')}</span>
                  </button>

                  <button
                    type="submit"
                    className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{tr('Criar Perfil & Gerar Treinos', 'Create Profile & Generate', 'Crear Perfil y Generar')}</span>
                  </button>
                </div>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
