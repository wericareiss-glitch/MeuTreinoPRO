/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Exercise,
  GeneratedWorkoutRoutine,
  MuscleGroup,
  PeriodizationStrategy,
  SplitOption,
  WorkoutItem,
} from '../types/workout';
import { EXERCISE_DATABASE } from '../data/exerciseDatabase';
import { MUSCLE_NAMES } from '../data/muscleNames';
import { safeJsonParse } from './storage';

export const SHARED_ROUTINE_QUERY_PARAM = 'importRoutine';

const VALID_MUSCLES: readonly MuscleGroup[] = [
  'quadriceps',
  'hamstrings',
  'glutes',
  'calves',
  'chest',
  'back',
  'shoulders',
  'rear_delts',
  'triceps',
  'biceps',
  'abs',
];

const VALID_SPLITS: readonly SplitOption[] = [
  'fullbody',
  'upper_lower',
  'ppl',
  'abcde',
  'upper',
  'lower',
  'push',
  'pull',
  'legs',
];

const VALID_PERIODIZATIONS: readonly PeriodizationStrategy[] = [
  'hypertrophy',
  'strength',
  'metabolic',
];

type CompactItemTuple = [
  exerciseId: string,
  name: string,
  muscleKey: MuscleGroup,
  sets: number,
  reps: string,
  rest: number,
  supersetGroup?: string
];

interface CompactRoutinePayloadV1 {
  v: 1;
  l: string;
  n: string;
  s?: string;
  sp?: SplitOption;
  p?: PeriodizationStrategy;
  i: CompactItemTuple[];
}

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(token: string): string {
  const normalized = token.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(val));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function isMuscleGroup(val: unknown): val is MuscleGroup {
  return typeof val === 'string' && (VALID_MUSCLES as readonly string[]).includes(val);
}

function isSplitOption(val: unknown): val is SplitOption {
  return typeof val === 'string' && (VALID_SPLITS as readonly string[]).includes(val);
}

function isPeriodization(val: unknown): val is PeriodizationStrategy {
  return typeof val === 'string' && (VALID_PERIODIZATIONS as readonly string[]).includes(val);
}

function buildExerciseByIdMap(): Map<string, Exercise> {
  const map = new Map<string, Exercise>();
  for (const list of Object.values(EXERCISE_DATABASE)) {
    for (const ex of list) {
      map.set(ex.id, ex);
    }
  }
  return map;
}

let cachedExerciseById: Map<string, Exercise> | null = null;
function getExerciseById(id: string): Exercise | undefined {
  if (!cachedExerciseById) {
    cachedExerciseById = buildExerciseByIdMap();
  }
  return cachedExerciseById.get(id);
}

/**
 * Codifica uma ficha de treino em um token compacto URL-safe (Base64URL).
 * Exercícios do catálogo padrão armazenam apenas o ID para manter links e QR Codes curtos.
 */
export function encodeRoutineShareToken(routine: GeneratedWorkoutRoutine): string {
  const items: CompactItemTuple[] = (routine.items || [])
    .filter((item) => Boolean(item && item.exercise))
    .slice(0, 25)
    .map((item) => {
      const rawId = typeof item.exercise.id === 'string' ? item.exercise.id : '';
      const rawName = typeof item.exercise.name === 'string' ? item.exercise.name : '';
      const known = rawId ? getExerciseById(rawId) : undefined;
      const superset = typeof item.supersetGroup === 'string' ? item.supersetGroup.trim().slice(0, 16) : '';
      const tuple: CompactItemTuple = [
        rawId.slice(0, 48),
        known ? '' : rawName.trim().slice(0, 80),
        item.muscleKey,
        clampInt(item.sets, 1, 20, 3),
        String(item.reps || '8-12').trim().slice(0, 16),
        clampInt(item.rest, 15, 600, 90),
      ];
      if (superset) tuple.push(superset);
      return tuple;
    });

  const payload: CompactRoutinePayloadV1 = {
    v: 1,
    l: (routine.letter || 'A').trim().slice(0, 4) || 'A',
    n: (routine.name || 'Treino Compartilhado').trim().slice(0, 70),
    ...(routine.subtitle ? { s: routine.subtitle.trim().slice(0, 90) } : {}),
    ...(isSplitOption(routine.split) ? { sp: routine.split } : {}),
    ...(routine.periodizationStrategy && isPeriodization(routine.periodizationStrategy)
      ? { p: routine.periodizationStrategy }
      : {}),
    i: items,
  };

  return toBase64Url(JSON.stringify(payload));
}

/**
 * Decodifica e valida rigorosamente um token ou URL de ficha compartilhada.
 * Retorna `null` se o formato for inválido, corrompido ou vazio.
 */
