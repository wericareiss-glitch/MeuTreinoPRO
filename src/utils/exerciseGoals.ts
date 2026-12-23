/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AchievedGoalMilestone, ExerciseGoal, WeightUnit } from '../types/workout';
import { safeStorage } from './storage';
import { estimate1RM } from './prEngine';
import { formatWeight, getWeightUnit } from './weightUnit';

const ACTIVE_USER_STORAGE_KEY = 'alex_active_user_id';
export const EXERCISE_GOALS_UPDATED_EVENT = 'meutreino:exercise-goals-updated';
export const ACHIEVED_GOALS_UPDATED_EVENT = 'meutreino:achieved-goals-updated';

function safeTimestamp(value?: string): number {
  if (!value) return 0;
  const ts = new Date(value).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

export function normalizeExerciseGoalKey(exerciseName: string): string {
  return exerciseName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
}

export function getExerciseGoalsStorageKey(userId?: string | null): string {
  const uid = userId || safeStorage.get<string | null>(ACTIVE_USER_STORAGE_KEY, null);
  return uid ? `alex_u_${uid}_exercise_goals` : 'alex_guest_exercise_goals';
}

function emitGoalsUpdated(userId?: string | null, goals?: Record<string, ExerciseGoal>) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(EXERCISE_GOALS_UPDATED_EVENT, {
        detail: { userId: userId || null, goals: goals || {} },
      })
    );
  }
}

