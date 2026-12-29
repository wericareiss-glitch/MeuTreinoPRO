/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, HelpCircle, X, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useI18n, Language } from '../utils/i18n';
import { registerModalBackHandler } from '../utils/mobileBackStack';

export type TechnicalTermKey =
  | 'SERIES'
  | 'REPS'
  | '1RM'
  | '6RM'
  | 'BISET'
  | 'PR';

interface TermMetadata {
  code: TechnicalTermKey;
  title: string;
  shortSubtitle: string;
  conciseExplanation: string;
  technicalFailureGuide: string;
  practicalExamples: string[];
  accentColor: string;
}

export const TECHNICAL_TERMS_DICTIONARY: Record<TechnicalTermKey, TermMetadata> = {
  SERIES: {
    code: 'SERIES',
    title: 'Séries (Sets de Trabalho)',
    shortSubtitle: 'Rodadas completas de um mesmo exercício',
    conciseExplanation:
      'Cada bloco de repetições seguido por um período de descanso. Exemplo: "3 séries" significa executar o exercício 3 vezes com pausa de recuperação entre elas.',
    technicalFailureGuide:
      'Como validar uma Série Efetiva: Para gerar hipertrofia, a série precisa terminar próxima da falha técnica concêntrica. Se a última repetição subiu na mesma velocidade da primeira, o peso está leve (série de aquecimento).',
    practicalExamples: [
      '1ª Série: Músculo descansado — controle a descida em 2 a 3 segundos.',
      'Última Série: Fadiga acumulada — mantenha a postura sem compensar com a lombar.',
    ],
    accentColor: 'text-emerald-400 border-emerald-500/40',
  },
  REPS: {
    code: 'REPS',
    title: 'Repetições (Reps)',
    shortSubtitle: 'Ciclos completos de movimento dentro de uma série',
    conciseExplanation:
      'Quantidade de vezes seguidas que você levanta (fase concêntrica) e desce (fase excêntrica) o peso antes de descansar.',
    technicalFailureGuide:
      'Falha Técnica vs. Repetição Parcial: Uma repetição só conta como completa quando atinge a mesma amplitude das primeiras. Quando você não consegue mais completar o curso todo sem impulso, atingiu a falha técnica.',
    practicalExamples: [
      'Faixa 6–8 reps: Maior foco em tensão mecânica e carga alta.',
      'Faixa 10–15 reps: Excelente controle articular e estresse metabólico.',
    ],
    accentColor: 'text-emerald-400 border-emerald-500/40',
  },
  '1RM': {
    code: '1RM',
    title: '1RM (Uma Repetição Máxima Estimada)',
    shortSubtitle: 'Carga máxima teórica para 1 única repetição perfeita',
    conciseExplanation:
      'Calculado automaticamente pelas fórmulas científicas de Epley/Brzycki com base no peso e repetições que você registrou na série.',
    technicalFailureGuide:
      'Segurança Articular: Você nunca precisa testar 1 repetição máxima real (o que traz risco de lesão). Basta treinar com técnica estrita na sua faixa normal de 6 a 12 reps para descobrir seu 1RM estimado.',
    practicalExamples: [
      'Ex: 80kg × 8 reps projeta um 1RM estimado de ~101kg.',
      'Se seu 1RM estimado subiu ao longo das semanas, houve sobrecarga progressiva!',
    ],
    accentColor: 'text-amber-400 border-amber-500/40',
  },
  '6RM': {
    code: '6RM',
    title: '6RM (Seis Repetições Máximas Estimadas)',
    shortSubtitle: 'Peso estimado que levaria à falha técnica na 6ª repetição',
    conciseExplanation:
      'Mostra qual carga você aguentaria para fazer exatamente 6 repetições até o limite técnico. Ideal para calibrar séries pesadas de força e hipertrofia.',
    technicalFailureGuide:
      'Como usar na prática: Na carga de 6RM, a 4ª repetição já começa a pesar, a 5ª desacelera bastante e a 6ª é a última repetição possível sem roubar.',
    practicalExamples: [
      'Use o 6RM sugerido quando quiser fazer uma série mais pesada (Top Set) de 6 reps.',
    ],
    accentColor: 'text-amber-400 border-amber-500/40',
  },
  BISET: {
    code: 'BISET',
    title: 'Bi-set / Super-série',
    shortSubtitle: 'Dois exercícios realizados em sequência sem pausa entre eles',
    conciseExplanation:
      'Você executa a série do 1º exercício e vai imediatamente para o 2º exercício. O cronômetro de descanso só dispara após concluir o segundo.',
    technicalFailureGuide:
      'Controle de Fadiga: No 1º exercício do Bi-set, pare quando restarem poucos graus de amplitude perfeita para manter o controle motor no 2º exercício.',
    practicalExamples: [
      'Bi-set Agonista/Antagonista (ex: Peito + Costas): Economiza tempo mantendo alta carga.',
    ],
    accentColor: 'text-amber-400 border-amber-500/40',
  },
  PR: {
    code: 'PR',
    title: 'PR (Personal Record / Recorde Pessoal)',
    shortSubtitle: 'Maior marca histórica de peso ou 1RM naquele exercício',
    conciseExplanation:
      'Dispara automaticamente quando você supera o maior peso absoluto ou o maior 1RM estimado já registrado no seu histórico para o exercício.',
    technicalFailureGuide:
      'Regra de Ouro do PR Limpo: Um novo recorde só é verdadeiro se a amplitude (descer tudo) e o controle excêntrico forem iguais aos treinos anteriores — nunca sacrifique a postura por anilhas extras.',
    practicalExamples: [
      'PR de Carga: Subiu de 60kg para 62.5kg mantendo a mesma faixa de repetições.',
      'PR de Repetições/1RM: Manteve 60kg, mas subiu de 8 para 10 repetições limpas!',
    ],
    accentColor: 'text-amber-400 border-amber-500/40',
  },
};

