/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  MuscleGroup,
  SplitOption,
  StrategyOption,
  LevelOption,
  EquipmentRequirement,
  GeneratedWorkoutRoutine,
  WorkoutItem,
  UserProfile,
  FocusOption,
  Exercise,
  PeriodizationStrategy,
} from '../types/workout';
import { EXERCISE_DATABASE, MUSCLE_NAMES } from '../data/exerciseDatabase';
import { calculateDefaultBudget, getPresetWeights } from './auth';

interface RoutineGeneratorParams {
  user: UserProfile;
  split?: SplitOption;
  strategy?: StrategyOption;
  periodizationStrategy?: PeriodizationStrategy;
  customMuscleBudgets?: Record<MuscleGroup, number>;
  manualWeeklySets?: number;
  level?: LevelOption;
  equip?: EquipmentRequirement;
  restSeconds?: number;
}

interface DayPlan {
  letter: string;
  name: string;
  subtitle: string;
  split: SplitOption;
  muscleGroups: MuscleGroup[];
}

export type GymZone = 'legs' | 'back' | 'chest' | 'shoulders' | 'arms' | 'core';

export const MUSCLE_TO_ZONE: Record<MuscleGroup, GymZone> = {
  glutes: 'legs',
  hamstrings: 'legs',
  quadriceps: 'legs',
  calves: 'legs',
  back: 'back',
  rear_delts: 'back',
  chest: 'chest',
  shoulders: 'shoulders',
  biceps: 'arms',
  triceps: 'arms',
  abs: 'core',
};

// Ordem das zonas físicas da academia baseada estritamente no FOCO do atleta
export const ZONE_ORDER_BY_FOCUS: Record<FocusOption, GymZone[]> = {
  // Foco em glúteos e pernas: inicia na área de pernas por inteiro
  glutes: ['legs', 'back', 'chest', 'shoulders', 'arms', 'core'],
  // Foco em V-Taper: inicia com costas e ombros, depois peito, braços e pernas
  v_taper: ['back', 'shoulders', 'chest', 'arms', 'legs', 'core'],
  // Foco em força: membros inferiores por inteiro, depois tronco e braços
  strength: ['legs', 'chest', 'back', 'shoulders', 'arms', 'core'],
  // Equilíbrio total: membros inferiores por inteiro, depois superiores
  balanced: ['legs', 'chest', 'back', 'shoulders', 'arms', 'core'],
};

export function getIntraZoneMuscleOrder(zone: GymZone, focus: FocusOption = 'balanced'): MuscleGroup[] {
  switch (zone) {
    case 'legs':
      // Se foco em glúteos, inicia com glúteos e posteriores. Caso contrário, quadríceps primeiro.
      // Em TODOS os casos, PANTURRILHA encerra o bloco de pernas para concluir toda a perna junta!
      return focus === 'glutes'
        ? ['glutes', 'hamstrings', 'quadriceps', 'calves']
        : ['quadriceps', 'hamstrings', 'glutes', 'calves'];
    case 'back':
      return ['back', 'rear_delts'];
    case 'chest':
      return ['chest'];
    case 'shoulders':
      return ['shoulders'];
    case 'arms':
      return focus === 'v_taper' ? ['biceps', 'triceps'] : ['triceps', 'biceps'];
    case 'core':
      return ['abs'];
  }
}

export function getMuscleFocusOrderRank(muscle: MuscleGroup, focus: FocusOption = 'balanced'): number {
  const zone = MUSCLE_TO_ZONE[muscle] || 'core';
  const zoneOrder = ZONE_ORDER_BY_FOCUS[focus] || ZONE_ORDER_BY_FOCUS.balanced;
  const zoneIndex = zoneOrder.indexOf(zone);
  const intraZoneList = getIntraZoneMuscleOrder(zone, focus);
  const intraIndex = intraZoneList.indexOf(muscle);

  // Cada zona ganha 100 pontos de base. Isso impede matematicamente que qualquer exercício
  // de outro setor se intercale entre exercícios da mesma zona de pernas ou tronco.
  return (zoneIndex >= 0 ? zoneIndex : 10) * 100 + (intraIndex >= 0 ? intraIndex : 50);
}

// Ordem de prioridade anatômica baseada no FOCO do atleta (com zonas contíguas)
const FOCUS_PRIORITIES: Record<FocusOption, MuscleGroup[]> = {
  glutes: [
    'glutes',
    'hamstrings',
    'quadriceps',
    'calves',
    'back',
    'rear_delts',
    'chest',
    'shoulders',
    'triceps',
    'biceps',
    'abs',
  ],
  strength: [
    'quadriceps',
    'hamstrings',
    'glutes',
    'calves',
    'chest',
    'back',
    'shoulders',
    'triceps',
    'biceps',
    'rear_delts',
    'abs',
  ],
  v_taper: [
    'back',
    'rear_delts',
    'shoulders',
    'chest',
    'biceps',
    'triceps',
    'quadriceps',
    'hamstrings',
    'glutes',
    'calves',
    'abs',
  ],
  balanced: [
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
  ],
};

export function getSplitDisplayName(split: SplitOption | string): string {
  switch (split) {
    case 'fullbody':
      return 'Fullbody';
    case 'abcde':
      return 'ABCDE';
    case 'upper_lower':
      return 'Upper/Lower';
    case 'upper':
      return 'Upper';
    case 'lower':
      return 'Lower';
    case 'ppl':
      return 'PPL';
    case 'push':
      return 'Push';
    case 'pull':
      return 'Pull';
    case 'legs':
      return 'Legs';
    default:
      return 'Fullbody';
  }
}

