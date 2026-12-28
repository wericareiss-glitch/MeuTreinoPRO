/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { CheckCircle2, RotateCcw } from 'lucide-react';
import { soundManager } from '../../utils/audio';
import { useI18n } from '../../utils/i18n';

export interface WorkoutFooterActionsProps {
  onFinishSession: () => void;
  onDiscardSession: () => void;
}

export const WorkoutFooterActions: React.FC<WorkoutFooterActionsProps> = ({
  onFinishSession,
  onDiscardSession,
}) => {
  const { tr } = useI18n();
  const [isConfirmingCancel, setIsConfirmingCancel] = useState(false);
  const lastFinishTapAtRef = React.useRef<number>(0);

  const handleFinishSession = () => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastFinishTapAtRef.current < 450) return;
    lastFinishTapAtRef.current = now;
    soundManager.vibrate([60, 40, 120]);
    onFinishSession();
  };

  return (
    <div className="p-3.5 sm:p-4 rounded-2xl bg-[#090d19] border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-lg">
      <button
        type="button"
        onClick={handleFinishSession}
        className="w-full sm:flex-1 min-h-[48px] py-3.5 px-5 rounded-xl font-black text-sm bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 active:scale-[0.98] transition-[background-color,border-color,color,transform,opacity] cursor-pointer touch-manipulation"
      >
        <CheckCircle2 className="w-4 h-4 stroke-[2.5]" />
        <span>{tr('Concluir & Salvar Treino', 'Finish & Save Workout', 'Finalizar y Guardar Entreno')}</span>
      </button>

      {isConfirmingCancel ? (
        <div className="w-full sm:w-auto flex items-center justify-between gap-2 bg-slate-900 border border-rose-500/40 p-1.5 rounded-xl animate-fadeIn">
          <span className="text-xs text-rose-300 font-bold px-1.5">{tr('Descartar treino?', 'Discard workout?', '¿Descartar entreno?')}</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setIsConfirmingCancel(false);
                onDiscardSession();
              }}
              className="min-h-[44px] sm:min-h-[36px] py-2 px-3 rounded-lg font-black text-xs bg-rose-600 hover:bg-rose-500 text-white cursor-pointer transition-[background-color,border-color,color,transform,opacity] shadow-md active:scale-95 touch-manipulation"
            >
              {tr('Sim, Cancelar', 'Yes, Discard', 'Sí, Descartar')}
            </button>
            <button
              type="button"
              onClick={() => setIsConfirmingCancel(false)}
              className="min-h-[44px] sm:min-h-[36px] py-2 px-3 sm:px-2.5 rounded-lg font-bold text-xs bg-slate-800 text-slate-300 hover:text-white cursor-pointer active:scale-95 touch-manipulation"
            >
              {tr('Voltar', 'Back', 'Volver')}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setIsConfirmingCancel(true)}
          className="w-full sm:w-auto min-h-[44px] py-3.5 px-4 rounded-xl font-bold text-xs bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-rose-400 border border-slate-800 flex items-center justify-center gap-1.5 transition-colors cursor-pointer active:scale-[0.98] touch-manipulation"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{tr('Cancelar Treino', 'Cancel Workout', 'Cancelar Entreno')}</span>
        </button>
      )}
    </div>
  );
};
