/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Camera, Check, Image as ImageIcon, Ruler, X } from 'lucide-react';
import { useI18n } from '../../utils/i18n';
import { useWeightUnit } from '../../utils/weightUnit';
import { selectInputOnFocus, preserveFocusSelectionOnMouseUp, blurOnEnterKey } from '../../utils/mobileInput';

interface MeasurementCheckinTabProps {
  date: string;
  weightKg: string;
  waistCm: string;
  chestCm: string;
  armsCm: string;
  thighsCm: string;
  calvesCm: string;
  hipsCm: string;
  notes: string;
  photoFront?: string;
  photoBack?: string;
  photoSide?: string;
  photoError: string | null;
  formError: string | null;
  saveSuccess: boolean;
  onDateChange: (val: string) => void;
  onWeightChange: (val: string) => void;
  onWaistChange: (val: string) => void;
  onChestChange: (val: string) => void;
  onArmsChange: (val: string) => void;
  onThighsChange: (val: string) => void;
  onCalvesChange: (val: string) => void;
  onHipsChange: (val: string) => void;
  onNotesChange: (val: string) => void;
  onPhotoUpload: (e: React.ChangeEvent<HTMLInputElement>, slot: 'front' | 'back' | 'side') => void;
  onRemovePhoto: (slot: 'front' | 'back' | 'side') => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const MeasurementCheckinTab: React.FC<MeasurementCheckinTabProps> = ({
  date,
  weightKg,
  waistCm,
  chestCm,
  armsCm,
  thighsCm,
  calvesCm,
  hipsCm,
  notes,
  photoFront,
  photoBack,
  photoSide,
  photoError,
  formError,
  saveSuccess,
  onDateChange,
  onWeightChange,
  onWaistChange,
  onChestChange,
  onArmsChange,
  onThighsChange,
  onCalvesChange,
  onHipsChange,
  onNotesChange,
  onPhotoUpload,
  onRemovePhoto,
  onSubmit,
}) => {
  const { t, tr } = useI18n();
  const [weightUnit] = useWeightUnit();

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-semibold text-slate-300 block mb-1">
            {tr('Data do Registro', 'Log Date', 'Fecha del Registro')}
          </label>
          <input
            type="date"
            enterKeyHint="done"
            required
            value={date}
            onChange={(e) => onDateChange(e.target.value)}
            className="w-full min-h-[44px] sm:min-h-[42px] bg-[#090f1d] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs text-white focus:outline-none focus:border-emerald-500 touch-manipulation"
          />
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-300 block mb-1">
            {tr(`Peso Corporal (${weightUnit})`, `Body Weight (${weightUnit})`, `Peso Corporal (${weightUnit})`)}
          </label>
          <input
            type="number"
            inputMode="decimal"
            enterKeyHint="next"
            step="0.1"
            min={weightUnit === 'lb' ? '44' : '20'}
            max={weightUnit === 'lb' ? '662' : '300'}
            required
            value={weightKg}
            onFocus={(e) => selectInputOnFocus(e.currentTarget)}
            onMouseUp={preserveFocusSelectionOnMouseUp}
            onChange={(e) => onWeightChange(e.target.value)}
            className="w-full min-h-[44px] sm:min-h-[42px] bg-[#090f1d] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs font-mono font-bold text-white focus:outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      {/* Perímetros Musculares */}
      <div className="bg-[#090f1d] p-4 rounded-2xl border border-slate-800/80 space-y-3">
        <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
          <Ruler className="w-3.5 h-3.5 text-emerald-400" />
          <span>{tr('Circunferências (cm · opcional)', 'Measurements (cm · optional)', 'Circunferencias (cm · opcional)')}</span>
        </span>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          <div>
            <span className="text-[11px] text-slate-400 block mb-1">{tr('Braço', 'Arm', 'Brazo')}</span>
            <input
              type="number"
              inputMode="decimal"
              enterKeyHint="next"
              step="0.1"
              min="10"
              max="150"
              placeholder="Ex: 38.5"
              value={armsCm}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onChange={(e) => onArmsChange(e.target.value)}
              className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0e1628] border border-slate-700/80 focus:border-emerald-500 rounded-xl px-2.5 py-2 text-[16px] sm:text-xs text-white text-center font-mono focus:outline-none"
            />
          </div>
          <div>
            <span className="text-[11px] text-slate-400 block mb-1">{tr('Cintura', 'Waist', 'Cintura')}</span>
            <input
              type="number"
              inputMode="decimal"
              enterKeyHint="next"
              step="0.1"
              min="10"
              max="250"
              placeholder="Ex: 82"
              value={waistCm}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onChange={(e) => onWaistChange(e.target.value)}
              className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0e1628] border border-slate-700/80 focus:border-emerald-500 rounded-xl px-2.5 py-2 text-[16px] sm:text-xs text-white text-center font-mono focus:outline-none"
            />
          </div>
          <div>
            <span className="text-[11px] text-slate-400 block mb-1">{tr('Tórax', 'Chest', 'Pecho')}</span>
            <input
              type="number"
              inputMode="decimal"
              enterKeyHint="next"
              step="0.1"
              min="10"
              max="250"
              placeholder="Ex: 104"
              value={chestCm}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onChange={(e) => onChestChange(e.target.value)}
              className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0e1628] border border-slate-700/80 focus:border-emerald-500 rounded-xl px-2.5 py-2 text-[16px] sm:text-xs text-white text-center font-mono focus:outline-none"
            />
          </div>
          <div>
            <span className="text-[11px] text-slate-400 block mb-1">{tr('Coxa', 'Thigh', 'Muslo')}</span>
            <input
              type="number"
              inputMode="decimal"
              enterKeyHint="next"
              step="0.1"
              min="10"
              max="200"
              placeholder="Ex: 61"
              value={thighsCm}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onChange={(e) => onThighsChange(e.target.value)}
              className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0e1628] border border-slate-700/80 focus:border-emerald-500 rounded-xl px-2.5 py-2 text-[16px] sm:text-xs text-white text-center font-mono focus:outline-none"
            />
          </div>
          <div>
            <span className="text-[11px] text-slate-400 block mb-1">{tr('Quadril', 'Hips', 'Cadera')}</span>
            <input
              type="number"
              inputMode="decimal"
              enterKeyHint="next"
              step="0.1"
              min="10"
              max="250"
              placeholder="Ex: 98"
              value={hipsCm}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onChange={(e) => onHipsChange(e.target.value)}
              className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0e1628] border border-slate-700/80 focus:border-emerald-500 rounded-xl px-2.5 py-2 text-[16px] sm:text-xs text-white text-center font-mono focus:outline-none"
            />
          </div>
          <div>
            <span className="text-[11px] text-slate-400 block mb-1">{tr('Panturrilha', 'Calf', 'Pantorrilla')}</span>
            <input
              type="number"
              inputMode="decimal"
              enterKeyHint="done"
              step="0.1"
              min="10"
              max="150"
              placeholder="Ex: 39"
              value={calvesCm}
              onFocus={(e) => selectInputOnFocus(e.currentTarget)}
              onMouseUp={preserveFocusSelectionOnMouseUp}
              onKeyDown={blurOnEnterKey}
              onChange={(e) => onCalvesChange(e.target.value)}
              className="w-full min-h-[44px] sm:min-h-[42px] bg-[#0e1628] border border-slate-700/80 focus:border-emerald-500 rounded-xl px-2.5 py-2 text-[16px] sm:text-xs text-white text-center font-mono focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Upload de Fotos de Evolução */}
      <div className="bg-[#090f1d] p-4 rounded-2xl border border-slate-800/80 space-y-3">
        <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
          <Camera className="w-3.5 h-3.5 text-emerald-400" />
          <span>{tr('Fotos de check-in', 'Check-in photos', 'Fotos de control')}</span>
        </span>

        <div className="grid grid-cols-3 gap-2.5">
          {/* Frente */}
          <div className="relative h-32">
            <label className="border border-dashed border-slate-700 hover:border-emerald-400/60 rounded-2xl p-2.5 text-center flex flex-col items-center justify-center cursor-pointer transition-colors bg-[#0e1628] relative overflow-hidden h-full w-full active:scale-[0.98] touch-manipulation">
              {photoFront ? (
                <img src={photoFront} alt={tr('Frente', 'Front', 'Frente')} decoding="async" className="w-full h-full object-cover rounded-xl" />
              ) : (
                <div className="space-y-1">
                  <ImageIcon className="w-5 h-5 mx-auto text-slate-500" />
                  <span className="text-[11px] font-semibold text-slate-300 block">{tr('Frente', 'Front', 'Frente')}</span>
                  <span className="text-[11px] text-slate-500 block">{tr('Enviar', 'Upload', 'Subir')}</span>
                </div>
              )}
              <input type="file" accept="image/*" onChange={(e) => onPhotoUpload(e, 'front')} className="hidden" />
            </label>
            {photoFront && (
              <button
                type="button"
                onClick={() => onRemovePhoto('front')}
                aria-label={tr('Remover foto frontal', 'Remove front photo', 'Eliminar foto frontal')}
                title={tr('Remover foto', 'Remove photo', 'Eliminar foto')}
                className="absolute top-1 right-1 sm:top-1.5 sm:right-1.5 z-10 w-11 h-11 min-w-[44px] min-h-[44px] sm:w-8 sm:h-8 sm:min-w-[32px] sm:min-h-[32px] flex items-center justify-center rounded-full bg-slate-950/85 hover:bg-rose-500 text-slate-200 hover:text-white border border-slate-700 transition-colors cursor-pointer active:scale-90 touch-manipulation"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Costas */}
          <div className="relative h-32">
            <label className="border border-dashed border-slate-700 hover:border-emerald-400/60 rounded-2xl p-2.5 text-center flex flex-col items-center justify-center cursor-pointer transition-colors bg-[#0e1628] relative overflow-hidden h-full w-full active:scale-[0.98] touch-manipulation">
              {photoBack ? (
                <img src={photoBack} alt={tr('Costas', 'Back', 'Espalda')} decoding="async" className="w-full h-full object-cover rounded-xl" />
              ) : (
                <div className="space-y-1">
                  <ImageIcon className="w-5 h-5 mx-auto text-slate-500" />
                  <span className="text-[11px] font-semibold text-slate-300 block">{tr('Costas', 'Back', 'Espalda')}</span>
                  <span className="text-[11px] text-slate-500 block">{tr('Enviar', 'Upload', 'Subir')}</span>
                </div>
              )}
              <input type="file" accept="image/*" onChange={(e) => onPhotoUpload(e, 'back')} className="hidden" />
            </label>
            {photoBack && (
              <button
                type="button"
                onClick={() => onRemovePhoto('back')}
                aria-label={tr('Remover foto de costas', 'Remove back photo', 'Eliminar foto de espalda')}
                title={tr('Remover foto', 'Remove photo', 'Eliminar foto')}
                className="absolute top-1 right-1 sm:top-1.5 sm:right-1.5 z-10 w-11 h-11 min-w-[44px] min-h-[44px] sm:w-8 sm:h-8 sm:min-w-[32px] sm:min-h-[32px] flex items-center justify-center rounded-full bg-slate-950/85 hover:bg-rose-500 text-slate-200 hover:text-white border border-slate-700 transition-colors cursor-pointer active:scale-90 touch-manipulation"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Perfil */}
          <div className="relative h-32">
            <label className="border border-dashed border-slate-700 hover:border-emerald-400/60 rounded-2xl p-2.5 text-center flex flex-col items-center justify-center cursor-pointer transition-colors bg-[#0e1628] relative overflow-hidden h-full w-full active:scale-[0.98] touch-manipulation">
              {photoSide ? (
                <img src={photoSide} alt={tr('Perfil', 'Side', 'Perfil')} decoding="async" className="w-full h-full object-cover rounded-xl" />
              ) : (
                <div className="space-y-1">
                  <ImageIcon className="w-5 h-5 mx-auto text-slate-500" />
                  <span className="text-[11px] font-semibold text-slate-300 block">{tr('Perfil', 'Side', 'Perfil')}</span>
                  <span className="text-[11px] text-slate-500 block">{tr('Enviar', 'Upload', 'Subir')}</span>
                </div>
              )}
              <input type="file" accept="image/*" onChange={(e) => onPhotoUpload(e, 'side')} className="hidden" />
            </label>
            {photoSide && (
              <button
                type="button"
                onClick={() => onRemovePhoto('side')}
                aria-label={tr('Remover foto de perfil', 'Remove side photo', 'Eliminar foto de perfil')}
                title={tr('Remover foto', 'Remove photo', 'Eliminar foto')}
                className="absolute top-1 right-1 sm:top-1.5 sm:right-1.5 z-10 w-11 h-11 min-w-[44px] min-h-[44px] sm:w-8 sm:h-8 sm:min-w-[32px] sm:min-h-[32px] flex items-center justify-center rounded-full bg-slate-950/85 hover:bg-rose-500 text-slate-200 hover:text-white border border-slate-700 transition-colors cursor-pointer active:scale-90 touch-manipulation"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
        {photoError && (
          <p className="text-xs text-rose-400 font-semibold">{photoError}</p>
        )}
      </div>

      {/* Notas */}
      <div>
        <label className="text-xs font-semibold text-slate-300 block mb-1">
          {tr('Notas do Check-in', 'Check-in Notes', 'Notas del Control')}
        </label>
        <textarea
          value={notes}
          onChange={(e) => onNotesChange(e.target.value)}
          placeholder={tr('Ex: Menor retenção, vascularização mais evidente no antebraço e deltóide.', 'E.g., Less water retention, better shoulder and arm definition.', 'Ej.: Menor retención, mejor definición en hombros y brazos.')}
          rows={2}
          className="w-full min-h-[64px] bg-[#090f1d] border border-slate-700 focus:border-emerald-500 rounded-xl p-2.5 text-[16px] sm:text-xs text-white resize-none focus:outline-none touch-manipulation"
        />
      </div>

      {formError && (
        <div className="p-3 rounded-xl bg-rose-500/12 border border-rose-500/35 text-rose-300 text-xs font-semibold flex items-center gap-2 animate-fadeIn">
          <X className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{formError}</span>
        </div>
      )}

      <div className="flex items-center justify-end gap-2 pt-2">
        {saveSuccess && (
          <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1">
            <Check className="w-4 h-4" />
            <span>{t.modals.measurementsSavedToast}</span>
          </span>
        )}
        <button
          type="submit"
          className="min-h-[44px] px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs sm:text-sm active:scale-95 transition-colors cursor-pointer touch-manipulation"
        >
          {t.common.save}
        </button>
      </div>
    </form>
  );
};
