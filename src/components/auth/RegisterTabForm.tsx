/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Calendar,
  Fingerprint,
  Layers,
  Ruler,
  Scale,
  Target,
  UserPlus,
} from 'lucide-react';
import { FocusOption, GenderOption, LevelOption, SplitOption } from '../../types/workout';
import { BiometricAvailability } from '../../utils/biometricAuth';
import { useI18n } from '../../utils/i18n';
import { selectInputOnFocus, preserveFocusSelectionOnMouseUp } from '../../utils/mobileInput';

interface RegisterTabFormProps {
  regStep: 1 | 2;
  regName: string;
  regUsername: string;
  regWeight: string;
  regHeight: string;
  regGender: GenderOption;
  regLevel: LevelOption;
  regFocus: FocusOption;
  regFrequency: number;
  regSplit: SplitOption;
  enableBiometricOnRegister: boolean;
  biometricAvailability: BiometricAvailability;
  onNameChange: (val: string) => void;
  onUsernameChange: (val: string) => void;
  onWeightChange: (val: string) => void;
  onHeightChange: (val: string) => void;
  onGenderChange: (val: GenderOption) => void;
  onLevelChange: (val: LevelOption) => void;
  onFocusChange: (val: FocusOption) => void;
  onFrequencyChange: (freq: number) => void;
  onSplitChange: (split: SplitOption) => void;
  onEnableBiometricChange: (val: boolean) => void;
  onBackToStep1: () => void;
  onExecuteQuickRegister: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const RegisterTabForm: React.FC<RegisterTabFormProps> = ({
  regStep,
  regName,
  regUsername,
  regWeight,
  regHeight,
  regGender,
  regLevel,
  regFocus,
  regFrequency,
  regSplit,
  enableBiometricOnRegister,
  biometricAvailability,
  onNameChange,
  onUsernameChange,
  onWeightChange,
  onHeightChange,
  onGenderChange,
  onLevelChange,
  onFocusChange,
  onFrequencyChange,
  onSplitChange,
  onEnableBiometricChange,
  onBackToStep1,
  onExecuteQuickRegister,
  onSubmit,
}) => {
  const { tr } = useI18n();

  return (
    <form onSubmit={onSubmit} className="space-y-4">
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
                autoComplete="name"
                autoCapitalize="words"
                enterKeyHint="next"
                required
                value={regName}
                onChange={(e) => onNameChange(e.target.value)}
                placeholder={tr('Ex: Carlos ou Camila', 'e.g. Alex or Sam', 'Ej: Carlos o Camila')}
                className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0b1220] border border-slate-700/80 rounded-xl px-3 py-2 text-[16px] sm:text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-300 block mb-1">
                {tr('Usuário', 'Username', 'Usuario')}
              </label>
              <input
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                required
                value={regUsername}
                onChange={(e) => onUsernameChange(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                placeholder="ex: carlos_fit"
                className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0b1220] border border-slate-700/80 rounded-xl px-3 py-2 text-[16px] sm:text-sm text-white focus:outline-none focus:border-emerald-500 font-mono"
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
                onClick={() => onGenderChange('male')}
                className={`min-h-[44px] sm:min-h-[42px] py-2 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer active:scale-[0.98] touch-manipulation ${
                  regGender === 'male'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/50'
                    : 'bg-[#0b1220] text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                {tr('Masculino', 'Male', 'Masculino')}
              </button>

              <button
                type="button"
                onClick={() => onGenderChange('female')}
                className={`min-h-[44px] sm:min-h-[42px] py-2 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer active:scale-[0.98] touch-manipulation ${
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
                inputMode="decimal"
                enterKeyHint="next"
                step="0.1"
                min={20}
                max={300}
                required
                value={regWeight}
                onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                onMouseUp={preserveFocusSelectionOnMouseUp}
                onChange={(e) => onWeightChange(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0b1220] border border-slate-700/80 rounded-xl px-3 py-2 text-center text-[16px] sm:text-sm font-mono font-bold text-white focus:outline-none focus:border-emerald-500 tabular-nums"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-300 block mb-1 flex items-center gap-1.5">
                <Ruler className="w-3.5 h-3.5 text-slate-400" />
                <span>{tr('Altura (cm)', 'Height (cm)', 'Altura (cm)')}</span>
              </label>
              <input
                type="number"
                inputMode="numeric"
                enterKeyHint="done"
                step="1"
                min={100}
                max={250}
                required
                value={regHeight}
                onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                onMouseUp={preserveFocusSelectionOnMouseUp}
                onChange={(e) => onHeightChange(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0b1220] border border-slate-700/80 rounded-xl px-3 py-2 text-center text-[16px] sm:text-sm font-mono font-bold text-white focus:outline-none focus:border-emerald-500 tabular-nums"
              />
            </div>
          </div>

          {/* Ações do Passo 1 */}
          <div className="pt-1 space-y-2">
            <button
              type="submit"
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] touch-manipulation"
            >
              <span>{tr('Próximo: Personalizar treino', 'Next: Customize workout', 'Siguiente: Personalizar entreno')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onExecuteQuickRegister}
              className="w-full min-h-[44px] sm:min-h-[40px] py-2 px-4 rounded-xl font-semibold text-xs text-slate-300 hover:text-white bg-slate-800/70 hover:bg-slate-800 transition-colors cursor-pointer active:scale-[0.98] touch-manipulation"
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
                  onClick={() => onLevelChange(lvl.id)}
                  className={`min-h-[44px] sm:min-h-[40px] py-2 px-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer active:scale-95 touch-manipulation ${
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
                  onClick={() => onFocusChange(opt.id)}
                  className={`min-h-[44px] p-2.5 rounded-xl border text-left transition-colors cursor-pointer active:scale-[0.98] touch-manipulation ${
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
                  onClick={() => onFrequencyChange(freq)}
                  className={`min-h-[44px] sm:min-h-[38px] py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer tabular-nums active:scale-95 touch-manipulation ${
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
                  onClick={() => onSplitChange(s.id)}
                  className={`min-h-[44px] sm:min-h-[38px] px-2 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer active:scale-95 touch-manipulation ${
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
            <label className="min-h-[44px] flex items-center gap-2.5 p-2.5 rounded-xl bg-[#0b1220] border border-slate-800 cursor-pointer hover:border-slate-700 transition-colors touch-manipulation">
              <input
                type="checkbox"
                checked={enableBiometricOnRegister}
                onChange={(e) => onEnableBiometricChange(e.target.checked)}
                className="rounded accent-emerald-500 w-5 h-5 sm:w-4 sm:h-4 shrink-0 cursor-pointer"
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
              onClick={onBackToStep1}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl font-bold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0 active:scale-95 touch-manipulation"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{tr('Voltar', 'Back', 'Volver')}</span>
            </button>

            <button
              type="submit"
              className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] touch-manipulation"
            >
              <UserPlus className="w-4 h-4" />
              <span>{tr('Criar Perfil & Gerar Treinos', 'Create Profile & Generate', 'Crear Perfil y Generar')}</span>
            </button>
          </div>
        </div>
      )}
    </form>
  );
};