const TECHNICAL_TERMS_EN: Record<TechnicalTermKey, TermMetadata> = {
  SERIES: {
    code: 'SERIES',
    title: 'Sets (Working Sets)',
    shortSubtitle: 'Complete rounds of the same exercise',
    conciseExplanation:
      'Each group of consecutive repetitions followed by a rest interval. Example: "3 sets" means performing the exercise 3 times with recovery between rounds.',
    technicalFailureGuide:
      'How to validate an Effective Set: For hypertrophy, finish close to technical concentric failure. If the last rep moves as fast as the first, the load is still warm-up weight.',
    practicalExamples: [
      '1st Set: Muscle is fresh — control the lowering phase for 2–3 seconds.',
      'Final Set: Fatigue builds — keep strict posture without swinging.',
    ],
    accentColor: 'text-emerald-400 border-emerald-500/40',
  },
  REPS: {
    code: 'REPS',
    title: 'Repetitions (Reps)',
    shortSubtitle: 'Full movement cycles inside one set',
    conciseExplanation:
      'How many consecutive times you lift (concentric) and lower (eccentric) the weight before resting.',
    technicalFailureGuide:
      'Technical Failure vs. Partial Rep: A rep only counts when it reaches full range of motion cleanly. Stop when you can no longer complete full range without momentum.',
    practicalExamples: [
      '6–8 rep range: Stronger focus on mechanical tension and heavier loads.',
      '10–15 rep range: Great joint control and metabolic stress.',
    ],
    accentColor: 'text-emerald-400 border-emerald-500/40',
  },
  '1RM': {
    code: '1RM',
    title: '1RM (Estimated One-Rep Max)',
    shortSubtitle: 'Theoretical maximum weight for 1 clean rep',
    conciseExplanation:
      'Automatically estimated with Epley/Brzycki formulas from the weight and reps you log during normal training.',
    technicalFailureGuide:
      'Joint Safety: You never need to test a real 1-rep max. Train safely in your normal 6–12 rep range to track estimated 1RM progression.',
    practicalExamples: [
      'Ex: 80kg × 8 reps projects an estimated 1RM of ~101kg.',
      'When your estimated 1RM climbs over weeks, progressive overload is working!',
    ],
    accentColor: 'text-amber-400 border-amber-500/40',
  },
  '6RM': {
    code: '6RM',
    title: '6RM (Estimated Six-Rep Max)',
    shortSubtitle: 'Estimated weight that reaches technical failure on rep 6',
    conciseExplanation:
      'Shows the load you can handle for roughly 6 strict reps. Great for calibrating heavy top sets.',
    technicalFailureGuide:
      'In practice: On a true 6RM, rep 4 feels heavy, rep 5 slows down noticeably, and rep 6 is your final strict rep.',
    practicalExamples: [
      'Use the suggested 6RM whenever you want a heavy 6-rep Top Set.',
    ],
    accentColor: 'text-amber-400 border-amber-500/40',
  },
  BISET: {
    code: 'BISET',
    title: 'Superset / Bi-set',
    shortSubtitle: 'Two exercises performed back-to-back with no rest between them',
    conciseExplanation:
      'Perform one set of the 1st exercise and move straight to the 2nd exercise. The rest timer starts only after completing both.',
    technicalFailureGuide:
      'Fatigue Control: Leave a hair of clean form in the tank on the 1st movement so motor control stays sharp on the 2nd.',
    practicalExamples: [
      'Antagonist Superset (e.g. Chest + Back): Saves time while keeping loads high.',
    ],
    accentColor: 'text-amber-400 border-amber-500/40',
  },
  PR: {
    code: 'PR',
    title: 'PR (Personal Record)',
    shortSubtitle: 'Highest weight or estimated 1RM ever logged for this exercise',
    conciseExplanation:
      'Triggers automatically when you beat your previous top weight or highest estimated 1RM in your workout history.',
    technicalFailureGuide:
      'Clean PR Rule: A PR only counts when depth and eccentric control match previous sessions — never trade form for extra plates.',
    practicalExamples: [
      'Load PR: Moved from 60kg to 62.5kg in the same rep range.',
      'Rep/1RM PR: Kept 60kg, but jumped from 8 to 10 clean reps!',
    ],
    accentColor: 'text-amber-400 border-amber-500/40',
  },
};

