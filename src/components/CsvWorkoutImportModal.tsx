/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, Upload, Check, AlertCircle, Calendar, Dumbbell } from 'lucide-react';
import { WorkoutSessionSummary } from '../types/workout';
import {
  CsvWeightUnit,
  parseWorkoutHistoryCsv,
} from '../utils/csvWorkoutImporter';
import { useHistory } from '../contexts/HistoryContext';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../utils/i18n';
import { formatTonnage, kgToDisplay, useWeightUnit } from '../utils/weightUnit';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import { ModalHeader } from './common/ModalHeader';

interface CsvWorkoutImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingSessions: WorkoutSessionSummary[];
  onImported?: (importedCount: number) => void;
}

export const CsvWorkoutImportModal: React.FC<CsvWorkoutImportModalProps> = ({
  isOpen,
  onClose,
  existingSessions,
  onImported,
}) => {
  const { t, tr, dateLocale } = useI18n();
  const [weightUnit] = useWeightUnit();
  const titleId = useId();
  useModalBodyLock(isOpen);
  const { handleProps: dragHandleProps, sheetStyle } = useSheetDragToClose(isOpen, onClose);
  const { currentUser } = useAuth();
  const { importWorkoutSessions } = useHistory();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [rawCsv, setRawCsv] = useState<string>('');
  const [unitOverride, setUnitOverride] = useState<'auto' | CsvWeightUnit>('auto');
  const [isImporting, setIsImporting] = useState(false);
  const [importedResult, setImportedResult] = useState<number | null>(null);
  const [readError, setReadError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFileName(null);
    setRawCsv('');
    setUnitOverride('auto');
    setIsImporting(false);
    setImportedResult(null);
    setReadError(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isImporting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isImporting, onClose]);

  const preview = useMemo(() => {
    if (!rawCsv) return null;
    return parseWorkoutHistoryCsv(rawCsv, {
      existingSessions,
      userId: currentUser?.id,
      unitOverride,
    });
  }, [rawCsv, existingSessions, currentUser?.id, unitOverride]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setReadError(null);
    setImportedResult(null);

    if (file.size > 15 * 1024 * 1024) {
      setReadError(
        tr(
          'Arquivo muito grande (limite 15 MB).',
          'File is too large (15 MB limit).',
          'Archivo demasiado grande (límite 15 MB).'
        )
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setFileName(file.name);
      setRawCsv(content);
      setUnitOverride('auto');
    };
    reader.onerror = () => {
      setReadError(
        tr(
          'Não foi possível ler o arquivo CSV.',
          'Could not read the CSV file.',
          'No se pudo leer el archivo CSV.'
        )
      );
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleConfirmImport = async () => {
    if (!preview || preview.newSessions.length === 0 || isImporting) return;
    setIsImporting(true);
    try {
      const res = await importWorkoutSessions(preview.newSessions);
      setImportedResult(res.importedCount);
      if (res.importedCount > 0) {
        onImported?.(res.importedCount);
      }
    } finally {
      setIsImporting(false);
    }
  };

  const formatShortDate = (iso: string) => {
    const dt = new Date(iso);
    if (isNaN(dt.getTime())) return iso.slice(0, 10);
    return dt.toLocaleDateString(dateLocale, { day: '2-digit', month: 'short', year: 'numeric' });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] bg-black/90 sm:bg-black/85 sm:backdrop-blur-sm animate-fadeIn"
      onClick={() => {
        if (!isImporting) onClose();
      }}
    >
      <div
        className="bg-[#101828] border border-b-0 sm:border-b border-[#1e2c45] rounded-t-3xl sm:rounded-3xl w-full max-w-xl max-h-[90dvh] flex flex-col shadow-2xl relative overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0"
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <ModalDragHandle {...dragHandleProps} className="bg-[#0b1220]" />

        <ModalHeader
          titleId={titleId}
          title={tr('Importar Histórico (Strong / Hevy)', 'Import History (Strong / Hevy)', 'Importar Historial (Strong / Hevy)')}
          subtitle={tr(
            'Traga seus treinos antigos em CSV direto para os gráficos e recordes.',
            'Bring your past CSV workouts directly into charts and PRs.',
            'Trae tus entrenos pasados en CSV directo a gráficos y récords.'
          )}
          icon={<FileSpreadsheet className="w-5 h-5" />}
          closeLabel={t.common.close}
          onClose={() => {
            if (!isImporting) onClose();
          }}
        />

        <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain flex-1 space-y-4">
          {importedResult !== null ? (
            <div className="py-8 px-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-center space-y-3 animate-fadeIn">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500 text-slate-950 flex items-center justify-center mx-auto">
                <Check className="w-6 h-6 stroke-[3]" />
              </div>
              <h3 className="text-base font-extrabold text-white">
                {tr(
                  `${importedResult} treino(s) importado(s)!`,
                  `${importedResult} workout(s) imported!`,
                  `¡${importedResult} entreno(s) importado(s)!`
                )}
              </h3>
              <p className="text-xs text-slate-300 max-w-sm mx-auto leading-relaxed">
                {tr(
                  'Seus gráficos de evolução, estimativas de 1RM, PRs históricos e retrospectiva mensal já foram atualizados automaticamente.',
                  'Your progression charts, 1RM estimates, historical PRs, and monthly retrospective have been automatically updated.',
                  'Tus gráficos de evolución, 1RM estimado, récords y resumen mensual ya se actualizaron automáticamente.'
                )}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer transition-[background-color,border-color,color,transform,opacity] active:scale-95 touch-manipulation"
              >
                {tr('Concluir', 'Done', 'Listo')}
              </button>
            </div>
          ) : (
            <>
              {/* Seletor de arquivo */}
              <div className="p-4 rounded-2xl bg-[#0b1220] border border-dashed border-slate-700 hover:border-emerald-500/50 transition-colors text-center space-y-2.5">
                <Upload className="w-7 h-7 text-emerald-400 mx-auto" />
                <div>
                  <p className="text-xs sm:text-sm font-bold text-white">
                    {fileName || tr('Selecione o arquivo .CSV exportado do Strong ou Hevy', 'Select your exported Strong or Hevy .CSV file', 'Selecciona el archivo .CSV exportado de Strong o Hevy')}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {tr(
                      'Strong: Configurações → Exportar Dados · Hevy: Perfil → Configurações → Exportar CSV',
                      'Strong: Settings → Export Data · Hevy: Profile → Settings → Export CSV',
                      'Strong: Ajustes → Exportar Datos · Hevy: Perfil → Ajustes → Exportar CSV'
                    )}
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv,text/plain"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors active:scale-[0.98] touch-manipulation"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {fileName
                      ? tr('Trocar arquivo CSV', 'Choose another CSV', 'Cambiar archivo CSV')
                      : tr('Escolher arquivo .CSV', 'Choose .CSV file', 'Elegir archivo .CSV')}
                  </span>
                </button>
              </div>

              {readError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{readError}</span>
                </div>
              )}

              {/* Preview do CSV */}
              {preview && preview.error && (
                <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>
                      {preview.error === 'unsupported_format'
                        ? tr('Formato CSV não reconhecido', 'Unrecognized CSV format', 'Formato CSV no reconocido')
                        : tr('Arquivo CSV vazio', 'Empty CSV file', 'Archivo CSV vacío')}
                    </span>
                  </div>
                  <p className="text-amber-200/80 leading-relaxed">
                    {tr(
                      'Verifique se o arquivo é uma exportação padrão do aplicativo Strong ou Hevy (com cabeçalho de colunas).',
                      'Make sure the file is a standard export from the Strong or Hevy app (with column headers).',
                      'Asegúrate de que el archivo sea una exportación estándar de Strong o Hevy (con encabezados).'
                    )}
                  </p>
                </div>
              )}

              {preview && !preview.error && (
                <div className="space-y-3.5 animate-fadeIn">
                  {/* Fonte detectada + Seletor de unidade */}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <div className="text-xs text-slate-300">
                      <span className="text-slate-400">{tr('Origem:', 'Source:', 'Origen:')}</span>{' '}
                      <strong className="text-emerald-400 font-bold">
                        {preview.source === 'hevy' ? 'Hevy' : 'Strong'}
                      </strong>
                      {preview.dateRange && (
                        <>
                          <span className="text-slate-600 mx-1.5" aria-hidden="true">·</span>
                          <span className="text-slate-400 font-mono text-[11px] tabular-nums">
                            {formatShortDate(preview.dateRange.earliest)} → {formatShortDate(preview.dateRange.latest)}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="inline-flex items-center gap-1 p-1 sm:p-0.5 rounded-xl sm:rounded-lg bg-[#0b1220] border border-slate-800 text-xs sm:text-[11px]">
                      <button
                        type="button"
                        onClick={() => setUnitOverride('kg')}
                        className={`min-h-[44px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-md font-bold cursor-pointer transition-colors active:scale-95 touch-manipulation ${
                          preview.effectiveUnit === 'kg'
                            ? 'bg-emerald-500 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        kg
                      </button>
                      <button
                        type="button"
                        onClick={() => setUnitOverride('lbs')}
                        className={`min-h-[44px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-md font-bold cursor-pointer transition-colors active:scale-95 touch-manipulation ${
                          preview.effectiveUnit === 'lbs'
                            ? 'bg-emerald-500 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        lbs → kg
                      </button>
                    </div>
                  </div>

                  {/* KPI Strip */}
                  <div className="grid grid-cols-3 divide-x divide-slate-800/80 bg-[#0b1220] border border-slate-800 rounded-2xl py-3 text-center">
                    <div className="px-2">
                      <span className="text-[11px] text-slate-400 block">
                        {tr('Treinos novos', 'New workouts', 'Entrenos nuevos')}
                      </span>
                      <strong className="text-base font-mono font-extrabold text-emerald-400 tabular-nums mt-0.5 block">
                        {preview.newSessions.length}
                      </strong>
                    </div>
                    <div className="px-2">
                      <span className="text-[11px] text-slate-400 block">
                        {tr('Séries', 'Sets', 'Series')}
                      </span>
                      <strong className="text-base font-mono font-extrabold text-white tabular-nums mt-0.5 block">
                        {preview.totalSets.toLocaleString(dateLocale)}
                      </strong>
                    </div>
                    <div className="px-2">
                      <span className="text-[11px] text-slate-400 block">
                        {tr('Tonelagem', 'Tonnage', 'Tonelaje')}
                      </span>
                      <strong className="text-base font-mono font-extrabold text-white tabular-nums mt-0.5 block">
                        {formatTonnage(preview.totalTonnageKg, weightUnit)}
                      </strong>
                    </div>
                  </div>

                  {preview.duplicateCount > 0 && (
                    <p className="text-[11px] text-slate-400 px-1">
                      {tr(
                        `${preview.duplicateCount} treino(s) já existente(s) no seu histórico serão ignorados para evitar duplicatas.`,
                        `${preview.duplicateCount} workout(s) already in your history will be skipped to prevent duplicates.`,
                        `${preview.duplicateCount} entreno(s) ya existente(s) se omitirán para evitar duplicados.`
                      )}
                    </p>
                  )}

                  {/* Prévia das sessões */}
                  {preview.newSessions.length > 0 ? (
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-semibold text-slate-400 px-1 block">
                        {tr('Prévia dos treinos mais recentes:', 'Preview of most recent workouts:', 'Vista previa de entrenos recientes:')}
                      </span>
                      <div className="space-y-1.5 max-h-48 overflow-y-auto overscroll-contain pr-0.5">
                        {preview.newSessions.slice(0, 6).map((sess) => (
                          <div
                            key={sess.id}
                            className="p-2.5 rounded-xl bg-[#0b1220] border border-slate-800/80 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-bold text-white truncate block">{sess.splitName}</span>
                              <span className="text-[11px] text-slate-400 inline-flex items-center gap-1.5 mt-0.5">
                                <Calendar className="w-3 h-3 shrink-0" />
                                <span>{formatShortDate(sess.date)}</span>
                                <span aria-hidden="true">·</span>
                                <Dumbbell className="w-3 h-3 shrink-0" />
                                <span>{sess.completedExercises.length} ex.</span>
                              </span>
                            </div>
                            <div className="text-right font-mono tabular-nums shrink-0">
                              <span className="text-emerald-400 font-bold block">{sess.totalSets} sets</span>
                              <span className="text-[11px] text-slate-400">
                                {Math.round(kgToDisplay(sess.totalVolumeLoadKg, weightUnit)).toLocaleString(dateLocale)}
                                {weightUnit}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-[#0b1220] border border-slate-800 text-center text-xs text-slate-300">
                      {tr(
                        'Todos os treinos deste arquivo já estão presentes no seu histórico.',
                        'All workouts in this file are already in your history.',
                        'Todos los entrenos de este archivo ya están en tu historial.'
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={preview.newSessions.length === 0 || isImporting}
                    onClick={handleConfirmImport}
                    className="w-full min-h-[46px] py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-black text-xs flex items-center justify-center gap-2 transition-[background-color,border-color,color,transform,opacity] cursor-pointer active:scale-[0.98] touch-manipulation"
                  >
                    <Check className="w-4 h-4 stroke-[2.5]" />
                    <span>
                      {isImporting
                        ? tr('Importando histórico...', 'Importing history...', 'Importando historial...')
                        : tr(
                            `Importar ${preview.newSessions.length} Treino(s)`,
                            `Import ${preview.newSessions.length} Workout(s)`,
                            `Importar ${preview.newSessions.length} Entreno(s)`
                          )}
                    </span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