export function getStoredExerciseGoals(userId?: string | null): Record<string, ExerciseGoal> {
  const key = getExerciseGoalsStorageKey(userId);
  const raw = safeStorage.get<Record<string, ExerciseGoal>>(key, {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

export function getExerciseGoal(
  exerciseName: string,
  userId?: string | null,
  profileGoals?: Record<string, ExerciseGoal>
): ExerciseGoal | null {
  const normKey = normalizeExerciseGoalKey(exerciseName);
  if (!normKey) return null;

  const fromProfile = profileGoals?.[normKey];
  const stored = getStoredExerciseGoals(userId);
  const fromLocal = stored[normKey];

  if (fromProfile && fromLocal) {
    const pTs = safeTimestamp(fromProfile.updatedAt);
    const lTs = safeTimestamp(fromLocal.updatedAt);
    return pTs >= lTs ? fromProfile : fromLocal;
  }
  if (fromProfile) return fromProfile;
  if (fromLocal) return fromLocal;

  // Migração silenciosa da chave legada meutreino_1rm_goal_{uid}_{exerciseName}
  // Nota: não dispara evento de janela aqui pois getExerciseGoal pode ser chamado durante o render.
  const uid = userId || safeStorage.get<string | null>(ACTIVE_USER_STORAGE_KEY, null) || 'guest';
  const legacyKey = `meutreino_1rm_goal_${uid}_${exerciseName}`;
  const legacyVal = safeStorage.get<string | null>(legacyKey, null);
  if (legacyVal) {
    const num = parseFloat(legacyVal);
    if (Number.isFinite(num) && num > 0) {
      const migrated: ExerciseGoal = {
        exerciseName: exerciseName.trim().slice(0, 120),
        target1RMKg: Math.round(Math.min(3000, num) * 10) / 10,
        updatedAt: new Date().toISOString(),
      };
      const storageKey = getExerciseGoalsStorageKey(userId);
      safeStorage.set(storageKey, { ...stored, [normKey]: migrated });
      return migrated;
    }
  }
  return null;
}

export function saveExerciseGoal(
  goal: Omit<ExerciseGoal, 'updatedAt'> & { updatedAt?: string },
  userId?: string | null
): Record<string, ExerciseGoal> {
  const key = getExerciseGoalsStorageKey(userId);
  const normKey = normalizeExerciseGoalKey(goal.exerciseName);
  const existing = getStoredExerciseGoals(userId);
  if (!normKey) return existing;

  const cleanWeight =
    typeof goal.targetWeightKg === 'number' && Number.isFinite(goal.targetWeightKg) && goal.targetWeightKg > 0
      ? Math.round(Math.min(2000, goal.targetWeightKg) * 10) / 10
      : undefined;
  const cleanReps =
    typeof goal.targetReps === 'number' && Number.isFinite(goal.targetReps) && goal.targetReps > 0
      ? Math.round(Math.min(500, goal.targetReps))
      : undefined;
  const clean1RM =
    typeof goal.target1RMKg === 'number' && Number.isFinite(goal.target1RMKg) && goal.target1RMKg > 0
      ? Math.round(Math.min(3000, goal.target1RMKg) * 10) / 10
      : undefined;

  if (!cleanWeight && !cleanReps && !clean1RM) {
    return deleteExerciseGoal(goal.exerciseName, userId);
  }

  const nextGoal: ExerciseGoal = {
    exerciseName: goal.exerciseName.trim().slice(0, 120),
    ...(cleanWeight !== undefined ? { targetWeightKg: cleanWeight } : {}),
    ...(cleanReps !== undefined ? { targetReps: cleanReps } : {}),
    ...(clean1RM !== undefined ? { target1RMKg: clean1RM } : {}),
    ...(goal.achievedAt ? { achievedAt: goal.achievedAt } : {}),
    updatedAt: goal.updatedAt || new Date().toISOString(),
  };

  const updated: Record<string, ExerciseGoal> = {
    ...existing,
    [normKey]: nextGoal,
  };

  // Mantém no máximo 150 metas ordenadas pelas mais recentes
  const entries = Object.entries(updated);
  const bounded =
    entries.length > 150
      ? Object.fromEntries(
          entries
            .sort((a, b) => safeTimestamp(b[1].updatedAt) - safeTimestamp(a[1].updatedAt))
            .slice(0, 150)
        )
      : updated;

  safeStorage.set(key, bounded);

  // Mantém compatibilidade com gráficos que leem chave legada quando houver meta de 1RM ou carga
  const uid = userId || safeStorage.get<string | null>(ACTIVE_USER_STORAGE_KEY, null) || 'guest';
  const legacyKey = `meutreino_1rm_goal_${uid}_${nextGoal.exerciseName}`;
  const chartTarget =
    nextGoal.target1RMKg ??
    (nextGoal.targetWeightKg && nextGoal.targetReps
      ? estimate1RM(nextGoal.targetWeightKg, nextGoal.targetReps)
      : nextGoal.targetWeightKg);
  if (chartTarget && chartTarget > 0) {
    safeStorage.set(legacyKey, String(Math.round(chartTarget)));
  }

  emitGoalsUpdated(userId, bounded);
  return bounded;
}

export function deleteExerciseGoal(
  exerciseName: string,
  userId?: string | null
): Record<string, ExerciseGoal> {
  const key = getExerciseGoalsStorageKey(userId);
  const normKey = normalizeExerciseGoalKey(exerciseName);
  const existing = getStoredExerciseGoals(userId);
  if (!normKey) return existing;

  const uid = userId || safeStorage.get<string | null>(ACTIVE_USER_STORAGE_KEY, null) || 'guest';
  const trimmedName = exerciseName.trim();
  const legacyKey = `meutreino_1rm_goal_${uid}_${trimmedName}`;
  const hadLegacy = safeStorage.get<string | null>(legacyKey, null) !== null;
  if (hadLegacy) {
    safeStorage.remove(legacyKey);
  }

  const existedInMap = normKey in existing;
  if (!existedInMap) {
    if (hadLegacy) {
      emitGoalsUpdated(userId, existing);
    }
    return existing;
  }

  const updated = { ...existing };
  delete updated[normKey];
  safeStorage.set(key, updated);
  emitGoalsUpdated(userId, updated);
  return updated;
}

export function mergeExerciseGoals(
  primary: Record<string, ExerciseGoal> = {},
  secondary: Record<string, ExerciseGoal> = {}
): Record<string, ExerciseGoal> {
  const merged: Record<string, ExerciseGoal> = { ...secondary };
  for (const [k, v] of Object.entries(primary)) {
    if (!v || !v.exerciseName) continue;
    const existing = merged[k];
    if (!existing) {
      merged[k] = v;
      continue;
    }
    const vTs = safeTimestamp(v.updatedAt);
    const eTs = safeTimestamp(existing.updatedAt);
    merged[k] = vTs >= eTs ? v : existing;
  }
  const entries = Object.entries(merged);
  if (entries.length <= 150) return merged;
  return Object.fromEntries(
    entries
      .sort((a, b) => safeTimestamp(b[1].updatedAt) - safeTimestamp(a[1].updatedAt))
      .slice(0, 150)
  );
}

export function syncExerciseGoalsFromProfile(
  userId?: string | null,
  profileGoals?: Record<string, ExerciseGoal>
): Record<string, ExerciseGoal> {
  const key = getExerciseGoalsStorageKey(userId);
  const local = getStoredExerciseGoals(userId);
  const remote = profileGoals && typeof profileGoals === 'object' ? profileGoals : {};
  const merged = mergeExerciseGoals(remote, local);
  if (Object.keys(merged).length > 0 || Object.keys(remote).length > 0) {
    safeStorage.set(key, merged);
    emitGoalsUpdated(userId, merged);
  }
  return merged;
}

export interface GoalEvaluationResult {
  achieved: boolean;
  reason: 'weight_and_reps' | 'weight' | 'reps' | '1rm';
  detailLabel: string;
}

/**
 * Avalia se uma série válida (não-aquecimento) atingiu ou superou a meta configurada para o exercício.
 */
export function evaluateSetAgainstGoal(
  goal: ExerciseGoal | null | undefined,
  weightKg: number,
  reps: number,
  options?: { isWarmup?: boolean; isBodyweight?: boolean; unit?: WeightUnit }
): GoalEvaluationResult | null {
  if (!goal || options?.isWarmup) return null;
  const safeWeight = Number.isFinite(weightKg) ? Math.max(0, weightKg) : 0;
  const safeReps = Number.isFinite(reps) ? Math.max(0, Math.floor(reps)) : 0;
  if (safeReps <= 0) return null;
  const activeUnit: WeightUnit = options?.unit || getWeightUnit();

  const hasTargetWeight = typeof goal.targetWeightKg === 'number' && goal.targetWeightKg > 0;
  const hasTargetReps = typeof goal.targetReps === 'number' && goal.targetReps > 0;
  const hasTarget1RM = typeof goal.target1RMKg === 'number' && goal.target1RMKg > 0;

  if (hasTargetWeight && hasTargetReps) {
    if (safeWeight >= goal.targetWeightKg! && safeReps >= goal.targetReps!) {
      return {
        achieved: true,
        reason: 'weight_and_reps',
        detailLabel: `${formatWeight(safeWeight, activeUnit)} × ${safeReps}`,
      };
    }
    return null;
  }

  if (hasTargetWeight) {
    if (safeWeight >= goal.targetWeightKg!) {
      return {
        achieved: true,
        reason: 'weight',
        detailLabel: `${formatWeight(safeWeight, activeUnit)} × ${safeReps}`,
      };
    }
    return null;
  }

  if (hasTargetReps) {
    if (safeReps >= goal.targetReps!) {
      return {
        achieved: true,
        reason: 'reps',
        detailLabel:
          options?.isBodyweight || safeWeight === 0
            ? `${safeReps} reps`
            : `${formatWeight(safeWeight, activeUnit)} × ${safeReps}`,
      };
    }
    return null;
  }

  if (hasTarget1RM && safeWeight > 0) {
    const est1RM = estimate1RM(safeWeight, safeReps);
    if (est1RM >= goal.target1RMKg!) {
      return {
        achieved: true,
        reason: '1rm',
        detailLabel: `1RM ${formatWeight(est1RM, activeUnit)}`,
      };
    }
  }

  return null;
}

export function formatExerciseGoalLabel(
  goal: ExerciseGoal | null | undefined,
  unit: WeightUnit = getWeightUnit()
): string {
  if (!goal) return '';
  if (goal.targetWeightKg && goal.targetReps) {
    return `${formatWeight(goal.targetWeightKg, unit)} × ${goal.targetReps}`;
  }
  if (goal.targetWeightKg) {
    return formatWeight(goal.targetWeightKg, unit);
  }
  if (goal.targetReps) {
    return `${goal.targetReps} reps`;
  }
  if (goal.target1RMKg) {
    return `1RM ${formatWeight(goal.target1RMKg, unit)}`;
  }
  return '';
}

// ========================================================
// SALA DE MARCOS: HISTÓRICO DE METAS CONCLUÍDAS
// ========================================================

export function getAchievedGoalsStorageKey(userId?: string | null): string {
  const uid = userId || safeStorage.get<string | null>(ACTIVE_USER_STORAGE_KEY, null);
  return uid ? `alex_u_${uid}_achieved_goals` : 'alex_guest_achieved_goals';
}

function emitAchievedGoalsUpdated(userId?: string | null, milestones?: AchievedGoalMilestone[]) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(ACHIEVED_GOALS_UPDATED_EVENT, {
        detail: { userId: userId || null, milestones: milestones || [] },
      })
    );
  }
}

