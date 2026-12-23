/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Exercise,
  GeneratedWorkoutRoutine,
  MuscleGroup,
  SetType,
  WorkoutLogs,
  WorkoutSessionSummary,
} from '../types/workout';
import { resolveExerciseMuscleKey } from './sessionEditor';
import { getStartOfCurrentWeekMs, parseDecimalNumber, safeStorage } from './storage';
import { isConditioningExercise } from './conditioningFilter';
import { lookupCatalogExerciseIdByName } from './exerciseNameRegistry';

const FIRESTORE_ID_ALLOWED_RE = /^[a-zA-Z0-9_\-.:]+$/;

/**
 * Sanitizes any document ID so it always complies with firestore.rules `isValidId`
 * (`^[a-zA-Z0-9_\-.:]+$`, non-empty, <= 128 chars).
 */
export function sanitizeFirestoreDocId(
  rawId: unknown,
  fallbackPrefix: string,
  fallbackSeed?: string
): string {
  const candidate = typeof rawId === 'string' && rawId.trim() ? rawId.trim() : '';
  if (candidate && FIRESTORE_ID_ALLOWED_RE.test(candidate) && candidate.length <= 128) {
    return candidate;
  }

  const base = candidate || `${fallbackPrefix}_${fallbackSeed || Date.now()}`;
  const sanitized = base
    .replace(/[^a-zA-Z0-9_\-.:]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);

  if (sanitized && FIRESTORE_ID_ALLOWED_RE.test(sanitized)) {
    return sanitized;
  }
  return `${fallbackPrefix.replace(/[^a-zA-Z0-9_\-]/g, '_') || 'doc'}_${Date.now()}`;
}

