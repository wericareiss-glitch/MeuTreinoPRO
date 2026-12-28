/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { BodyMeasurement } from '../../types/workout';
import { useI18n } from '../../utils/i18n';
import { formatWeight, kgToDisplay, useWeightUnit } from '../../utils/weightUnit';
import { BeforeAfterPhotoSlider } from '../BeforeAfterPhotoSlider';
import { formatLocalDate, formatMeasurementDelta } from './measurementFormatters';

interface MeasurementCompareTabProps {
  measurements: BodyMeasurement[];
  compareIdA: string;
  compareIdB: string;
  itemA?: BodyMeasurement;
  itemB?: BodyMeasurement;
  comparePhotoAngle: 'front' | 'back' | 'side';
  comparePhotoLayout: 'slider' | 'side_by_side';
  isShielded: boolean;
  onSelectCompareA: (id: string) => void;
  onSelectCompareB: (id: string) => void;
  onSelectPhotoAngle: (angle: 'front' | 'back' | 'side') => void;
  onSelectPhotoLayout: (layout: 'slider' | 'side_by_side') => void;
}

export const MeasurementCompareTab: React.FC<MeasurementCompareTabProps> = ({
  measurements,
  compareIdA,
  compareIdB,
  itemA,
  itemB,
  comparePhotoAngle,
  comparePhotoLayout,
  isShielded,
  onSelectCompareA,
  onSelectCompareB,
  onSelectPhotoAngle,
  onSelectPhotoLayout,
}) => {
  const { t, tr, dateLocale } = useI18n();
  const [weightUnit] = useWeightUnit();

  const photoA =
    comparePhotoAngle === 'front'
      ? itemA?.photoFront
      : comparePhotoAngle === 'back'
      ? itemA?.photoBack
      : itemA?.photoSide;
  const photoB =
    comparePhotoAngle === 'front'
      ? itemB?.photoFront
      : comparePhotoAngle === 'back'
      ? itemB?.photoBack
      : itemB?.photoSide;
  const angleLabel =
    comparePhotoAngle === 'front'
      ? tr('Frente', 'Front', 'Frente')
      : comparePhotoAngle === 'back'
      ? tr('Costas', 'Back', 'Espalda')
      : tr('Perfil', 'Side', 'Perfil');

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-semibold text-slate-300 block mb-1">
            {tr('Antes', 'Before', 'Antes')}
          </label>
          <select
            value={compareIdA}
            onChange={(e) => onSelectCompareA(e.target.value)}
            className="w-full min-h-[44px] sm:min-h-[38px] bg-[#090f1d] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs font-semibold text-white cursor-pointer focus:outline-none focus:border-emerald-500"
          >
            {measurements.map((m) => (
              <option key={m.id} value={m.id}>
                {formatLocalDate(m.date, dateLocale)} ({formatWeight(m.weightKg, weightUnit, { space: true })})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-300 block mb-1">
            {tr('Depois', 'After', 'Después')}
          </label>
          <select
            value={compareIdB}
            onChange={(e) => onSelectCompareB(e.target.value)}
            className="w-full min-h-[44px] sm:min-h-[38px] bg-[#090f1d] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs font-semibold text-white cursor-pointer focus:outline-none focus:border-emerald-500"
          >
            {measurements.map((m) => (
              <option key={m.id} value={m.id}>
                {formatLocalDate(m.date, dateLocale)} ({formatWeight(m.weightKg, weightUnit, { space: true })})
              </option>
            ))}
          </select>
        </div>
      </div>

      {measurements.length >= 2 && itemA && itemB ? (
        <div className="space-y-4">
          {/* Faixa unificada de Delta de Medidas */}
          <div className="grid grid-cols-4 divide-x divide-slate-800/75 bg-[#090f1d] border border-slate-800/80 rounded-2xl py-3 px-1.5 text-center">
            <div className="px-1.5 min-w-0">
              <span className="text-[11px] text-slate-400 font-medium block truncate">{tr('Peso', 'Weight', 'Peso')}</span>
              <strong className={`text-sm sm:text-base font-extrabold font-mono block mt-0.5 tabular-nums ${itemB.weightKg <= itemA.weightKg ? 'text-emerald-400' : 'text-amber-300'}`}>
                {formatMeasurementDelta(kgToDisplay(itemB.weightKg, weightUnit), kgToDisplay(itemA.weightKg, weightUnit), weightUnit)}
              </strong>
            </div>

            <div className="px-1.5 min-w-0">
              <span className="text-[11px] text-slate-400 font-medium block truncate">{tr('Cintura', 'Waist', 'Cintura')}</span>
              <strong className="text-sm sm:text-base font-extrabold font-mono text-white block mt-0.5 tabular-nums">
                {formatMeasurementDelta(itemB.waistCm, itemA.waistCm, 'cm')}
              </strong>
            </div>

            <div className="px-1.5 min-w-0">
              <span className="text-[11px] text-slate-400 font-medium block truncate">{tr('Braço', 'Arm', 'Brazo')}</span>
              <strong className="text-sm sm:text-base font-extrabold font-mono text-white block mt-0.5 tabular-nums">
                {formatMeasurementDelta(itemB.armsCm, itemA.armsCm, 'cm')}
              </strong>
            </div>

            <div className="px-1.5 min-w-0">
              <span className="text-[11px] text-slate-400 font-medium block truncate">{tr('Coxa', 'Thigh', 'Muslo')}</span>
              <strong className="text-sm sm:text-base font-extrabold font-mono text-white block mt-0.5 tabular-nums">
                {formatMeasurementDelta(itemB.thighsCm, itemA.thighsCm, 'cm')}
              </strong>
            </div>
          </div>

          {/* Controles de Ângulo e Modo de Comparação */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#090f1d] border border-slate-800">
              {([
                { id: 'front', label: tr('Frente', 'Front', 'Frente') },
                { id: 'back', label: tr('Costas', 'Back', 'Espalda') },
                { id: 'side', label: tr('Perfil', 'Side', 'Perfil') },
              ] as const).map((angle) => (
                <button
                  key={angle.id}
                  type="button"
                  onClick={() => onSelectPhotoAngle(angle.id)}
                  className={`min-h-[44px] sm:min-h-[34px] px-3.5 sm:px-3 py-1.5 sm:py-1 rounded-xl sm:rounded-lg text-xs font-semibold transition-colors cursor-pointer active:scale-95 touch-manipulation ${
                    comparePhotoAngle === angle.id
                      ? 'bg-emerald-500 text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {angle.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#090f1d] border border-slate-800">
              <button
                type="button"
                onClick={() => onSelectPhotoLayout('slider')}
                className={`min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation ${
                  comparePhotoLayout === 'slider'
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tr('Slider', 'Slider', 'Deslizador')}
              </button>
              <button
                type="button"
                onClick={() => onSelectPhotoLayout('side_by_side')}
                className={`min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation ${
                  comparePhotoLayout === 'side_by_side'
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tr('Lado a Lado', 'Side by Side', 'Lado a Lado')}
              </button>
            </div>
          </div>

          {/* Fotos Comparativas: Slider Interativo ou Lado a Lado */}
          {comparePhotoLayout === 'slider' && photoA && photoB ? (
            <BeforeAfterPhotoSlider
              beforeSrc={photoA}
              afterSrc={photoB}
              beforeLabel={`${t.modals.measurementsBefore} · ${angleLabel}`}
              afterLabel={`${t.modals.measurementsAfter} · ${angleLabel}`}
              beforeMeta={`${formatLocalDate(itemA.date, dateLocale)} · ${formatWeight(itemA.weightKg, weightUnit, { space: true })}`}
              afterMeta={`${formatLocalDate(itemB.date, dateLocale)} · ${formatWeight(itemB.weightKg, weightUnit, { space: true })}`}
              deltaLabel={formatMeasurementDelta(kgToDisplay(itemB.weightKg, weightUnit), kgToDisplay(itemA.weightKg, weightUnit), weightUnit)}
              blurred={isShielded}
              gridToggleLabel={tr('Grade 3×3', '3×3 Grid', 'Cuadrícula')}
              dragHintLabel={tr(
                'Arraste a linha central para comparar Antes e Depois',
                'Drag the center line to compare Before & After',
                'Arrastra la línea central para comparar Antes y Después'
              )}
            />
          ) : (
            <div className="space-y-2">
              {comparePhotoLayout === 'slider' && (!photoA || !photoB) && (
                <p className="text-xs text-slate-400 text-center">
                  {tr(
                    'Adicione fotos neste ângulo nos dois check-ins para ativar o slider interativo.',
                    'Add photos for this angle in both check-ins to enable the interactive slider.',
                    'Agrega fotos de este ángulo en ambos registros para activar el deslizador.'
                  )}
                </p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-[#090f1d] border border-slate-800/80 rounded-2xl p-3 text-center space-y-2 relative overflow-hidden">
                  <span className="text-xs font-semibold text-slate-400 block font-mono">
                    {t.modals.measurementsBefore} · {angleLabel} ({formatLocalDate(itemA.date, dateLocale)})
                  </span>
                  {photoA ? (
                    <div className="relative overflow-hidden rounded-xl border border-slate-800">
                      <img
                        src={photoA}
                        alt={`${t.modals.measurementsBefore} - ${angleLabel}`}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        className={`w-full max-h-72 object-cover mx-auto transition-[filter] duration-200 ${isShielded ? 'blur-2xl scale-105' : ''}`}
                      />
                    </div>
                  ) : (
                    <div className="h-44 bg-slate-900 rounded-xl flex items-center justify-center text-xs text-slate-600">
                      —
                    </div>
                  )}
                </div>

                <div className="bg-[#090f1d] border border-slate-800/80 rounded-2xl p-3 text-center space-y-2 relative overflow-hidden">
                  <span className="text-xs font-semibold text-emerald-400 block font-mono">
                    {t.modals.measurementsAfter} · {angleLabel} ({formatLocalDate(itemB.date, dateLocale)})
                  </span>
                  {photoB ? (
                    <div className="relative overflow-hidden rounded-xl border border-slate-800">
                      <img
                        src={photoB}
                        alt={`${t.modals.measurementsAfter} - ${angleLabel}`}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        className={`w-full max-h-72 object-cover mx-auto transition-[filter] duration-200 ${isShielded ? 'blur-2xl scale-105' : ''}`}
                      />
                    </div>
                  ) : (
                    <div className="h-44 bg-slate-900 rounded-xl flex items-center justify-center text-xs text-slate-600">
                      —
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <p className="text-xs text-slate-500 text-center py-6">
          {tr(
            'São necessários pelo menos 2 registros com medidas para realizar a comparação.',
            'At least 2 measurement check-ins are needed to compare progress.',
            'Se necesitan al menos 2 registros con medidas para realizar la comparación.'
          )}
        </p>
      )}
    </div>
  );
};
