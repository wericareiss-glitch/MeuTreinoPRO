/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Trash2 } from 'lucide-react';
import { ActionSheet } from '../common/ActionSheet';
import { useI18n } from '../../utils/i18n';

interface ExerciseDeleteSheetProps {
  mode: 'card' | 'last_set' | null;
  exerciseName: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ExerciseDeleteSheet: React.FC<ExerciseDeleteSheetProps> = ({
  mode,
  exerciseName,
  onCancel,
  onConfirm,
}) => {
  const { t } = useI18n();

  return (
    <ActionSheet
      isOpen={mode !== null}
      onClose={onCancel}
      title={t.active.confirmDeleteExerciseTitle}
      subtitle={exerciseName}
      icon={<Trash2 className="w-5 h-5 text-rose-400" />}
      closeLabel={t.common.close}
    >
      <div className="p-2 sm:p-3 space-y-4">
        <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30">
          <p className="text-xs sm:text-sm font-medium text-theme-body leading-relaxed">
            {mode === 'last_set'
              ? t.active.confirmDeleteExerciseLastSetDesc.replace('{name}', exerciseName)
              : t.active.confirmDeleteExerciseDesc.replace('{name}', exerciseName)}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 min-h-[44px] py-3 rounded-xl text-xs font-bold bg-theme-surface-secondary hover:bg-black/5 dark:hover:bg-white/10 border border-theme-subtle text-theme-heading transition-colors cursor-pointer active:scale-[0.99] touch-manipulation"
          >
            {t.common.cancel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 min-h-[44px] py-3 rounded-xl text-xs font-black bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer shadow-lg shadow-rose-600/25 flex items-center justify-center gap-1.5 active:scale-[0.99] touch-manipulation"
          >
            <Trash2 className="w-4 h-4" />
            <span>{t.active.confirmDeleteExerciseBtn}</span>
          </button>
        </div>
      </div>
    </ActionSheet>
  );
};
