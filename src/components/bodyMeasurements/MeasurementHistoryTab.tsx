/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Camera, Plus, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import { BodyMeasurement } from '../../types/workout';
import { useI18n } from '../../utils/i18n';
import { formatWeight, formatWeightDelta, useWeightUnit } from '../../utils/weightUnit';
import { EmptyState } from '../common/EmptyState';
import { formatLocalDate } from './measurementFormatters';

interface MeasurementHistoryTabProps {
  measurements: BodyMeasurement[];
  visibleCount: number;
  confirmDeleteId: string | null;
  isShielded: boolean;
  onStartNewCheckin: () => void;
  onSetConfirmDeleteId: (id: string | null) => void;
  onDeleteMeasurement: (id: string) => void;
  onLoadMore: () => void;
}

export const MeasurementHistoryTab: React.FC<MeasurementHistoryTabProps> = ({
  measurements,
  visibleCount,
  confirmDeleteId,
  isShielded,
  onStartNewCheckin,
  onSetConfirmDeleteId,
  onDeleteMeasurement,
  onLoadMore,
}) => {
  const { t, tr, dateLocale } = useI18n();
  const [weightUnit] = useWeightUnit();

  if (measurements.length === 0) {
    return (
      <EmptyState
        icon={<Camera className="w-5 h-5" />}
        title={tr('Nenhum check-in registrado ainda.', 'No check-ins logged yet.', 'Aún no hay registros guardados.')}
        description={tr(
          'Faça seu primeiro registro de peso e medidas corporais para acompanhar sua evolução.',
          'Add your first weight and body measurements to track your progress.',
          'Agrega tu primer registro de peso y medidas para seguir tu evolución.'
        )}
        actionLabel={t.modals.measurementsAddBtn}
        actionIcon={<Plus className="w-4 h-4" />}
        onAction={onStartNewCheckin}
      />
    );
  }

  return (
    <div className="bg-[#090f1d] border border-slate-800/80 rounded-2xl divide-y divide-slate-800/60 overflow-hidden">
      {measurements.slice(0, visibleCount).map((m, idx) => {
        const prev = measurements[idx + 1];
        const weightDiff = prev ? +(m.weightKg - prev.weightKg).toFixed(1) : 0;

        return (
          <div
            key={m.id}
            className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            style={{
              contentVisibility: 'auto',
              containIntrinsicSize: '0 84px',
            }}
          >
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-white font-mono tabular-nums">
                  {formatLocalDate(m.date, dateLocale)}
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="text-xs font-bold text-emerald-400 font-mono tabular-nums">
                  {formatWeight(m.weightKg, weightUnit, { space: true })}
                </span>
                {weightDiff !== 0 && (
                  <span className={`text-[11px] font-semibold inline-flex items-center gap-0.5 font-mono tabular-nums ${weightDiff > 0 ? 'text-amber-300' : 'text-emerald-400'}`}>
                    {weightDiff > 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                    {formatWeightDelta(weightDiff, weightUnit, { space: true })}
                  </span>
                )}
              </div>

              {/* Medidas inline */}
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono text-slate-400 pt-0.5 tabular-nums">
                {m.waistCm !== undefined && <span>{tr('Cintura', 'Waist', 'Cintura')} <strong className="text-slate-200">{m.waistCm}cm</strong></span>}
                {m.armsCm !== undefined && <span>{tr('Braço', 'Arm', 'Brazo')} <strong className="text-slate-200">{m.armsCm}cm</strong></span>}
                {m.chestCm !== undefined && <span>{tr('Tórax', 'Chest', 'Pecho')} <strong className="text-slate-200">{m.chestCm}cm</strong></span>}
                {m.thighsCm !== undefined && <span>{tr('Coxa', 'Thigh', 'Muslo')} <strong className="text-slate-200">{m.thighsCm}cm</strong></span>}
                {m.hipsCm !== undefined && <span>{tr('Quadril', 'Hips', 'Cadera')} <strong className="text-slate-200">{m.hipsCm}cm</strong></span>}
                {m.calvesCm !== undefined && <span>{tr('Panturrilha', 'Calf', 'Pantorrilla')} <strong className="text-slate-200">{m.calvesCm}cm</strong></span>}
              </div>

              {m.notes && (
                <p className="text-xs text-slate-400 italic pt-0.5">
                  “{m.notes}”
                </p>
              )}
            </div>

            {/* Miniaturas de fotos e ação de excluir */}
            <div className="flex items-center gap-2 shrink-0">
              {m.photoFront && (
                <div className="w-10 h-12 rounded-lg border border-slate-800 overflow-hidden bg-slate-900">
                  <img
                    src={m.photoFront}
                    alt={tr('Frente', 'Front', 'Frente')}
                    loading="lazy"
                    decoding="async"
                    className={`w-full h-full object-cover transition-[background-color,border-color,color,transform,opacity] ${
                      isShielded
                        ? 'blur-xl scale-110 select-none pointer-events-none opacity-60'
                        : ''
                    }`}
                  />
                </div>
              )}
              {m.photoBack && (
                <div className="w-10 h-12 rounded-lg border border-slate-800 overflow-hidden bg-slate-900">
                  <img
                    src={m.photoBack}
                    alt={tr('Costas', 'Back', 'Espalda')}
                    loading="lazy"
                    decoding="async"
                    className={`w-full h-full object-cover transition-[background-color,border-color,color,transform,opacity] ${
                      isShielded
                        ? 'blur-xl scale-110 select-none pointer-events-none opacity-60'
                        : ''
                    }`}
                  />
                </div>
              )}
              {m.photoSide && (
                <div className="w-10 h-12 rounded-lg border border-slate-800 overflow-hidden bg-slate-900">
                  <img
                    src={m.photoSide}
                    alt={tr('Perfil', 'Side', 'Perfil')}
                    loading="lazy"
                    decoding="async"
                    className={`w-full h-full object-cover transition-[background-color,border-color,color,transform,opacity] ${
                      isShielded
                        ? 'blur-xl scale-110 select-none pointer-events-none opacity-60'
                        : ''
                    }`}
                  />
                </div>
              )}

              {confirmDeleteId === m.id ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSetConfirmDeleteId(null);
                      onDeleteMeasurement(m.id);
                    }}
                    className="min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-bold bg-rose-500 hover:bg-rose-400 text-white transition-colors cursor-pointer active:scale-95 touch-manipulation"
                  >
                    {t.common.confirm}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetConfirmDeleteId(null)}
                    className="min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer active:scale-95 touch-manipulation"
                  >
                    {t.common.cancel}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onSetConfirmDeleteId(m.id)}
                  className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-9 sm:h-9 sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center rounded-xl text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer active:scale-95 touch-manipulation"
                  title={tr('Excluir este check-in', 'Delete this check-in', 'Eliminar este registro')}
                  aria-label={tr('Excluir este check-in', 'Delete this check-in', 'Eliminar este registro')}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        );
      })}
      {measurements.length > visibleCount && (
        <div className="p-3 text-center bg-[#0b1220]/70">
          <button
            type="button"
            onClick={onLoadMore}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700/80 text-xs font-semibold transition-colors cursor-pointer active:scale-95 touch-manipulation"
          >
            {tr(
              `Carregar mais ${Math.min(15, measurements.length - visibleCount)} (${Math.min(visibleCount, measurements.length)}/${measurements.length})`,
              `Load ${Math.min(15, measurements.length - visibleCount)} more (${Math.min(visibleCount, measurements.length)}/${measurements.length})`,
              `Cargar ${Math.min(15, measurements.length - visibleCount)} más (${Math.min(visibleCount, measurements.length)}/${measurements.length})`
            )}
          </button>
        </div>
      )}
    </div>
  );
};
