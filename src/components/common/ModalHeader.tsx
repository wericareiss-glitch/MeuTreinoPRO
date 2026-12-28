/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { X } from 'lucide-react';

interface ModalHeaderProps {
  titleId: string;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  iconAccentClass?: string;
  closeLabel: string;
  onClose: () => void;
  rightSlot?: React.ReactNode;
  className?: string;
}

export const ModalHeader: React.FC<ModalHeaderProps> = ({
  titleId,
  title,
  subtitle,
  icon,
  iconAccentClass = 'bg-emerald-500/12 text-emerald-400 border-emerald-500/25',
  closeLabel,
  onClose,
  rightSlot,
  className = '',
}) => {
  return (
    <div
      className={`px-4 sm:px-5 py-3.5 sm:py-4 bg-[#0b1220] border-b border-slate-800/80 flex items-center justify-between gap-3 shrink-0 ${className}`}
    >
      <div className="flex items-center gap-3 min-w-0">
        {icon && (
          <div className={`p-2.5 rounded-2xl border shrink-0 ${iconAccentClass}`}>
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <h2 id={titleId} className="text-base sm:text-lg font-extrabold text-white truncate">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs text-slate-400 truncate mt-0.5">{subtitle}</p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {rightSlot}
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer flex items-center justify-center shrink-0 active:scale-95 touch-manipulation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