const TECHNICAL_TERMS_ES: Record<TechnicalTermKey, TermMetadata> = {
  SERIES: {
    code: 'SERIES',
    title: 'Series (Sets de Trabajo)',
    shortSubtitle: 'Rondas completas de un mismo ejercicio',
    conciseExplanation:
      'Cada bloque de repeticiones seguido por un descanso. Ejemplo: "3 series" significa ejecutar el ejercicio 3 veces con pausa entre ellas.',
    technicalFailureGuide:
      'Cómo validar una Serie Efectiva: Para hipertrofia, termina cerca del fallo técnico concéntrico. Si la última rep sube igual de rápida que la primera, es peso de calentamiento.',
    practicalExamples: [
      '1ª Serie: Músculo fresco — controla la bajada en 2 a 3 segundos.',
      'Última Serie: Fatiga acumulada — mantén la postura sin balanceos.',
    ],
    accentColor: 'text-emerald-400 border-emerald-500/40',
  },
  REPS: {
    code: 'REPS',
    title: 'Repeticiones (Reps)',
    shortSubtitle: 'Ciclos completos de movimiento dentro de una serie',
    conciseExplanation:
      'Veces seguidas que levantas (concéntrica) y bajas (excéntrica) el peso antes de descansar.',
    technicalFailureGuide:
      'Fallo Técnico vs. Parcial: Una repetición solo cuenta con recorrido completo y sin impulso.',
    practicalExamples: [
      'Rango 6–8 reps: Mayor foco en tensión mecánica y carga alta.',
      'Rango 10–15 reps: Excelente control articular y estrés metabólico.',
    ],
    accentColor: 'text-emerald-400 border-emerald-500/40',
  },
  '1RM': {
    code: '1RM',
    title: '1RM (Una Repetición Máxima Estimada)',
    shortSubtitle: 'Carga máxima teórica para 1 repetición perfecta',
    conciseExplanation:
      'Calculado automáticamente con fórmulas de Epley/Brzycki según el peso y las reps que registras.',
    technicalFailureGuide:
      'Seguridad Articular: No necesitas probar un 1RM real. Entrena con buena técnica en tu rango habitual de 6 a 12 reps para seguir tu progreso.',
    practicalExamples: [
      'Ej: 80kg × 8 reps proyecta un 1RM estimado de ~101kg.',
      'Si tu 1RM estimado sube semana a semana, ¡la sobrecarga progresiva funciona!',
    ],
    accentColor: 'text-amber-400 border-amber-500/40',
  },
  '6RM': {
    code: '6RM',
    title: '6RM (Seis Repeticiones Máximas Estimadas)',
    shortSubtitle: 'Peso estimado que lleva al fallo técnico en la 6ª rep',
    conciseExplanation:
      'Indica la carga aproximada para hacer 6 repeticiones estrictas. Ideal para calibrar series pesadas.',
    technicalFailureGuide:
      'En la práctica: En un 6RM real, la 4ª rep pesa, la 5ª se frena bastante y la 6ª es la última limpia.',
    practicalExamples: [
      'Usa el 6RM sugerido cuando busques una serie pesada (Top Set) de 6 reps.',
    ],
    accentColor: 'text-amber-400 border-amber-500/40',
  },
  BISET: {
    code: 'BISET',
    title: 'Biserie / Superserie',
    shortSubtitle: 'Dos ejercicios realizados seguidos sin pausa entre ellos',
    conciseExplanation:
      'Haces la serie del 1º ejercicio y pasas directo al 2º. El descanso empieza solo después de completar ambos.',
    technicalFailureGuide:
      'Control de Fatiga: Mantén técnica limpia en el 1º ejercicio para conservar el control motor en el 2º.',
    practicalExamples: [
      'Biserie Antagonista (ej: Pecho + Espalda): Ahorra tiempo manteniendo carga alta.',
    ],
    accentColor: 'text-amber-400 border-amber-500/40',
  },
  PR: {
    code: 'PR',
    title: 'PR (Récord Personal)',
    shortSubtitle: 'Mayor peso o 1RM estimado registrado en este ejercicio',
    conciseExplanation:
      'Se activa automáticamente al superar tu mayor peso absoluto o 1RM estimado histórico.',
    technicalFailureGuide:
      'Regla del PR Limpio: Solo vale si la amplitud y el control excéntrico son iguales a entrenos anteriores.',
    practicalExamples: [
      'PR de Carga: Subiste de 60kg a 62.5kg en el mismo rango de reps.',
      'PR de Reps/1RM: Mantuviste 60kg, ¡pero pasaste de 8 a 10 reps limpias!',
    ],
    accentColor: 'text-amber-400 border-amber-500/40',
  },
};

