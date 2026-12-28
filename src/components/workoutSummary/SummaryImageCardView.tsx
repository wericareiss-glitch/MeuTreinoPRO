/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Check, Copy, Download, Image as ImageIcon, Loader2, Sparkles } from 'lucide-react';
import { TrFn } from './summaryShareHelpers';

interface SummaryImageCardViewProps {
  cardFormat: 'story' | 'post';
  onChangeFormat: (format: 'story' | 'post') => void;
  isGenerating: boolean;
  cardImage: { blob: Blob; dataUrl: string; file: File } | null;
  copiedImage: boolean;
  onDownloadImage: () => void;
  onCopyImage: () => void;
  tr: TrFn;
}

export const SummaryImageCardView: React.FC<SummaryImageCardViewProps> = React.memo(
  ({
    cardFormat,
    onChangeFormat,
    isGenerating,
    cardImage,
    copiedImage,
    onDownloadImage,
    onCopyImage,
    tr,
  }) => {
    return (
      <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain space-y-3 flex-1 flex flex-col items-center">
        <div className="flex items-center gap-1 bg-[#090f1d] p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => onChangeFormat('story')}
            className={`min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 active:scale-95 touch-manipulation ${
              cardFormat === 'story' ? 'bg-emerald-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{tr('Story (9:16)', 'Story (9:16)', 'Story (9:16)')}</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeFormat('post')}
            className={`min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 active:scale-95 touch-manipulation ${
              cardFormat === 'post' ? 'bg-emerald-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>{tr('Feed compacto', 'Compact feed', 'Feed compacto')}</span>
          </button>
        </div>

        {isGenerating ? (
          <div className="py-16 text-center text-slate-400 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-7 h-7 animate-spin text-emerald-400" />
            <p className="text-xs font-medium">
              {tr(
                'Renderizando cartão em alta resolução...',
                'Rendering high-resolution card...',
                'Renderizando tarjeta en alta resolución...'
              )}
            </p>
          </div>
        ) : cardImage ? (
          <div className="w-full flex flex-col items-center gap-3">
            <div className="relative group rounded-2xl overflow-hidden border border-slate-800 shadow-lg bg-black max-h-[46dvh] flex items-center justify-center">
              <img
                src={cardImage.dataUrl}
                alt={tr('Cartão de Treino Concluído', 'Completed Workout Card', 'Tarjeta de Entreno Completado')}
                decoding="async"
                className="max-h-[46dvh] w-auto object-contain rounded-2xl"
              />
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onDownloadImage}
                  className="min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-2 sm:py-1.5 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-lg cursor-pointer active:scale-95 touch-manipulation"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{tr('Baixar PNG', 'Download PNG', 'Descargar PNG')}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 w-full pt-1">
              <button
                type="button"
                onClick={onDownloadImage}
                className="min-h-[44px] sm:min-h-[38px] px-4 sm:px-3.5 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700/80 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95 touch-manipulation"
              >
                <Download className="w-4 h-4 text-emerald-400" />
                <span>{tr('Baixar PNG', 'Download PNG', 'Descargar PNG')}</span>
              </button>

              <button
                type="button"
                onClick={onCopyImage}
                className="min-h-[44px] sm:min-h-[38px] px-4 sm:px-3.5 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700/80 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95 touch-manipulation"
              >
                {copiedImage ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span className="text-emerald-400">
                      {tr('Imagem copiada', 'Image copied', 'Imagen copiada')}
                    </span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-slate-400" />
                    <span>{tr('Copiar imagem', 'Copy image', 'Copiar imagen')}</span>
                  </>
                )}
              </button>
            </div>

            <p className="text-xs text-slate-400 text-center">
              {tr(
                'Pronto para Stories, WhatsApp Status ou enviar ao seu treinador.',
                'Ready for Stories, WhatsApp Status, or sending to your coach.',
                'Listo para Stories, WhatsApp o enviar a tu entrenador.'
              )}
            </p>
          </div>
        ) : (
          <div className="py-12 text-center text-rose-400 text-xs">
            {tr(
              'Não foi possível gerar a imagem. Tente novamente.',
              'Could not generate the image. Please try again.',
              'No se pudo generar la imagen. Inténtalo de nuevo.'
            )}
          </div>
        )}
      </div>
    );
  }
);
SummaryImageCardView.displayName = 'SummaryImageCardView';
