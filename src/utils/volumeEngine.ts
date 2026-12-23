/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  MuscleGroup,
  LevelOption,
  Exercise,
  GeneratedWorkoutRoutine,
  WorkoutItem,
  WorkoutLogs,
  WorkoutSessionSummary,
} from '../types/workout';
import { getCurrentLanguage, Language, pickLang } from './i18n';
import { getExerciseAnatomy } from './exerciseAnatomy';
import { getStartOfCurrentWeekMs } from './storage';
import { resolveExerciseMuscleKey } from './sessionEditor';
import { isConditioningExercise } from './conditioningFilter';
import { getWorkoutSetLog } from './workoutLogKeys';

export interface VolumeLandmarks {
  mv: number;     // Volume de Manutenção (séries/semana)
  mev: number;    // Volume Mínimo Efetivo (séries/semana)
  mavMin: number; // Início do Volume Adaptativo Máximo (Faixa Ótima)
  mavMax: number; // Teto do Volume Adaptativo Máximo
  mrv: number;    // Volume Máximo Recuperável (Teto de Overtraining)
}

export interface VolumeZoneResult {
  zone: 'sub_mev' | 'mev_mav' | 'mav_mrv' | 'over_mrv';
  label: string;
  badge: string;
  color: string;
  bgColor: string;
  borderColor: string;
  percentOfMrv: number;
  recommendation: string;
}

/**
 * Tabela fisiológica de marcos volumétricos (Israetel, Schoenfeld) por grupamento muscular e nível do atleta.
 * Músculos menores ou com menor dano excêntrico (ex: deltoide lateral, panturrilhas, costas) toleram e exigem mais volume.
 * Músculos com maior dano estrutural excêntrico e estresse articular (ex: isquiotibiais, peito) possuem MRVs menores.
 */
export const MUSCLE_VOLUME_LANDMARKS: Record<MuscleGroup, Record<LevelOption, VolumeLandmarks>> = {
  quadriceps: {
    beginner:     { mv: 6,  mev: 8,  mavMin: 10, mavMax: 14, mrv: 18 },
    intermediate: { mv: 8,  mev: 10, mavMin: 12, mavMax: 18, mrv: 22 },
    advanced:     { mv: 10, mev: 12, mavMin: 16, mavMax: 22, mrv: 26 },
  },
  hamstrings: {
    beginner:     { mv: 4,  mev: 6,  mavMin: 8,  mavMax: 12, mrv: 16 },
    intermediate: { mv: 6,  mev: 8,  mavMin: 10, mavMax: 16, mrv: 20 },
    advanced:     { mv: 8,  mev: 10, mavMin: 14, mavMax: 18, mrv: 22 },
  },
  glutes: {
    beginner:     { mv: 4,  mev: 6,  mavMin: 8,  mavMax: 14, mrv: 18 },
    intermediate: { mv: 6,  mev: 8,  mavMin: 12, mavMax: 18, mrv: 22 },
    advanced:     { mv: 8,  mev: 10, mavMin: 14, mavMax: 22, mrv: 26 },
  },
  chest: {
    beginner:     { mv: 6,  mev: 8,  mavMin: 10, mavMax: 14, mrv: 18 },
    intermediate: { mv: 8,  mev: 10, mavMin: 12, mavMax: 16, mrv: 20 },
    advanced:     { mv: 10, mev: 12, mavMin: 14, mavMax: 20, mrv: 24 },
  },
  back: {
    beginner:     { mv: 8,  mev: 10, mavMin: 12, mavMax: 16, mrv: 22 },
    intermediate: { mv: 10, mev: 12, mavMin: 14, mavMax: 20, mrv: 26 },
    advanced:     { mv: 12, mev: 14, mavMin: 18, mavMax: 24, mrv: 30 },
  },
  shoulders: {
    beginner:     { mv: 6,  mev: 8,  mavMin: 12, mavMax: 16, mrv: 22 },
    intermediate: { mv: 8,  mev: 12, mavMin: 16, mavMax: 22, mrv: 28 },
    advanced:     { mv: 10, mev: 14, mavMin: 18, mavMax: 26, mrv: 32 },
  },
  rear_delts: {
    beginner:     { mv: 4,  mev: 6,  mavMin: 8,  mavMax: 14, mrv: 18 },
    intermediate: { mv: 6,  mev: 8,  mavMin: 12, mavMax: 18, mrv: 24 },
    advanced:     { mv: 8,  mev: 10, mavMin: 14, mavMax: 22, mrv: 28 },
  },
  triceps: {
    beginner:     { mv: 4,  mev: 6,  mavMin: 8,  mavMax: 12, mrv: 16 },
    intermediate: { mv: 6,  mev: 8,  mavMin: 10, mavMax: 16, mrv: 20 },
    advanced:     { mv: 8,  mev: 10, mavMin: 12, mavMax: 18, mrv: 24 },
  },
  biceps: {
    beginner:     { mv: 4,  mev: 6,  mavMin: 8,  mavMax: 12, mrv: 16 },
    intermediate: { mv: 6,  mev: 8,  mavMin: 10, mavMax: 16, mrv: 20 },
    advanced:     { mv: 8,  mev: 10, mavMin: 12, mavMax: 18, mrv: 24 },
  },
  calves: {
    beginner:     { mv: 6,  mev: 8,  mavMin: 10, mavMax: 14, mrv: 18 },
    intermediate: { mv: 8,  mev: 10, mavMin: 12, mavMax: 18, mrv: 24 },
    advanced:     { mv: 10, mev: 12, mavMin: 16, mavMax: 22, mrv: 28 },
  },
  abs: {
    beginner:     { mv: 0,  mev: 4,  mavMin: 6,  mavMax: 10, mrv: 16 },
    intermediate: { mv: 4,  mev: 6,  mavMin: 8,  mavMax: 14, mrv: 20 },
    advanced:     { mv: 6,  mev: 8,  mavMin: 10, mavMax: 16, mrv: 24 },
  },
};

