/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  actionIcon?: React.ReactNode;
  onAction?: () => void;
  compact?: boolean;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actionLabel,
  actionIcon,
  onAction,
  compact = false,
}) => {
  return (
    <div className={`${compact ? 'py-8' : 'py-12'} text-center px-4`}>
      <div className="w-12 h-12 rounded-2xl bg-theme-card-subtle border border-theme-subtle flex items-center justify-center mx-auto mb-3 text-slate-400">
        {icon}
      </div>
      <h3 className="text-sm font-bold text-white mb-1">{title}</h3>
      <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <div className="mt-5">
          <button
            type="button"
            onClick={onAction}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-md shadow-emerald-500/20 active:scale-[0.98] transition-[background-color,border-color,color,transform,opacity] cursor-pointer touch-manipulation"
          >
            {actionIcon}
            <span>{actionLabel}</span>
          </button>
        </div>
      )}
    </div>
  );
};
