/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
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
  Lock,
  Eye,
  EyeOff,
  HardDrive,
  Smartphone
} from 'lucide-react';
import { BodyMeasurement, UserProfile } from '../types/workout';
import { useI18n } from '../utils/i18n';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import { EmptyState } from './common/EmptyState';
import { BeforeAfterPhotoSlider } from './BeforeAfterPhotoSlider';
import {
  LOCAL_PHOTO_SOFT_BUDGET_BYTES,
  compressProgressPhotoCanvas,
  estimateMeasurementsPhotoBytes,
  formatPhotoByteSize,
  getLocalOnlyPhotosPref,
  setLocalOnlyPhotosPref,
} from '../utils/measurementPhotos';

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
  const { t, tr, dateLocale } = useI18n();
  const titleId = React.useId();
  useModalBodyLock(isOpen);
  const { handleProps: sheetDragProps, sheetStyle } = useSheetDragToClose(isOpen, onClose);
  const [activeSubTab, setActiveSubTab] = useState<'new' | 'history' | 'compare'>('new');
  const [historyVisibleCount, setHistoryVisibleCount] = useState(15);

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

  const photoStorage = useMemo(
    () => estimateMeasurementsPhotoBytes(measurements),
    [measurements]
  );
  const photoStoragePercent = Math.min(
    100,
    Math.round((photoStorage.totalBytes / LOCAL_PHOTO_SOFT_BUDGET_BYTES) * 100)
  );

  const handleToggleLocalOnlyPhotos = () => {
    setLocalOnlyPhotos((prev) => {
      const next = !prev;
      setLocalOnlyPhotosPref(user?.id, next);
      return next;
    });
  };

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
    setPhotoError(null);
    setFormError(null);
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
    setPhotoError(null);

    const reader = new FileReader();
    reader.onerror = () => {
      if (!isMountedRef.current) return;
      setPhotoError(
        tr(
          'Não foi possível ler o arquivo de imagem selecionado.',
          'Could not read the selected image file.',
          'No se pudo leer el archivo de imagen seleccionado.'
        )
      );
    };
    reader.onload = (event) => {
      if (!isMountedRef.current) return;
      const resultUrl = event.target?.result;
      if (typeof resultUrl !== 'string') return;
      const img = new Image();
      img.onerror = () => {
        if (!isMountedRef.current) return;
        setPhotoError(
          tr(
            'Formato de imagem inválido ou corrompido.',
            'Invalid or corrupted image format.',
            'Formato de imagen inválido o dañado.'
          )
        );
      };
      img.onload = () => {
        if (!isMountedRef.current) return;
        try {
          const { dataUrl } = compressProgressPhotoCanvas(img, 640, 0.72);
          if (slot === 'front') setPhotoFront(dataUrl);
          if (slot === 'back') setPhotoBack(dataUrl);
          if (slot === 'side') setPhotoSide(dataUrl);
        } catch {
          if (isMountedRef.current) {
            setPhotoError(
              tr(
                'Não foi possível processar esta foto.',
                'Could not process this photo.',
                'No se pudo procesar esta foto.'
              )
            );
          }
        }
      };
      img.src = resultUrl;
    };
    reader.readAsDataURL(file);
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
    if (!Number.isFinite(parsedWeight) || parsedWeight < 20 || parsedWeight > 300) {
      setFormError(
        tr(
          'Informe um peso válido entre 20 kg e 300 kg.',
          'Please enter a valid weight between 20 kg and 300 kg.',
          'Ingresa un peso válido entre 20 kg y 300 kg.'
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
      weightKg: Math.round(parsedWeight * 10) / 10,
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

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-5 bg-black/85 backdrop-blur-md animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="bg-[#0e1628] border border-b-0 sm:border-b border-slate-800 rounded-t-3xl sm:rounded-3xl w-full max-w-2xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden relative pb-[env(safe-area-inset-bottom)] sm:pb-0"
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <ModalDragHandle {...sheetDragProps} className="bg-[#0b1220]" />
        {/* Modal Header (Compacto: título + privacidade + armazenamento + fechar) */}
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
                title={tr('Armazenamento e sincronização de fotos', 'Photo storage & sync settings', 'Almacenamiento y sincronización de fotos')}
                className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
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
                title={
                  privacyMode
                    ? tr('Mostrar fotos e medidas', 'Show photos & measurements', 'Mostrar fotos y medidas')
                    : tr('Ocultar fotos e medidas (Modo Privacidade)', 'Hide photos & measurements (Privacy Mode)', 'Ocultar fotos y medidas (Modo Privacidad)')
                }
                className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-colors cursor-pointer ${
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
                className="min-h-[38px] min-w-[38px] p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Segmented Sub-tabs Navigation (integrada no topo) */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#080d19] border border-slate-800/80">
            <button
              type="button"
              onClick={() => setActiveSubTab('new')}
              className={`flex-1 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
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
              className={`flex-1 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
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
              className={`flex-1 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeSubTab === 'compare'
                  ? 'bg-emerald-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.modals.measurementsCompareTab}
            </button>
          </div>

          {/* Painel de Armazenamento e Sincronização de Fotos (sob demanda ou quando próximo do limite) */}
          {(showStoragePanel || photoStoragePercent >= 85) && (
            <div className="p-3 rounded-xl bg-[#090f1d] border border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 animate-fadeIn">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <HardDrive className="w-4 h-4 text-slate-400 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-300 font-semibold truncate">
                      {tr('Fotos locais (WebP)', 'Local photos (WebP)', 'Fotos locales (WebP)')}
                      {photoStorage.photoCount > 0 ? ` · ${photoStorage.photoCount}` : ''}
                    </span>
                    <span
                      className={`font-mono font-bold shrink-0 tabular-nums ${
                        photoStoragePercent >= 90
                          ? 'text-rose-400'
                          : photoStoragePercent >= 70
                            ? 'text-amber-400'
                            : 'text-slate-300'
                      }`}
                    >
                      {formatPhotoByteSize(photoStorage.totalBytes)} / {formatPhotoByteSize(LOCAL_PHOTO_SOFT_BUDGET_BYTES)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden mt-1.5">
                    <div
                      className={`h-full transition-all duration-300 ${
                        photoStoragePercent >= 90
                          ? 'bg-rose-500'
                          : photoStoragePercent >= 70
                            ? 'bg-amber-400'
                            : 'bg-emerald-400'
                      }`}
                      style={{ width: `${Math.max(photoStorage.totalBytes > 0 ? 4 : 0, photoStoragePercent)}%` }}
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={localOnlyPhotos}
                onClick={handleToggleLocalOnlyPhotos}
                title={tr(
                  'Quando ativado, peso e medidas sincronizam na nuvem, mas as fotos ficam salvas apenas neste aparelho.',
                  'When enabled, weight and measurements sync to the cloud while photos stay only on this device.',
                  'Cuando está activado, peso y medidas se sincronizan en la nube, pero las fotos quedan solo en este dispositivo.'
                )}
                className={`min-h-[34px] px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold flex items-center gap-2 transition-colors cursor-pointer shrink-0 ${
                  localOnlyPhotos
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : 'bg-[#0e1628] border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {tr('Fotos só neste aparelho', 'Photos device-only', 'Fotos solo en este dispositivo')}
                </span>
                <span
                  className={`w-7 h-4 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                    localOnlyPhotos ? 'bg-emerald-400 justify-end' : 'bg-slate-700 justify-start'
                  }`}
                >
                  <span className="w-3 h-3 rounded-full bg-slate-950 block" />
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Body Content */}
        <div className="relative flex-1 overflow-y-auto">
          {(privacyMode || isBackgroundShieldActive) && (
            <div className="sticky top-0 inset-x-0 z-20 p-3 bg-amber-950/90 border-b border-amber-500/30 flex items-center justify-between gap-3 backdrop-blur-md">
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
                  className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 text-[11px] font-black cursor-pointer shrink-0"
                >
                  {tr('Revelar', 'Reveal', 'Mostrar')}
                </button>
              )}
            </div>
          )}
          <div
            className={`p-4 sm:p-6 space-y-5 relative z-10 transition-all duration-200 ${
              privacyMode || isBackgroundShieldActive ? 'blur-xl select-none pointer-events-none opacity-60' : ''
            }`}
          >
          {/* TAB 1: NEW ENTRY */}
          {activeSubTab === 'new' && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    {tr('Data do Registro', 'Log Date', 'Fecha del Registro')}
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-h-[42px] bg-[#090f1d] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    {tr('Peso Corporal (kg)', 'Body Weight (kg)', 'Peso Corporal (kg)')}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="20"
                    max="300"
                    required
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    className="w-full min-h-[42px] bg-[#090f1d] border border-slate-700 rounded-xl px-3 py-2 text-[16px] sm:text-xs font-mono font-bold text-white focus:outline-none focus:border-emerald-500"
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
                      step="0.1"
                      min="10"
                      max="150"
                      placeholder="Ex: 38.5"
                      value={armsCm}
                      onChange={(e) => setArmsCm(e.target.value)}
                      className="w-full min-h-[42px] bg-[#0e1628] border border-slate-700/80 focus:border-emerald-500 rounded-xl px-2.5 py-2 text-[16px] sm:text-xs text-white text-center font-mono focus:outline-none"
                    />
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block mb-1">{tr('Cintura', 'Waist', 'Cintura')}</span>
                    <input
                      type="number"
                      step="0.1"
                      min="10"
                      max="250"
                      placeholder="Ex: 82"
                      value={waistCm}
                      onChange={(e) => setWaistCm(e.target.value)}
                      className="w-full min-h-[42px] bg-[#0e1628] border border-slate-700/80 focus:border-emerald-500 rounded-xl px-2.5 py-2 text-[16px] sm:text-xs text-white text-center font-mono focus:outline-none"
                    />
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block mb-1">{tr('Tórax', 'Chest', 'Pecho')}</span>
                    <input
                      type="number"
                      step="0.1"
                      min="10"
                      max="250"
                      placeholder="Ex: 104"
                      value={chestCm}
                      onChange={(e) => setChestCm(e.target.value)}
                      className="w-full min-h-[42px] bg-[#0e1628] border border-slate-700/80 focus:border-emerald-500 rounded-xl px-2.5 py-2 text-[16px] sm:text-xs text-white text-center font-mono focus:outline-none"
                    />
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block mb-1">{tr('Coxa', 'Thigh', 'Muslo')}</span>
                    <input
                      type="number"
                      step="0.1"
                      min="10"
                      max="200"
                      placeholder="Ex: 61"
                      value={thighsCm}
                      onChange={(e) => setThighsCm(e.target.value)}
                      className="w-full min-h-[42px] bg-[#0e1628] border border-slate-700/80 focus:border-emerald-500 rounded-xl px-2.5 py-2 text-[16px] sm:text-xs text-white text-center font-mono focus:outline-none"
                    />
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block mb-1">{tr('Quadril', 'Hips', 'Cadera')}</span>
                    <input
                      type="number"
                      step="0.1"
                      min="10"
                      max="250"
                      placeholder="Ex: 98"
                      value={hipsCm}
                      onChange={(e) => setHipsCm(e.target.value)}
                      className="w-full min-h-[42px] bg-[#0e1628] border border-slate-700/80 focus:border-emerald-500 rounded-xl px-2.5 py-2 text-[16px] sm:text-xs text-white text-center font-mono focus:outline-none"
                    />
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block mb-1">{tr('Panturrilha', 'Calf', 'Pantorrilla')}</span>
                    <input
                      type="number"
                      step="0.1"
                      min="10"
                      max="150"
                      placeholder="Ex: 39"
                      value={calvesCm}
                      onChange={(e) => setCalvesCm(e.target.value)}
                      className="w-full min-h-[42px] bg-[#0e1628] border border-slate-700/80 focus:border-emerald-500 rounded-xl px-2.5 py-2 text-[16px] sm:text-xs text-white text-center font-mono focus:outline-none"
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
                    <label className="border border-dashed border-slate-700 hover:border-emerald-400/60 rounded-2xl p-2.5 text-center flex flex-col items-center justify-center cursor-pointer transition-colors bg-[#0e1628] relative overflow-hidden h-full w-full">
                      {photoFront ? (
                        <img src={photoFront} alt={tr('Frente', 'Front', 'Frente')} decoding="async" className="w-full h-full object-cover rounded-xl" />
                      ) : (
                        <div className="space-y-1">
                          <ImageIcon className="w-5 h-5 mx-auto text-slate-500" />
                          <span className="text-[11px] font-semibold text-slate-300 block">{tr('Frente', 'Front', 'Frente')}</span>
                          <span className="text-[11px] text-slate-500 block">{tr('Enviar', 'Upload', 'Subir')}</span>
                        </div>
                      )}
                      <input type="file" accept="image/*" onChange={(e) => handlePhotoUpload(e, 'front')} className="hidden" />
                    </label>
                    {photoFront && (
                      <button
                        type="button"
                        onClick={() => setPhotoFront(undefined)}
                        aria-label={tr('Remover foto frontal', 'Remove front photo', 'Eliminar foto frontal')}
                        title={tr('Remover foto', 'Remove photo', 'Eliminar foto')}
                        className="absolute top-1.5 right-1.5 z-10 w-8 h-8 flex items-center justify-center rounded-full bg-slate-950/85 hover:bg-rose-500 text-slate-200 hover:text-white border border-slate-700 transition-colors cursor-pointer touch-manipulation"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Costas */}
                  <div className="relative h-32">
                    <label className="border border-dashed border-slate-700 hover:border-emerald-400/60 rounded-2xl p-2.5 text-center flex flex-col items-center justify-center cursor-pointer transition-colors bg-[#0e1628] relative overflow-hidden h-full w-full">
                      {photoBack ? (
                        <img src={photoBack} alt={tr('Costas', 'Back', 'Espalda')} decoding="async" className="w-full h-full object-cover rounded-xl" />
                      ) : (
                        <div className="space-y-1">
                          <ImageIcon className="w-5 h-5 mx-auto text-slate-500" />
                          <span className="text-[11px] font-semibold text-slate-300 block">{tr('Costas', 'Back', 'Espalda')}</span>
                          <span className="text-[11px] text-slate-500 block">{tr('Enviar', 'Upload', 'Subir')}</span>
                        </div>
                      )}
                      <input type="file" accept="image/*" onChange={(e) => handlePhotoUpload(e, 'back')} className="hidden" />
                    </label>
                    {photoBack && (
                      <button
                        type="button"
                        onClick={() => setPhotoBack(undefined)}
                        aria-label={tr('Remover foto de costas', 'Remove back photo', 'Eliminar foto de espalda')}
                        title={tr('Remover foto', 'Remove photo', 'Eliminar foto')}
                        className="absolute top-1.5 right-1.5 z-10 w-8 h-8 flex items-center justify-center rounded-full bg-slate-950/85 hover:bg-rose-500 text-slate-200 hover:text-white border border-slate-700 transition-colors cursor-pointer touch-manipulation"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Perfil */}
                  <div className="relative h-32">
                    <label className="border border-dashed border-slate-700 hover:border-emerald-400/60 rounded-2xl p-2.5 text-center flex flex-col items-center justify-center cursor-pointer transition-colors bg-[#0e1628] relative overflow-hidden h-full w-full">
                      {photoSide ? (
                        <img src={photoSide} alt={tr('Perfil', 'Side', 'Perfil')} decoding="async" className="w-full h-full object-cover rounded-xl" />
                      ) : (
                        <div className="space-y-1">
                          <ImageIcon className="w-5 h-5 mx-auto text-slate-500" />
                          <span className="text-[11px] font-semibold text-slate-300 block">{tr('Perfil', 'Side', 'Perfil')}</span>
                          <span className="text-[11px] text-slate-500 block">{tr('Enviar', 'Upload', 'Subir')}</span>
                        </div>
                      )}
                      <input type="file" accept="image/*" onChange={(e) => handlePhotoUpload(e, 'side')} className="hidden" />
                    </label>
                    {photoSide && (
                      <button
                        type="button"
                        onClick={() => setPhotoSide(undefined)}
                        aria-label={tr('Remover foto de perfil', 'Remove side photo', 'Eliminar foto de perfil')}
                        title={tr('Remover foto', 'Remove photo', 'Eliminar foto')}
                        className="absolute top-1.5 right-1.5 z-10 w-8 h-8 flex items-center justify-center rounded-full bg-slate-950/85 hover:bg-rose-500 text-slate-200 hover:text-white border border-slate-700 transition-colors cursor-pointer touch-manipulation"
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
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={tr('Ex: Menor retenção, vascularização mais evidente no antebraço e deltóide.', 'E.g., Less water retention, better shoulder and arm definition.', 'Ej.: Menor retención, mejor definición en hombros y brazos.')}
                  rows={2}
                  className="w-full bg-[#090f1d] border border-slate-700 focus:border-emerald-500 rounded-xl p-2.5 text-[16px] sm:text-xs text-white resize-none focus:outline-none"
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
                  className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs sm:text-sm active:scale-95 transition-colors cursor-pointer"
                >
                  {t.common.save}
                </button>
              </div>
            </form>
          )}

          {/* TAB 2: HISTORY */}
          {activeSubTab === 'history' && (
            <div>
              {measurements.length === 0 ? (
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
                  onAction={() => setActiveSubTab('new')}
                />
              ) : (
                <div className="bg-[#090f1d] border border-slate-800/80 rounded-2xl divide-y divide-slate-800/60 overflow-hidden">
                  {measurements.slice(0, historyVisibleCount).map((m, idx) => {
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
                              {m.weightKg} kg
                            </span>
                            {weightDiff !== 0 && (
                              <span className={`text-[11px] font-semibold inline-flex items-center gap-0.5 font-mono tabular-nums ${weightDiff > 0 ? 'text-amber-300' : 'text-emerald-400'}`}>
                                {weightDiff > 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                                {weightDiff > 0 ? `+${weightDiff}` : weightDiff} kg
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
                            <img src={m.photoFront} alt={tr('Frente', 'Front', 'Frente')} loading="lazy" decoding="async" className="w-10 h-12 object-cover rounded-lg border border-slate-800" />
                          )}
                          {m.photoBack && (
                            <img src={m.photoBack} alt={tr('Costas', 'Back', 'Espalda')} loading="lazy" decoding="async" className="w-10 h-12 object-cover rounded-lg border border-slate-800" />
                          )}
                          {m.photoSide && (
                            <img src={m.photoSide} alt={tr('Perfil', 'Side', 'Perfil')} loading="lazy" decoding="async" className="w-10 h-12 object-cover rounded-lg border border-slate-800" />
                          )}

                          {confirmDeleteId === m.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  onDeleteMeasurement(m.id);
                                }}
                                className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-rose-500 hover:bg-rose-400 text-white transition-colors cursor-pointer"
                              >
                                {t.common.confirm}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
                              >
                                {t.common.cancel}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(m.id)}
                              className="p-2 rounded-xl text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                              title={tr('Excluir este check-in', 'Delete this check-in', 'Eliminar este registro')}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {measurements.length > historyVisibleCount && (
                    <div className="p-3 text-center bg-[#0b1220]/70">
                      <button
                        type="button"
                        onClick={() => setHistoryVisibleCount((prev) => prev + 15)}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700/80 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        {tr(
                          `Carregar mais ${Math.min(15, measurements.length - historyVisibleCount)} (${Math.min(historyVisibleCount, measurements.length)}/${measurements.length})`,
                          `Load ${Math.min(15, measurements.length - historyVisibleCount)} more (${Math.min(historyVisibleCount, measurements.length)}/${measurements.length})`,
                          `Cargar ${Math.min(15, measurements.length - historyVisibleCount)} más (${Math.min(historyVisibleCount, measurements.length)}/${measurements.length})`
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: COMPARISON */}
          {activeSubTab === 'compare' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    {tr('Antes', 'Before', 'Antes')}
                  </label>
                  <select
                    value={compareIdA}
                    onChange={(e) => handleSelectCompareA(e.target.value)}
                    className="w-full bg-[#090f1d] border border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-white cursor-pointer focus:outline-none focus:border-emerald-500"
                  >
                    {measurements.map((m) => (
                      <option key={m.id} value={m.id}>
                        {formatLocalDate(m.date, dateLocale)} ({m.weightKg} kg)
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
                    onChange={(e) => handleSelectCompareB(e.target.value)}
                    className="w-full bg-[#090f1d] border border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-white cursor-pointer focus:outline-none focus:border-emerald-500"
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
                  {/* Faixa unificada de Delta de Medidas */}
                  <div className="grid grid-cols-4 divide-x divide-slate-800/75 bg-[#090f1d] border border-slate-800/80 rounded-2xl py-3 px-1.5 text-center">
                    <div className="px-1.5 min-w-0">
                      <span className="text-[11px] text-slate-400 font-medium block truncate">{tr('Peso', 'Weight', 'Peso')}</span>
                      <strong className={`text-sm sm:text-base font-extrabold font-mono block mt-0.5 tabular-nums ${itemB.weightKg <= itemA.weightKg ? 'text-emerald-400' : 'text-amber-300'}`}>
                        {formatDelta(itemB.weightKg, itemA.weightKg, 'kg')}
                      </strong>
                    </div>

                    <div className="px-1.5 min-w-0">
                      <span className="text-[11px] text-slate-400 font-medium block truncate">{tr('Cintura', 'Waist', 'Cintura')}</span>
                      <strong className="text-sm sm:text-base font-extrabold font-mono text-white block mt-0.5 tabular-nums">
                        {formatDelta(itemB.waistCm, itemA.waistCm, 'cm')}
                      </strong>
                    </div>

                    <div className="px-1.5 min-w-0">
                      <span className="text-[11px] text-slate-400 font-medium block truncate">{tr('Braço', 'Arm', 'Brazo')}</span>
                      <strong className="text-sm sm:text-base font-extrabold font-mono text-white block mt-0.5 tabular-nums">
                        {formatDelta(itemB.armsCm, itemA.armsCm, 'cm')}
                      </strong>
                    </div>

                    <div className="px-1.5 min-w-0">
                      <span className="text-[11px] text-slate-400 font-medium block truncate">{tr('Coxa', 'Thigh', 'Muslo')}</span>
                      <strong className="text-sm sm:text-base font-extrabold font-mono text-white block mt-0.5 tabular-nums">
                        {formatDelta(itemB.thighsCm, itemA.thighsCm, 'cm')}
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
                          onClick={() => setComparePhotoAngle(angle.id)}
                          className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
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
                        onClick={() => setComparePhotoLayout('slider')}
                        className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          comparePhotoLayout === 'slider'
                            ? 'bg-emerald-500 text-slate-950 font-bold'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {tr('Slider', 'Slider', 'Deslizador')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setComparePhotoLayout('side_by_side')}
                        className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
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
                        ? tr('Frente', 'Front', 'Frente')
                        : comparePhotoAngle === 'back'
                        ? tr('Costas', 'Back', 'Espalda')
                        : tr('Perfil', 'Side', 'Perfil');
                    const isShielded = privacyMode || isBackgroundShieldActive;

                    if (comparePhotoLayout === 'slider' && photoA && photoB) {
                      return (
                        <BeforeAfterPhotoSlider
                          beforeSrc={photoA}
                          afterSrc={photoB}
                          beforeLabel={`${t.modals.measurementsBefore} · ${angleLabel}`}
                          afterLabel={`${t.modals.measurementsAfter} · ${angleLabel}`}
                          beforeMeta={`${formatLocalDate(itemA.date, dateLocale)} · ${itemA.weightKg} kg`}
                          afterMeta={`${formatLocalDate(itemB.date, dateLocale)} · ${itemB.weightKg} kg`}
                          deltaLabel={formatDelta(itemB.weightKg, itemA.weightKg, 'kg')}
                          blurred={isShielded}
                          gridToggleLabel={tr('Grade 3×3', '3×3 Grid', 'Cuadrícula')}
                          dragHintLabel={tr(
                            'Arraste a linha central para comparar Antes e Depois',
                            'Drag the center line to compare Before & After',
                            'Arrastra la línea central para comparar Antes y Después'
                          )}
                        />
                      );
                    }

                    return (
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
                    );
                  })()}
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
          )}
          </div>
        </div>
      </div>
    </div>
  );
};