export function getVolumeLandmarks(muscle: MuscleGroup, level: LevelOption = 'intermediate'): VolumeLandmarks {
  const muscleTable = MUSCLE_VOLUME_LANDMARKS[muscle];
  if (!muscleTable) {
    return { mv: 6, mev: 8, mavMin: 12, mavMax: 18, mrv: 22 };
  }
  return muscleTable[level] || muscleTable.intermediate;
}

export function evaluateVolumeZone(
  currentSets: number,
  landmarks: VolumeLandmarks,
  lang: Language = getCurrentLanguage()
): VolumeZoneResult {
  const L = (pt: string, en: string, es: string) => pickLang(lang, pt, en, es);
  const percentOfMrv = Math.round((currentSets / Math.max(1, landmarks.mrv)) * 100);

  if (currentSets < landmarks.mev) {
    const missing = Math.round((landmarks.mev - currentSets) * 10) / 10;
    return {
      zone: 'sub_mev',
      label: L('Sub-Estímulo (< MEV)', 'Under-Stimulated (< MEV)', 'Sub-Estímulo (< MEV)'),
      badge: L('Manutenção / Abaixo do MEV', 'Maintenance / Below MEV', 'Mantenimiento / Bajo MEV'),
      color: 'text-sky-400',
      bgColor: 'bg-sky-500/15',
      borderColor: 'border-sky-500/30',
      percentOfMrv,
      recommendation: L(
        `Faltam ${missing} séries para atingir o Volume Mínimo Efetivo (${landmarks.mev}s). Adicione séries para sinalizar hipertrofia.`,
        `${missing} more sets needed to reach Minimum Effective Volume (${landmarks.mev}s). Add sets to trigger hypertrophy.`,
        `Faltan ${missing} series para alcanzar el Volumen Mínimo Efectivo (${landmarks.mev}s). Añade series para estimular hipertrofia.`
      ),
    };
  }

  if (currentSets <= landmarks.mavMax) {
    return {
      zone: 'mev_mav',
      label: L('Faixa Ótima (MEV - MAV)', 'Optimal Range (MEV - MAV)', 'Rango Óptimo (MEV - MAV)'),
      badge: L('Volume Adaptativo Ótimo', 'Optimal Adaptive Volume', 'Volumen Adaptativo Óptimo'),
      color: 'text-emerald-400',
      bgColor: 'bg-emerald-500/15',
      borderColor: 'border-emerald-500/30',
      percentOfMrv,
      recommendation: L(
        `Volume ideal (${currentSets}s). Excelente equilíbrio entre síntese proteica e capacidade recuperativa.`,
        `Ideal volume (${currentSets}s). Great balance between muscle growth stimulus and recovery.`,
        `Volumen ideal (${currentSets}s). Excelente equilibrio entre síntesis proteica y recuperación.`
      ),
    };
  }

  if (currentSets <= landmarks.mrv) {
    return {
      zone: 'mav_mrv',
      label: L('Volume Máximo (MAV - MRV)', 'High Volume (MAV - MRV)', 'Volumen Máximo (MAV - MRV)'),
      badge: L('Perto do Limite Recuperável', 'Near Recoverable Limit', 'Cerca del Límite Recuperable'),
      color: 'text-amber-400',
      bgColor: 'bg-amber-500/15',
      borderColor: 'border-amber-500/30',
      percentOfMrv,
      recommendation: L(
        `Próximo ao teto recuperável (${landmarks.mrv}s). Monitore dores articulares e percepção de fadiga.`,
        `Close to your maximum recoverable ceiling (${landmarks.mrv}s). Monitor joint comfort and fatigue.`,
        `Cerca del techo recuperable (${landmarks.mrv}s). Monitorea molestias articulares y fatiga.`
      ),
    };
  }

  const excess = Math.round((currentSets - landmarks.mrv) * 10) / 10;
  return {
    zone: 'over_mrv',
    label: L('Sobretreino (> MRV)', 'Overreaching (> MRV)', 'Sobreentrenamiento (> MRV)'),
    badge: L('Alerta de Overtraining', 'Overtraining Alert', 'Alerta de Sobreentrenamiento'),
    color: 'text-rose-400',
    bgColor: 'bg-rose-500/15',
    borderColor: 'border-rose-500/40',
    percentOfMrv,
    recommendation: L(
      `Excedeu o MRV em ${excess} séries! Risco de regressão adaptativa e fadiga central. Reduza o volume.`,
      `Exceeded MRV by ${excess} sets! Risk of fatigue and stagnation. Consider reducing volume.`,
      `¡Excedió el MRV en ${excess} series! Riesgo de regresión adaptativa y fatiga central. Reduce el volumen.`
    ),
  };
}