export function extractEventDateTimestamp(item: {
  date?: string;
  createdAt?: string;
  updatedAt?: string;
}): number {
  if (!item) return 0;
  const raw = item.date || item.createdAt || item.updatedAt;
  if (!raw) return 0;
  const parsed = new Date(raw).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

function readStoredCustomExercisesLight(userId?: string | null): Exercise[] {
  const uid = userId || safeStorage.get<string | null>('alex_active_user_id', null);
  const key = uid ? `alex_u_${uid}_custom_exercises` : 'mtp_custom_exercises';
  const list = safeStorage.get<Exercise[]>(key, []);
  if (Array.isArray(list) && list.length > 0) return list;
  if (key !== 'mtp_custom_exercises') {
    const legacy = safeStorage.get<Exercise[]>('mtp_custom_exercises', []);
    if (Array.isArray(legacy) && legacy.length > 0) return legacy;
  }
  return [];
}

function buildExerciseNameToIdMap(
  routines: GeneratedWorkoutRoutine[] = [],
  userId?: string | null
): Map<string, string> {
  const map = new Map<string, string>();
  for (const routine of routines) {
    for (const item of routine.items || []) {
      const name = item?.exercise?.name?.trim().toLowerCase();
      const id = item?.exercise?.id;
      if (name && id && !map.has(name)) {
        map.set(name, id);
      }
    }
  }
  for (const customEx of readStoredCustomExercisesLight(userId)) {
    const name = customEx?.name?.trim().toLowerCase();
    if (name && customEx.id && !map.has(name)) {
      map.set(name, customEx.id);
    }
  }
  return map;
}

/**
 * Resolves the canonical exercise ID from explicit exerciseId, pre-indexed routines/custom map, or loaded catalog.
 */
function resolveExerciseIdForHistory(
  ex: { exerciseId?: string; name?: string },
  nameToIdMap: Map<string, string>
): string {
  if (ex.exerciseId) return ex.exerciseId;
  const rawName = (ex.name || '').trim();
  if (!rawName) return '';
  const normalizedName = rawName.toLowerCase();

  const indexed = nameToIdMap.get(normalizedName);
  if (indexed) return indexed;

  const catalogMatch = lookupCatalogExerciseIdByName(normalizedName);
  if (catalogMatch) return catalogMatch;

  return rawName;
}

/**
 * Rebuilds inter-session exercise load history logs from completed sessions,
 * sorted chronologically ascending so the latest session prevails.
 */
export function rebuildHistoryLogsFromSessions(
  sessions: WorkoutSessionSummary[],
  routines: GeneratedWorkoutRoutine[] = [],
  userId?: string | null
): WorkoutLogs {
  const history: WorkoutLogs = {};
  if (!Array.isArray(sessions) || sessions.length === 0) return history;

  const nameToIdMap = buildExerciseNameToIdMap(routines, userId);
  const activeKeysByExerciseId = new Map<string, string[]>();

  const sorted =
    sessions.length <= 1
      ? sessions
      : [...sessions].sort(
          (a, b) => extractEventDateTimestamp(a) - extractEventDateTimestamp(b)
        );

  for (const session of sorted) {
    if (!session?.completedExercises) continue;
    const sessionEventTs = extractEventDateTimestamp(session);
    for (const ex of session.completedExercises) {
      if (!ex || isConditioningExercise(ex)) continue;
      if (!ex.sets || !Array.isArray(ex.sets)) continue;
      const resolvedId = resolveExerciseIdForHistory(ex, nameToIdMap);
      if (!resolvedId) continue;

      const prevKeys = activeKeysByExerciseId.get(resolvedId);
      if (prevKeys) {
        for (const oldKey of prevKeys) {
          delete history[oldKey];
        }
      }

      const nextKeys: string[] = [];
      ex.sets.forEach((set, sIdx) => {
        const key = `${resolvedId}_${sIdx + 1}`;
        nextKeys.push(key);
        history[key] = {
          weight: set.weight?.toString() || '0',
          reps: set.reps?.toString() || '0',
          done: true,
          timestamp: sessionEventTs,
          ...(set.setType && set.setType !== 'working' ? { setType: set.setType } : {}),
        };
      });
      activeKeysByExerciseId.set(resolvedId, nextKeys);
    }
  }

  return history;
}

/**
 * Recalculates current calendar-week (Monday 00:00 local) volume from sessions.
 */
export function recalculateWeeklyVolumeFromSessions(
  sessions: WorkoutSessionSummary[]
): Record<MuscleGroup, number> {
  const weeklyVolume: Record<string, number> = {};
  const startOfWeekMs = getStartOfCurrentWeekMs();

  for (const session of sessions) {
    const sTime = extractEventDateTimestamp(session);
    if (sTime < startOfWeekMs) continue;

    if (session.completedExercises && Array.isArray(session.completedExercises)) {
      for (const ex of session.completedExercises) {
        if (isConditioningExercise(ex)) continue;
        const muscleKey = resolveExerciseMuscleKey(ex);
        if (muscleKey) {
          const workingSetsCount = (ex.sets || []).filter((st) => st.setType !== 'warmup').length;
          weeklyVolume[muscleKey] = (weeklyVolume[muscleKey] || 0) + workingSetsCount;
        }
      }
    }
  }

  return weeklyVolume as Record<MuscleGroup, number>;
}

export interface SetLogCandidate {
  weight: string;
  reps: string;
  done: boolean;
  timestamp?: number;
  setType?: SetType;
}

/**
 * Resolves whether a set log should be persisted when finishing a workout:
 * - Rejects empty 0 kg x 0 reps sets even if accidentally checked
 * - Preserves valid checked sets (including bodyweight 0 kg x N reps)
 * - Auto-completes filled sets (either weight > 0 OR bodyweight reps > 0) if user forgot to check
 */
export function resolveCompletedSetForSave(
  resolved: SetLogCandidate | undefined,
  fallbackTargetReps: string
): SetLogCandidate | null {
  if (!resolved) return null;
  const rawWeight = parseDecimalNumber(resolved.weight);
  const weightVal = Number.isFinite(rawWeight) && rawWeight > 0 ? rawWeight : 0;
  const rawReps = parseInt(resolved.reps, 10);
  const repsVal = Number.isFinite(rawReps) && rawReps > 0 ? rawReps : 0;
  const defaultReps = Math.max(1, parseInt(fallbackTargetReps, 10) || 10);

  if (resolved.done) {
    // Reject empty 0 kg x 0 reps sets accidentally checked
    if (weightVal <= 0 && repsVal <= 0) {
      return null;
    }
    const finalReps = repsVal > 0 ? repsVal : defaultReps;
    return {
      ...resolved,
      weight: weightVal > 0 ? String(weightVal) : '0',
      reps: String(finalReps),
      done: true,
    };
  }

  // Auto-complete sets where user entered weight > 0 OR bodyweight reps > 0
  if (weightVal > 0 || repsVal > 0) {
    const finalReps = repsVal > 0 ? repsVal : defaultReps;
    return {
      ...resolved,
      weight: weightVal > 0 ? String(weightVal) : '0',
      reps: String(finalReps),
      done: true,
    };
  }

  return null;
}

const EXPLICIT_BODYWEIGHT_PATTERNS = [
  /\bbarra\s+fixa\b/i,
  /\bchin[\s-]?up\b/i,
  /\bpull[\s-]?up\b/i,
  /\bmuscle[\s-]?up\b/i,
  /\bparalelas\b/i,
  /\bdips?\b/i,
  /\bflex[aã]o\s+(de\s+bra[çc]o|n[óo]rdica|no\s+solo|inclinada|declinada|diamante)\b/i,
  /\bpush[\s-]?ups?\b/i,
  /\bprancha\b/i,
  /\bplank\b/i,
  /\broda\s+abdominal\b/i,
  /\bab\s+wheel\b/i,
  /\beleva[çc][aã]o\s+de\s+pernas\b/i,
  /\bhanging\s+leg\s+raise\b/i,
  /\bsissy\s+squat\b/i,
  /\bpistol\s+squat\b/i,
  /\bburpee\b/i,
  /\bpeso\s+corporal\b/i,
  /\bbodyweight\b/i,
  /\bcalistenia\b/i,
  /\bbanco\s+romano\b/i,
];

const WEIGHTED_APPARATUS_EXCLUSIONS = [
  /\bm[áa]quina\b/i,
  /\bpolia\b/i,
  /\bcabos?\b/i,
  /\bsmith\b/i,
  /\bleg\s+press\b/i,
  /\bhack\b/i,
  /\bhalter(es)?\b/i,
  /\bbarra\s+(ol[íi]mpica|w|reta|hexagonal|t|guiada)\b/i,
];

/**
 * Identifica exercícios de peso corporal (onde a carga em kg é opcional / lastro extra).
 */
export function isBodyweightExercise(exercise?: { id?: string; name?: string } | null): boolean {
  if (!exercise) return false;
  const id = String(exercise.id || '').toLowerCase();
  if (id.startsWith('bw_') || id.includes('bodyweight')) return true;
  const name = String(exercise.name || '').trim();
  if (!name) return false;
  if (EXPLICIT_BODYWEIGHT_PATTERNS.some((re) => re.test(name))) {
    if (/\bmergulho\s+na\s+m[áa]quina\b/i.test(name)) return false;
    return true;
  }
  if (WEIGHTED_APPARATUS_EXCLUSIONS.some((re) => re.test(name))) {
    return false;
  }
  return /\babdominal\b/i.test(name) && !/\bcarga\b/i.test(name);
}