export function getStoredAchievedGoals(userId?: string | null): AchievedGoalMilestone[] {
  const key = getAchievedGoalsStorageKey(userId);
  const raw = safeStorage.get<AchievedGoalMilestone[]>(key, []);
  return Array.isArray(raw) ? raw : [];
}

function milestoneDayKey(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate.slice(0, 10);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatMilestoneTargetLabel(
  milestone: Pick<AchievedGoalMilestone, 'targetWeightKg' | 'targetReps' | 'target1RMKg' | 'goalLabel'>,
  unit: WeightUnit = getWeightUnit()
): string {
  if (milestone.targetWeightKg && milestone.targetReps) {
    return `${formatWeight(milestone.targetWeightKg, unit)} × ${milestone.targetReps}`;
  }
  if (milestone.targetWeightKg) {
    return formatWeight(milestone.targetWeightKg, unit);
  }
  if (milestone.targetReps) {
    return `${milestone.targetReps} reps`;
  }
  if (milestone.target1RMKg) {
    return `1RM ${formatWeight(milestone.target1RMKg, unit)}`;
  }
  return milestone.goalLabel;
}

export function recordAchievedGoalMilestone(
  input: {
    exerciseName: string;
    goal: ExerciseGoal;
    achievedWeightKg?: number;
    achievedReps?: number;
    achievedAt?: string;
  },
  userId?: string | null
): { list: AchievedGoalMilestone[]; added: boolean } {
  const key = getAchievedGoalsStorageKey(userId);
  const existing = getStoredAchievedGoals(userId);
  const cleanName = input.exerciseName.trim().slice(0, 120);
  const normName = normalizeExerciseGoalKey(cleanName);
  if (!normName) return { list: existing, added: false };

  const achievedAt = input.achievedAt || new Date().toISOString();
  const dayKey = milestoneDayKey(achievedAt);
  const goalLabelKg = formatExerciseGoalLabel(input.goal, 'kg');

  // Deduplica mesma conquista no mesmo exercício e mesmo dia
  const alreadyRecorded = existing.some((m) => {
    return (
      normalizeExerciseGoalKey(m.exerciseName) === normName &&
      milestoneDayKey(m.achievedAt) === dayKey &&
      m.targetWeightKg === input.goal.targetWeightKg &&
      m.targetReps === input.goal.targetReps &&
      m.target1RMKg === input.goal.target1RMKg
    );
  });

  if (alreadyRecorded) {
    return { list: existing, added: false };
  }

  const next: AchievedGoalMilestone = {
    id: `milestone_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    exerciseName: cleanName,
    goalLabel: goalLabelKg || cleanName,
    ...(input.goal.targetWeightKg !== undefined ? { targetWeightKg: input.goal.targetWeightKg } : {}),
    ...(input.goal.targetReps !== undefined ? { targetReps: input.goal.targetReps } : {}),
    ...(input.goal.target1RMKg !== undefined ? { target1RMKg: input.goal.target1RMKg } : {}),
    ...(typeof input.achievedWeightKg === 'number' && Number.isFinite(input.achievedWeightKg)
      ? { achievedWeightKg: Math.round(input.achievedWeightKg * 100) / 100 }
      : {}),
    ...(typeof input.achievedReps === 'number' && Number.isFinite(input.achievedReps)
      ? { achievedReps: Math.round(input.achievedReps) }
      : {}),
    achievedAt,
  };

  const updated = [next, ...existing]
    .sort((a, b) => safeTimestamp(b.achievedAt) - safeTimestamp(a.achievedAt))
    .slice(0, 200);

  safeStorage.set(key, updated);
  emitAchievedGoalsUpdated(userId, updated);
  return { list: updated, added: true };
}

export function deleteAchievedGoalMilestone(
  milestoneId: string,
  userId?: string | null
): AchievedGoalMilestone[] {
  const key = getAchievedGoalsStorageKey(userId);
  const existing = getStoredAchievedGoals(userId);
  const updated = existing.filter((m) => m.id !== milestoneId);
  safeStorage.set(key, updated);
  emitAchievedGoalsUpdated(userId, updated);
  return updated;
}

export function mergeAchievedGoals(
  primary: AchievedGoalMilestone[] = [],
  secondary: AchievedGoalMilestone[] = []
): AchievedGoalMilestone[] {
  const byId = new Map<string, AchievedGoalMilestone>();
  const bySignature = new Set<string>();

  const pushUnique = (item: AchievedGoalMilestone) => {
    if (!item || !item.id || !item.exerciseName || !item.achievedAt) return;
    if (byId.has(item.id)) return;
    const sig = `${normalizeExerciseGoalKey(item.exerciseName)}|${milestoneDayKey(item.achievedAt)}|${item.targetWeightKg ?? ''}|${item.targetReps ?? ''}|${item.target1RMKg ?? ''}`;
    if (bySignature.has(sig)) return;
    byId.set(item.id, item);
    bySignature.add(sig);
  };

  for (const m of primary) pushUnique(m);
  for (const m of secondary) pushUnique(m);

  return Array.from(byId.values())
    .sort((a, b) => safeTimestamp(b.achievedAt) - safeTimestamp(a.achievedAt))
    .slice(0, 200);
}

export function syncAchievedGoalsFromProfile(
  userId?: string | null,
  profileMilestones?: AchievedGoalMilestone[]
): AchievedGoalMilestone[] {
  const key = getAchievedGoalsStorageKey(userId);
  const local = getStoredAchievedGoals(userId);
  const remote = Array.isArray(profileMilestones) ? profileMilestones : [];
  const merged = mergeAchievedGoals(remote, local);
  if (merged.length > 0 || remote.length > 0) {
    safeStorage.set(key, merged);
    emitAchievedGoalsUpdated(userId, merged);
  }
  return merged;
}
