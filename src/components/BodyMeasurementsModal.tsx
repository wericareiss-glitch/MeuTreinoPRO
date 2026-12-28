/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { X, Camera, Lock, Eye, EyeOff, HardDrive } from 'lucide-react';
import { BodyMeasurement, UserProfile } from '../types/workout';
import { useI18n } from '../utils/i18n';
import { displayToKg, formatWeightValue, useWeightUnit } from '../utils/weightUnit';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import {
  compressProgressPhotoFile,
  estimateMeasurementsPhotoBytes,
  formatPhotoByteSize,
  getEffectivePhotoBudgetBytes,
  getLocalOnlyPhotosPref,
  isPhotoVaultIndexedDbSupported,
  setLocalOnlyPhotosPref,
} from '../utils/measurementPhotos';
import { getLocalDateInputValue } from './bodyMeasurements/measurementFormatters';
import { PhotoStoragePanel } from './bodyMeasurements/PhotoStoragePanel';
import { MeasurementCheckinTab } from './bodyMeasurements/MeasurementCheckinTab';
import { MeasurementHistoryTab } from './bodyMeasurements/MeasurementHistoryTab';
import { MeasurementCompareTab } from './bodyMeasurements/MeasurementCompareTab';

interface BodyMeasurementsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user?: UserProfile | null;
  measurements: BodyMeasurement[];
  onSaveMeasurement: (m: BodyMeasurement) => void;
  onDeleteMeasurement: (id: string) => void;
}

