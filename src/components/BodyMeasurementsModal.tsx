/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { 
  X, 
  Camera, 
  Scale, 
  Ruler, 
  Calendar, 
  Plus, 
  Trash2, 
  TrendingUp, 
  TrendingDown, 
  ChevronRight, 
  Sparkles, 
  Check, 
  Image as ImageIcon,
  ArrowRightLeft,
  Lock
} from 'lucide-react';
import { BodyMeasurement, UserProfile } from '../types/workout';
import { useI18n } from '../utils/i18n';

interface BodyMeasurementsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user?: UserProfile | null;
  measurements: BodyMeasurement[];
  onSaveMeasurement: (m: BodyMeasurement) => void;
  onDeleteMeasurement: (id: string) => void;
}

function getLocalDateInputValue(d: Date = new Date()): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatLocalDate(dateStr: string, locale = 'pt-BR'): string {
  if (!dateStr) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  const parsed = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(dateStr);
  if (isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString(locale);
}

export const BodyMeasurementsModal: React.FC<BodyMeasurementsModalProps> = ({
  isOpen,
  onClose,
  user = null,
  measurements,
  onSaveMeasurement,
  onDeleteMeasurement,
}) => {
  const { t, dateLocale } = useI18n();
  const [activeSubTab, setActiveSubTab] = useState<'new' | 'history' | 'compare'>('new');

  // New entry form state
  const [date, setDate] = useState(() => getLocalDateInputValue());
  const [weightKg, setWeightKg] = useState<string>(
    () => String(measurements[0]?.weightKg || user?.weightKg || 75)
  );
  const [waistCm, setWaistCm] = useState<string>('');
  const [chestCm, setChestCm] = useState<string>('');
  const [armsCm, setArmsCm] = useState<string>('');
  const [thighsCm, setThighsCm] = useState<string>('');
  const [calvesCm, setCalvesCm] = useState<string>('');
  const [hipsCm, setHipsCm] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // Photos (base64)
  const [photoFront, setPhotoFront] = useState<string | undefined>(undefined);
  const [photoBack, setPhotoBack] = useState<string | undefined>(undefined);
  const [photoSide, setPhotoSide] = useState<string | undefined>(undefined);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [comparePhotoAngle, setComparePhotoAngle] = useState<'front' | 'back' | 'side'>('front');
  const wasOpenRef = React.useRef(false);
  const saveTimerRef = React.useRef<number | null>(null);

  // Comparison selector
  const [compareIdA, setCompareIdA] = useState<string>(() => measurements[measurements.length - 1]?.id || '');
  const [compareIdB, setCompareIdB] = useState<string>(() => measurements[0]?.id || '');

  const resetFormFields = React.useCallback((defaultWeightVal: number) => {
    setWeightKg(String(defaultWeightVal));
    setDate(getLocalDateInputValue());
    setWaistCm('');
    setChestCm('');
    setArmsCm('');
    setThighsCm('');
    setCalvesCm('');
    setHipsCm('');
    setNotes('');
    setPhotoFront(undefined);
    setPhotoBack(undefined);
    setPhotoSide(undefined);
    setSaveSuccess(false);
  }, []);

  React.useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    wasOpenRef.current = isOpen;

    if (!isOpen) {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      return;
    }

    if (justOpened) {
      const defaultWeight = measurements[0]?.weightKg || user?.weightKg || 75;
      resetFormFields(defaultWeight);
      setActiveSubTab('new');
      setConfirmDeleteId(null);
      setComparePhotoAngle('front');
    }
  }, [isOpen, measurements, user?.weightKg, resetFormFields]);

  React.useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  React.useEffect(() => {
    if (measurements.length === 0) return;
    const oldestId = measurements[measurements.length - 1]?.id || '';
    const newestId = measurements[0]?.id || '';
    const validA = measurements.some((m) => m.id === compareIdA);
    const validB = measurements.some((m) => m.id === compareIdB);
    if (!validA) setCompareIdA(oldestId);
    if (!validB) setCompareIdB(newestId);
    if (measurements.length >= 2 && compareIdA === compareIdB) {
      setCompareIdA(oldestId);
      setCompareIdB(newestId);
    }
  }, [measurements, compareIdA, compareIdB]);

  const formatDelta = (valB?: number, valA?: number, unit = 'cm') => {
    if (valA === undefined || valB === undefined) return '—';
    const diff = valB - valA;
    const sign = diff > 0 ? '+' : '';
    return `${sign}${diff.toFixed(1)} ${unit}`;
  };

  // Helper to compress image to max 320px to keep storage light and fast
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>, slot: 'front' | 'back' | 'side') => {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    inputEl.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_DIM = 320;
        const largestSide = Math.max(img.width, img.height);
        const scaleSize = largestSide > MAX_DIM ? MAX_DIM / largestSide : 1;
        const width = img.width * scaleSize;
        const height = img.height * scaleSize;

        canvas.width = Math.max(1, Math.round(width));
        canvas.height = Math.max(1, Math.round(height));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const compressed = canvas.toDataURL('image/jpeg', 0.55);
          if (slot === 'front') setPhotoFront(compressed);
          if (slot === 'back') setPhotoBack(compressed);
          if (slot === 'side') setPhotoSide(compressed);
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const parseOptionalCm = (raw: string): number | undefined => {
    if (!raw.trim()) return undefined;
    const parsed = parseFloat(raw.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
    return Math.min(250, Math.max(10, Math.round(parsed * 10) / 10));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedWeight = parseFloat(weightKg.replace(',', '.'));
    if (!Number.isFinite(parsedWeight) || parsedWeight < 20 || parsedWeight > 300) {
      return;
    }
    const newEntry: BodyMeasurement = {
      id: `measure_${Date.now()}`,
      date: date || getLocalDateInputValue(),
      weightKg: Math.round(parsedWeight * 10) / 10,
      waistCm: parseOptionalCm(waistCm),
      chestCm: parseOptionalCm(chestCm),
      armsCm: parseOptionalCm(armsCm),
      thighsCm: parseOptionalCm(thighsCm),
      calvesCm: parseOptionalCm(calvesCm),
      hipsCm: parseOptionalCm(hipsCm),
      photoFront,
      photoBack,
      photoSide,
      notes: notes.trim() || undefined,
    };

    onSaveMeasurement(newEntry);
    resetFormFields(newEntry.weightKg);
    setSaveSuccess(true);
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      setSaveSuccess(false);
      setActiveSubTab('history');
    }, 1200);
  };

  const itemA = measurements.find((m) => m.id === compareIdA) || measurements[measurements.length - 1];
  const itemB = measurements.find((m) => m.id === compareIdB) || measurements[0];

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md animate-fadeIn">
      <div className="bg-[#0f172a] border border-[#223354] rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden relative">
        {/* Glow */}
        <div className="absolute top-0 right-0 w-64 h-64 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* Modal Header */}
        <div className="p-4 sm:p-5 bg-[#0d1424] border-b border-slate-800 flex items-center justify-between gap-3 relative z-10">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-teal-500/15 text-teal-400 border border-teal-500/30">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white">
                {t.modals.measurementsTitle}
              </h2>
              <p className="text-xs text-slate-400">
                {t.modals.measurementsSubtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Sub-tabs Navigation */}
        <div className="px-4 sm:px-6 pt-3 pb-2 bg-[#0d1424]/60 border-b border-slate-800 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSubTab('new')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeSubTab === 'new'
                ? 'bg-teal-500 text-slate-950 font-black shadow-md shadow-teal-500/20'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            + {t.modals.measurementsAddBtn}
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('history')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeSubTab === 'history'
                ? 'bg-teal-500 text-slate-950 font-black shadow-md shadow-teal-500/20'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            {t.modals.measurementsHistoryTab} ({measurements.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('compare')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeSubTab === 'compare'
                ? 'bg-teal-500 text-slate-950 font-black shadow-md shadow-teal-500/20'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            {t.modals.measurementsCompareTab}
          </button>
        </div>

        {/* Body Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 relative z-10">
          {/* TAB 1: NEW ENTRY */}
          {activeSubTab === 'new' && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">
                    Data do Registro
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full bg-[#0a101d] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">
                    Peso Corporal (kg)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="20"
                    max="300"
                    required
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    className="w-full bg-[#0a101d] border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono font-bold text-white focus:outline-none focus:border-teal-500"
                  />
                </div>
              </div>

              {/* Perímetros Musculares */}
              <div className="bg-[#0b1322] p-4 rounded-2xl border border-slate-800 space-y-3">
                <span className="text-xs font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Ruler className="w-3.5 h-3.5 text-teal-400" />
                  <span>Circunferências Corporais (cm - Opcional)</span>
                </span>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <div>
                    <span className="text-[10px] text-slate-400 block mb-1">Braço</span>
                    <input
                      type="number"
                      step="0.1"
                      min="10"
                      max="250"
                      placeholder="Ex: 38.5"
                      value={armsCm}
                      onChange={(e) => setArmsCm(e.target.value)}
                      className="w-full bg-[#070b14] border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white text-center font-mono"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block mb-1">Cintura</span>
                    <input
                      type="number"
                      step="0.1"
                      min="10"
                      max="250"
                      placeholder="Ex: 82"
                      value={waistCm}
                      onChange={(e) => setWaistCm(e.target.value)}
                      className="w-full bg-[#070b14] border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white text-center font-mono"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block mb-1">Tórax</span>
                    <input
                      type="number"
                      step="0.1"
                      min="10"
                      max="250"
                      placeholder="Ex: 104"
                      value={chestCm}
                      onChange={(e) => setChestCm(e.target.value)}
                      className="w-full bg-[#070b14] border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white text-center font-mono"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block mb-1">Coxa</span>
                    <input
                      type="number"
                      step="0.1"
                      min="10"
                      max="250"
                      placeholder="Ex: 61"
                      value={thighsCm}
                      onChange={(e) => setThighsCm(e.target.value)}
                      className="w-full bg-[#070b14] border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white text-center font-mono"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block mb-1">Quadril</span>
                    <input
                      type="number"
                      step="0.1"
                      min="10"
                      max="250"
                      placeholder="Ex: 98"
                      value={hipsCm}
                      onChange={(e) => setHipsCm(e.target.value)}
                      className="w-full bg-[#070b14] border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white text-center font-mono"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block mb-1">Panturrilha</span>
                    <input
                      type="number"
                      step="0.1"
                      min="10"
                      max="250"
                      placeholder="Ex: 39"
                      value={calvesCm}
                      onChange={(e) => setCalvesCm(e.target.value)}
                      className="w-full bg-[#070b14] border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white text-center font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Upload de Fotos de Evolução */}
              <div className="bg-[#0b1322] p-4 rounded-2xl border border-slate-800 space-y-3">
                <span className="text-xs font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-teal-400" />
                  <span>Fotos de Check-in (Frente, Costas e Perfil)</span>
                </span>

                <div className="grid grid-cols-3 gap-2.5">
                  {/* Frente */}
                  <div className="relative h-32">
                    <label className="border border-dashed border-slate-700 hover:border-teal-400/60 rounded-2xl p-2.5 text-center flex flex-col items-center justify-center cursor-pointer transition-all bg-[#080d1a] relative overflow-hidden h-full w-full">
                      {photoFront ? (
                        <img src={photoFront} alt="Frente" className="w-full h-full object-cover rounded-xl" />
                      ) : (
                        <div className="space-y-1">
                          <ImageIcon className="w-5 h-5 mx-auto text-slate-500" />
                          <span className="text-[10px] font-bold text-slate-300 block">Frente</span>
                          <span className="text-[8px] text-slate-500 block">Enviar foto</span>
                        </div>
                      )}
                      <input type="file" accept="image/*" onChange={(e) => handlePhotoUpload(e, 'front')} className="hidden" />
                    </label>
                    {photoFront && (
                      <button
                        type="button"
                        onClick={() => setPhotoFront(undefined)}
                        aria-label="Remover foto frontal"
                        title="Remover foto"
                        className="absolute top-1.5 right-1.5 z-10 p-1 rounded-full bg-slate-950/85 hover:bg-rose-500 text-slate-200 hover:text-white border border-slate-700 transition-colors cursor-pointer shadow-md"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Costas */}
                  <div className="relative h-32">
                    <label className="border border-dashed border-slate-700 hover:border-teal-400/60 rounded-2xl p-2.5 text-center flex flex-col items-center justify-center cursor-pointer transition-all bg-[#080d1a] relative overflow-hidden h-full w-full">
                      {photoBack ? (
                        <img src={photoBack} alt="Costas" className="w-full h-full object-cover rounded-xl" />
                      ) : (
                        <div className="space-y-1">
                          <ImageIcon className="w-5 h-5 mx-auto text-slate-500" />
                          <span className="text-[10px] font-bold text-slate-300 block">Costas</span>
                          <span className="text-[8px] text-slate-500 block">Enviar foto</span>
                        </div>
                      )}
                      <input type="file" accept="image/*" onChange={(e) => handlePhotoUpload(e, 'back')} className="hidden" />
                    </label>
                    {photoBack && (
                      <button
                        type="button"
                        onClick={() => setPhotoBack(undefined)}
                        aria-label="Remover foto de costas"
                        title="Remover foto"
                        className="absolute top-1.5 right-1.5 z-10 p-1 rounded-full bg-slate-950/85 hover:bg-rose-500 text-slate-200 hover:text-white border border-slate-700 transition-colors cursor-pointer shadow-md"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Perfil */}
                  <div className="relative h-32">
                    <label className="border border-dashed border-slate-700 hover:border-teal-400/60 rounded-2xl p-2.5 text-center flex flex-col items-center justify-center cursor-pointer transition-all bg-[#080d1a] relative overflow-hidden h-full w-full">
                      {photoSide ? (
                        <img src={photoSide} alt="Perfil" className="w-full h-full object-cover rounded-xl" />
                      ) : (
                        <div className="space-y-1">
                          <ImageIcon className="w-5 h-5 mx-auto text-slate-500" />
                          <span className="text-[10px] font-bold text-slate-300 block">Perfil</span>
                          <span className="text-[8px] text-slate-500 block">Enviar foto</span>
                        </div>
                      )}
                      <input type="file" accept="image/*" onChange={(e) => handlePhotoUpload(e, 'side')} className="hidden" />
                    </label>
                    {photoSide && (
                      <button
                        type="button"
                        onClick={() => setPhotoSide(undefined)}
                        aria-label="Remover foto de perfil"
                        title="Remover foto"
                        className="absolute top-1.5 right-1.5 z-10 p-1 rounded-full bg-slate-950/85 hover:bg-rose-500 text-slate-200 hover:text-white border border-slate-700 transition-colors cursor-pointer shadow-md"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Notas */}
              <div>
                <label className="text-xs font-bold text-slate-400 block mb-1">
                  Notas do Check-in
                </label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex: Menor retenção, vascularização mais evidente no antebraço e deltóide."
                  rows={2}
                  className="w-full bg-[#0a101d] border border-slate-700 rounded-xl p-2.5 text-xs text-white resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                {saveSuccess && (
                  <span className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                    <Check className="w-4 h-4" />
                    <span>{t.modals.measurementsSavedToast}</span>
                  </span>
                )}
                <button
                  type="submit"
                  className="px-6 py-3 rounded-2xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-black text-xs sm:text-sm shadow-xl shadow-teal-500/20 active:scale-95 transition-all cursor-pointer"
                >
                  {t.common.save}
                </button>
              </div>
            </form>
          )}

          {/* TAB 2: HISTORY */}
          {activeSubTab === 'history' && (
            <div className="space-y-3">
              {measurements.length === 0 ? (
                <div className="py-12 text-center text-slate-500 text-xs">
                  <Camera className="w-8 h-8 mx-auto mb-2 opacity-30 text-slate-400" />
                  <p>Nenhum check-in registrado ainda.</p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Faça seu primeiro registro de peso e medidas corporais na aba &quot;Novo Check-in&quot;.
                  </p>
                </div>
              ) : (
                measurements.map((m, idx) => {
                  const prev = measurements[idx + 1];
                  const weightDiff = prev ? +(m.weightKg - prev.weightKg).toFixed(1) : 0;

                  return (
                    <div
                      key={m.id}
                      className="p-4 rounded-2xl bg-[#0b1322] border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-white font-mono">
                            {formatLocalDate(m.date, dateLocale)}
                          </span>
                          <span className="text-xs font-black text-teal-400 font-mono bg-teal-500/10 px-2 py-0.5 rounded border border-teal-500/20">
                            {m.weightKg} kg
                          </span>
                          {weightDiff !== 0 && (
                            <span className={`text-[10px] font-bold flex items-center gap-0.5 ${weightDiff > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                              {weightDiff > 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                              {weightDiff > 0 ? `+${weightDiff}` : weightDiff} kg
                            </span>
                          )}
                        </div>

                        {/* Badges de medidas */}
                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-slate-300 pt-1">
                          {m.waistCm !== undefined && <span>Cintura: <strong className="text-white">{m.waistCm}cm</strong></span>}
                          {m.armsCm !== undefined && <span>Braço: <strong className="text-white">{m.armsCm}cm</strong></span>}
                          {m.chestCm !== undefined && <span>Tórax: <strong className="text-white">{m.chestCm}cm</strong></span>}
                          {m.thighsCm !== undefined && <span>Coxa: <strong className="text-white">{m.thighsCm}cm</strong></span>}
                          {m.hipsCm !== undefined && <span>Quadril: <strong className="text-white">{m.hipsCm}cm</strong></span>}
                          {m.calvesCm !== undefined && <span>Panturrilha: <strong className="text-white">{m.calvesCm}cm</strong></span>}
                        </div>

                        {m.notes && (
                          <p className="text-[11px] text-slate-400 italic pt-0.5">
                            “{m.notes}”
                          </p>
                        )}
                      </div>

                      {/* Miniaturas de fotos */}
                      <div className="flex items-center gap-2 shrink-0">
                        {m.photoFront && (
                          <img src={m.photoFront} alt="Frente" className="w-10 h-12 object-cover rounded-lg border border-slate-700" />
                        )}
                        {m.photoBack && (
                          <img src={m.photoBack} alt="Costas" className="w-10 h-12 object-cover rounded-lg border border-slate-700" />
                        )}
                        {m.photoSide && (
                          <img src={m.photoSide} alt="Perfil" className="w-10 h-12 object-cover rounded-lg border border-slate-700" />
                        )}

                        {confirmDeleteId === m.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                onDeleteMeasurement(m.id);
                              }}
                              className="px-2.5 py-1.5 rounded-lg text-[10px] font-black bg-rose-500 hover:bg-rose-400 text-white transition-colors cursor-pointer"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1.5 rounded-lg text-[10px] font-bold bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(m.id)}
                            className="p-2 rounded-xl text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                            title="Excluir este check-in"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 3: COMPARISON */}
          {activeSubTab === 'compare' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#080d19] p-3.5 rounded-2xl border border-slate-800">
                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">
                    Check-in Anterior (Antes):
                  </label>
                  <select
                    value={compareIdA}
                    onChange={(e) => setCompareIdA(e.target.value)}
                    className="w-full bg-[#0f172a] border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white cursor-pointer"
                  >
                    {measurements.map((m) => (
                      <option key={m.id} value={m.id}>
                        {formatLocalDate(m.date, dateLocale)} ({m.weightKg} kg)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">
                    Check-in Recente (Depois):
                  </label>
                  <select
                    value={compareIdB}
                    onChange={(e) => setCompareIdB(e.target.value)}
                    className="w-full bg-[#0f172a] border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white cursor-pointer"
                  >
                    {measurements.map((m) => (
                      <option key={m.id} value={m.id}>
                        {formatLocalDate(m.date, dateLocale)} ({m.weightKg} kg)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {measurements.length >= 2 && itemA && itemB ? (
                <div className="space-y-4">
                  {/* Delta de Medidas */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="bg-[#0b1322] border border-slate-800 rounded-2xl p-3 text-center">
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Peso</span>
                      <strong className={`text-base font-black font-mono block mt-0.5 ${itemB.weightKg <= itemA.weightKg ? 'text-teal-400' : 'text-amber-400'}`}>
                        {formatDelta(itemB.weightKg, itemA.weightKg, 'kg')}
                      </strong>
                    </div>

                    <div className="bg-[#0b1322] border border-slate-800 rounded-2xl p-3 text-center">
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Cintura</span>
                      <strong className="text-base font-black font-mono text-teal-400 block mt-0.5">
                        {formatDelta(itemB.waistCm, itemA.waistCm, 'cm')}
                      </strong>
                    </div>

                    <div className="bg-[#0b1322] border border-slate-800 rounded-2xl p-3 text-center">
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Braço</span>
                      <strong className="text-base font-black font-mono text-sky-400 block mt-0.5">
                        {formatDelta(itemB.armsCm, itemA.armsCm, 'cm')}
                      </strong>
                    </div>

                    <div className="bg-[#0b1322] border border-slate-800 rounded-2xl p-3 text-center">
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Coxa</span>
                      <strong className="text-base font-black font-mono text-emerald-400 block mt-0.5">
                        {formatDelta(itemB.thighsCm, itemA.thighsCm, 'cm')}
                      </strong>
                    </div>
                  </div>

                  {/* Seletor de Ângulo das Fotos Comparativas */}
                  <div className="flex items-center justify-center gap-1.5">
                    {([
                      { id: 'front', label: 'Frente' },
                      { id: 'back', label: 'Costas' },
                      { id: 'side', label: 'Perfil' },
                    ] as const).map((angle) => (
                      <button
                        key={angle.id}
                        type="button"
                        onClick={() => setComparePhotoAngle(angle.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          comparePhotoAngle === angle.id
                            ? 'bg-teal-500 text-slate-950 font-black shadow-sm'
                            : 'bg-[#0b1322] text-slate-400 hover:text-white border border-slate-800'
                        }`}
                      >
                        {angle.label}
                      </button>
                    ))}
                  </div>

                  {/* Fotos Comparativas Lado a Lado */}
                  {(() => {
                    const photoA =
                      comparePhotoAngle === 'front'
                        ? itemA.photoFront
                        : comparePhotoAngle === 'back'
                        ? itemA.photoBack
                        : itemA.photoSide;
                    const photoB =
                      comparePhotoAngle === 'front'
                        ? itemB.photoFront
                        : comparePhotoAngle === 'back'
                        ? itemB.photoBack
                        : itemB.photoSide;
                    const angleLabel =
                      comparePhotoAngle === 'front'
                        ? 'Frente'
                        : comparePhotoAngle === 'back'
                        ? 'Costas'
                        : 'Perfil';
                    return (
                      <div className="grid grid-cols-2 gap-3">
                        <div className="bg-[#090e1c] border border-slate-800 rounded-2xl p-3 text-center space-y-2 relative overflow-hidden">
                          <span className="text-xs font-bold text-slate-400 block font-mono">
                            {t.modals.measurementsBefore} · {angleLabel} ({formatLocalDate(itemA.date, dateLocale)})
                          </span>
                          {photoA ? (
                            <div className="relative">
                              <img src={photoA} alt={`${t.modals.measurementsBefore} - ${angleLabel}`} className="w-full max-h-72 object-cover rounded-xl mx-auto border border-slate-700" />
                            </div>
                          ) : (
                            <div className="h-44 bg-slate-900 rounded-xl flex items-center justify-center text-xs text-slate-600">
                              —
                            </div>
                          )}
                        </div>

                        <div className="bg-[#090e1c] border border-slate-800 rounded-2xl p-3 text-center space-y-2 relative overflow-hidden">
                          <span className="text-xs font-bold text-teal-400 block font-mono">
                            {t.modals.measurementsAfter} · {angleLabel} ({formatLocalDate(itemB.date, dateLocale)})
                          </span>
                          {photoB ? (
                            <div className="relative">
                              <img src={photoB} alt={`${t.modals.measurementsAfter} - ${angleLabel}`} className="w-full max-h-72 object-cover rounded-xl mx-auto border border-slate-700" />
                            </div>
                          ) : (
                            <div className="h-44 bg-slate-900 rounded-xl flex items-center justify-center text-xs text-slate-600">
                              —
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <p className="text-xs text-slate-500 text-center py-6">
                  São necessários pelo menos 2 registros com medidas para realizar a comparação.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
