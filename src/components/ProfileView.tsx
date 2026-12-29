/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  Heart,
  ChevronDown,
  Target,
  Scale,
  SlidersHorizontal,
  Dumbbell,
  ChevronRight,
} from 'lucide-react';
import { GenderOption } from '../types/workout';
import { authStorage } from '../utils/auth';
import { useI18n } from '../utils/i18n';
import { formatWeight, useWeightUnit } from '../utils/weightUnit';
import { useExperienceMode } from '../utils/experienceMode';
import { auth, loginWithGoogle } from '../services/firebaseAuth';
import { markBiometricSessionUnlocked } from '../utils/biometricSession';
import { soundManager } from '../utils/audio';
import { logger } from '../utils/logger';
const DonationModal = React.lazy(() =>
  import('./DonationModal').then((m) => ({ default: m.DonationModal }))
);
const CustomExercisesModal = React.lazy(() =>
  import('./CustomExercisesModal').then((m) => ({ default: m.CustomExercisesModal }))
);
const CsvWorkoutImportModal = React.lazy(() =>
  import('./CsvWorkoutImportModal').then((m) => ({ default: m.CsvWorkoutImportModal }))
);
import { getStoredCustomExercises } from '../utils/customExercisesStorage';
import {
  ProfileViewProps,
  ProfileHeaderCard,
  BodyMetricsForm,
  WeeklyVolumeCard,
  CollapsiblePreferences,
} from './profile';
import { ProfileBackupHealthSection } from './profile/ProfileBackupHealthSection';

