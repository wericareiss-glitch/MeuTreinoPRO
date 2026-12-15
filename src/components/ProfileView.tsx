/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  Lock,
  Cloud,
  Heart,
  ChevronDown,
  ChevronUp,
  Target,
  Scale,
  ShieldCheck,
  Download,
  Upload,
  Trash2,
  History,
  Database,
} from 'lucide-react';
import { GenderOption } from '../types/workout';
import { authStorage } from '../utils/auth';
import { useI18n } from '../utils/i18n';
import { auth, loginWithGoogle, fetchUserDataFromFirebase, syncUserProfileToCloud } from '../services/firebase';
import { extractTimestamp } from '../services/dataIntegritySync';
import { markBiometricSessionUnlocked } from '../utils/biometricAuth';
import { DonationModal } from './DonationModal';
import {
  ProfileViewProps,
  ProfileHeaderCard,
  BodyMetricsForm,
  WeeklyVolumeCard,
  CollapsiblePreferences,
} from './profile';

type ProfileAccordionSection = 'goals' | 'body' | 'security' | null;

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
  const { t } = useI18n();
  const isGoogleLinked = Boolean(
    !user.isVisitor &&
      !user.id.startsWith('user_') &&
      !user.id.startsWith('alex_') &&
      (user.email || auth.currentUser?.uid === user.id)
  );

  // Acordeão ativo (recolhido por padrão para minimizar rolagem)
  const [openSection, setOpenSection] = useState<ProfileAccordionSection>(null);
  const toggleSection = (section: Exclude<ProfileAccordionSection, null>) => {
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
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);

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
    if (bmi < 18.5) return { label: t.bmiUnderweight, color: 'text-sky-400' };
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
      setTimeout(() => setSavedSuccess(false), 2200);
    }
  };

  const handleConnectGoogle = async () => {
    setLinkGoogleError(null);
    setIsLinkingGoogle(true);
    try {
      const res = await loginWithGoogle();
      if (res.error || !res.user) {
        setLinkGoogleError(res.error || 'Falha ao autenticar com o Google.');
        return;
      }

      const linkedProfile = authStorage.linkGoogleAccount(user.id, res.user);
      markBiometricSessionUnlocked(linkedProfile.id, true);
      try {
        const remoteData = await fetchUserDataFromFirebase(linkedProfile.id);
        if (remoteData?.profile) {
          const remoteTs = extractTimestamp(remoteData.profile);
          const localTs = extractTimestamp(linkedProfile);
          if (remoteTs > localTs) {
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
        await syncUserProfileToCloud(linkedProfile);
      } catch (cloudErr) {
        console.warn('Falha ao sincronizar conta vinculada com a nuvem:', cloudErr);
        setLinkGoogleError(
          'Conta vinculada localmente, mas houve falha na sincronização com a nuvem. Tente sincronizar novamente em instantes.'
        );
      }
      onUpdateUser(linkedProfile);
    } catch {
      setLinkGoogleError('Não foi possível conectar com o Google agora.');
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

        {/* Resumo rápido em 1 linha com divisores sutis (sempre exibe valores salvos) */}
        <div className="mt-4 pt-1 grid grid-cols-4 divide-x divide-slate-800/75 text-center">
          <div className="px-2 py-1">
            <span className="text-[11px] font-medium text-slate-400 block">{t.profile.weightInputLabel}</span>
            <strong className="text-sm sm:text-base font-mono font-extrabold text-white tabular-nums tracking-tight mt-0.5 block">
              {user.weightKg}kg
            </strong>
          </div>
          <div className="px-2 py-1">
            <span className="text-[11px] font-medium text-slate-400 block">{t.profile.heightInputLabel}</span>
            <strong className="text-sm sm:text-base font-mono font-extrabold text-white tabular-nums tracking-tight mt-0.5 block">
              {savedHeightCm}cm
            </strong>
          </div>
          <div className="px-2 py-1">
            <span className="text-[11px] font-medium text-slate-400 block">{t.bmiLabel}</span>
            <strong className={`text-sm sm:text-base font-mono font-extrabold tabular-nums tracking-tight mt-0.5 block ${savedBmiCat.color}`}>
              {savedImcStr}
            </strong>
          </div>
          <div className="px-2 py-1">
            <span className="text-[11px] font-medium text-slate-400 block">{t.kpiWeeklyTarget}</span>
            <strong className="text-sm sm:text-base font-mono font-extrabold text-emerald-400 tabular-nums tracking-tight mt-0.5 block">
              {user.weeklyBudget || 90}s
            </strong>
          </div>
        </div>
      </div>

      {/* 2. Acordeões de Configuração */}
      <div className="space-y-3">
        {/* Acordeão 1: Minhas Metas */}
        {onOpenVolumeBudget && (
          <div className="bg-[#0e1628] border border-slate-800/80 rounded-2xl shadow-sm overflow-hidden transition-colors">
            <button
              type="button"
              aria-expanded={openSection === 'goals'}
              onClick={() => toggleSection('goals')}
              className="w-full min-h-[64px] px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-800/35 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center justify-center shrink-0">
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
                {openSection === 'goals' ? (
                  <ChevronUp className="w-4 h-4 text-slate-200" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </div>
            </button>

            {openSection === 'goals' && (
              <div className="px-4 sm:px-5 pb-5 pt-4 border-t border-slate-800/75 animate-fadeIn">
                <WeeklyVolumeCard
                  user={user}
                  onOpenVolumeBudget={onOpenVolumeBudget}
                  embedded
                />
              </div>
            )}
          </div>
        )}

        {/* Acordeão 2: Medidas Corporais */}
        <div className="bg-[#0e1628] border border-slate-800/80 rounded-2xl shadow-sm overflow-hidden transition-colors">
          <button
            type="button"
            aria-expanded={openSection === 'body'}
            onClick={() => toggleSection('body')}
            className="w-full min-h-[64px] px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-800/35 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
                <Scale className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
                  {t.profile.bodyMetricsTitle}
                </h2>
                <p className="text-xs text-slate-400 truncate mt-0.5">
                  {weightKg}kg · {heightCm}cm · {t.bmiLabel} {imcStr} ({bmiCat.label})
                </p>
              </div>
            </div>
            <div className="text-slate-400 shrink-0 p-1">
              {openSection === 'body' ? (
                <ChevronUp className="w-4 h-4 text-slate-200" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </div>
          </button>

          {openSection === 'body' && (
            <div className="px-4 sm:px-5 pb-5 pt-1 border-t border-slate-800/75 animate-fadeIn">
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

        {/* Acordeão 3: Segurança e Preferências */}
        <div className="bg-[#0e1628] border border-slate-800/80 rounded-2xl shadow-sm overflow-hidden transition-colors">
          <button
            type="button"
            aria-expanded={openSection === 'security'}
            onClick={() => toggleSection('security')}
            className="w-full min-h-[64px] px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-800/35 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-sky-500/10 text-sky-400 border border-sky-500/20 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
                  {t.profile.preferencesTitle}
                </h2>
                <p className="text-xs text-slate-400 truncate mt-0.5">
                  {isGoogleLinked
                    ? t.sync.connectedTitle
                    : user.isVisitor
                    ? t.profile.visitorBadge
                    : 'Conta Local (Sem Nuvem)'}{' '}
                  · {t.profile.prefThemeTitle}, {t.profile.prefBiometricTitle}, {t.profile.prefCloudTitle}
                </p>
              </div>
            </div>
            <div className="text-slate-400 shrink-0 p-1">
              {openSection === 'security' ? (
                <ChevronUp className="w-4 h-4 text-slate-200" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </div>
          </button>

          {openSection === 'security' && (
            <div className="px-4 sm:px-5 pb-5 pt-4 border-t border-slate-800/75 space-y-3.5 animate-fadeIn">
              {/* Autenticação & Segurança da Conta */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#0c1322] border border-slate-800/80">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-white block">
                      Autenticação & Segurança da Conta
                    </span>
                    <span className="text-[11px] text-slate-400 block mt-0.5 truncate">
                      {!isGoogleLinked
                        ? 'Conta local sem nuvem. Conecte o Google para sincronizar.'
                        : `Conectado com Google (${user.email || auth.currentUser?.email || 'Conta Segura'}).`}
                    </span>
                  </div>
                </div>
                {!isGoogleLinked ? (
                  <button
                    type="button"
                    disabled={isLinkingGoogle}
                    onClick={handleConnectGoogle}
                    className="min-h-[38px] px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-all self-start sm:self-auto shrink-0 shadow-sm"
                  >
                    <Cloud className="w-3.5 h-3.5" />
                    <span>{isLinkingGoogle ? 'Conectando...' : 'Conectar Google'}</span>
                  </button>
                ) : (
                  <span className="text-xs font-semibold text-emerald-400 self-start sm:self-auto shrink-0">
                    ✓ Conta conectada
                  </span>
                )}
              </div>

              <CollapsiblePreferences
                user={user}
                sessions={sessions}
                onLockAppNow={onLockAppNow}
              />

              {/* Dados Locais, Backup JSON e Histórico */}
              {(onExportBackup || onImportBackup || onClearHistory || (onViewSummary && sessions.length > 0)) && (
                <div className="p-3.5 rounded-2xl bg-[#0c1322] border border-slate-800/80 space-y-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-sky-500/10 text-sky-400 border border-sky-500/20 flex items-center justify-center shrink-0">
                      <Database className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-white block">
                        {t.profile.archiveTitle}
                      </span>
                      <span className="text-[11px] text-slate-400 block truncate">
                        {sessions.length} {sessions.length === 1 ? t.home.workoutSingular : t.home.workoutPlural}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {onExportBackup && (
                      <button
                        type="button"
                        onClick={onExportBackup}
                        className="min-h-[38px] px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-200 border border-slate-700/70 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Download className="w-3.5 h-3.5 text-emerald-400" />
                        <span>{t.profile.archiveExportBtn}</span>
                      </button>
                    )}

                    {onImportBackup && (
                      <label className="min-h-[38px] px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-200 border border-slate-700/70 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors">
                        <Upload className="w-3.5 h-3.5 text-sky-400" />
                        <span>{t.profile.archiveImportBtn}</span>
                        <input
                          type="file"
                          accept="application/json,.json"
                          onChange={onImportBackup}
                          className="hidden"
                        />
                      </label>
                    )}

                    {onViewSummary && sessions.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onViewSummary(sessions[0])}
                        className="min-h-[38px] px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-200 border border-slate-700/70 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <History className="w-3.5 h-3.5 text-amber-400" />
                        <span>{t.viewSummaryAndShare}</span>
                      </button>
                    )}

                    {onClearHistory && sessions.length > 0 && !confirmClearHistory && (
                      <button
                        type="button"
                        onClick={() => setConfirmClearHistory(true)}
                        className="min-h-[38px] px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/25 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t.profile.archiveClearBtn}</span>
                      </button>
                    )}
                  </div>

                  {onClearHistory && confirmClearHistory && (
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <span className="text-xs text-rose-200 font-medium">
                        {t.clearHistoryConfirm}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmClearHistory(false)}
                          className="min-h-[34px] px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer hover:text-white"
                        >
                          {t.common.cancel}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClearHistory();
                            setConfirmClearHistory(false);
                          }}
                          className="min-h-[34px] px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-slate-950 text-xs font-black cursor-pointer"
                        >
                          {t.common.confirm}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 3. Apoio ao Projeto (Compacto) */}
      <div className="px-4 sm:px-5 py-4 rounded-2xl bg-[#0e1628] border border-slate-800/80 hover:border-pink-500/30 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-pink-500/10 text-pink-400 border border-pink-500/20 flex items-center justify-center shrink-0">
            <Heart className="w-4 h-4 fill-pink-500/20" />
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
          className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold text-pink-300 bg-pink-500/10 hover:bg-pink-500/20 border border-pink-500/25 transition-colors cursor-pointer flex items-center justify-center gap-2 shrink-0 active:scale-95 whitespace-nowrap"
        >
          <Heart className="w-3.5 h-3.5 fill-pink-400/40" />
          <span>{t.profile.supportProjectBtn}</span>
        </button>
      </div>

      <DonationModal
        isOpen={isDonationOpen}
        onClose={() => setIsDonationOpen(false)}
      />
    </div>
  );
};
