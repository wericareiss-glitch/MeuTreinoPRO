/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Lock } from 'lucide-react';
import { ActionSheet } from '../common/ActionSheet';
import { useI18n } from '../../utils/i18n';

interface EncryptedBackupSheetProps {
  isOpen: boolean;
  password: string;
  onPasswordChange: (val: string) => void;
  error: string | null;
  isDecrypting: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const EncryptedBackupSheet: React.FC<EncryptedBackupSheetProps> = ({
  isOpen,
  password,
  onPasswordChange,
  error,
  isDecrypting,
  onClose,
  onSubmit,
}) => {
  const { t, tr } = useI18n();

  return (
    <ActionSheet
      isOpen={isOpen}
      onClose={onClose}
      title={tr('Restaurar Backup Protegido', 'Restore Encrypted Backup', 'Restaurar Respaldo Cifrado')}
      subtitle={tr(
        'Digite a senha usada ao exportar este arquivo.',
        'Enter the passphrase used when exporting this file.',
        'Ingresa la contraseña usada al exportar este archivo.'
      )}
      icon={<Lock className="w-5 h-5 text-emerald-400" />}
    >
      <form onSubmit={onSubmit} className="space-y-3">
        <div className="relative flex items-center">
          <Lock className="w-4 h-4 text-slate-500 absolute left-3 pointer-events-none" />
          <input
            type="password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            autoFocus
            value={password}
            onChange={(e) => onPasswordChange(e.target.value)}
            placeholder={tr('Senha do backup...', 'Backup passphrase...', 'Contraseña del respaldo...')}
            className="w-full min-h-[44px] bg-[#070b14] border border-slate-700 rounded-xl pl-9 pr-3 py-3 text-[16px] sm:text-sm text-white focus:outline-none focus:border-emerald-500"
          />
        </div>
        {error && <p className="text-xs text-rose-400 font-semibold">{error}</p>}
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] sm:min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer transition-colors active:scale-95 touch-manipulation"
          >
            {t.common.cancel}
          </button>
          <button
            type="submit"
            disabled={isDecrypting || !password.trim()}
            className="min-h-[44px] sm:min-h-[42px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-black cursor-pointer transition-colors active:scale-95 touch-manipulation"
          >
            {isDecrypting
              ? tr('Desbloqueando...', 'Decrypting...', 'Desbloqueando...')
              : tr('Restaurar Backup', 'Restore Backup', 'Restaurar Respaldo')}
          </button>
        </div>
      </form>
    </ActionSheet>
  );
};
