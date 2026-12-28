/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useId, useEffect, useMemo, useRef, useState } from 'react';
import {
  QrCode,
  Link2,
  Copy,
  Check,
  Share2,
  Download,
  FileText,
  AlertCircle,
  Dumbbell,
} from 'lucide-react';
import { GeneratedWorkoutRoutine } from '../types/workout';
import { buildShareRoutineUrl, decodeRoutineShareToken } from '../utils/routineShare';
import { MUSCLE_NAMES } from '../data/muscleNames';
import { useI18n } from '../utils/i18n';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import { ModalHeader } from './common/ModalHeader';
import { soundManager } from '../utils/audio';
import { copyTextToClipboard } from '../utils/mobileTransfer';

export interface ShareRoutineModalProps {
  isOpen: boolean;
  onClose: () => void;
  routineToShare: GeneratedWorkoutRoutine | null;
  initialImportedRoutine?: GeneratedWorkoutRoutine | null;
  initialMode?: 'share' | 'import';
  existingLetters?: string[];
  onImportRoutine: (routine: GeneratedWorkoutRoutine) => void;
  onShowToast?: (msg: string) => void;
}

export const ShareRoutineModal: React.FC<ShareRoutineModalProps> = ({
  isOpen,
  onClose,
  routineToShare,
  initialImportedRoutine = null,
  initialMode = 'share',
  existingLetters = [],
  onImportRoutine,
  onShowToast,
}) => {
  const { t, tr } = useI18n();
  const titleId = useId();
  useModalBodyLock(isOpen);
  const { handleProps: sheetDragProps, sheetStyle } = useSheetDragToClose(isOpen, onClose);

  const [mode, setMode] = useState<'share' | 'import'>(
    initialImportedRoutine ? 'import' : initialMode
  );
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [copiedState, setCopiedState] = useState<'none' | 'link' | 'text'>('none');
  const copiedTimerRef = useRef<number | null>(null);

  // Import tab state
  const [pasteInput, setPasteInput] = useState('');
  const [importedPreview, setImportedPreview] = useState<GeneratedWorkoutRoutine | null>(
    initialImportedRoutine
  );
  const existingLettersRef = useRef<string[]>(existingLetters);
  existingLettersRef.current = existingLetters;

  const suggestImportLetter = (preferred?: string): string => {
    const letters = existingLettersRef.current;
    const base = (preferred || 'A').trim().toUpperCase() || 'A';
    if (!letters.includes(base)) return base;
    return ['A', 'B', 'C', 'D', 'E', 'F', 'G'].find((l) => !letters.includes(l)) || base;
  };

  const [importLetter, setImportLetter] = useState<string>(() =>
    suggestImportLetter(initialImportedRoutine?.letter)
  );
  const [importError, setImportError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
      return;
    }
    if (initialImportedRoutine) {
      setMode('import');
      setImportedPreview(initialImportedRoutine);
      setImportLetter(suggestImportLetter(initialImportedRoutine.letter));
      setImportError(null);
      setPasteInput('');
    } else if (routineToShare && initialMode === 'share') {
      setMode('share');
      setImportedPreview(null);
      setImportError(null);
      setPasteInput('');
    } else {
      setMode(initialMode);
      setImportedPreview(null);
      setImportError(null);
      setPasteInput('');
    }
    setCopiedState('none');
  }, [isOpen, routineToShare, initialImportedRoutine, initialMode]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const shareData = useMemo(() => {
    if (!routineToShare) return null;
    return buildShareRoutineUrl(routineToShare);
  }, [routineToShare]);

  useEffect(() => {
    if (!isOpen || mode !== 'share' || !shareData) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    setQrDataUrl(null);
    setQrError(null);

    void import('qrcode')
      .then((QRCode) =>
        QRCode.toDataURL(shareData.url, {
          width: 240,
          margin: 2,
          errorCorrectionLevel: 'M',
          color: {
            dark: '#0f172a',
            light: '#ffffff',
          },
        })
      )
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setQrDataUrl(null);
          setQrError(
            tr(
              'Esta ficha é muito grande para QR Code. Use "Copiar Link".',
              'This routine is too long for a QR Code. Use "Copy Link" instead.',
              'Esta rutina es demasiado larga para QR. Usa "Copiar Enlace".'
            )
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, mode, shareData, tr]);

  if (!isOpen) return null;

  const buildPlainText = (routine: GeneratedWorkoutRoutine, url?: string) => {
    const workoutLabel = tr('Treino', 'Workout', 'Entreno');
    const setsLabel = tr('séries', 'sets', 'series');
    const importHint = tr('Importe em 1 toque:', 'Import in 1 tap:', 'Importa en 1 toque:');
    const body =
      `${workoutLabel} ${routine.letter} — ${routine.name}\n` +
      routine.items
        .map((it, idx) => `${idx + 1}. ${it.exercise.name}: ${it.sets} ${setsLabel} × ${it.reps}`)
        .join('\n');
    return url ? `${body}\n\n${importHint}\n${url}` : `${body}\n\n${importHint}`;
  };

  const handleCopy = async (kind: 'link' | 'text') => {
    if (!routineToShare || !shareData) return;
    const content =
      kind === 'link' ? shareData.url : buildPlainText(routineToShare, shareData.url);
    const copied = await copyTextToClipboard(content);
    if (copied) {
      setCopiedState(kind);
      soundManager.vibrate(25);
      onShowToast?.(
        kind === 'link'
          ? tr(
              'Link da ficha copiado!',
              'Routine link copied!',
              '¡Enlace de la rutina copiado!'
            )
          : tr(
              'Texto e link da ficha copiados!',
              'Routine summary & link copied!',
              '¡Resumen y enlace copiados!'
            )
      );
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        setCopiedState('none');
      }, 2200);
    } else {
      onShowToast?.(
        tr(
          'Não foi possível copiar automaticamente.',
          'Could not copy automatically.',
          'No se pudo copiar automáticamente.'
        )
      );
    }
  };

  const handleNativeShare = () => {
    if (!routineToShare || !shareData || typeof navigator === 'undefined' || !navigator.share) return;
    navigator
      .share({
        title: `${tr('Treino', 'Workout', 'Entreno')} ${routineToShare.letter} — ${routineToShare.name}`,
        text: buildPlainText(routineToShare),
        url: shareData.url,
      })
      .catch(() => {});
  };

  const handleParsePaste = (rawValue: string) => {
    setPasteInput(rawValue);
    setImportError(null);
    const trimmed = rawValue.trim();
    if (!trimmed) {
      setImportedPreview(null);
      return;
    }
    const decoded = decodeRoutineShareToken(trimmed);
    if (!decoded) {
      setImportedPreview(null);
      setImportError(
        tr(
          'Link ou código inválido. Cole o link completo compartilhado pelo MeuTreino Pro.',
          'Invalid link or code. Paste the full link shared from MeuTreino Pro.',
          'Enlace o código inválido. Pega el enlace completo compartido desde MeuTreino Pro.'
        )
      );
      return;
    }
    setImportedPreview(decoded);
    setImportLetter(suggestImportLetter(decoded.letter));
  };

  const handleConfirmImport = () => {
    if (!importedPreview) return;
    const safeLetter = importLetter.trim().toUpperCase().slice(0, 4) || importedPreview.letter || 'A';
    onImportRoutine({
      ...importedPreview,
      id: `imported_${Date.now()}`,
      letter: safeLetter,
      isCustom: true,
    });
    soundManager.playCelebration();
    soundManager.vibrate(40);
    onClose();
  };

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/88 sm:bg-black/75 sm:backdrop-blur-sm p-0 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[92dvh] flex flex-col bg-[#0c1322] border border-b-0 sm:border-b border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0"
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <ModalDragHandle {...sheetDragProps} className="bg-[#0b1220]" />
        <ModalHeader
          titleId={titleId}
          title={
            mode === 'share'
              ? tr('Compartilhar Ficha', 'Share Routine', 'Compartir Rutina')
              : tr('Importar Ficha', 'Import Routine', 'Importar Rutina')
          }
          subtitle={
            mode === 'share'
              ? tr('Link direto e QR Code — importa em 1 toque', 'Direct link & QR Code — 1-tap import', 'Enlace directo y QR — importa en 1 toque')
              : tr('Cole um link ou escaneie o QR de um amigo', 'Paste a link or scan a friend’s QR code', 'Pega un enlace o escanea un código QR')
          }
          icon={<QrCode className="w-5 h-5" />}
          closeLabel={t.common.close}
          onClose={onClose}
        />

        {/* Mode switcher (when both share target and import are available) */}
        {routineToShare && (
          <div className="px-5 pt-3 shrink-0">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#070b14] border border-slate-800">
              <button
                type="button"
                onClick={() => setMode('share')}
                className={`min-h-[44px] sm:min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation ${
                  mode === 'share'
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>{tr('Compartilhar', 'Share', 'Compartir')}</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('import')}
                className={`min-h-[44px] sm:min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap active:scale-95 touch-manipulation ${
                  mode === 'import'
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Download className="w-3.5 h-3.5" />
                <span>{tr('Importar Link', 'Import Link', 'Importar Enlace')}</span>
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="p-5 overflow-y-auto overscroll-contain space-y-4">
          {mode === 'share' && routineToShare && shareData ? (
            <>
              {/* Routine identity */}
              <div className="space-y-1">
                <h3 className="text-sm font-extrabold text-white">
                  {tr('Treino', 'Workout', 'Entreno')} {routineToShare.letter} · {routineToShare.name}
                </h3>
                <p className="text-xs text-slate-400 font-mono tabular-nums">
                  {routineToShare.items.length} {tr('exercícios', 'exercises', 'ejercicios')} · {routineToShare.totalSets} {tr('séries', 'sets', 'series')} · ~{routineToShare.estimatedMinutes} min
                </p>
              </div>

              {/* QR Code Container */}
              <div className="flex flex-col items-center justify-center py-4 px-4 rounded-2xl bg-[#070b14] border border-slate-800">
                {qrDataUrl ? (
                  <div className="p-3 bg-white rounded-2xl shadow-lg">
                    <img
                      src={qrDataUrl}
                      alt={tr('QR Code da ficha de treino', 'Workout routine QR Code', 'Código QR de la rutina')}
                      referrerPolicy="no-referrer"
                      className="w-48 h-48 sm:w-52 sm:h-52 block"
                    />
                  </div>
                ) : qrError ? (
                  <div className="py-6 px-4 text-center text-xs text-amber-300 flex flex-col items-center gap-2">
                    <AlertCircle className="w-6 h-6 text-amber-400" />
                    <p>{qrError}</p>
                  </div>
                ) : (
                  <div className="w-52 h-52 rounded-2xl bg-slate-800/60 animate-pulse flex items-center justify-center text-xs text-slate-400">
                    {tr('Gerando QR Code...', 'Generating QR Code...', 'Generando QR...')}
                  </div>
                )}
                <p className="text-[11px] text-slate-400 mt-3 text-center max-w-xs">
                  {tr(
                    'Aponte a câmera do celular para abrir e importar esta ficha diretamente.',
                    'Point a phone camera to open and import this routine directly.',
                    'Apunta la cámara del celular para abrir e importar esta rutina.'
                  )}
                </p>
              </div>

              {/* Action buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleCopy('link')}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-[0.98] touch-manipulation"
                >
                  {copiedState === 'link' ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
                  <span>
                    {copiedState === 'link'
                      ? tr('Link Copiado!', 'Link Copied!', '¡Enlace Copiado!')
                      : tr('Copiar Link da Ficha', 'Copy Routine Link', 'Copiar Enlace')}
                  </span>
                </button>

                {canNativeShare ? (
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs border border-slate-700 flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-[0.98] touch-manipulation"
                  >
                    <Share2 className="w-4 h-4 text-emerald-400" />
                    <span>{tr('Enviar via WhatsApp / Apps', 'Share via Apps', 'Enviar por Apps')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleCopy('text')}
                    className="min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs border border-slate-700 flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-[0.98] touch-manipulation"
                  >
                    {copiedState === 'text' ? <Check className="w-4 h-4 text-emerald-400" /> : <FileText className="w-4 h-4 text-emerald-400" />}
                    <span>
                      {copiedState === 'text'
                        ? tr('Texto Copiado!', 'Summary Copied!', '¡Texto Copiado!')
                        : tr('Copiar Resumo + Link', 'Copy Summary + Link', 'Copiar Resumen + Enlace')}
                    </span>
                  </button>
                )}
              </div>

              {canNativeShare && (
                <button
                  type="button"
                  onClick={() => handleCopy('text')}
                  className="w-full min-h-[44px] sm:min-h-[42px] px-4 py-2 rounded-xl bg-[#070b14] hover:bg-slate-900 text-slate-300 font-semibold text-xs border border-slate-800 flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-[0.98] touch-manipulation"
                >
                  {copiedState === 'text' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>
                    {copiedState === 'text'
                      ? tr('Texto Copiado!', 'Text Copied!', '¡Texto Copiado!')
                      : tr('Copiar lista em texto com link', 'Copy plain text list with link', 'Copiar lista de texto con enlace')}
                  </span>
                </button>
              )}
            </>
          ) : (
            <>
              {/* Import mode */}
              {!initialImportedRoutine && (
                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-300 block">
                    {tr('Cole o link ou código da ficha compartilhada:', 'Paste the shared routine link or code:', 'Pega el enlace o código de la rutina compartida:')}
                  </label>
                  <textarea
                    rows={3}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="done"
                    value={pasteInput}
                    onChange={(e) => handleParsePaste(e.target.value)}
                    placeholder={tr(
                      'https://...?importRoutine=eyJ2Ijox...',
                      'https://...?importRoutine=eyJ2Ijox...',
                      'https://...?importRoutine=eyJ2Ijox...'
                    )}
                    className="w-full min-h-[76px] rounded-xl bg-[#070b14] border border-slate-700 px-3.5 py-2.5 text-[16px] sm:text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 resize-none touch-manipulation"
                  />
                  {importError && (
                    <p className="text-xs text-rose-400 flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{importError}</span>
                    </p>
                  )}
                </div>
              )}

              {importedPreview ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-[#070b14] border border-slate-800 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-extrabold text-white truncate">
                          {importedPreview.name}
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                          {importedPreview.items.length} {tr('exercícios', 'exercises', 'ejercicios')} · {importedPreview.totalSets} {tr('séries', 'sets', 'series')} · ~{importedPreview.estimatedMinutes} min
                        </p>
                      </div>
                      <div className="shrink-0">
                        <label className="text-[11px] font-bold text-slate-400 block mb-1 text-right">
                          {tr('Letra', 'Letter', 'Letra')}
                        </label>
                        <input
                          type="text"
                          maxLength={3}
                          autoCapitalize="characters"
                          autoCorrect="off"
                          spellCheck={false}
                          enterKeyHint="done"
                          value={importLetter}
                          onChange={(e) => setImportLetter(e.target.value.toUpperCase())}
                          className="w-14 min-h-[44px] sm:min-h-[34px] text-center rounded-lg bg-[#0f172a] border border-slate-700 px-2 py-1.5 text-[16px] sm:text-xs font-bold font-mono text-emerald-400"
                        />
                      </div>
                    </div>

                    <div className="divide-y divide-slate-800/80 max-h-56 overflow-y-auto overscroll-contain pr-1">
                      {importedPreview.items.map((item, idx) => (
                        <div key={item.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <span className="text-slate-500 font-mono mr-1.5">{idx + 1}.</span>
                            <span className="font-semibold text-slate-100">{item.exercise.name}</span>
                            <span className="text-[11px] text-slate-500 block pl-4">
                              {t.muscles[item.muscleKey] || MUSCLE_NAMES[item.muscleKey] || item.muscleKey}
                            </span>
                          </div>
                          <span className="font-mono text-emerald-400 font-bold whitespace-nowrap shrink-0 tabular-nums">
                            {item.sets}×{item.reps} · {item.rest}s
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleConfirmImport}
                    className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-[0.98] touch-manipulation"
                  >
                    <Download className="w-4 h-4" />
                    <span>{tr('Adicionar às Minhas Fichas', 'Add to My Routines', 'Añadir a Mis Rutinas')}</span>
                  </button>
                </div>
              ) : (
                <div className="py-8 text-center text-slate-500 text-xs space-y-2">
                  <Dumbbell className="w-7 h-7 mx-auto opacity-30" />
                  <p>
                    {tr(
                      'Cole acima um link recebido para visualizar os exercícios antes de salvar.',
                      'Paste a received link above to preview exercises before saving.',
                      'Pega arriba un enlace recibido para ver los ejercicios antes de guardar.'
                    )}
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
