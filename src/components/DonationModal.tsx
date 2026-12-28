/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useId } from 'react';
import { 
  Heart, 
  Copy, 
  Check, 
  X, 
  QrCode, 
  ShieldCheck, 
  Lock, 
  Eye, 
  EyeOff, 
  Coffee, 
  Zap, 
  Flame, 
  Award, 
  Crown,
  Sparkles
} from 'lucide-react';
import { getProtectedCreatorKey, getMaskedCreatorKey, getMaskedCreatorName } from '../utils/privacy';
import { generatePixPayload } from '../utils/pixPayload';
import { useI18n } from '../utils/i18n';
import { soundManager } from '../utils/audio';
import { copyTextToClipboard } from '../utils/mobileTransfer';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { ModalDragHandle, useSheetDragToClose } from './common/ModalDragHandle';
import { selectInputOnFocus, preserveFocusSelectionOnMouseUp } from '../utils/mobileInput';

export interface DonationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onShowToast?: (message: string) => void;
}

interface DonationPreset {
  value: number;
  label: string;
  badge: string;
  icon: React.ReactNode;
  desc: string;
}

export const DonationModal: React.FC<DonationModalProps> = ({ 
  isOpen, 
  onClose,
  onShowToast 
}) => {
  const { t, tr } = useI18n();
  const titleId = useId();
  useModalBodyLock(isOpen);
  const { handleProps: dragHandleProps, sheetStyle } = useSheetDragToClose(isOpen, onClose);
  const presets: DonationPreset[] = [
    {
      value: 5,
      label: 'R$ 5,00',
      badge: tr('Café Expresso', 'Espresso', 'Café Expreso'),
      icon: <Coffee className="w-4 h-4 text-amber-400" />,
      desc: tr(
        'Um incentivo para manter o app sempre evoluindo!',
        'A quick boost to keep the app evolving!',
        '¡Un impulso para que la app siga evolucionando!'
      ),
    },
    {
      value: 10,
      label: 'R$ 10,00',
      badge: tr('Energia', 'Energy', 'Energía'),
      icon: <Zap className="w-4 h-4 text-emerald-400" />,
      desc: tr(
        'Ajuda a manter seus treinos salvos e disponíveis.',
        'Helps keep your workouts saved and available.',
        'Ayuda a mantener tus entrenamientos guardados y disponibles.'
      ),
    },
    {
      value: 20,
      label: 'R$ 20,00',
      badge: 'Whey Protein',
      icon: <Flame className="w-4 h-4 text-orange-400" />,
      desc: tr(
        'Apoio para manter o aplicativo rápido e estável.',
        'Supports keeping the app fast and stable.',
        'Apoyo para mantener la app rápida y estable.'
      ),
    },
    {
      value: 50,
      label: 'R$ 50,00',
      badge: tr('Apoiador Pro', 'Pro Supporter', 'Apoyador Pro'),
      icon: <Award className="w-4 h-4 text-rose-400" />,
      desc: tr(
        'Financia novas ferramentas de treino.',
        'Funds new training tools and features.',
        'Financia nuevas herramientas de entrenamiento.'
      ),
    },
    {
      value: 100,
      label: 'R$ 100,00',
      badge: tr('Patrocinador', 'Sponsor', 'Patrocinador'),
      icon: <Crown className="w-4 h-4 text-yellow-400" />,
      desc: tr(
        'Incentivo máximo para a evolução do app.',
        'Maximum support for the evolution of the app.',
        'Máximo impulso para la evolución de la app.'
      ),
    },
  ];
  const [selectedPreset, setSelectedPreset] = useState<number | null>(20);
  const [customValue, setCustomValue] = useState<string>('20,00');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const [pixPayload, setPixPayload] = useState<string>('');
  const [copiedPayload, setCopiedPayload] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<boolean>(false);
  const [isKeyRevealed, setIsKeyRevealed] = useState<boolean>(false);
  const copiedPayloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedKeyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const rawKey = getProtectedCreatorKey();
  const maskedKey = getMaskedCreatorKey();

  const MAX_BACEN_PIX_AMOUNT = 9999999999.99;

  useEffect(() => {
    return () => {
      if (copiedPayloadTimerRef.current) clearTimeout(copiedPayloadTimerRef.current);
      if (copiedKeyTimerRef.current) clearTimeout(copiedKeyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Reset sensitive reveal state and transient badges whenever modal closes
  useEffect(() => {
    if (!isOpen) {
      setIsKeyRevealed(false);
      setCopiedPayload(false);
      setCopiedKey(false);
      if (copiedPayloadTimerRef.current) {
        clearTimeout(copiedPayloadTimerRef.current);
        copiedPayloadTimerRef.current = null;
      }
      if (copiedKeyTimerRef.current) {
        clearTimeout(copiedKeyTimerRef.current);
        copiedKeyTimerRef.current = null;
      }
    }
  }, [isOpen]);

  // Calcular valor numérico atual respeitando limite BACEN (campo 54 max 13 chars: 9999999999.99)
  const numericAmount = (() => {
    const parsed = parseFloat(customValue.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed < 0.01) return 0;
    return Math.min(MAX_BACEN_PIX_AMOUNT, Math.round(parsed * 100) / 100);
  })();

  // Gerar novo payload PIX e novo QR Code automaticamente sempre que o valor mudar
  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    try {
      const payload = generatePixPayload({
        pixKey: rawKey,
        amount: numericAmount >= 0.01 ? numericAmount : undefined,
        merchantName: 'MEUTREINO PRO',
        merchantCity: 'SAO PAULO',
      });
      setPixPayload(payload);

      import('qrcode')
        .then(({ default: QRCode }) =>
          QRCode.toDataURL(payload, {
            width: 220,
            margin: 1,
            color: {
              dark: '#0f172a',
              light: '#ffffff',
            },
            errorCorrectionLevel: 'M',
          })
        )
        .then((url) => {
          if (active) setQrCodeDataUrl(url);
        })
        .catch(() => {
          if (active) setQrCodeDataUrl('');
        });
    } catch {
      if (active) setQrCodeDataUrl('');
    }

    return () => {
      active = false;
    };
  }, [isOpen, numericAmount, rawKey]);

  if (!isOpen) return null;

  const handleSelectPreset = (val: number) => {
    setSelectedPreset(val);
    setCustomValue(val.toFixed(2).replace('.', ','));
  };

  const handleCustomChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const cleaned = e.target.value.replace(/\./g, ',').replace(/[^0-9,]/g, '');
    const parts = cleaned.split(',');
    const intPart = (parts[0] || '').slice(0, 10);
    const normalized =
      parts.length > 1 ? `${intPart},${parts.slice(1).join('').slice(0, 2)}` : intPart;
    setCustomValue(normalized);
    setSelectedPreset(null);
  };

  const triggerVibrate = () => {
    soundManager.vibrate([40, 30, 60]);
  };

  const copyTextSafely = copyTextToClipboard;

  const handleCopyPayload = async () => {
    if (!pixPayload) return;
    const ok = await copyTextSafely(pixPayload);
    if (ok) {
      setCopiedPayload(true);
      triggerVibrate();
      onShowToast?.(
        tr(
          'Código PIX Copia e Cola copiado com sucesso!',
          'PIX Copy & Paste code copied!',
          '¡Código PIX Copiar y Pegar copiado!'
        )
      );
      if (copiedPayloadTimerRef.current) clearTimeout(copiedPayloadTimerRef.current);
      copiedPayloadTimerRef.current = setTimeout(() => {
        copiedPayloadTimerRef.current = null;
        setCopiedPayload(false);
      }, 2800);
    } else {
      onShowToast?.(
        tr(
          'Não foi possível copiar automaticamente. Tente novamente.',
          'Could not copy automatically. Please try again.',
          'No se pudo copiar automáticamente. Intenta de nuevo.'
        )
      );
    }
  };

  const handleCopyKey = async () => {
    const ok = await copyTextSafely(rawKey);
    if (ok) {
      setCopiedKey(true);
      triggerVibrate();
      onShowToast?.(
        tr('Chave PIX copiada com sucesso!', 'PIX key copied!', '¡Clave PIX copiada!')
      );
      if (copiedKeyTimerRef.current) clearTimeout(copiedKeyTimerRef.current);
      copiedKeyTimerRef.current = setTimeout(() => {
        copiedKeyTimerRef.current = null;
        setCopiedKey(false);
      }, 2800);
    } else {
      onShowToast?.(
        tr(
          'Não foi possível copiar automaticamente. Revele e copie a chave.',
          'Could not copy automatically. Reveal and copy the key.',
          'No se pudo copiar automáticamente. Revela y copia la clave.'
        )
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-[999] flex items-end sm:items-center justify-center p-0 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] bg-black/88 sm:bg-black/80 sm:backdrop-blur-xs animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="menu-dropdown-surface border border-b-0 sm:border-b border-theme-menu rounded-t-3xl sm:rounded-3xl w-full max-w-lg max-h-[92dvh] flex flex-col shadow-2xl relative overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0"
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <ModalDragHandle {...dragHandleProps} className="relative z-10" />

        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-theme-menu-subtle flex items-start justify-between gap-3 relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center shrink-0">
              <Heart className="w-5 h-5 fill-rose-400/30" />
            </div>
            <div>
              <h3 id={titleId} className="text-base sm:text-lg font-bold text-theme-heading">
                {t.modals.donationTitle}
              </h3>
              <p className="text-xs text-theme-muted">
                {t.modals.donationSubtitle} · PIX
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 sm:min-w-[40px] sm:min-h-[40px] rounded-xl bg-transparent hover:bg-black/5 dark:hover:bg-white/10 text-theme-muted hover:text-theme-heading flex items-center justify-center transition-colors cursor-pointer shrink-0 active:scale-95 touch-manipulation"
            aria-label={t.common.close}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1 overscroll-contain">
          {/* Mensagem Institucional Discreta */}
          <div className="bg-theme-surface-secondary border border-theme-subtle rounded-2xl p-3.5 text-xs text-theme-muted leading-relaxed">
            {tr(
              'O MeuTreino Pro é um projeto independente, gratuito e sem anúncios invasivos. Sua contribuição voluntária ajuda a manter o app no ar e financia novas ferramentas de treino.',
              'MeuTreino Pro is an independent, free project with no intrusive ads. Your voluntary contribution helps keep the app online and funds new training tools.',
              'MeuTreino Pro es un proyecto independiente, gratuito y sin anuncios invasivos. Tu contribución voluntaria ayuda a mantener la app activa y financia nuevas herramientas de entrenamiento.'
            )}
          </div>

          {/* 1. Escolha de Valores Fixos */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-theme-muted block">
              {tr('Escolha uma sugestão de valor:', 'Choose a suggested amount:', 'Elige un monto sugerido:')}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {presets.map((preset) => {
                const isSelected = selectedPreset === preset.value;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => handleSelectPreset(preset.value)}
                    className={`p-2.5 rounded-2xl border text-left transition-[background-color,border-color,color,transform,opacity] cursor-pointer flex flex-col justify-between min-h-[78px] active:scale-[0.98] touch-manipulation ${
                      isSelected
                        ? 'bg-emerald-500/15 border-emerald-500 text-theme-heading ring-1 ring-emerald-500/30'
                        : 'bg-theme-surface-secondary border-theme-subtle text-theme-muted hover:border-emerald-500/40'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="flex items-center gap-1.5">
                        {preset.icon}
                        <span className="text-[11px] font-semibold">{preset.badge}</span>
                      </div>
                      <span className="text-xs font-mono tabular-nums font-bold text-emerald-400">{preset.label}</span>
                    </div>
                    <p className="text-[11px] text-theme-muted leading-tight mt-1 line-clamp-1">{preset.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Campo de Valor Livre */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-theme-muted block">
              {tr('Ou digite outro valor livre:', 'Or enter a custom amount:', 'O ingresa otro monto libre:')}
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono font-bold text-sm text-emerald-400 pointer-events-none">
                  R$
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  enterKeyHint="done"
                  value={customValue}
                  onFocus={(e) => selectInputOnFocus(e.currentTarget)}
                  onMouseUp={preserveFocusSelectionOnMouseUp}
                  onChange={handleCustomChange}
                  placeholder="0,00"
                  className="w-full min-h-[44px] sm:min-h-[40px] pl-10 pr-3 py-2 rounded-xl bg-theme-surface-secondary border border-theme-subtle text-theme-heading font-mono tabular-nums font-bold text-[16px] sm:text-sm focus:outline-none focus:border-emerald-500 transition-colors"
                />
              </div>
              <div className="flex items-center gap-1">
                {[5, 10, 25].map((add) => (
                  <button
                    key={add}
                    type="button"
                    onClick={() => {
                      const cur = parseFloat(customValue.replace(',', '.') || '0');
                      const next = Math.min(
                        MAX_BACEN_PIX_AMOUNT,
                        (Number.isFinite(cur) && cur > 0 ? cur : 0) + add
                      );
                      setCustomValue(next.toFixed(2).replace('.', ','));
                      setSelectedPreset(null);
                    }}
                    className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] px-2.5 sm:px-2 py-2 rounded-xl bg-theme-surface-secondary hover:bg-white/5 border border-theme-subtle text-xs sm:text-[11px] font-mono tabular-nums font-bold text-theme-muted hover:text-theme-heading transition-colors cursor-pointer active:scale-95 touch-manipulation"
                  >
                    +{add}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 3. QR Code Automático com o Valor Escolhido */}
          <div className="p-4 rounded-2xl bg-theme-surface-secondary border border-theme-subtle flex flex-col items-center text-center space-y-3">
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-bold text-theme-heading flex items-center gap-1.5">
                <QrCode className="w-4 h-4 text-emerald-400" />
                <span>{tr('QR Code Automático', 'Automatic QR Code', 'Código QR Automático')}</span>
              </span>
              <span className="text-xs font-mono tabular-nums font-bold text-emerald-400">
                {numericAmount > 0 ? `R$ ${numericAmount.toFixed(2).replace('.', ',')}` : tr('Valor Livre', 'Custom Amount', 'Monto Libre')}
              </span>
            </div>

            {/* Imagem do QR Code Renderizado */}
            {qrCodeDataUrl ? (
              <div className="p-2.5 bg-white rounded-2xl shadow-md border-2 border-slate-200">
                <img 
                  src={qrCodeDataUrl} 
                  alt={tr('QR Code PIX para Doação', 'PIX Donation QR Code', 'Código QR PIX para Donación')}
                  className="w-44 h-44 object-contain rounded-lg"
                />
              </div>
            ) : (
              <div className="w-44 h-44 rounded-2xl bg-slate-800 flex items-center justify-center text-xs text-slate-400">
                {tr('Gerando QR Code...', 'Generating QR Code...', 'Generando Código QR...')}
              </div>
            )}

            <p className="text-[11px] text-theme-muted max-w-xs">
              {tr(
                'Aponte a câmera do aplicativo do seu banco para ler o QR Code com o valor já configurado.',
                'Point your banking app camera to scan the QR Code with the amount pre-filled.',
                'Apunta la cámara de la app de tu banco para escanear el QR con el monto ya configurado.'
              )}
            </p>

            {/* Botão Copiar PIX Copia e Cola */}
            <button
              type="button"
              onClick={handleCopyPayload}
              className={`w-full min-h-[46px] py-2.5 rounded-xl text-xs font-bold transition-[background-color,border-color,color,transform,opacity] flex items-center justify-center gap-2 cursor-pointer shadow-sm active:scale-[0.98] touch-manipulation ${
                copiedPayload
                  ? 'bg-emerald-500 text-slate-950 font-bold'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
              }`}
            >
              {copiedPayload ? (
                <>
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>{t.modals.donationPixCopied}</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>{t.modals.donationCopyPixBtn}</span>
                </>
              )}
            </button>
          </div>

          {/* 4. Chave PIX Protegida & Oculta */}
          <div className="p-3.5 rounded-2xl bg-theme-surface-secondary border border-theme-subtle space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-theme-muted flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-emerald-400" />
                <span>{tr('Chave PIX (Protegida)', 'PIX Key (Protected)', 'Clave PIX (Protegida)')}</span>
              </span>

              <button
                type="button"
                onClick={() => setIsKeyRevealed((prev) => !prev)}
                className="min-h-[44px] sm:min-h-[32px] px-2.5 sm:px-2 -mr-2 rounded-xl flex items-center gap-1 text-xs sm:text-[11px] font-semibold text-theme-muted hover:text-theme-heading transition-colors cursor-pointer active:scale-95 touch-manipulation"
              >
                {isKeyRevealed ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                    <span>{tr('Ocultar', 'Hide', 'Ocultar')}</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                    <span>{tr('Revelar', 'Reveal', 'Revelar')}</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 bg-theme-menu p-2.5 rounded-xl border border-theme-subtle">
              <span className="font-mono text-xs font-bold text-theme-heading truncate">
                {isKeyRevealed ? rawKey : maskedKey}
              </span>

              <button
                type="button"
                onClick={handleCopyKey}
                className="min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-2 sm:py-1 rounded-xl sm:rounded-lg text-xs font-bold bg-theme-surface-secondary hover:bg-white/5 border border-theme-subtle text-theme-heading transition-colors cursor-pointer shrink-0 flex items-center gap-1 active:scale-95 touch-manipulation"
              >
                {copiedKey ? (
                  <>
                    <Check className="w-3.5 h-3.5 sm:w-3 sm:h-3 text-emerald-400" />
                    <span>{tr('Copiada', 'Copied', 'Copiada')}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                    <span>{tr('Copiar Chave', 'Copy Key', 'Copiar Clave')}</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-theme-muted pt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>{tr('Destinatário:', 'Recipient:', 'Destinatario:')} {getMaskedCreatorName()}</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-theme-menu-subtle flex items-center justify-between gap-3">
          <span className="text-xs text-theme-muted font-medium">
            {t.modals.donationThankYou}
          </span>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] sm:min-h-[40px] px-5 py-2.5 rounded-xl font-bold text-xs bg-theme-surface-secondary hover:bg-white/5 text-theme-heading transition-colors cursor-pointer border border-theme-subtle active:scale-95 touch-manipulation shrink-0"
          >
            {t.common.close}
          </button>
        </div>
      </div>
    </div>
  );
};
