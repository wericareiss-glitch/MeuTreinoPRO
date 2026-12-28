/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { HardDrive, Smartphone } from 'lucide-react';
import { useI18n } from '../../utils/i18n';
import {
  formatPhotoByteSize,
  getEffectivePhotoBudgetBytes,
  isPhotoVaultIndexedDbSupported,
} from '../../utils/measurementPhotos';

interface PhotoStoragePanelProps {
  totalBytes: number;
  budgetBytes?: number;
  isHighCapacityVault?: boolean;
  photoCount: number;
  storagePercent: number;
  localOnlyPhotos: boolean;
  onToggleLocalOnlyPhotos: () => void;
}

export const PhotoStoragePanel: React.FC<PhotoStoragePanelProps> = ({
  totalBytes,
  budgetBytes,
  isHighCapacityVault,
  photoCount,
  storagePercent,
  localOnlyPhotos,
  onToggleLocalOnlyPhotos,
}) => {
  const { tr } = useI18n();
  const idbEnabled = isHighCapacityVault ?? isPhotoVaultIndexedDbSupported();
  const resolvedBudgetBytes = budgetBytes ?? getEffectivePhotoBudgetBytes(idbEnabled);

  return (
    <div className="p-3 rounded-xl bg-[#090f1d] border border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 animate-fadeIn">
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <HardDrive className="w-4 h-4 text-emerald-400 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-300 font-semibold truncate">
              {idbEnabled
                ? tr(
                    'Cofre de fotos do aparelho (HD)',
                    'Device photo vault (HD)',
                    'Bóveda de fotos local (HD)'
                  )
                : tr('Fotos locais (WebP)', 'Local photos (WebP)', 'Fotos locales (WebP)')}
              {photoCount > 0 ? ` · ${photoCount}` : ''}
            </span>
            <span
              className={`font-mono font-bold shrink-0 tabular-nums ${
                storagePercent >= 90
                  ? 'text-rose-400'
                  : storagePercent >= 70
                    ? 'text-amber-400'
                    : 'text-slate-300'
              }`}
            >
              {formatPhotoByteSize(totalBytes)} / {formatPhotoByteSize(resolvedBudgetBytes)}
            </span>
          </div>
          <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden mt-1.5">
            <div
              className={`h-full transition-colors duration-300 ${
                storagePercent >= 90
                  ? 'bg-rose-500'
                  : storagePercent >= 70
                    ? 'bg-amber-400'
                    : 'bg-emerald-400'
              }`}
              style={{ width: `${Math.max(totalBytes > 0 ? 4 : 0, storagePercent)}%` }}
            />
          </div>
        </div>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={localOnlyPhotos}
        onClick={onToggleLocalOnlyPhotos}
        title={tr(
          'Quando ativado, peso e medidas sincronizam na nuvem, mas as fotos ficam salvas apenas neste aparelho.',
          'When enabled, weight and measurements sync to the cloud while photos stay only on this device.',
          'Cuando está activado, peso y medidas se sincronizan en la nube, pero las fotos quedan solo en este dispositivo.'
        )}
        className={`min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-2 sm:py-1.5 rounded-xl border text-xs sm:text-[11px] font-semibold flex items-center gap-2 transition-colors cursor-pointer shrink-0 active:scale-[0.98] touch-manipulation ${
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
  );
};