export function decodeRoutineShareToken(rawInput: string): GeneratedWorkoutRoutine | null {
  if (typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const token = extractSharedRoutineToken(trimmed) || trimmed;
  if (token.length > 12000) return null;

  try {
    const json = fromBase64Url(token);
    const parsed: unknown = safeJsonParse<unknown>(json);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

    const record = parsed as Record<string, unknown>;
    if (record.v !== 1 || !Array.isArray(record.i) || record.i.length === 0) return null;

    const items: WorkoutItem[] = [];
    const seenMuscles = new Set<MuscleGroup>();
    const nowTs = Date.now();

    for (let idx = 0; idx < Math.min(25, record.i.length); idx++) {
      const tuple = record.i[idx];
      if (!Array.isArray(tuple) || tuple.length < 6) continue;

      const [rawExId, rawName, rawMuscle, rawSets, rawReps, rawRest, rawSuperset] = tuple;
      const muscleKey: MuscleGroup = isMuscleGroup(rawMuscle) ? rawMuscle : 'chest';
      const exId = typeof rawExId === 'string' && rawExId.trim() ? rawExId.trim().slice(0, 48) : `shared_ex_${idx}`;
      const catalogMatch = getExerciseById(exId);

      const fallbackName =
        typeof rawName === 'string' && rawName.trim().length > 0
          ? rawName.trim().slice(0, 80)
          : catalogMatch?.name || '';

      if (!catalogMatch && !fallbackName) continue;

      const exercise: Exercise = catalogMatch
        ? { ...catalogMatch }
        : {
            id: exId,
            name: fallbackName,
            category: MUSCLE_NAMES[muscleKey] || muscleKey,
            muscleKey,
            equip: ['full_gym'],
            profile: 'Personalizado',
            stability: 'Alta',
            target: MUSCLE_NAMES[muscleKey] || muscleKey,
            bio: 'Exercício importado de ficha compartilhada.',
            cue: 'Mantenha controle excêntrico e amplitude completa.',
          };

      const sets = clampInt(rawSets, 1, 20, 3);
      const reps =
        typeof rawReps === 'string' && rawReps.trim() ? rawReps.trim().slice(0, 16) : '8-12';
      const rest = clampInt(rawRest, 15, 600, 90);
      const supersetGroup =
        typeof rawSuperset === 'string' && rawSuperset.trim()
          ? rawSuperset.trim().slice(0, 16)
          : undefined;

      seenMuscles.add(muscleKey);
      items.push({
        id: `shared_item_${nowTs}_${idx}`,
        muscleKey,
        exercise,
        sets,
        reps,
        rest,
        ...(supersetGroup ? { supersetGroup } : {}),
      });
    }

    if (items.length === 0) return null;

    // Remove orphan superset tags if fewer than 2 items share the same group
    const groupCounts = new Map<string, number>();
    for (const it of items) {
      if (it.supersetGroup) {
        groupCounts.set(it.supersetGroup, (groupCounts.get(it.supersetGroup) || 0) + 1);
      }
    }
    for (const it of items) {
      if (it.supersetGroup && (groupCounts.get(it.supersetGroup) || 0) < 2) {
        delete it.supersetGroup;
      }
    }

    const totalSets = items.reduce((sum, it) => sum + it.sets, 0);
    const estimatedMinutes = Math.max(
      15,
      Math.round(items.reduce((sum, it) => sum + it.sets * (0.75 + it.rest / 60), 0))
    );

    const letter =
      typeof record.l === 'string' && record.l.trim()
        ? record.l.trim().toUpperCase().slice(0, 4)
        : 'A';
    const name =
      typeof record.n === 'string' && record.n.trim()
        ? record.n.trim().slice(0, 70)
        : `Treino ${letter}`;
    const subtitle =
      typeof record.s === 'string' && record.s.trim()
        ? record.s.trim().slice(0, 90)
        : Array.from(seenMuscles)
            .slice(0, 3)
            .map((m) => MUSCLE_NAMES[m] || m)
            .join(' · ');

    return {
      id: `imported_routine_${nowTs}`,
      letter,
      name,
      subtitle,
      split: isSplitOption(record.sp) ? record.sp : 'upper_lower',
      muscleGroups: Array.from(seenMuscles),
      items,
      totalSets,
      estimatedMinutes,
      isCustom: true,
      ...(isPeriodization(record.p) ? { periodizationStrategy: record.p } : {}),
      version: 1,
      createdAt: new Date(nowTs).toISOString(),
    };
  } catch {
    return null;
  }
}

/**
 * Extrai o token de compartilhamento caso o texto seja uma URL completa ou query/hash.
 */
export function extractSharedRoutineToken(urlOrText: string): string | null {
  const trimmed = urlOrText.trim();
  if (!trimmed) return null;

  try {
    const parsedUrl = new URL(trimmed);
    const fromQuery = parsedUrl.searchParams.get(SHARED_ROUTINE_QUERY_PARAM);
    if (fromQuery) return fromQuery.trim();
    if (parsedUrl.hash.includes(`${SHARED_ROUTINE_QUERY_PARAM}=`)) {
      const rawHash = parsedUrl.hash.replace(/^#/, '');
      const hashQuery = rawHash.includes('?') ? rawHash.slice(rawHash.indexOf('?') + 1) : rawHash;
      const hashParams = new URLSearchParams(hashQuery);
      const fromHash = hashParams.get(SHARED_ROUTINE_QUERY_PARAM);
      if (fromHash) return fromHash.trim();
    }
  } catch {
    const match = trimmed.match(new RegExp(`[?&#]${SHARED_ROUTINE_QUERY_PARAM}=([A-Za-z0-9_-]+)`));
    if (match?.[1]) return match[1];
  }

  return null;
}

/**
 * Constrói o link compartilhável completo apontando para a origem atual do app.
 */
export function buildShareRoutineUrl(
  routine: GeneratedWorkoutRoutine,
  baseOrigin?: string
): { url: string; token: string } {
  const token = encodeRoutineShareToken(routine);
  const origin =
    baseOrigin ||
    (typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : 'https://meutreino.app/');
  let urlObj: URL;
  try {
    urlObj = new URL(origin);
  } catch {
    urlObj = new URL('https://meutreino.app/');
  }
  urlObj.searchParams.set(SHARED_ROUTINE_QUERY_PARAM, token);
  return { url: urlObj.toString(), token };
}
