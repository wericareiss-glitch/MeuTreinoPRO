/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { 
  Scale, 
  Ruler, 
  Calendar, 
  Flame, 
  Check, 
  Save 
} from 'lucide-react';
import { GenderOption } from '../../types/workout';
import { useI18n } from '../../utils/i18n';
import { parseDecimalNumber } from '../../utils/storage';
import { displayToKg, kgToDisplay, useWeightUnit } from '../../utils/weightUnit';
import {
  selectInputOnFocus,
  preserveFocusSelectionOnMouseUp,
  blurOnEnterKey,
} from '../../utils/mobileInput';

export interface BodyMetricsFormProps {
  name: string;
  setName: (v: string) => void;
  weightKg: number;
  setWeightKg: (v: number) => void;
  heightCm: number;
  setHeightCm: (v: number) => void;
  age: number;
  setAge: (v: number) => void;
  bodyFatPercent: number | undefined;
  setBodyFatPercent: (v: number | undefined) => void;
  gender: GenderOption;
  setGender: (v: GenderOption) => void;
  imcStr: string;
  bmiCat: { label: string; color: string };
  onSave: (e: React.FormEvent) => void;
  savedSuccess: boolean;
}

export const BodyMetricsForm: React.FC<BodyMetricsFormProps> = ({
  name,
  setName,
  weightKg,
  setWeightKg,
  heightCm,
  setHeightCm,
  age,
  setAge,
  bodyFatPercent,
  setBodyFatPercent,
  gender,
  setGender,
  imcStr,
  bmiCat,
  onSave,
  savedSuccess,
}) => {
  const { t, tr } = useI18n();
  const [weightUnit] = useWeightUnit();
  const minDisplayWeight = weightUnit === 'lb' ? 44 : 20;
  const maxDisplayWeight = weightUnit === 'lb' ? 660 : 300;

  const [weightDraft, setWeightDraft] = useState(() =>
    String(Math.round(kgToDisplay(weightKg, weightUnit) * 10) / 10)
  );
  const [heightDraft, setHeightDraft] = useState(() => String(heightCm));
  const [ageDraft, setAgeDraft] = useState(() => String(age));
  const [bodyFatDraft, setBodyFatDraft] = useState(() =>
    bodyFatPercent !== undefined ? String(bodyFatPercent) : ''
  );

  useEffect(() => {
    const expectedDisplay = Math.round(kgToDisplay(weightKg, weightUnit) * 10) / 10;
    setWeightDraft((prev) => {
      const parsed = parseDecimalNumber(prev);
      if (Number.isFinite(parsed) && Math.abs(displayToKg(parsed, weightUnit) - weightKg) <= 0.15) {
        return prev;
      }
      return String(expectedDisplay);
    });
  }, [weightKg, weightUnit]);

  useEffect(() => {
    setHeightDraft((prev) => (parseInt(prev, 10) === heightCm ? prev : String(heightCm)));
  }, [heightCm]);

  useEffect(() => {
    setAgeDraft((prev) => (parseInt(prev, 10) === age ? prev : String(age)));
  }, [age]);

  useEffect(() => {
    setBodyFatDraft((prev) => {
      if (bodyFatPercent === undefined) return prev === '' ? prev : '';
      return parseDecimalNumber(prev) === bodyFatPercent ? prev : String(bodyFatPercent);
    });
  }, [bodyFatPercent]);

  return (
    <form onSubmit={onSave} className="mt-6 space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {/* Full Name */}
        <div className="sm:col-span-2 lg:col-span-1">
          <label className="text-xs font-semibold text-slate-300 block mb-1">
            {t.nameLabel}
          </label>
          <input
            type="text"
            required
            autoComplete="name"
            autoCapitalize="words"
            enterKeyHint="next"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full min-h-[44px] sm:min-h-[40px] bg-[#0a101d] border border-slate-700/80 rounded-xl px-3 py-2.5 text-[16px] sm:text-xs text-white focus:outline-none focus:border-emerald-500 font-medium"
          />
        </div>

        {/* Body Weight */}
        <div>
          <label className="text-xs font-semibold text-slate-300 block mb-1 flex items-center gap-1">
            <Scale className="w-3.5 h-3.5 text-emerald-400" />
            <span>{t.weightLabel}</span>
          </label>
          <div className="relative flex items-center">
            <input
              type="number"
              inputMode="decimal"
              enterKeyHint="next"
              step="0.1"
              min={minDisplayWeight}
              max={maxDisplayWeight}
              required
              value={weightDraft}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onChange={(e) => {
                const raw = e.target.value;
                setWeightDraft(raw);
                const parsed = parseDecimalNumber(raw);
                if (Number.isFinite(parsed) && parsed >= minDisplayWeight && parsed <= maxDisplayWeight) {
                  const inKg = displayToKg(parsed, weightUnit);
                  setWeightKg(Math.round(inKg * 10) / 10);
                }
              }}
              onBlur={() => {
                const parsed = parseDecimalNumber(weightDraft);
                const fallbackDisplay = Math.round(kgToDisplay(weightKg || 70, weightUnit) * 10) / 10;
                const clampedDisplay = Number.isFinite(parsed)
                  ? Math.min(maxDisplayWeight, Math.max(minDisplayWeight, Math.round(parsed * 10) / 10))
                  : fallbackDisplay;
                const clampedKg = Math.min(300, Math.max(20, Math.round(displayToKg(clampedDisplay, weightUnit) * 10) / 10));
                setWeightKg(clampedKg);
                setWeightDraft(String(clampedDisplay));
              }}
              className="w-full min-h-[44px] sm:min-h-[40px] bg-[#0a101d] border border-slate-700/80 rounded-xl pl-3 pr-8 py-2.5 text-[16px] sm:text-xs font-mono font-bold tabular-nums text-white focus:outline-none focus:border-emerald-500"
            />
            <span className="absolute right-2.5 text-xs text-slate-500 font-mono">{weightUnit}</span>
          </div>
        </div>

        {/* Estatura (cm) */}
        <div>
          <label className="text-xs font-semibold text-slate-300 block mb-1 flex items-center gap-1">
            <Ruler className="w-3.5 h-3.5 text-emerald-400" />
            <span>{t.heightLabel}</span>
          </label>
          <div className="relative flex items-center">
            <input
              type="number"
              inputMode="numeric"
              enterKeyHint="next"
              step="1"
              min="100"
              max="250"
              required
              placeholder="Ex: 175"
              value={heightDraft}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onChange={(e) => {
                const raw = e.target.value;
                setHeightDraft(raw);
                const parsed = parseInt(raw, 10);
                if (Number.isFinite(parsed) && parsed >= 100 && parsed <= 250) {
                  setHeightCm(parsed);
                }
              }}
              onBlur={() => {
                const parsed = parseInt(heightDraft, 10);
                const clamped = Number.isFinite(parsed)
                  ? Math.min(250, Math.max(100, parsed))
                  : heightCm || 175;
                setHeightCm(clamped);
                setHeightDraft(String(clamped));
              }}
              className="w-full min-h-[44px] sm:min-h-[40px] bg-[#0a101d] border border-slate-700/80 rounded-xl pl-3 pr-9 py-2.5 text-[16px] sm:text-xs font-mono font-bold tabular-nums text-white focus:outline-none focus:border-emerald-500"
            />
            <span className="absolute right-2.5 text-xs text-slate-500 font-mono">cm</span>
          </div>
        </div>

        {/* Idade */}
        <div>
          <label className="text-xs font-semibold text-slate-300 block mb-1 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-amber-400" />
            <span>{tr('Idade', 'Age', 'Edad')}</span>
          </label>
          <div className="relative flex items-center">
            <input
              type="number"
              inputMode="numeric"
              enterKeyHint="next"
              step="1"
              min="12"
              max="100"
              required
              value={ageDraft}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onChange={(e) => {
                const raw = e.target.value;
                setAgeDraft(raw);
                const parsed = parseInt(raw, 10);
                if (Number.isFinite(parsed) && parsed >= 12 && parsed <= 100) {
                  setAge(parsed);
                }
              }}
              onBlur={() => {
                const parsed = parseInt(ageDraft, 10);
                const clamped = Number.isFinite(parsed)
                  ? Math.min(100, Math.max(12, parsed))
                  : age || 25;
                setAge(clamped);
                setAgeDraft(String(clamped));
              }}
              className="w-full min-h-[44px] sm:min-h-[40px] bg-[#0a101d] border border-slate-700/80 rounded-xl pl-3 pr-10 py-2.5 text-[16px] sm:text-xs font-mono font-bold tabular-nums text-white focus:outline-none focus:border-emerald-500"
            />
            <span className="absolute right-2.5 text-xs text-slate-500 font-mono">{tr('anos', 'yrs', 'años')}</span>
          </div>
        </div>

        {/* % Gordura Corporal (Opcional) */}
        <div>
          <label className="text-xs font-semibold text-slate-300 block mb-1 flex items-center justify-between">
            <span className="flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-rose-400" />
              <span>{tr('% Gordura', 'Body Fat %', '% Grasa')}</span>
            </span>
            <span className="text-[11px] text-slate-400">{tr('Opcional', 'Optional', 'Opcional')}</span>
          </label>
          <div className="relative flex items-center">
            <input
              type="number"
              inputMode="decimal"
              enterKeyHint="done"
              step="0.1"
              min="3"
              max="60"
              placeholder={tr('Ex: 14', 'e.g. 14', 'Ej: 14')}
              value={bodyFatDraft}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onKeyDown={blurOnEnterKey}
              onChange={(e) => {
                const raw = e.target.value;
                setBodyFatDraft(raw);
                if (!raw.trim()) {
                  setBodyFatPercent(undefined);
                  return;
                }
                const parsed = parseFloat(raw.replace(',', '.'));
                if (Number.isFinite(parsed) && parsed >= 3 && parsed <= 60) {
                  setBodyFatPercent(Math.round(parsed * 10) / 10);
                }
              }}
              onBlur={() => {
                if (!bodyFatDraft.trim()) {
                  setBodyFatPercent(undefined);
                  setBodyFatDraft('');
                  return;
                }
                const parsed = parseFloat(bodyFatDraft.replace(',', '.'));
                if (!Number.isFinite(parsed)) {
                  setBodyFatPercent(undefined);
                  setBodyFatDraft('');
                  return;
                }
                const clamped = Math.min(60, Math.max(3, Math.round(parsed * 10) / 10));
                setBodyFatPercent(clamped);
                setBodyFatDraft(String(clamped));
              }}
              className="w-full min-h-[44px] sm:min-h-[40px] bg-[#0a101d] border border-slate-700/80 rounded-xl pl-3 pr-8 py-2.5 text-[16px] sm:text-xs font-mono font-bold tabular-nums text-white focus:outline-none focus:border-emerald-500"
            />
            <span className="absolute right-2.5 text-xs text-slate-500 font-mono">%</span>
          </div>
        </div>
      </div>

      {/* 1. SELEÇÃO DE SEXO (Menu Dropdown) */}
      <div className="bg-[#0b1220] p-3.5 rounded-2xl border border-slate-800">
        <label htmlFor="profile-gender-select" className="text-xs font-semibold text-slate-300 block mb-2">
          {tr('Sexo Biológico', 'Biological Sex', 'Sexo Biológico')}
        </label>
        <select
          id="profile-gender-select"
          value={gender}
          onChange={(e) => setGender(e.target.value as GenderOption)}
          className="w-full min-h-[44px] sm:min-h-[40px] bg-[#0f172a] border border-slate-700 rounded-xl px-3 py-2.5 text-[16px] sm:text-xs font-bold text-white focus:outline-none focus:border-emerald-500 transition-colors cursor-pointer"
        >
          <option value="male" className="bg-[#0f172a] text-white">{tr('Masculino', 'Male', 'Masculino')}</option>
          <option value="female" className="bg-[#0f172a] text-white">{tr('Feminino', 'Female', 'Femenino')}</option>
        </select>
      </div>

      {/* BMI Info pill & Save CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
        <div className="bg-[#0a101d] px-3.5 py-2 rounded-xl border border-slate-800 flex items-center gap-2 text-xs">
          <span className="text-slate-400">{t.bmiLabel}:</span>
          <span className="font-mono font-bold text-white">
            {imcStr}
          </span>
          <span className={`font-semibold ${bmiCat.color}`}>({bmiCat.label})</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span role="status" aria-live="polite" aria-atomic="true">
            {savedSuccess && (
              <span className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                <Check className="w-4 h-4" />
                <span>{t.profileSavedSuccess}</span>
              </span>
            )}
          </span>

          <button
            type="submit"
            className="min-h-[44px] sm:min-h-[40px] px-5 py-2.5 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center gap-1.5 transition-[background-color,border-color,color,transform,opacity] shadow-md shadow-emerald-500/20 cursor-pointer active:scale-95 touch-manipulation"
          >
            <Save className="w-4 h-4" />
            <span>{t.saveProfileBtn}</span>
          </button>
        </div>
      </div>
    </form>
  );
};