export const BodyMeasurementsModal: React.FC<BodyMeasurementsModalProps> = ({
  isOpen,
  onClose,
  user = null,
  measurements,
  onSaveMeasurement,
  onDeleteMeasurement,
}) => {
  const { t, tr } = useI18n();
  const [weightUnit] = useWeightUnit();
  const titleId = React.useId();
  useModalBodyLock(isOpen);
  const { handleProps: sheetDragProps, sheetStyle } = useSheetDragToClose(isOpen, onClose);
  const [activeSubTab, setActiveSubTab] = useState<'new' | 'history' | 'compare'>('new');
  const [historyVisibleCount, setHistoryVisibleCount] = useState(15);

  // New entry form state
  const [date, setDate] = useState(() => getLocalDateInputValue());
  const [weightKg, setWeightKg] = useState<string>(() =>
    formatWeightValue(measurements[0]?.weightKg || user?.weightKg || 75, weightUnit, 1)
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
  const [comparePhotoLayout, setComparePhotoLayout] = useState<'slider' | 'side_by_side'>('slider');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [privacyMode, setPrivacyMode] = useState(false);
  const [showStoragePanel, setShowStoragePanel] = useState(false);
  const [localOnlyPhotos, setLocalOnlyPhotos] = useState<boolean>(() =>
    getLocalOnlyPhotosPref(user?.id)
  );
  const [isBackgroundShieldActive, setIsBackgroundShieldActive] = useState(false);
  const wasOpenRef = React.useRef(false);
  const isMountedRef = React.useRef(true);
  const saveTimerRef = React.useRef<number | null>(null);

  const isIdbPhotoVault = isPhotoVaultIndexedDbSupported();
  const effectivePhotoBudgetBytes = getEffectivePhotoBudgetBytes(isIdbPhotoVault);
  const photoStorage = useMemo(
    () => estimateMeasurementsPhotoBytes(measurements, user?.id),
    [measurements, user?.id]
  );
  const photoStoragePercent = Math.min(
    100,
    Math.round((photoStorage.totalBytes / effectivePhotoBudgetBytes) * 100)
  );

  const handleToggleLocalOnlyPhotos = () => {
    const next = !localOnlyPhotos;
    setLocalOnlyPhotos(next);
    setLocalOnlyPhotosPref(user?.id, next);

    if (user?.id && !user.isVisitor) {
      const uid = user.id;
      const photoMeasurements = measurements.filter((m) =>
        Boolean(m.photoFront || m.photoBack || m.photoSide)
      );
      const photoMeasurementIds = photoMeasurements.map((m) => m.id);

      if (next) {
        void import('../services/firebase')
          .then(({ purgeMeasurementPhotosFromCloud }) => purgeMeasurementPhotosFromCloud(uid))
          .then((purged) => {
            if (!purged && photoMeasurementIds.length > 0) {
              void import('../utils/syncQueue').then(({ recordDirtySyncItems }) => {
                recordDirtySyncItems(uid, 'measurements', photoMeasurementIds);
              });
            }
          })
          .catch(() => {
            if (photoMeasurementIds.length > 0) {
              void import('../utils/syncQueue').then(({ recordDirtySyncItems }) => {
                recordDirtySyncItems(uid, 'measurements', photoMeasurementIds);
              });
            }
          });
      } else if (photoMeasurements.length > 0) {
        void import('../utils/syncQueue').then(({ recordDirtySyncItems, clearDirtySyncItem }) => {
          recordDirtySyncItems(uid, 'measurements', photoMeasurementIds);
          void import('../services/firebase')
            .then(async ({ syncMeasurementToCloud }) => {
              const nowIso = new Date().toISOString();
              for (const measurement of photoMeasurements) {
                if (getLocalOnlyPhotosPref(uid)) break;
                const synced = await syncMeasurementToCloud(uid, {
                  ...measurement,
                  updatedAt: nowIso,
                });
                if (synced) {
                  clearDirtySyncItem(uid, 'measurements', measurement.id);
                }
              }
            })
            .catch(() => {});
        });
      }
    }
  };

  // Comparison selector
  const [compareIdA, setCompareIdA] = useState<string>(() => measurements[measurements.length - 1]?.id || '');
  const [compareIdB, setCompareIdB] = useState<string>(() => measurements[0]?.id || '');

  const resetFormFields = React.useCallback((defaultWeightValKg: number) => {
    setWeightKg(formatWeightValue(defaultWeightValKg, weightUnit, 1));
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
    setPhotoError(null);
    setFormError(null);
    setSaveSuccess(false);
  }, [weightUnit]);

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
      setLocalOnlyPhotos(getLocalOnlyPhotosPref(user?.id));
      setActiveSubTab('new');
      setHistoryVisibleCount(15);
      setConfirmDeleteId(null);
      setComparePhotoAngle('front');
    }
  }, [isOpen, measurements, user?.id, user?.weightKg, resetFormFields]);

  React.useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleVisibilityChange = () => {
      setIsBackgroundShieldActive(document.visibilityState === 'hidden');
    };
    const handleWindowBlur = () => setIsBackgroundShieldActive(true);
    const handleWindowFocus = () => setIsBackgroundShieldActive(false);

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      setIsBackgroundShieldActive(false);
    };
  }, [isOpen, onClose]);

  React.useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  React.useEffect(() => {
    if (measurements.length === 0) {
      if (compareIdA) setCompareIdA('');
      if (compareIdB) setCompareIdB('');
      return;
    }
    const oldestId = measurements[measurements.length - 1]?.id || '';
    const newestId = measurements[0]?.id || '';
    const validA = measurements.some((m) => m.id === compareIdA);
    const validB = measurements.some((m) => m.id === compareIdB);
    if (!validA && !validB) {
      setCompareIdA(oldestId);
      setCompareIdB(newestId);
      return;
    }
    if (!validA) {
      const fallbackA = oldestId !== compareIdB ? oldestId : measurements.find((m) => m.id !== compareIdB)?.id || oldestId;
      setCompareIdA(fallbackA);
    }
    if (!validB) {
      const fallbackB = newestId !== compareIdA ? newestId : measurements.find((m) => m.id !== compareIdA)?.id || newestId;
      setCompareIdB(fallbackB);
    }
    if (measurements.length >= 2 && validA && validB && compareIdA === compareIdB) {
      const other = measurements.find((m) => m.id !== compareIdA)?.id;
      if (other) setCompareIdB(other);
    }
  }, [measurements, compareIdA, compareIdB]);

  const handleSelectCompareA = (nextId: string) => {
    if (nextId === compareIdB && measurements.length >= 2) {
      setCompareIdB(compareIdA);
    }
    setCompareIdA(nextId);
  };

  const handleSelectCompareB = (nextId: string) => {
    if (nextId === compareIdA && measurements.length >= 2) {
      setCompareIdA(compareIdB);
    }
    setCompareIdB(nextId);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>, slot: 'front' | 'back' | 'side') => {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    inputEl.value = '';
    if (!file) return;
    setPhotoError(null);

    void compressProgressPhotoFile(file, 960, 0.8)
      .then(({ dataUrl }) => {
        if (!isMountedRef.current) return;
        if (slot === 'front') setPhotoFront(dataUrl);
        if (slot === 'back') setPhotoBack(dataUrl);
        if (slot === 'side') setPhotoSide(dataUrl);
      })
      .catch((err) => {
        if (!isMountedRef.current) return;
        const isInvalidImage = err instanceof Error && err.message === 'INVALID_IMAGE';
        setPhotoError(
          isInvalidImage
            ? tr(
                'Formato de imagem inválido ou corrompido.',
                'Invalid or corrupted image format.',
                'Formato de imagen inválido o dañado.'
              )
            : tr(
                'Não foi possível processar esta foto.',
                'Could not process this photo.',
                'No se pudo procesar esta foto.'
              )
        );
      });
  };

  const handleRemovePhoto = (slot: 'front' | 'back' | 'side') => {
    if (slot === 'front') setPhotoFront(undefined);
    if (slot === 'back') setPhotoBack(undefined);
    if (slot === 'side') setPhotoSide(undefined);
  };

  const validateOptionalCm = (
    raw: string,
    label: string,
    maxCm = 250
  ): { ok: true; value: number | undefined } | { ok: false; error: string } => {
    const trimmed = raw.trim();
    if (!trimmed) return { ok: true, value: undefined };
    const parsed = parseFloat(trimmed.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed < 10 || parsed > maxCm) {
      return {
        ok: false,
        error: tr(
          `${label} deve estar entre 10 e ${maxCm} cm.`,
          `${label} must be between 10 and ${maxCm} cm.`,
          `${label} debe estar entre 10 y ${maxCm} cm.`
        ),
      };
    }
    return { ok: true, value: Math.round(parsed * 10) / 10 };
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsedWeight = parseFloat(weightKg.replace(',', '.'));
    const weightInKg = displayToKg(parsedWeight, weightUnit);
    if (!Number.isFinite(parsedWeight) || !Number.isFinite(weightInKg) || weightInKg < 20 || weightInKg > 300) {
      const rangeLabel = weightUnit === 'lb' ? '44 lb – 661 lb' : '20 kg – 300 kg';
      setFormError(
        tr(
          `Informe um peso válido entre ${rangeLabel}.`,
          `Please enter a valid weight between ${rangeLabel}.`,
          `Ingresa un peso válido entre ${rangeLabel}.`
        )
      );
      return;
    }

    const waistRes = validateOptionalCm(waistCm, tr('Cintura', 'Waist', 'Cintura'), 250);
    const chestRes = validateOptionalCm(chestCm, tr('Tórax', 'Chest', 'Pecho'), 250);
    const armsRes = validateOptionalCm(armsCm, tr('Braço', 'Arm', 'Brazo'), 150);
    const thighsRes = validateOptionalCm(thighsCm, tr('Coxa', 'Thigh', 'Muslo'), 200);
    const calvesRes = validateOptionalCm(calvesCm, tr('Panturrilha', 'Calf', 'Pantorrilla'), 150);
    const hipsRes = validateOptionalCm(hipsCm, tr('Quadril', 'Hips', 'Cadera'), 250);

    const firstInvalid = [waistRes, chestRes, armsRes, thighsRes, calvesRes, hipsRes].find(
      (res): res is { ok: false; error: string } => !res.ok
    );
    if (firstInvalid) {
      setFormError(firstInvalid.error);
      return;
    }

    const newEntry: BodyMeasurement = {
      id: `measure_${Date.now()}`,
      date: date || getLocalDateInputValue(),
      weightKg: Math.round(weightInKg * 10) / 10,
      waistCm: waistRes.ok ? waistRes.value : undefined,
      chestCm: chestRes.ok ? chestRes.value : undefined,
      armsCm: armsRes.ok ? armsRes.value : undefined,
      thighsCm: thighsRes.ok ? thighsRes.value : undefined,
      calvesCm: calvesRes.ok ? calvesRes.value : undefined,
      hipsCm: hipsRes.ok ? hipsRes.value : undefined,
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
  const isShielded = privacyMode || isBackgroundShieldActive;

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:pt-[max(1.25rem,env(safe-area-inset-top))] sm:pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pl-[max(1.25rem,env(safe-area-inset-left))] sm:pr-[max(1.25rem,env(safe-area-inset-right))] bg-black/90 sm:bg-black/85 sm:backdrop-blur-md animate-fadeIn"
      onClick={(e) => {
        const hasUnsavedCheckin =
          activeSubTab === 'new' &&
          Boolean(
            waistCm.trim() ||
              chestCm.trim() ||
              armsCm.trim() ||
              thighsCm.trim() ||
              calvesCm.trim() ||
              hipsCm.trim() ||
              notes.trim() ||
              photoFront ||
              photoBack ||
              photoSide
          );
        if (e.target === e.currentTarget && !hasUnsavedCheckin) onClose();
      }}
    >
      <div
        className="bg-[#0e1628] border border-b-0 sm:border-b border-slate-800 rounded-t-3xl sm:rounded-3xl w-full max-w-2xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden relative pb-[env(safe-area-inset-bottom)] sm:pb-0"
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <ModalDragHandle {...sheetDragProps} className="bg-[#0b1220]" />
        {/* Modal Header */}
        <div className="p-4 sm:p-5 bg-[#0b1220] border-b border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2.5 rounded-2xl bg-emerald-500/12 text-emerald-400 border border-emerald-500/25 shrink-0">
                <Camera className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 id={titleId} className="text-base sm:text-lg font-extrabold text-white truncate">
                  {t.modals.measurementsTitle}
                </h2>
                <p className="text-xs text-slate-400 truncate">
                  {t.modals.measurementsSubtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowStoragePanel((prev) => !prev)}
                aria-expanded={showStoragePanel}
                aria-label={tr('Armazenamento e sincronização de fotos', 'Photo storage & sync settings', 'Almacenamiento y sincronización de fotos')}
                title={tr('Armazenamento e sincronização de fotos', 'Photo storage & sync settings', 'Almacenamiento y sincronización de fotos')}
                className={`min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] px-2.5 py-1.5 rounded-xl text-xs font-semibold border inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer active:scale-95 touch-manipulation ${
                  showStoragePanel || photoStoragePercent >= 85
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                    : 'text-slate-300 border-slate-800 hover:bg-slate-800'
                }`}
              >
                <HardDrive className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline font-mono tabular-nums text-[11px]">
                  {formatPhotoByteSize(photoStorage.totalBytes)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPrivacyMode((prev) => !prev)}
                aria-pressed={privacyMode}
                aria-label={
                  privacyMode
                    ? tr('Mostrar fotos e medidas', 'Show photos & measurements', 'Mostrar fotos y medidas')
                    : tr('Ocultar fotos e medidas (Modo Privacidade)', 'Hide photos & measurements (Privacy Mode)', 'Ocultar fotos y medidas (Modo Privacidad)')
                }
                title={
                  privacyMode
                    ? tr('Mostrar fotos e medidas', 'Show photos & measurements', 'Mostrar fotos y medidas')
                    : tr('Ocultar fotos e medidas (Modo Privacidade)', 'Hide photos & measurements (Privacy Mode)', 'Ocultar fotos y medidas (Modo Privacidad)')
                }
                className={`min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] px-2.5 py-1.5 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition-colors cursor-pointer active:scale-95 touch-manipulation ${
                  privacyMode
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                    : 'text-slate-300 border-slate-800 hover:bg-slate-800'
                }`}
              >
                {privacyMode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                <span className="hidden sm:inline">
                  {privacyMode
                    ? tr('Oculto', 'Hidden', 'Oculto')
                    : tr('Privacidade', 'Privacy', 'Privacidad')}
                </span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label={t.common.close}
                className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer flex items-center justify-center active:scale-95 touch-manipulation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Segmented Sub-tabs Navigation */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#080d19] border border-slate-800/80">
            <button
              type="button"
              onClick={() => setActiveSubTab('new')}
              className={`flex-1 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation ${
                activeSubTab === 'new'
                  ? 'bg-emerald-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              + {t.modals.measurementsAddBtn}
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('history')}
              className={`flex-1 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation ${
                activeSubTab === 'history'
                  ? 'bg-emerald-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.modals.measurementsHistoryTab} ({measurements.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('compare')}
              className={`flex-1 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation ${
                activeSubTab === 'compare'
                  ? 'bg-emerald-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.modals.measurementsCompareTab}
            </button>
          </div>

          {(showStoragePanel || photoStoragePercent >= 85) && (
            <PhotoStoragePanel
              totalBytes={photoStorage.totalBytes}
              budgetBytes={effectivePhotoBudgetBytes}
              isHighCapacityVault={isIdbPhotoVault}
              photoCount={photoStorage.photoCount}
              storagePercent={photoStoragePercent}
              localOnlyPhotos={localOnlyPhotos}
              onToggleLocalOnlyPhotos={handleToggleLocalOnlyPhotos}
            />
          )}
        </div>

        {/* Body Content */}
        <div className="relative flex-1 overflow-y-auto overscroll-contain">
          {isShielded && (
            <div className="sticky top-0 inset-x-0 z-20 p-3 bg-amber-950/95 sm:bg-amber-950/90 border-b border-amber-500/30 flex items-center justify-between gap-3 sm:backdrop-blur-md">
              <div className="flex items-center gap-2 text-xs text-amber-200 font-semibold">
                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {tr(
                    'Modo privacidade ativo: fotos e medidas borradas.',
                    'Privacy shield active: photos and measurements blurred.',
                    'Modo privacidad activo: fotos y medidas difuminadas.'
                  )}
                </span>
              </div>
              {privacyMode && (
                <button
                  type="button"
                  onClick={() => setPrivacyMode(false)}
                  className="min-h-[44px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-lg bg-amber-400 text-slate-950 text-xs sm:text-[11px] font-black cursor-pointer shrink-0 active:scale-95 touch-manipulation"
                >
                  {tr('Revelar', 'Reveal', 'Mostrar')}
                </button>
              )}
            </div>
          )}

          <div
            className={`p-4 sm:p-6 space-y-5 relative z-10 transition-colors duration-200 ${
              isShielded ? 'blur-xl select-none pointer-events-none opacity-60' : ''
            }`}
          >
            {activeSubTab === 'new' && (
              <MeasurementCheckinTab
                date={date}
                weightKg={weightKg}
                waistCm={waistCm}
                chestCm={chestCm}
                armsCm={armsCm}
                thighsCm={thighsCm}
                calvesCm={calvesCm}
                hipsCm={hipsCm}
                notes={notes}
                photoFront={photoFront}
                photoBack={photoBack}
                photoSide={photoSide}
                photoError={photoError}
                formError={formError}
                saveSuccess={saveSuccess}
                onDateChange={setDate}
                onWeightChange={setWeightKg}
                onWaistChange={setWaistCm}
                onChestChange={setChestCm}
                onArmsChange={setArmsCm}
                onThighsChange={setThighsCm}
                onCalvesChange={setCalvesCm}
                onHipsChange={setHipsCm}
                onNotesChange={setNotes}
                onPhotoUpload={handlePhotoUpload}
                onRemovePhoto={handleRemovePhoto}
                onSubmit={handleSubmit}
              />
            )}

            {activeSubTab === 'history' && (
              <MeasurementHistoryTab
                measurements={measurements}
                visibleCount={historyVisibleCount}
                confirmDeleteId={confirmDeleteId}
                isShielded={isShielded}
                onStartNewCheckin={() => setActiveSubTab('new')}
                onSetConfirmDeleteId={setConfirmDeleteId}
                onDeleteMeasurement={onDeleteMeasurement}
                onLoadMore={() => setHistoryVisibleCount((prev) => prev + 15)}
              />
            )}

            {activeSubTab === 'compare' && (
              <MeasurementCompareTab
                measurements={measurements}
                compareIdA={compareIdA}
                compareIdB={compareIdB}
                itemA={itemA}
                itemB={itemB}
                comparePhotoAngle={comparePhotoAngle}
                comparePhotoLayout={comparePhotoLayout}
                isShielded={isShielded}
                onSelectCompareA={handleSelectCompareA}
                onSelectCompareB={handleSelectCompareB}
                onSelectPhotoAngle={setComparePhotoAngle}
                onSelectPhotoLayout={setComparePhotoLayout}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