export const SYNERGIST_VOLUME_WEIGHT = 0.5;

const ALL_TRACKED_MUSCLES: MuscleGroup[] = [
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

export interface MuscleRoutineContributor {
  routineId: string;
  routineLetter: string;
  routineName: string;
  itemId: string;
  exerciseName: string;
  sets: number;
  role: 'primary' | 'synergist';
  contribution: number;
}

export interface MuscleFractionalVolume {
  plannedDirect: number;
  plannedIndirect: number;
  plannedEffective: number;
  realizedDirect: number;
  realizedIndirect: number;
  realizedEffective: number;
  contributors: MuscleRoutineContributor[];
}

function roundHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

export function formatFractionalSets(value: number): string {
  const rounded = roundHalf(Math.max(0, value));
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/**
 * Retorna os músculos sinergistas de um exercício reaproveitando a tabela
 * biomecânica curada + heurística de exerciseAnatomy.ts.
 */
export function getSynergistMusclesForExercise(input: {
  id?: string;
  name?: string;
  muscleKey: MuscleGroup;
  category?: string;
  target?: string;
  bio?: string;
}): MuscleGroup[] {
  const adapter: Exercise = {
    id: input.id || '',
    name: input.name || '',
    category: input.category || '',
    muscleKey: input.muscleKey,
    equip: [],
    profile: '',
    stability: 'Alta',
    target: input.target || '',
    bio: input.bio || '',
    cue: '',
  };
  return getExerciseAnatomy(adapter).secondary.filter((m) => m !== input.muscleKey);
}

/**
 * Calcula volume semanal planejado (rotinas ativas) e realizado (sessões da semana + treino ativo),
 * separando séries diretas (1x) e sinergistas (0,5x) e listando os exercícios contribuintes
 * para permitir ajuste guiado (-1/+1 série) direto do painel.
 */
export function computeWeeklyFractionalVolume(
  routines: GeneratedWorkoutRoutine[],
  sessions: WorkoutSessionSummary[],
  options?: {
    activeItems?: WorkoutItem[];
    activeLogs?: WorkoutLogs;
    startOfWeekMs?: number;
  }
): Record<MuscleGroup, MuscleFractionalVolume> {
  const result = {} as Record<MuscleGroup, MuscleFractionalVolume>;
  for (const m of ALL_TRACKED_MUSCLES) {
    result[m] = {
      plannedDirect: 0,
      plannedIndirect: 0,
      plannedEffective: 0,
      realizedDirect: 0,
      realizedIndirect: 0,
      realizedEffective: 0,
      contributors: [],
    };
  }

  // 1. Volume planejado nas rotinas cadastradas
  for (const routine of routines || []) {
    for (const item of routine.items || []) {
      const sets = Math.max(0, Number(item.sets) || 0);
      if (sets <= 0) continue;
      const primary = item.muscleKey;
      if (!result[primary]) continue;

      result[primary].plannedDirect += sets;
      result[primary].contributors.push({
        routineId: routine.id,
        routineLetter: routine.letter,
        routineName: routine.name,
        itemId: item.id,
        exerciseName: item.exercise.name,
        sets,
        role: 'primary',
        contribution: sets,
      });

      const synergists = getSynergistMusclesForExercise({
        id: item.exercise.id,
        name: item.exercise.name,
        muscleKey: primary,
        category: item.exercise.category,
        target: item.exercise.target,
        bio: item.exercise.bio,
      });

      for (const syn of synergists) {
        if (!result[syn]) continue;
        const frac = sets * SYNERGIST_VOLUME_WEIGHT;
        result[syn].plannedIndirect += frac;
        result[syn].contributors.push({
          routineId: routine.id,
          routineLetter: routine.letter,
          routineName: routine.name,
          itemId: item.id,
          exerciseName: item.exercise.name,
          sets,
          role: 'synergist',
          contribution: roundHalf(frac),
        });
      }
    }
  }

  // 2. Volume realizado nas sessões concluídas da semana atual (Segunda–Domingo)
  const weekStartMs = options?.startOfWeekMs ?? getStartOfCurrentWeekMs();
  for (const sess of sessions || []) {
    const ts = new Date(sess.date).getTime();
    if (!Number.isFinite(ts) || ts < weekStartMs) continue;

    for (const ex of sess.completedExercises || []) {
      if (isConditioningExercise(ex)) continue;
      const primary = resolveExerciseMuscleKey(ex);
      if (!primary || !result[primary]) continue;

      const workingSetsCount = (ex.sets || []).filter((st) => st.setType !== 'warmup').length;
      if (workingSetsCount <= 0) continue;

      result[primary].realizedDirect += workingSetsCount;

      const synergists = getSynergistMusclesForExercise({
        id: ex.exerciseId,
        name: ex.name,
        muscleKey: primary,
      });
      for (const syn of synergists) {
        if (!result[syn]) continue;
        result[syn].realizedIndirect += workingSetsCount * SYNERGIST_VOLUME_WEIGHT;
      }
    }
  }

  // 3. Séries efetivas já marcadas no treino ativo em andamento
  const activeItems = options?.activeItems || [];
  const activeLogs = options?.activeLogs || {};
  for (const item of activeItems) {
    let completedWorking = 0;
    for (let s = 1; s <= item.sets; s++) {
      const setLog = getWorkoutSetLog(activeLogs, item, s, activeItems);
      if (setLog?.done && setLog.setType !== 'warmup') {
        completedWorking++;
      }
    }
    if (completedWorking <= 0) continue;
    const primary = item.muscleKey;
    if (!result[primary]) continue;

    result[primary].realizedDirect += completedWorking;
    const synergists = getSynergistMusclesForExercise({
      id: item.exercise.id,
      name: item.exercise.name,
      muscleKey: primary,
      category: item.exercise.category,
      target: item.exercise.target,
      bio: item.exercise.bio,
    });
    for (const syn of synergists) {
      if (!result[syn]) continue;
      result[syn].realizedIndirect += completedWorking * SYNERGIST_VOLUME_WEIGHT;
    }
  }

  // 4. Normaliza arredondamento para 0,5 e ordena contribuintes (diretos primeiro)
  for (const m of ALL_TRACKED_MUSCLES) {
    const entry = result[m];
    entry.plannedDirect = roundHalf(entry.plannedDirect);
    entry.plannedIndirect = roundHalf(entry.plannedIndirect);
    entry.plannedEffective = roundHalf(entry.plannedDirect + entry.plannedIndirect);
    entry.realizedDirect = roundHalf(entry.realizedDirect);
    entry.realizedIndirect = roundHalf(entry.realizedIndirect);
    entry.realizedEffective = roundHalf(entry.realizedDirect + entry.realizedIndirect);
    entry.contributors.sort((a, b) => {
      if (a.role !== b.role) return a.role === 'primary' ? -1 : 1;
      return b.contribution - a.contribution;
    });
  }

  return result;
}