function getLocalizedTermMetadata(term: TechnicalTermKey, language: Language): TermMetadata {
  if (language === 'en') return TECHNICAL_TERMS_EN[term];
  if (language === 'es') return TECHNICAL_TERMS_ES[term];
  return TECHNICAL_TERMS_DICTIONARY[term];
}

interface SmartTermTooltipProps {
  term: TechnicalTermKey;
  children?: React.ReactNode;
  className?: string;
  showIcon?: boolean;
  align?: 'left' | 'center' | 'right';
}

export const SmartTermTooltip: React.FC<SmartTermTooltipProps> = ({
  term,
  children,
  className = '',
  showIcon = true,
  align = 'center',
}) => {
  const { language, tr } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    isMobile: boolean;
  }>({ left: 12, top: 80, isMobile: true });

  const containerRef = useRef<HTMLSpanElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const closeTimeoutRef = useRef<number | null>(null);
  const meta = getLocalizedTermMetadata(term, language);

  const cancelScheduledClose = useCallback(() => {
    if (closeTimeoutRef.current !== null) {
      window.clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  }, []);

  const supportsHoverPointer = useCallback((): boolean => {
    if (typeof window === 'undefined') return false;
    if (typeof window.matchMedia === 'function') {
      return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    }
    return window.innerWidth >= 1024;
  }, []);

  const scheduleDesktopClose = useCallback(() => {
    if (!supportsHoverPointer()) return;
    cancelScheduledClose();
    closeTimeoutRef.current = window.setTimeout(() => {
      closeTimeoutRef.current = null;
      setIsOpen(false);
    }, 150);
  }, [cancelScheduledClose, supportsHoverPointer]);

  useEffect(() => {
    return () => {
      if (closeTimeoutRef.current !== null) {
        window.clearTimeout(closeTimeoutRef.current);
      }
    };
  }, []);

  const updatePosition = useCallback(() => {
    if (!containerRef.current || typeof window === 'undefined') return;
    const rect = containerRef.current.getBoundingClientRect();
    const vv = window.visualViewport;
    const vw = vv ? vv.width : window.innerWidth;
    const vh = vv ? vv.height : window.innerHeight;
    const vvOffsetTop = vv ? Math.max(0, vv.offsetTop) : 0;
    const isMobile = vw < 640;
    const tooltipWidth = isMobile ? Math.min(vw - 24, 384) : 320;
    const measuredHeight = popoverRef.current?.offsetHeight || 0;
    const maxVisibleHeight = Math.max(160, vh - 24);
    const tooltipHeight =
      measuredHeight > 0
        ? Math.min(measuredHeight, maxVisibleHeight)
        : Math.min(290, maxVisibleHeight);

    // Horizontal alignment clamped strictly inside viewport margins (12px)
    let left = 12;
    if (isMobile) {
      left = Math.max(12, Math.round((vw - tooltipWidth) / 2));
    } else {
      if (align === 'left') {
        left = rect.left;
      } else if (align === 'right') {
        left = rect.right - tooltipWidth;
      } else {
        left = rect.left + rect.width / 2 - tooltipWidth / 2;
      }
      left = Math.max(12, Math.min(vw - tooltipWidth - 12, Math.round(left)));
    }

    // Vertical placement clamped to visualViewport (respects open mobile keyboard & Safari toolbar)
    const spaceAbove = rect.top - vvOffsetTop;
    const spaceBelow = vvOffsetTop + vh - rect.bottom;

    const topVal =
      spaceAbove >= tooltipHeight + 16 || (spaceAbove > spaceBelow && spaceAbove >= 180)
        ? Math.max(
            vvOffsetTop + 12,
            Math.min(vvOffsetTop + vh - tooltipHeight - 12, Math.round(rect.top - tooltipHeight - 8))
          )
        : Math.max(
            vvOffsetTop + 12,
            Math.min(vvOffsetTop + vh - tooltipHeight - 12, Math.round(rect.bottom + 8))
          );

    setCoords((prev) =>
      prev.left === left && prev.top === topVal && prev.bottom === undefined && prev.isMobile === isMobile
        ? prev
        : { left, top: topVal, bottom: undefined, isMobile }
    );
  }, [align]);

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();

    // Re-alinha uma vez após o portal pintar para usar a altura real medida do popover
    let mountMeasureRafId: number | null = null;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      mountMeasureRafId = window.requestAnimationFrame(() => {
        mountMeasureRafId = null;
        updatePosition();
      });
    }

    const releaseBack = registerModalBackHandler(() => setIsOpen(false));

    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    };

    let positionRafId: number | null = null;
    const handleScrollOrResize = (e?: Event) => {
      if (
        e &&
        e.type === 'scroll' &&
        e.target instanceof Node &&
        popoverRef.current?.contains(e.target)
      ) {
        return;
      }
      if (positionRafId !== null) return;
      if (typeof window.requestAnimationFrame === 'function') {
        positionRafId = window.requestAnimationFrame(() => {
          positionRafId = null;
          updatePosition();
        });
      } else {
        updatePosition();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScrollOrResize, { capture: true, passive: true });
    window.addEventListener('resize', handleScrollOrResize);
    vv?.addEventListener('resize', handleScrollOrResize);
    vv?.addEventListener('scroll', handleScrollOrResize);
    return () => {
      releaseBack();
      if (mountMeasureRafId !== null && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(mountMeasureRafId);
      }
      if (positionRafId !== null && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(positionRafId);
      }
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
      vv?.removeEventListener('resize', handleScrollOrResize);
      vv?.removeEventListener('scroll', handleScrollOrResize);
    };
  }, [isOpen, updatePosition]);

  if (!meta) return <>{children}</>;

  return (
    <span
      ref={containerRef}
      className={`relative inline-flex items-center group/smartterm ${className}`}
      onMouseEnter={() => {
        if (supportsHoverPointer()) {
          cancelScheduledClose();
          setIsOpen(true);
        }
      }}
      onMouseLeave={scheduleDesktopClose}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          cancelScheduledClose();
          setIsOpen((prev) => !prev);
        }}
        className="inline-flex items-center justify-between gap-1 w-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-md decoration-dotted underline-offset-2 hover:underline text-left touch-manipulation"
        aria-label={tr(`Explicação sobre ${meta.title}`, `Explanation for ${meta.title}`, `Explicación sobre ${meta.title}`)}
      >
        {children || <span>{meta.code}</span>}
        {showIcon && (
          <HelpCircle className="w-3.5 h-3.5 text-emerald-400/80 group-hover/smartterm:text-emerald-300 transition-colors shrink-0" />
        )}
      </button>

      {/* Popover Inteligente via Portal (Sempre 100% alinhado com a tela visível no Mobile e Desktop) */}
      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="presentation"
            onClick={(e) => e.stopPropagation()}
            onMouseEnter={cancelScheduledClose}
            onMouseLeave={scheduleDesktopClose}
          >
            <div
              ref={popoverRef}
              role="dialog"
              aria-label={meta.title}
            style={{
              position: 'fixed',
              left: coords.isMobile ? '12px' : `${coords.left}px`,
              right: coords.isMobile ? '12px' : undefined,
              top: coords.top !== undefined ? `${coords.top}px` : undefined,
              bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
            }}
            className={`z-[120] ${
              coords.isMobile ? 'mx-auto max-w-[384px]' : 'w-80'
            } p-3.5 rounded-2xl bg-[#070c18]/[0.98] sm:backdrop-blur-md border ${
              meta.accentColor
            } shadow-[0_16px_40px_rgba(0,0,0,0.85)] text-left animate-fadeIn space-y-2 max-h-[min(75dvh,calc(var(--vvh,100dvh)-2rem))] overflow-y-auto overscroll-contain`}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <h4 className="text-xs font-black text-white leading-tight break-words">
                    {meta.title}
                  </h4>
                </div>
                <span className="text-[11px] text-slate-400 font-medium block mt-0.5 leading-snug">
                  {meta.shortSubtitle}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="min-w-[44px] min-h-[44px] w-11 h-11 sm:w-8 sm:h-8 sm:min-w-0 sm:min-h-0 -mr-2 -mt-2 sm:mr-0 sm:mt-0 flex items-center justify-center rounded-xl sm:rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0 touch-manipulation active:scale-95"
                aria-label={tr('Fechar explicação', 'Close explanation', 'Cerrar explicación')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Explicação Concisa */}
            <p className="text-[11px] text-slate-200 leading-relaxed break-words">
              {meta.conciseExplanation}
            </p>

            {/* Como sentir a Falha Técnica */}
            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>{tr('Como Sentir a Falha Técnica:', 'How to Gauge Technical Failure:', 'Cómo Sentir el Fallo Técnico:')}</span>
              </div>
              <p className="text-[11px] text-amber-100/90 leading-relaxed break-words">
                {meta.technicalFailureGuide}
              </p>
            </div>

            {/* Exemplos Práticos */}
            <div className="space-y-1 pt-0.5">
              <span className="text-xs font-semibold text-emerald-400 block">
                {tr('Exemplos na Prática:', 'Practical Examples:', 'Ejemplos Prácticos:')}
              </span>
              {meta.practicalExamples.map((exText, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-1.5 text-[11px] text-slate-300 leading-snug"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  <span className="break-words flex-1">{exText}</span>
                </div>
              ))}
            </div>
            </div>
          </div>,
          document.body
        )}
    </span>
  );
};