type ProfileAccordionSection = 'goals' | 'body' | 'backup' | null;

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  sessions,
  onUpdateUser,
  onLogout,
  onLockAppNow,
  onOpenVolumeBudget,
  onExportBackup,
  onImportBackup,
  onViewSummary,
  onClearHistory,
}) => {
  const { t, tr } = useI18n();
  const [weightUnit] = useWeightUnit();
  const { mode: experienceMode, isEssential, setMode: setExperienceMode } = useExperienceMode();

  // Acordeão ativo (recolhido por padrão para minimizar rolagem)
  const [openSection, setOpenSection] = useState<ProfileAccordionSection>(null);
  const toggleSection = (section: Exclude<ProfileAccordionSection, null>) => {
    soundManager.vibrate(8);
    setOpenSection((curr) => (curr === section ? null : section));
  };

  // Personal metrics state
  const [name, setName] = useState(user.name);
  const [weightKg, setWeightKg] = useState(user.weightKg);
  const initialHeightCm =
    user.heightM > 3 ? Math.round(user.heightM) : Math.round((user.heightM || 1.75) * 100);
  const [heightCm, setHeightCm] = useState<number>(initialHeightCm);
  const [age, setAge] = useState<number>(user.age || 28);
  const [bodyFatPercent, setBodyFatPercent] = useState<number | undefined>(user.bodyFatPercent);
  const [gender, setGender] = useState<GenderOption>(user.gender || 'male');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const savedSuccessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (savedSuccessTimerRef.current) {
        clearTimeout(savedSuccessTimerRef.current);
      }
    };
  }, []);

  // Sync form values when profile changes externally (e.g. cloud sync or account switch)
  useEffect(() => {
    setName(user.name);
    setWeightKg(user.weightKg);
    setHeightCm(user.heightM > 3 ? Math.round(user.heightM) : Math.round((user.heightM || 1.75) * 100));
    setAge(user.age || 28);
    setBodyFatPercent(user.bodyFatPercent);
    setGender(user.gender || 'male');
  }, [user.id, user.name, user.weightKg, user.heightM, user.age, user.bodyFatPercent, user.gender]);

  // Platform authentication & Google linking state
  const [isLinkingGoogle, setIsLinkingGoogle] = useState(false);
  const [linkGoogleError, setLinkGoogleError] = useState<string | null>(null);
  const [isDonationOpen, setIsDonationOpen] = useState(false);
  const [isCustomExercisesOpen, setIsCustomExercisesOpen] = useState(false);
  const [isCsvImportOpen, setIsCsvImportOpen] = useState(false);

  // Reset transient panels/secrets when active profile changes
  useEffect(() => {
    setOpenSection(null);
    setLinkGoogleError(null);
    setSavedSuccess(false);
  }, [user.id]);

  // IMC (BMI) calculation — formulário editável
  const heightMeters = heightCm > 0 ? (heightCm > 3 ? heightCm / 100 : heightCm) : 0;
  const imcNum = heightMeters > 0 ? weightKg / (heightMeters * heightMeters) : 0;
  const imcStr = imcNum > 0 ? imcNum.toFixed(1) : '0';

  // Métricas salvas (para o cartão de cabeçalho não exibir valores ainda não salvos)
  const savedHeightCm =
    user.heightM > 3 ? Math.round(user.heightM) : Math.round((user.heightM || 1.75) * 100);
  const savedHeightM = savedHeightCm > 0 ? savedHeightCm / 100 : 0;
  const savedImcNum = savedHeightM > 0 ? user.weightKg / (savedHeightM * savedHeightM) : 0;
  const savedImcStr = savedImcNum > 0 ? savedImcNum.toFixed(1) : '0';

  const getBMICategory = (bmi: number) => {
    if (bmi === 0) return { label: '-', color: 'text-slate-400' };
    if (bmi < 18.5) return { label: t.bmiUnderweight, color: 'text-amber-300' };
    if (bmi < 25) return { label: t.bmiNormal, color: 'text-emerald-400' };
    if (bmi < 30) return { label: t.bmiOverweight, color: 'text-amber-400' };
    return { label: t.bmiObese, color: 'text-rose-400' };
  };

  const bmiCat = getBMICategory(imcNum);
  const savedBmiCat = getBMICategory(savedImcNum);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const safeWeight = Math.min(300, Math.max(20, Number(weightKg) || user.weightKg || 70));
    const safeHeight = Math.min(250, Math.max(100, Number(heightCm) || 175));
    const safeAge = Math.min(100, Math.max(12, Number(age) || 25));
    const safeBodyFat =
      bodyFatPercent !== undefined && Number.isFinite(bodyFatPercent)
        ? Math.min(60, Math.max(3, bodyFatPercent))
        : undefined;
    const updated = authStorage.updateProfile(user.id, {
      name: name.trim() || user.name,
      weightKg: safeWeight,
      heightM: safeHeight,
      age: safeAge,
      bodyFatPercent: safeBodyFat,
      gender,
    });
    if (updated) {
      onUpdateUser(updated);
      setSavedSuccess(true);
      if (savedSuccessTimerRef.current) {
        clearTimeout(savedSuccessTimerRef.current);
      }
      savedSuccessTimerRef.current = setTimeout(() => {
        savedSuccessTimerRef.current = null;
        setSavedSuccess(false);
      }, 2200);
    }
  };

  const handleConnectGoogle = async () => {
    setLinkGoogleError(null);
    setIsLinkingGoogle(true);
    try {
      const res = await loginWithGoogle();
      if (res.error || !res.user) {
        setLinkGoogleError(
          res.error ||
            tr(
              'Falha ao autenticar com o Google.',
              'Failed to authenticate with Google.',
              'Error al autenticar con Google.'
            )
        );
        return;
      }

      const [{ fetchUserDataFromFirebase, syncUserProfileToCloud }, { extractTimestamp }] = await Promise.all([
        import('../services/firebase'),
        import('../services/dataIntegritySync'),
      ]);
      const wasVisitor = Boolean(user.isVisitor);
      const preLinkLocalTs = extractTimestamp(user);
      const linkedProfile = authStorage.linkGoogleAccount(user.id, res.user);
      markBiometricSessionUnlocked(linkedProfile.id, true);
      try {
        const remoteData = await fetchUserDataFromFirebase(linkedProfile.id);
        if (remoteData?.profile) {
          const remoteTs = extractTimestamp(remoteData.profile);
          if (wasVisitor || remoteTs >= preLinkLocalTs) {
            const mergedProfile = {
              ...linkedProfile,
              ...remoteData.profile,
              id: linkedProfile.id,
              email: res.user.email || remoteData.profile.email || linkedProfile.email,
              isVisitor: false,
              password: '',
            };
            authStorage.updateUserPreservingPassword(mergedProfile);
            onUpdateUser(mergedProfile);
            return;
          }
        }
        const synced = await syncUserProfileToCloud({
          ...linkedProfile,
          updatedAt: new Date().toISOString(),
        });
        if (!synced) {
          setLinkGoogleError(
            tr(
              'Conta vinculada localmente, mas houve falha na sincronização com a nuvem. Tente sincronizar novamente em instantes.',
              'Account linked locally, but cloud sync failed. Try syncing again shortly.',
              'Cuenta vinculada localmente, pero falló la sincronización en la nube. Intenta sincronizar de nuevo en unos instantes.'
            )
          );
        }
      } catch (cloudErr) {
        logger.warn('Falha ao sincronizar conta vinculada com a nuvem:', cloudErr);
        setLinkGoogleError(
          tr(
            'Conta vinculada localmente, mas houve falha na sincronização com a nuvem. Tente sincronizar novamente em instantes.',
            'Account linked locally, but cloud sync failed. Try syncing again shortly.',
            'Cuenta vinculada localmente, pero falló la sincronización en la nube. Intenta sincronizar de nuevo en unos instantes.'
          )
        );
      }
      onUpdateUser(linkedProfile);
    } catch {
      setLinkGoogleError(
        tr(
          'Não foi possível conectar com o Google agora.',
          'Could not connect with Google right now.',
          'No se pudo conectar con Google ahora.'
        )
      );
    } finally {
      setIsLinkingGoogle(false);
    }
  };

  return (
    <div className="space-y-4 animate-fadeIn pb-[max(6.5rem,calc(5.5rem+env(safe-area-inset-bottom)))] sm:pb-20 w-full max-w-full min-w-0 touch-pan-y">
      {/* 1. Cartão Resumo do Perfil */}
      <div className="bg-[#0e1628] border border-slate-800/80 rounded-3xl p-5 sm:p-6 shadow-sm relative overflow-hidden">
        <ProfileHeaderCard
          user={user}
          onLogout={onLogout}
          onOpenDonation={() => setIsDonationOpen(true)}
          isLinkingGoogle={isLinkingGoogle}
          linkGoogleError={linkGoogleError}
          onConnectGoogle={handleConnectGoogle}
        />

        {/* Resumo rápido em grade 2x2 no mobile (360px) e 4 colunas no desktop */}
        <div className="mt-4 pt-2 border-t border-slate-800/70 grid grid-cols-2 sm:grid-cols-4 text-center">
          <div className="px-2 py-2 sm:py-1 border-r border-b sm:border-b-0 border-slate-800/75">
            <span className="text-xs font-medium text-slate-400 block truncate">{t.profile.weightInputLabel}</span>
            <strong className="text-base font-mono font-extrabold text-white tabular-nums tracking-tight mt-0.5 block">
              {formatWeight(user.weightKg, weightUnit)}
            </strong>
          </div>
          <div className="px-2 py-2 sm:py-1 border-b sm:border-b-0 sm:border-r border-slate-800/75">
            <span className="text-xs font-medium text-slate-400 block truncate">{t.profile.heightInputLabel}</span>
            <strong className="text-base font-mono font-extrabold text-white tabular-nums tracking-tight mt-0.5 block">
              {savedHeightCm}cm
            </strong>
          </div>
          <div className="px-2 py-2 sm:py-1 border-r border-slate-800/75">
            <span className="text-xs font-medium text-slate-400 block truncate">{t.bmiLabel}</span>
            <strong className={`text-base font-mono font-extrabold tabular-nums tracking-tight mt-0.5 block ${savedBmiCat.color}`}>
              {savedImcStr}
            </strong>
          </div>
          <div className="px-2 py-2 sm:py-1">
            <span className="text-xs font-medium text-slate-400 block truncate">{t.kpiWeeklyTarget}</span>
            <strong className="text-base font-mono font-extrabold text-emerald-400 tabular-nums tracking-tight mt-0.5 block">
              {user.weeklyBudget || 90} {t.common.setsShort}
            </strong>
          </div>
        </div>
      </div>

      {/* 1.5 Modo de Experiência: Essencial vs. Avançado */}
      <section
        aria-label={tr('Modo de interface', 'Interface mode', 'Modo de interfaz')}
        className="bg-[#0e1628] border border-slate-800/80 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-800/80 text-emerald-400 border border-slate-700/75 flex items-center justify-center shrink-0 mt-0.5">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white tracking-tight">
                {tr('Modo de Interface', 'Interface Mode', 'Modo de Interfaz')}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {isEssential
                  ? tr(
                      'Foco no treino: exibe apenas o essencial para registrar séries mais rápido.',
                      'Workout focus: shows only essentials for faster set logging.',
                      'Enfoque en el entreno: muestra solo lo esencial para registrar series más rápido.'
                    )
                  : tr(
                      'Completo: periodização, 1RM, metas de volume semanal, biometria e backup.',
                      'Full mode: periodization, 1RM, weekly volume goals, biometrics and backup.',
                      'Completo: periodización, 1RM, metas de volumen semanal, biometría y respaldo.'
                    )}
              </p>
            </div>
          </div>

          <div
            role="group"
            aria-label={tr('Selecionar modo de interface', 'Select interface mode', 'Seleccionar modo de interfaz')}
            className="relative grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#090f1d] border border-slate-800/80 shrink-0 sm:min-w-[210px]"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-lg bg-emerald-500 shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] will-change-transform"
              style={{
                transform: experienceMode === 'advanced' ? 'translate3d(100%, 0, 0)' : 'translate3d(0, 0, 0)',
              }}
            />
            <button
              type="button"
              aria-pressed={experienceMode === 'essential'}
              onClick={() => {
                if (experienceMode !== 'essential') soundManager.vibrate(8);
                setExperienceMode('essential');
                if (openSection === 'goals' || openSection === 'backup') {
                  setOpenSection(null);
                }
              }}
              className={`relative z-10 min-h-[44px] sm:min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.97] touch-manipulation ${
                experienceMode === 'essential'
                  ? 'text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {tr('Essencial', 'Essential', 'Esencial')}
            </button>
            <button
              type="button"
              aria-pressed={experienceMode === 'advanced'}
              onClick={() => {
                if (experienceMode !== 'advanced') soundManager.vibrate(8);
                setExperienceMode('advanced');
              }}
              className={`relative z-10 min-h-[44px] sm:min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.97] touch-manipulation ${
                experienceMode === 'advanced'
                  ? 'text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {tr('Avançado', 'Advanced', 'Avanzado')}
            </button>
          </div>
        </div>
      </section>

      {/* 2. Metas & Medidas Corporais (Lista Agrupada Nativa) */}
      <div className="space-y-4">
        <div className="native-list-group bg-[#0e1628] border border-slate-800/80 rounded-2xl divide-y divide-slate-800/75 shadow-sm overflow-hidden">
          {/* Linha 1: Minhas Metas (oculta no Modo Essencial) */}
          {!isEssential && onOpenVolumeBudget && (
            <div>
              <button
                type="button"
                aria-expanded={openSection === 'goals'}
                onClick={() => toggleSection('goals')}
                className="w-full min-h-[60px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 active:bg-slate-800/55 transition-colors cursor-pointer touch-manipulation"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-slate-800/80 text-emerald-400 border border-slate-700/75 flex items-center justify-center shrink-0">
                    <Target className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
                      {t.profile.weeklyVolumeCardTitle}
                    </h2>
                    <p className="text-xs text-slate-400 truncate mt-0.5">
                      {user.weeklyBudget || 90} {t.common.setsShort} · {t.profile.weeklyVolumeCardSubtitle}
                    </p>
                  </div>
                </div>
                <div className="text-slate-400 shrink-0 p-1">
                  <ChevronDown
                    className={`w-4 h-4 transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                      openSection === 'goals' ? 'rotate-180 text-slate-200' : ''
                    }`}
                  />
                </div>
              </button>

              {openSection === 'goals' && (
                <div className="px-4 sm:px-5 pb-5 pt-4 border-t border-slate-800/70 bg-[#0a101d]/60 animate-accordionOpen">
                  <WeeklyVolumeCard
                    user={user}
                    onOpenVolumeBudget={onOpenVolumeBudget}
                    embedded
                  />
                </div>
              )}
            </div>
          )}

          {/* Linha 2: Medidas Corporais */}
          <div>
            <button
              type="button"
              aria-expanded={openSection === 'body'}
              onClick={() => toggleSection('body')}
              className="w-full min-h-[60px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 active:bg-slate-800/55 transition-colors cursor-pointer touch-manipulation"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-800/80 text-emerald-400 border border-slate-700/75 flex items-center justify-center shrink-0">
                  <Scale className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
                    {t.profile.bodyMetricsTitle}
                  </h2>
                  <p className="text-xs text-slate-400 truncate mt-0.5">
                    {formatWeight(user.weightKg, weightUnit)} · {savedHeightCm}cm · {t.bmiLabel} {savedImcStr} ({savedBmiCat.label})
                  </p>
                </div>
              </div>
              <div className="text-slate-400 shrink-0 p-1">
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                    openSection === 'body' ? 'rotate-180 text-slate-200' : ''
                  }`}
                />
              </div>
            </button>

            {openSection === 'body' && (
              <div className="px-4 sm:px-5 pb-5 pt-2 border-t border-slate-800/70 bg-[#0a101d]/60 animate-accordionOpen">
                <BodyMetricsForm
                  name={name}
                  setName={setName}
                  weightKg={weightKg}
                  setWeightKg={setWeightKg}
                  heightCm={heightCm}
                  setHeightCm={setHeightCm}
                  age={age}
                  setAge={setAge}
                  bodyFatPercent={bodyFatPercent}
                  setBodyFatPercent={setBodyFatPercent}
                  gender={gender}
                  setGender={setGender}
                  imcStr={imcStr}
                  bmiCat={bmiCat}
                  onSave={handleSaveProfile}
                  savedSuccess={savedSuccess}
                />
              </div>
            )}
          </div>

          {/* Linha 3: Meus Exercícios (Máquinas Customizadas) */}
          <div>
            <button
              type="button"
              onClick={() => {
                soundManager.vibrate(8);
                setIsCustomExercisesOpen(true);
              }}
              className="w-full min-h-[60px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 active:bg-slate-800/55 transition-colors cursor-pointer touch-manipulation"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-800/80 text-emerald-400 border border-slate-700/75 flex items-center justify-center shrink-0">
                  <Dumbbell className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
                    {tr('Meus Exercícios', 'My Exercises', 'Mis Ejercicios')}
                  </h2>
                  <p className="text-xs text-slate-400 truncate mt-0.5">
                    {(() => {
                      const count =
                        Array.isArray(user.customExercises) && user.customExercises.length > 0
                          ? user.customExercises.length
                          : getStoredCustomExercises(user.id).length;
                      return count > 0
                        ? tr(
                            `${count} exercício(s) cadastrado(s) · Máquinas e notas`,
                            `${count} custom exercise(s) · Gym machines & notes`,
                            `${count} ejercicio(s) guardado(s) · Máquinas y notas`
                          )
                        : tr(
                            'Cadastre máquinas específicas da sua academia',
                            'Register specific machines from your gym',
                            'Registra máquinas específicas de tu gimnasio'
                          );
                    })()}
                  </p>
                </div>
              </div>
              <div className="text-slate-400 shrink-0 p-1">
                <ChevronRight className="w-4 h-4" />
              </div>
            </button>
          </div>
        </div>

        {/* Preferências, Segurança e Backup em uma única lista agrupada */}
        <div className="space-y-2">
          <h3 className="text-xs font-bold text-slate-400 px-1">
            {t.profile.preferencesTitle}
          </h3>

          <CollapsiblePreferences
            user={user}
            sessions={sessions}
            onLockAppNow={onLockAppNow}
            isEssential={isEssential}
            onSwitchToAdvanced={() => setExperienceMode('advanced')}
            externalRowOpen={openSection === 'backup'}
            onOpenPrefChange={(prefOpened) => {
              if (prefOpened && openSection === 'backup') {
                setOpenSection(null);
              }
            }}
            footerRow={
              !isEssential && (onExportBackup || onImportBackup || onClearHistory || (onViewSummary && sessions.length > 0)) ? (
                <ProfileBackupHealthSection
                  user={user}
                  sessions={sessions}
                  isOpen={openSection === 'backup'}
                  onToggle={() => toggleSection('backup')}
                  onExportBackup={onExportBackup}
                  onImportBackup={onImportBackup}
                  onViewSummary={onViewSummary}
                  onClearHistory={onClearHistory}
                  onOpenCsvImport={() => setIsCsvImportOpen(true)}
                />
              ) : undefined
            }
          />
        </div>
      </div>

      {/* 3. Apoio ao Projeto (Compacto) */}
      <div className="px-4 sm:px-5 py-4 rounded-2xl bg-[#0e1628] border border-slate-800/80 hover:border-slate-700 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-slate-800/80 text-emerald-400 border border-slate-700/80 flex items-center justify-center shrink-0">
            <Heart className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs sm:text-sm font-bold text-slate-100 truncate">
              {t.profile.supportProjectTitle}
            </h4>
            <p className="text-xs text-slate-400 truncate mt-0.5">
              {t.profile.supportProjectDesc}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsDonationOpen(true)}
          className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 transition-colors cursor-pointer flex items-center justify-center gap-2 shrink-0 active:scale-95 whitespace-nowrap touch-manipulation"
        >
          <Heart className="w-3.5 h-3.5" />
          <span>{t.profile.supportProjectBtn}</span>
        </button>
      </div>

      {isDonationOpen && (
        <React.Suspense fallback={null}>
          <DonationModal
            isOpen={isDonationOpen}
            onClose={() => setIsDonationOpen(false)}
          />
        </React.Suspense>
      )}

      {isCustomExercisesOpen && (
        <React.Suspense fallback={null}>
          <CustomExercisesModal
            isOpen={isCustomExercisesOpen}
            onClose={() => setIsCustomExercisesOpen(false)}
          />
        </React.Suspense>
      )}

      {isCsvImportOpen && (
        <React.Suspense fallback={null}>
          <CsvWorkoutImportModal
            isOpen={isCsvImportOpen}
            onClose={() => setIsCsvImportOpen(false)}
            existingSessions={sessions}
          />
        </React.Suspense>
      )}
    </div>
  );
};
