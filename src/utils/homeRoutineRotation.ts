/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GeneratedWorkoutRoutine, WorkoutSessionSummary } from '../types/workout';
import { isConditioningSession } from './conditioningFilter';

/**
 * Sugere automaticamente o próximo treino na sequência (rotação após o último treino de força concluído).
 */
export function suggestNextRoutine(
  routines: GeneratedWorkoutRoutine[],
  sessions: WorkoutSessionSummary[]
): GeneratedWorkoutRoutine | null {
  if (!routines || routines.length === 0) return null;
  const lastSession = sessions.find((s) => !isConditioningSession(s));
  if (!lastSession) return routines[0];

  // 1. Correspondência exata por routineId salvo na sessão
  if (lastSession.routineId) {
    const byIdIdx = routines.findIndex((r) => r.id === lastSession.routineId);
    if (byIdIdx >= 0) {
      return routines[(byIdIdx + 1) % routines.length];
    }
  }

  const lastSplit = lastSession.splitName?.trim().toLowerCase() || '';
  if (!lastSplit) return routines[0];

  // 2. Correspondência exata pelo rótulo completo ("A — Peito") ou nome exato da rotina
  let matchedIdx = routines.findIndex((r) => {
    const nameLower = r.name.trim().toLowerCase();
    const fullDash = `${r.letter} — ${r.name}`.trim().toLowerCase();
    const fullHyphen = `${r.letter} - ${r.name}`.trim().toLowerCase();
    return lastSplit === fullDash || lastSplit === fullHyphen || lastSplit === nameLower;
  });

  // 3. Correspondência exata por prefixo de letra com separador (evita que "A" case com "AB")
  if (matchedIdx < 0) {
    matchedIdx = routines.findIndex((r) => {
      const letterEsc = r.letter.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (!letterEsc) return false;
      const prefixRegex = new RegExp(`^(?:(?:treino|workout|entreno)\\s+)?${letterEsc}(?:\\s*[—–\\-:]|$)`, 'i');
      return prefixRegex.test(lastSplit);
    });
  }

  // 4. Fallback legado por nome contido apenas para nomes específicos (>= 3 caracteres)
  if (matchedIdx < 0) {
    matchedIdx = routines.findIndex((r) => {
      const nameLower = r.name.trim().toLowerCase();
      return nameLower.length >= 3 && lastSplit.includes(nameLower);
    });
  }

  if (matchedIdx >= 0) {
    return routines[(matchedIdx + 1) % routines.length];
  }
  return routines[0];
}