export function generateWeeklyRoutines(params: RoutineGeneratorParams): GeneratedWorkoutRoutine[] {
  const { user } = params;
  const frequency = user.frequency || 4;
  const focus: FocusOption = user.focus || 'balanced';
  const level = params.level || user.level || 'intermediate';
  const equip = params.equip || user.equip || 'full_gym';
  const hasExplicitRest = typeof params.restSeconds === 'number' && params.restSeconds > 0;
  const userDefaultRest = typeof user.restSeconds === 'number' && user.restSeconds > 0 ? user.restSeconds : 60;
  const restSeconds = hasExplicitRest ? params.restSeconds! : userDefaultRest;

  // 1. Determina a divisão muscular solicitada (Split)
  // Padrão biomecânico: 2x ou 4x = Upper/Lower; 3x ou 6x = PPL; 5x = ABCDE (sempre corpo inteiro equilibrado)
  const requestedSplit: SplitOption = params.split || user.preferredSplit || (
    focus === 'glutes' 
      ? 'lower' 
      : frequency === 1
      ? 'fullbody'
      : frequency === 3 || frequency === 6
      ? 'ppl' 
      : frequency === 5
      ? 'abcde'
      : 'upper_lower'
  );

  // 2. Orçamento semanal total de séries (Controle Manual prioritário ou padrão)
  const defaultWeeklyBudget = calculateDefaultBudget(level, user.gender || 'male');
  const totalWeeklyBudget = params.manualWeeklySets && params.manualWeeklySets > 0
    ? params.manualWeeklySets
    : (user.weeklyBudget && user.weeklyBudget > 0 ? user.weeklyBudget : defaultWeeklyBudget);

  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  let dayPlans: DayPlan[] = [];

  // =========================================================================
  // MONTAGEM DOS PLANOS DIÁRIOS
  // =========================================================================
  if (requestedSplit === 'fullbody') {
    const fullBodyBaseMuscles: MuscleGroup[] = [...(FOCUS_PRIORITIES[focus] || FOCUS_PRIORITIES.balanced)];
    const daysCount = Math.min(Math.max(1, frequency), 6);
    dayPlans = Array.from({ length: daysCount }).map((_, idx) => ({
      letter: letters[idx],
      name: `Treino ${letters[idx]}`,
      subtitle: 'Full Body · Corpo Inteiro',
      split: 'fullbody',
      muscleGroups: [...fullBodyBaseMuscles],
    }));
  } else if (requestedSplit === 'abcde') {
    if (frequency <= 4) {
      dayPlans = [
        { letter: 'A', name: 'Treino A', subtitle: 'Peitoral, Tríceps & Abdômen', split: 'abcde', muscleGroups: ['chest', 'triceps', 'abs'] },
        { letter: 'B', name: 'Treino B', subtitle: 'Costas, Posterior & Bíceps', split: 'abcde', muscleGroups: ['back', 'rear_delts', 'biceps'] },
        { letter: 'C', name: 'Treino C', subtitle: 'Pernas Completas & Panturrilhas', split: 'abcde', muscleGroups: ['quadriceps', 'hamstrings', 'glutes', 'calves'] },
        { letter: 'D', name: 'Treino D', subtitle: 'Ombros, Deltoides & Braços', split: 'abcde', muscleGroups: ['shoulders', 'rear_delts', 'biceps', 'triceps', 'abs'] },
      ];
    } else {
      dayPlans = [
        { letter: 'A', name: 'Treino A', subtitle: 'Peitoral & Abdômen', split: 'abcde', muscleGroups: ['chest', 'abs'] },
        { letter: 'B', name: 'Treino B', subtitle: 'Costas & Deltoide Posterior', split: 'abcde', muscleGroups: ['back', 'rear_delts'] },
        { letter: 'C', name: 'Treino C', subtitle: 'Pernas & Panturrilhas', split: 'abcde', muscleGroups: ['quadriceps', 'hamstrings', 'glutes', 'calves'] },
        { letter: 'D', name: 'Treino D', subtitle: 'Ombros & Trapézio', split: 'abcde', muscleGroups: ['shoulders', 'rear_delts', 'abs'] },
        { letter: 'E', name: 'Treino E', subtitle: 'Braços (Bíceps & Tríceps)', split: 'abcde', muscleGroups: ['biceps', 'triceps'] },
      ];
    }
  } else if (requestedSplit === 'lower') {
    const daysCount = Math.min(Math.max(2, frequency), 6);
    dayPlans = Array.from({ length: daysCount }).map((_, idx) => ({
      letter: letters[idx],
      name: `Treino ${letters[idx]}`,
      subtitle: idx % 2 === 0 ? 'Lower · Foco Quadríceps & Panturrilhas' : 'Lower · Foco Glúteos, Posterior & Core',
      split: 'lower',
      muscleGroups: idx % 2 === 0 ? ['quadriceps', 'glutes', 'calves'] : ['hamstrings', 'glutes', 'calves', 'abs'],
    }));
  } else if (requestedSplit === 'upper') {
    const daysCount = Math.min(Math.max(2, frequency), 6);
    dayPlans = Array.from({ length: daysCount }).map((_, idx) => ({
      letter: letters[idx],
      name: `Treino ${letters[idx]}`,
      subtitle: idx % 2 === 0 ? 'Upper · Peitoral, Ombros & Tríceps' : 'Upper · Costas, Posterior & Bíceps',
      split: 'upper',
      muscleGroups: idx % 2 === 0 ? ['chest', 'shoulders', 'triceps'] : ['back', 'rear_delts', 'biceps'],
    }));
  } else if (requestedSplit === 'push') {
    const daysCount = Math.min(Math.max(1, frequency), 6);
    dayPlans = Array.from({ length: daysCount }).map((_, idx) => ({
      letter: letters[idx],
      name: `Treino ${letters[idx]}`,
      subtitle: 'Push · Peitoral, Ombros & Tríceps',
      split: 'push',
      muscleGroups: ['chest', 'shoulders', 'triceps'],
    }));
  } else if (requestedSplit === 'pull') {
    const daysCount = Math.min(Math.max(1, frequency), 6);
    dayPlans = Array.from({ length: daysCount }).map((_, idx) => ({
      letter: letters[idx],
      name: `Treino ${letters[idx]}`,
      subtitle: 'Pull · Costas, Posterior & Bíceps',
      split: 'pull',
      muscleGroups: ['back', 'rear_delts', 'biceps'],
    }));
  } else if (requestedSplit === 'legs') {
    const daysCount = Math.min(Math.max(1, frequency), 6);
    dayPlans = Array.from({ length: daysCount }).map((_, idx) => ({
      letter: letters[idx],
      name: `Treino ${letters[idx]}`,
      subtitle: idx % 2 === 0 ? 'Legs · Quadríceps, Glúteos & Panturrilhas' : 'Legs · Posteriores, Glúteos, Panturrilhas & Core',
      split: 'legs',
      muscleGroups: idx % 2 === 0 ? ['quadriceps', 'glutes', 'calves'] : ['hamstrings', 'glutes', 'calves', 'abs'],
    }));
  } else if (requestedSplit === 'ppl') {
    if (frequency <= 1) {
      dayPlans = [
        { letter: 'A', name: 'Treino A', subtitle: 'Full Body · Corpo Inteiro (PPL Condensado)', split: 'fullbody', muscleGroups: ['chest', 'back', 'quadriceps', 'hamstrings', 'glutes', 'shoulders', 'biceps', 'triceps', 'calves', 'abs'] },
      ];
    } else if (frequency === 2) {
      dayPlans = [
        { letter: 'A', name: 'Treino A', subtitle: 'Push + Quadríceps · Empurrar & Pernas', split: 'ppl', muscleGroups: ['chest', 'shoulders', 'triceps', 'quadriceps', 'calves'] },
        { letter: 'B', name: 'Treino B', subtitle: 'Pull + Posterior · Puxar, Glúteos & Core', split: 'ppl', muscleGroups: ['back', 'rear_delts', 'biceps', 'hamstrings', 'glutes', 'abs'] },
      ];
    } else if (frequency === 3) {
      dayPlans = [
        { letter: 'A', name: 'Treino A', subtitle: 'Push · Peitoral, Ombros & Tríceps', split: 'push', muscleGroups: ['chest', 'shoulders', 'triceps'] },
        { letter: 'B', name: 'Treino B', subtitle: 'Pull · Costas, Posterior & Bíceps', split: 'pull', muscleGroups: ['back', 'rear_delts', 'biceps'] },
        { letter: 'C', name: 'Treino C', subtitle: 'Legs · Pernas Completas & Abdômen', split: 'legs', muscleGroups: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'abs'] },
      ];
    } else if (frequency === 4) {
      dayPlans = [
        { letter: 'A', name: 'Treino A', subtitle: 'Push · Peitoral, Ombros & Tríceps', split: 'push', muscleGroups: ['chest', 'shoulders', 'triceps'] },
        { letter: 'B', name: 'Treino B', subtitle: 'Pull · Costas, Posterior & Bíceps', split: 'pull', muscleGroups: ['back', 'rear_delts', 'biceps'] },
        { letter: 'C', name: 'Treino C', subtitle: 'Legs · Pernas Completas & Panturrilhas', split: 'legs', muscleGroups: ['quadriceps', 'hamstrings', 'glutes', 'calves'] },
        { letter: 'D', name: 'Treino D', subtitle: 'Upper · Superiores & Core', split: 'upper', muscleGroups: ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'abs'] },
      ];
    } else {
      const daysCount = Math.min(frequency, 6);
      dayPlans = Array.from({ length: daysCount }).map((_, idx) => {
        const mod = idx % 3;
        if (mod === 0) return { letter: letters[idx], name: `Treino ${letters[idx]}`, subtitle: 'Push · Empurrar', split: 'push', muscleGroups: ['chest', 'shoulders', 'triceps'] };
        if (mod === 1) return { letter: letters[idx], name: `Treino ${letters[idx]}`, subtitle: 'Pull · Puxar', split: 'pull', muscleGroups: ['back', 'rear_delts', 'biceps'] };
        return { letter: letters[idx], name: `Treino ${letters[idx]}`, subtitle: 'Legs · Pernas & Core', split: 'legs', muscleGroups: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'abs'] };
      });
    }
  } else {
    // Upper / Lower (Padrão)
    if (frequency <= 1) {
      dayPlans = [
        { letter: 'A', name: 'Treino A', subtitle: 'Full Body · Corpo Inteiro', split: 'fullbody', muscleGroups: ['chest', 'back', 'quadriceps', 'hamstrings', 'shoulders', 'biceps', 'triceps', 'abs'] },
      ];
    } else if (frequency === 2) {
      dayPlans = [
        { letter: 'A', name: 'Treino A', subtitle: 'Upper · Superiores', split: 'upper', muscleGroups: ['chest', 'back', 'shoulders', 'biceps', 'triceps'] },
        { letter: 'B', name: 'Treino B', subtitle: 'Lower · Inferiores & Core', split: 'lower', muscleGroups: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'abs'] },
      ];
    } else if (frequency === 3) {
      dayPlans = [
        { letter: 'A', name: 'Treino A', subtitle: 'Upper · Peitoral, Costas & Ombros', split: 'upper', muscleGroups: ['chest', 'back', 'shoulders', 'triceps'] },
        { letter: 'B', name: 'Treino B', subtitle: 'Lower · Pernas Completas & Abdômen', split: 'lower', muscleGroups: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'abs'] },
        { letter: 'C', name: 'Treino C', subtitle: 'Upper · Costas, Ombros, Peito & Bíceps', split: 'upper', muscleGroups: ['back', 'chest', 'shoulders', 'rear_delts', 'biceps'] },
      ];
    } else {
      const daysCount = Math.min(Math.max(4, frequency), 6);
      const templates: Omit<DayPlan, 'letter' | 'name'>[] = [
        { subtitle: 'Upper · Peitoral, Costas, Ombros & Tríceps', split: 'upper', muscleGroups: ['chest', 'back', 'shoulders', 'triceps'] },
        { subtitle: 'Lower · Quadríceps, Glúteos & Panturrilhas', split: 'lower', muscleGroups: ['quadriceps', 'glutes', 'calves', 'abs'] },
        { subtitle: 'Upper · Costas, Ombros, Bíceps & Peito', split: 'upper', muscleGroups: ['back', 'shoulders', 'rear_delts', 'biceps', 'chest'] },
        { subtitle: 'Lower · Isquiotibiais, Glúteos & Panturrilhas', split: 'lower', muscleGroups: ['hamstrings', 'glutes', 'quadriceps', 'calves'] },
        { subtitle: 'Upper · Ombros, Braços & Dorsais', split: 'upper', muscleGroups: ['shoulders', 'rear_delts', 'biceps', 'triceps', 'back'] },
        { subtitle: 'Lower · Pernas Completas & Core', split: 'lower', muscleGroups: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'abs'] },
      ];
      dayPlans = Array.from({ length: daysCount }).map((_, idx) => ({
        letter: letters[idx],
        name: `Treino ${letters[idx]}`,
        ...templates[idx],
      }));
    }
  }

  // =========================================================================
  // PERIODIZAÇÃO & REPETIÇÕES ALVO (FORÇA 3-5 | HIPERTROFIA 8-12 | METABÓLICO 15+)
  // =========================================================================
  const validPeriodizations: PeriodizationStrategy[] = ['strength', 'hypertrophy', 'metabolic'];
  const candidatePeriodization = params.periodizationStrategy || user.periodizationStrategy;
  const targetPeriodization: PeriodizationStrategy =
    candidatePeriodization && validPeriodizations.includes(candidatePeriodization)
      ? candidatePeriodization
      : 'hypertrophy';

  let repRange = '8 a 12';

  if (targetPeriodization === 'strength') {
    repRange = '3 a 5';
  } else if (targetPeriodization === 'metabolic') {
    repRange = '15 a 20';
  }

  // =========================================================================
  // GESTÃO ESTRITA DAS METAS DE SÉRIES SEMANAIS (SUPORTE A EXCLUSÃO DE MÚSCULOS)
  // Músculos com 0 séries são 100% excluídos de todas as sessões e divisões
  // =========================================================================
  const customBudgets = params.customMuscleBudgets || user.muscleBudgets;
  const hasCustomBudgets = Boolean(
    customBudgets && Object.keys(customBudgets).length > 0
  );

  // Filtra planos diários: remove qualquer músculo excluído (cota = 0)
  if (hasCustomBudgets && customBudgets) {
    dayPlans = dayPlans
      .map((plan) => ({
        ...plan,
        muscleGroups: plan.muscleGroups.filter((m) => (customBudgets[m] ?? 0) > 0),
      }))
      .filter((plan) => plan.muscleGroups.length > 0);
  }

  let usedFallbackPlan = false;
  // Previne falha caso todos os músculos do split tenham sido excluídos (cota = 0)
  if (dayPlans.length === 0) {
    usedFallbackPlan = true;
    const activeConfigured =
      hasCustomBudgets && customBudgets
        ? (Object.keys(customBudgets) as MuscleGroup[]).filter((m) => (customBudgets[m] || 0) > 0)
        : [];
    const fallbackMuscles =
      activeConfigured.length > 0
        ? activeConfigured.slice(0, 6)
        : FOCUS_PRIORITIES[focus]?.slice(0, 4) || ['chest', 'back', 'quadriceps', 'glutes'];
    dayPlans = [
      {
        letter: 'A',
        name: 'Treino A',
        subtitle:
          activeConfigured.length > 0
            ? 'Treino Adaptado aos Músculos Ativos'
            : 'Corpo Inteiro (Reative músculos nas metas)',
        split: 'fullbody',
        muscleGroups: fallbackMuscles,
      },
    ];
  }

  // Re-indexa letras e nomes: no ABCDE somente "Treino [Letra]", e nos demais "Treino [Nome do Split] [Letra]"
  dayPlans = dayPlans.map((plan, idx) => {
    const l = letters[idx] || String.fromCharCode(65 + idx);
    const currentSplit = plan.split || requestedSplit;
    const name = currentSplit === 'abcde'
      ? `Treino ${l}`
      : `Treino ${getSplitDisplayName(currentSplit)} ${l}`;
    return {
      ...plan,
      letter: l,
      name,
    };
  });

  const allTrainedMuscles = Array.from(new Set(dayPlans.flatMap((p) => p.muscleGroups)));
  const priorityList = FOCUS_PRIORITIES[focus] || FOCUS_PRIORITIES.balanced;
  // Ordena os músculos participantes de acordo com a prioridade do FOCO do usuário
  const sortedMuscles = allTrainedMuscles.sort(
    (a, b) => priorityList.indexOf(a) - priorityList.indexOf(b)
  );

  const muscleBudgets: Record<MuscleGroup, number> = {} as Record<MuscleGroup, number>;
  sortedMuscles.forEach((m) => {
    muscleBudgets[m] = 0;
  });

  if (hasCustomBudgets && customBudgets) {
    // Usa diretamente a meta de séries configurada pelo atleta para cada músculo ativo
    let allocatedTotal = 0;
    sortedMuscles.forEach((m) => {
      const val = Math.max(0, customBudgets[m] || 0);
      muscleBudgets[m] = val;
      allocatedTotal += val;
    });

    // Se entrou no fallback e todos os músculos escolhidos ainda estão zerados, garante séries mínimas
    if ((usedFallbackPlan || allocatedTotal === 0) && sortedMuscles.length > 0 && allocatedTotal === 0) {
      const perMuscleFallback = Math.max(3, Math.round(Math.min(24, totalWeeklyBudget) / sortedMuscles.length));
      sortedMuscles.forEach((m) => {
        muscleBudgets[m] = perMuscleFallback;
        allocatedTotal += perMuscleFallback;
      });
    }

    // Verifica se o split atual cobre todos os músculos ativos configurados pelo usuário.
    // Em splits parciais (ex.: apenas Upper, Lower, Push, Pull, Legs), NÃO despeja séries
    // dos músculos não pertencentes ao split sobre os poucos músculos incluídos.
    const activeConfiguredMuscles = (Object.keys(customBudgets) as MuscleGroup[]).filter(
      (m) => (customBudgets[m] || 0) > 0
    );
    const isFullCoverageSplit = activeConfiguredMuscles.every((m) => sortedMuscles.includes(m));

    const leftover = isFullCoverageSplit ? totalWeeklyBudget - allocatedTotal : 0;
    if (leftover > 0 && sortedMuscles.length > 0) {
      const baseWeights = getPresetWeights(focus);
      const sumActiveWeights = sortedMuscles.reduce((acc, m) => acc + (baseWeights[m] || 8), 0);

      let distributed = 0;
      const extras: Record<MuscleGroup, number> = {} as Record<MuscleGroup, number>;
      sortedMuscles.forEach((m) => {
        const w = baseWeights[m] || 8;
        const share = Math.floor((w / (sumActiveWeights || 1)) * leftover);
        extras[m] = share;
        distributed += share;
      });

      let residue = leftover - distributed;
      let pIdx = 0;
      while (residue > 0 && sortedMuscles.length > 0) {
        const targetM = sortedMuscles[pIdx % sortedMuscles.length];
        extras[targetM] = (extras[targetM] || 0) + 1;
        residue -= 1;
        pIdx++;
      }

      sortedMuscles.forEach((m) => {
        muscleBudgets[m] += (extras[m] || 0);
      });
    } else if (leftover < 0 && sortedMuscles.length > 0 && allocatedTotal > 0) {
      // Escala proporcionalmente para baixo preservando proporções customizadas e músculos excluídos (0)
      const activeMuscles = sortedMuscles.filter((m) => muscleBudgets[m] > 0);
      const ratio = totalWeeklyBudget / allocatedTotal;
      let scaledTotal = 0;
      activeMuscles.forEach((m) => {
        const minSets = totalWeeklyBudget >= activeMuscles.length ? 1 : 0;
        const scaled = Math.max(minSets, Math.round(muscleBudgets[m] * ratio));
        muscleBudgets[m] = scaled;
        scaledTotal += scaled;
      });

      let diff = totalWeeklyBudget - scaledTotal;
      let pIdx = 0;
      let stalledSteps = 0;
      while (diff !== 0 && activeMuscles.length > 0 && stalledSteps < activeMuscles.length * 2) {
        if (diff > 0) {
          const targetM = activeMuscles[pIdx % activeMuscles.length];
          muscleBudgets[targetM] += 1;
          diff -= 1;
          stalledSteps = 0;
        } else {
          const lowPrioM = activeMuscles[activeMuscles.length - 1 - (pIdx % activeMuscles.length)];
          const floor = totalWeeklyBudget >= activeMuscles.length ? 1 : 0;
          if (muscleBudgets[lowPrioM] > floor) {
            muscleBudgets[lowPrioM] -= 1;
            diff += 1;
            stalledSteps = 0;
          } else {
            stalledSteps += 1;
          }
        }
        pIdx++;
      }
    }
  } else if (totalWeeklyBudget <= sortedMuscles.length) {
    // Se o totalWeeklyBudget for menor que o número de músculos, distribui 1 a 1 para os de maior prioridade
    for (let i = 0; i < totalWeeklyBudget; i++) {
      const targetM = sortedMuscles[i % sortedMuscles.length];
      muscleBudgets[targetM] = (muscleBudgets[targetM] || 0) + 1;
    }
  } else {
    // Alocação proporcional com peso ponderado do foco
    const baseWeights = getPresetWeights(focus);
    const sumWeights = sortedMuscles.reduce((acc, m) => acc + (baseWeights[m] || 8), 0);

    let allocated = 0;
    sortedMuscles.forEach((m) => {
      const raw = Math.round(((baseWeights[m] || 8) / (sumWeights || 1)) * totalWeeklyBudget);
      muscleBudgets[m] = raw;
      allocated += raw;
    });

    // Ajusta resíduo exatamente pelo topo/base da prioridade do FOCO (Bug #23)
    let diff = totalWeeklyBudget - allocated;
    let pIdx = 0;
    let stalledSteps = 0;
    while (diff !== 0 && sortedMuscles.length > 0 && stalledSteps < sortedMuscles.length * 2) {
      if (diff > 0) {
        const targetM = sortedMuscles[pIdx % sortedMuscles.length];
        muscleBudgets[targetM] += 1;
        diff -= 1;
        stalledSteps = 0;
      } else {
        // Remove do final da lista de prioridade (músculos com menor foco)
        const lowPrioMuscle = sortedMuscles[sortedMuscles.length - 1 - (pIdx % sortedMuscles.length)];
        if (muscleBudgets[lowPrioMuscle] > 0) {
          muscleBudgets[lowPrioMuscle] -= 1;
          diff += 1;
          stalledSteps = 0;
        } else {
          stalledSteps += 1;
        }
      }
      pIdx++;
    }
  }

  // =========================================================================
  // MONTAGEM DOS ITENS DE EXERCÍCIO (SEMPRE 1 EXERCÍCIO POR MÚSCULO)
  // As séries de cada músculo são divididas exatamente entre as sessões
  // =========================================================================
  // Mantém controle de séries já alocadas por músculo para garantir soma exata
  const allocatedSoFar: Record<MuscleGroup, number> = {} as Record<MuscleGroup, number>;
  // Rastreia exercícios já selecionados por músculo nesta semana para garantir variedade biomecânica entre os dias
  const usedExerciseIdsByMuscle: Record<MuscleGroup, Set<string>> = {} as Record<MuscleGroup, Set<string>>;
  sortedMuscles.forEach((m) => {
    allocatedSoFar[m] = 0;
    usedExerciseIdsByMuscle[m] = new Set<string>();
  });

  const routines: GeneratedWorkoutRoutine[] = dayPlans.map((plan, planIdx) => {
    const items: WorkoutItem[] = [];

    // Ordena os músculos do plano para garantir blocos anatômicos contíguos na ordem do FOCO
    const sortedPlanMuscles = [...plan.muscleGroups].sort(
      (a, b) => getMuscleFocusOrderRank(a, focus) - getMuscleFocusOrderRank(b, focus)
    );

    sortedPlanMuscles.forEach((mKey) => {
      const totalMuscleBudget = muscleBudgets[mKey] || 0;
      if (totalMuscleBudget <= 0) return; // Músculo excluído ou sem séries

      // Calcula quantas sessões desse músculo ainda restam daqui para frente de forma correta
      const futureOccurrences = dayPlans.slice(planIdx).filter((p) => p.muscleGroups.includes(mKey)).length;
      const sessionsRemaining = Math.max(1, futureOccurrences);
      const budgetRemaining = totalMuscleBudget - (allocatedSoFar[mKey] || 0);

      if (budgetRemaining <= 0) return;

      const dailyMuscleSets = Math.max(1, Math.round(budgetRemaining / sessionsRemaining));
      const actualSets = Math.min(budgetRemaining, dailyMuscleSets);

      if (actualSets <= 0) return;

      allocatedSoFar[mKey] = (allocatedSoFar[mKey] || 0) + actualSets;

      const muscleList = EXERCISE_DATABASE[mKey] || [];
      let pool = muscleList.filter((e) => {
        if (equip === 'full_gym') return true;
        if (equip === 'cables_free') return e.equip.includes('cables_free') || e.equip.includes('dumbbells_only');
        return e.equip.includes('dumbbells_only');
      });
      if (pool.length === 0) pool = muscleList;
      if (pool.length === 0) return;

      // Seleção Inteligente com Variedade Biomecânica:
      // 1. Prioriza exercícios que ainda não foram feitos nesta semana para esse músculo
      const usedIds = usedExerciseIdsByMuscle[mKey] || new Set<string>();
      const unusedPool = pool.filter((e) => !usedIds.has(e.id));
      const candidatePool = unusedPool.length > 0 ? unusedPool : pool;

      // 2. Alterna a curva de resistência:
      // Dias pares da rotina priorizam Alongamento (estiramento sob carga)
      // Dias ímpares priorizam Encurtamento / Tensão Contínua
      const prefersLengthened = planIdx % 2 === 0;
      let chosen: Exercise | null = null;
      if (prefersLengthened) {
        chosen = candidatePool.find((e) => e.profile.toLowerCase().includes('alongamento')) || null;
      } else {
        chosen = candidatePool.find((e) => 
          e.profile.toLowerCase().includes('encurtamento') || 
          e.profile.toLowerCase().includes('contínua')
        ) || null;
      }
      if (!chosen) {
        chosen = candidatePool[0] || pool[0];
      }

      if (chosen) {
        usedIds.add(chosen.id);
        usedExerciseIdsByMuscle[mKey] = usedIds;
      }

      // Descanso inteligente por categoria: no modo padrão (60s ou não informado), compostos recebem 90s;
      // quando o atleta escolhe outro intervalo explícito (ex.: 30s, 45s, 90s, 120s), respeita integralmente.
      const isCompound = (chosen.category && chosen.category.toLowerCase().includes('compost')) ||
        ['Agachamento', 'Leg Press', 'Levantamento', 'Supino', 'Remada', 'Puxada', 'Desenvolvimento', 'Stiff', 'RDL', 'Barra'].some((kw) =>
          chosen.name.includes(kw)
        );
      const calculatedRest =
        !hasExplicitRest || restSeconds === 60
          ? (isCompound ? 90 : 60)
          : restSeconds;

      items.push({
        id: `${plan.letter.toLowerCase()}_${mKey}_${chosen.id}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        muscleKey: mKey,
        exercise: chosen,
        sets: actualSets,
        reps: repRange,
        rest: calculatedRest,
        tagRole: isCompound ? 'Composto / Base' : 'Isolador',
      });
    });

    // Ordenação Anatômica Contígua Baseada no FOCO:
    // Conclui o setor inteiro (ex: Pernas completas) antes de transitar para outro setor da academia
    const sortedItems = sortWorkoutItemsByFocusAndAnatomy(items, focus);
    const totalSets = sortedItems.reduce((acc, curr) => acc + curr.sets, 0);
    const totalDurationSeconds = sortedItems.reduce(
      (acc, curr) => acc + curr.sets * (45 + (curr.rest || restSeconds)),
      0
    );
    const estimatedMinutes = Math.round(totalDurationSeconds / 60);

    return {
      id: `routine_${plan.letter.toLowerCase()}_${Date.now()}_${planIdx}_${Math.random().toString(36).slice(2, 7)}`,
      letter: plan.letter,
      name: plan.name,
      subtitle: plan.subtitle,
      split: plan.split,
      periodizationStrategy: targetPeriodization,
      muscleGroups: sortedPlanMuscles,
      items: sortedItems,
      totalSets,
      estimatedMinutes: Math.max(20, estimatedMinutes),
      createdAt: new Date(Date.now() + planIdx).toISOString(),
    };
  });

  return routines;
}

/**
 * Ordenação Biomecânica da Fadiga:
 * Classifica os exercícios por demanda neural e fadiga sistêmica decrescente:
 * 1. Compostos axiais pesados (Agachamentos, Stiff, Leg Press, Hip Thrust)
 * 2. Compostos de tronco (Supinos, Remadas pesadas, Desenvolvimento)
 * 3. Compostos em máquinas/polias guiadas (Puxadas, Supino máquina)
 * 4. Isoladores articulares maiores (Extensora, Flexora, Elevação Lateral, Crucifixo)
 * 5. Isoladores de braços (Bíceps e Tríceps)
 * 6. Estabilizadores e Core ao final (Panturrilhas, Abdômen/Core) para não fadigar a postura espinhal antes dos levantamentos pesados
 */
export function getExerciseFatigueRank(item: WorkoutItem): number {
  const ex = item.exercise;
  const name = ex.name.toLowerCase();
  const cat = (ex.category || '').toLowerCase();
  const mKey = item.muscleKey;

  // Rank 1: Carga axial pesada de membros inferiores / quadril
  if (
    name.includes('hack') ||
    name.includes('leg press') ||
    name.includes('agachamento') ||
    name.includes('rdl') ||
    name.includes('stiff') ||
    name.includes('terra') ||
    name.includes('thrust')
  ) {
    return 1;
  }

  // Rank 2: Compostos pesados de tronco livres/banco
  if (
    (mKey === 'chest' && (name.includes('supino') || name.includes('press') || name.includes('paralelas'))) ||
    (mKey === 'back' && (name.includes('remada') || name.includes('row') || name.includes('apoiada'))) ||
    (mKey === 'shoulders' && (name.includes('desenvolvimento') || name.includes('press')))
  ) {
    return 2;
  }

  // Rank 3: Guiados / Puxadas / Cabos multiarticulares
  if (
    name.includes('puxada') ||
    name.includes('pulldown') ||
    name.includes('máquina') ||
    cat.includes('máquina')
  ) {
    return 3;
  }

  // Rank 4: Isoladores principais de tronco e pernas
  if (
    name.includes('extensora') ||
    name.includes('flexora') ||
    name.includes('abdutora') ||
    name.includes('crossover') ||
    name.includes('crucifixo') ||
    name.includes('elevação lateral') ||
    name.includes('face pull')
  ) {
    return 4;
  }

  // Rank 5: Braços (Bíceps e Tríceps)
  if (mKey === 'biceps' || mKey === 'triceps' || name.includes('rosca') || name.includes('tríceps')) {
    return 5;
  }

  // Rank 6: Panturrilhas e Core/Abdômen (sempre no final)
  if (mKey === 'calves' || mKey === 'abs' || name.includes('panturrilha') || name.includes('gêmeos') || name.includes('crunch') || name.includes('core')) {
    return 6;
  }

  return 3;
}

/**
 * Ordenação Anatômica Contígua Baseada no FOCO:
 * Garante que se iniciar com perna, termina a perna inteira antes de iniciar outro setor.
 * Dentro de cada setor, a ordem anatômica do foco é respeitada e exercícios compostos
 * mais pesados vêm antes de isoladores.
 */
export function sortWorkoutItemsByFocusAndAnatomy(
  items: WorkoutItem[],
  focus: FocusOption = 'balanced'
): WorkoutItem[] {
  return [...items].sort((a, b) => {
    const rankA = getMuscleFocusOrderRank(a.muscleKey, focus);
    const rankB = getMuscleFocusOrderRank(b.muscleKey, focus);

    if (rankA !== rankB) {
      return rankA - rankB;
    }

    // Mesmo músculo/zona: demanda neural (composto mais pesado antes de isolador)
    return getExerciseFatigueRank(a) - getExerciseFatigueRank(b);
  });
}

// Mantemos o alias para retrocompatibilidade
export function sortWorkoutItemsByFatigueHierarchy(
  items: WorkoutItem[],
  focus: FocusOption = 'balanced'
): WorkoutItem[] {
  return sortWorkoutItemsByFocusAndAnatomy(items, focus);
}

/**
 * GERAÇÃO DE TREINO RÁPIDO (Treino aleatório / surpresa Full Body & Dobradiça)
 * 5 exercícios fundamentais:
 * 1. Padrão Joelho dominante (Agachamento/Leg)
 * 2. Padrão Dobradiça de Quadril (Hinge / RDL / Stiff)
 * 3. Padrão Empurrar (Peito / Supino)
 * 4. Padrão Puxar (Remada / Puxada)
 * 5. Padrão Acessório / Deltoide Lateral ou Core
 */
export function generateQuickWorkoutRoutine(
  optionsOrUser:
    | UserProfile
    | {
        user: UserProfile;
        equip?: EquipmentRequirement;
        restSeconds?: number;
        periodizationStrategy?: PeriodizationStrategy;
      },
  fallbackEquip: EquipmentRequirement = 'full_gym'
): GeneratedWorkoutRoutine {
  const user = 'user' in optionsOrUser ? optionsOrUser.user : optionsOrUser;
  const equip =
    ('equip' in optionsOrUser && optionsOrUser.equip) ||
    user.equip ||
    fallbackEquip;
  const restSeconds =
    ('restSeconds' in optionsOrUser && optionsOrUser.restSeconds) ||
    (typeof user.restSeconds === 'number' && user.restSeconds > 0 ? user.restSeconds : 60);
  const userFocus: FocusOption = user.focus || 'balanced';
  const validPeriodizations: PeriodizationStrategy[] = ['strength', 'hypertrophy', 'metabolic'];
  const requestedPeriod =
    ('periodizationStrategy' in optionsOrUser && optionsOrUser.periodizationStrategy) ||
    user.periodizationStrategy;
  const targetPeriodization: PeriodizationStrategy =
    requestedPeriod && validPeriodizations.includes(requestedPeriod)
      ? requestedPeriod
      : 'hypertrophy';

  const mainReps =
    targetPeriodization === 'strength'
      ? '3 a 5'
      : targetPeriodization === 'metabolic'
      ? '15 a 20'
      : '8 a 10';
  const accessoryReps =
    targetPeriodization === 'strength'
      ? '5 a 8'
      : targetPeriodization === 'metabolic'
      ? '15 a 20'
      : '10 a 12';

  const getFilteredExercise = (mKey: MuscleGroup, preferredProfile?: string) => {
    const list = EXERCISE_DATABASE[mKey] || [];
    let pool = list.filter((e) => {
      if (equip === 'full_gym') return true;
      if (equip === 'cables_free') return e.equip.includes('cables_free') || e.equip.includes('dumbbells_only');
      return e.equip.includes('dumbbells_only');
    });
    if (pool.length === 0) pool = list;
    if (preferredProfile) {
      const needle = preferredProfile.toLowerCase();
      const matches = pool.filter((e) => e.profile.toLowerCase().includes(needle));
      if (matches.length > 0) {
        return matches[Math.floor(Math.random() * matches.length)] || matches[0];
      }
    }
    // Random selection for variety
    return pool[Math.floor(Math.random() * pool.length)] || pool[0];
  };

  const compoundRest = restSeconds === 60 ? 90 : Math.max(30, restSeconds);
  const accessoryRest = Math.max(30, Math.round(restSeconds * 0.75));
  const muscleBudgets = user.muscleBudgets;
  const hasAnyPositiveBudget = Boolean(
    muscleBudgets && Object.values(muscleBudgets).some((v) => typeof v === 'number' && v > 0)
  );
  const isMuscleAllowed = (mKey: MuscleGroup): boolean => {
    if (!muscleBudgets || !hasAnyPositiveBudget) return true;
    return (muscleBudgets[mKey] ?? 1) > 0;
  };

  interface QuickSlotDef {
    slotId: string;
    muscleKey: MuscleGroup;
    preferredProfile?: string;
    reps: string;
    rest: number;
    tagRole: string;
  }

  const baseSlots: QuickSlotDef[] = [
    {
      slotId: 'knee',
      muscleKey: 'quadriceps',
      preferredProfile: 'Alongamento',
      reps: mainReps,
      rest: compoundRest,
      tagRole: 'Joelho Dominante',
    },
    {
      slotId: 'hinge',
      muscleKey: 'hamstrings',
      preferredProfile: 'Alongamento',
      reps: mainReps,
      rest: compoundRest,
      tagRole: 'Dobradiça de Quadril (Hinge)',
    },
    {
      slotId: 'push',
      muscleKey: 'chest',
      reps: mainReps,
      rest: compoundRest,
      tagRole: 'Empurrar',
    },
    {
      slotId: 'pull',
      muscleKey: 'back',
      reps: mainReps,
      rest: compoundRest,
      tagRole: 'Puxar',
    },
    {
      slotId: 'iso',
      muscleKey: userFocus === 'glutes' ? 'glutes' : 'shoulders',
      reps: accessoryReps,
      rest: accessoryRest,
      tagRole: 'Acessório / Detalhe',
    },
  ];

  const selectedSlots: QuickSlotDef[] = baseSlots.filter((s) => isMuscleAllowed(s.muscleKey));

  // Se o usuário excluiu músculos (orçamento = 0), substitui por músculos ativos com maior orçamento disponível
  if (muscleBudgets && hasAnyPositiveBudget && selectedSlots.length < 5) {
    const usedMuscles = new Set<MuscleGroup>(selectedSlots.map((s) => s.muscleKey));
    const replacementMuscles = (Object.entries(muscleBudgets) as [MuscleGroup, number][])
      .filter(([mKey, budget]) => budget > 0 && !usedMuscles.has(mKey) && (EXERCISE_DATABASE[mKey]?.length || 0) > 0)
      .sort((a, b) => b[1] - a[1]);

    for (const [mKey] of replacementMuscles) {
      if (selectedSlots.length >= 5) break;
      usedMuscles.add(mKey);
      selectedSlots.push({
        slotId: `alt_${mKey}`,
        muscleKey: mKey,
        reps: accessoryReps,
        rest: accessoryRest,
        tagRole: 'Prioridade Ativa',
      });
    }
  }

  const effectiveSlots = selectedSlots.length > 0 ? selectedSlots : baseSlots;
  const baseTs = Date.now();
  const rawItems: WorkoutItem[] = effectiveSlots.map((slot, idx) => ({
    id: `quick_${slot.slotId}_${baseTs}_${idx}`,
    muscleKey: slot.muscleKey,
    exercise: getFilteredExercise(slot.muscleKey, slot.preferredProfile),
    sets: 3,
    reps: slot.reps,
    rest: slot.rest,
    tagRole: slot.tagRole,
  }));

  // Ordena os itens do treino rápido com base no foco e contiguidade anatômica
  const items = sortWorkoutItemsByFocusAndAnatomy(rawItems, userFocus);
  const totalSets = items.reduce((acc, curr) => acc + curr.sets, 0);
  const totalDurationSeconds = items.reduce((acc, curr) => acc + curr.sets * (45 + curr.rest), 0);
  const estimatedMinutes = Math.max(20, Math.round(totalDurationSeconds / 60));

  const nowTs = Date.now();
  const randSuffix = Math.random().toString(36).slice(2, 7);
  const orderedMuscles = Array.from(new Set(items.map((it) => it.muscleKey)));

  return {
    id: `quick_routine_${nowTs}_${randSuffix}`,
    letter: '⚡',
    name: 'Treino Rápido Full Body',
    subtitle: 'Padrão Dobradiça, Joelho, Empurrar & Puxar (Alta Eficiência)',
    split: 'fullbody',
    periodizationStrategy: targetPeriodization,
    muscleGroups: orderedMuscles,
    items,
    totalSets,
    estimatedMinutes,
    isCustom: true,
    createdAt: new Date(nowTs).toISOString(),
  };
}
