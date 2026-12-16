/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Exercise, WorkoutLogs, WorkoutSessionSummary, ProgressionSuggestion } from '../types/workout';
import { parseDecimalNumber } from './storage';

/**
 * Retorna o descanso biomecânico ideal baseado na exigência sistêmica e articular do exercício.
 * Multiarticulares pesados exigem maior tempo de recuperação para ressintese de fosfocreatina (ATP-CP).
 */
export function getSmartExerciseRest(exercise: Exercise): { restSeconds: number; label: string; isCompound: boolean } {
  const exId = exercise.id.toLowerCase();
  const muscle = exercise.muscleKey;

  // Multiarticulares pesados de membros inferiores (Agachamento Hack, Leg Press, RDL, Stiff, Smith Squat)
  if (
    exId.includes('hack') ||
    exId.includes('legpress') ||
    exId.includes('rdl') ||
    exId.includes('stiff') ||
    exId.includes('squat') ||
    exId.includes('thrust')
  ) {
    return {
      restSeconds: 150,
      label: 'Composto Pesado (Pernas / Quadril)',
      isCompound: true,
    };
  }

  // Multiarticulares de membros superiores (Supinos, Remadas com barra/livre, Desenvolvimento)
  if (
    (muscle === 'chest' && (exId.includes('smith') || exId.includes('flat') || exId.includes('convergent') || exId.includes('incline'))) ||
    (muscle === 'back' && (exId.includes('row') || exId.includes('pulldown') || exId.includes('barbell'))) ||
    (muscle === 'shoulders' && (exId.includes('press') || exId.includes('military')))
  ) {
    return {
      restSeconds: 120,
      label: 'Multiarticular Superior',
      isCompound: true,
    };
  }

  // Exercícios em cabos / polias e estabilidade média (Puxadas, Remadas apoiadas, Peck Deck)
  if (
    exId.includes('pulldown') ||
    exId.includes('cable') ||
    exId.includes('deck') ||
    exId.includes('convergent')
  ) {
    return {
      restSeconds: 90,
      label: 'Cabo / Máquina Estabilizada',
      isCompound: false,
    };
  }

  // Isoladores e músculos menores (Bíceps, Tríceps, Deltoide Lateral, Panturrilhas, Abdômen)
  return {
    restSeconds: 60,
    label: 'Isolador / Menor Fadiga Sistêmica',
    isCompound: false,
  };
}

/**
 * Analisa os registros históricos e sessões anteriores do exercício para sugerir a progressão ideal de carga, repetições e descanso.
 */
export function getOptimalProgressionSuggestion(
  exercise: Exercise,
  targetRepsRange: string,
  historyLogs: WorkoutLogs,
  _currentLogs: WorkoutLogs,
  sessions: WorkoutSessionSummary[]
): ProgressionSuggestion {
  const smartMeta = getSmartExerciseRest(exercise);
  const smartRest = smartMeta.restSeconds;
  const isLowerBody = ['quadriceps', 'hamstrings', 'glutes'].includes(exercise.muscleKey);
  const isCompound = smartMeta.isCompound;

  // Parse rep floor & ceiling from any format ("8 a 10", "8-10", "8–10", "15+", "12")
  const rawRange = (targetRepsRange || '').trim();
  const isOpenPlusRange = /\+\s*$/.test(rawRange);
  const matchedReps = rawRange.match(/\d+/g)?.map((n) => parseInt(n, 10)).filter((n) => !isNaN(n) && n > 0) || [];
  const repFloor = matchedReps.length >= 1 ? matchedReps[0] : 8;
  const repCeiling = matchedReps.length >= 2
    ? Math.max(matchedReps[0], matchedReps[matchedReps.length - 1])
    : isOpenPlusRange
    ? repFloor + 5
    : (matchedReps[0] || 10);

  // 1. Verificar registros em sessões anteriores
  const prevSets: { weight: number; reps: number }[] = [];
  const targetNameLower = exercise.name.trim().toLowerCase();

  // Buscar primeiro na última sessão concluída que teve este exercício
  for (const session of sessions) {
    const foundEx = (session.completedExercises || []).find(
      (e) =>
        (e.exerciseId && e.exerciseId === exercise.id) ||
        (e.name || '').trim().toLowerCase() === targetNameLower
    );
    if (foundEx && Array.isArray(foundEx.sets) && foundEx.sets.length > 0) {
      prevSets.push(...foundEx.sets);
      break;
    }
  }

  // Se não achou em sessões salvas, buscar no histórico de logs
  if (prevSets.length === 0) {
    for (let s = 1; s <= 6; s++) {
      const hist = historyLogs[`${exercise.id}_${s}`];
      if (hist && (hist.weight || hist.reps)) {
        prevSets.push({
          weight: parseDecimalNumber(hist.weight),
          reps: parseInt(hist.reps, 10) || 0,
        });
      }
    }
  }

  // Se ainda não há histórico para este exercício: Calibração de Linha de Base
  if (prevSets.length === 0) {
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      currentWeight: 0,
      suggestedWeight: isCompound ? (isLowerBody ? 40 : 20) : 10,
      suggestedReps: targetRepsRange,
      suggestedRestSeconds: smartRest,
      status: 'baseline',
      reason: 'Primeiro registro deste exercício. Recomendamos iniciar com carga moderada para calibrar a técnica.',
      actionText: 'Calibrar carga inicial',
    };
  }

  // Analisar os pesos e repetições pareados corretamente na carga de topo (evita misturar peso da série 1 com reps da série 4)
  const maxWeight = Math.max(...prevSets.map((s) => Math.max(0, Number(s.weight) || 0)));
  const topWeightSets = prevSets.filter((s) => (Math.max(0, Number(s.weight) || 0)) === maxWeight);
  const topWeightBestReps = Math.max(...topWeightSets.map((s) => Math.max(0, Number(s.reps) || 0)));
  const topWeightAvgReps =
    topWeightSets.reduce((acc, s) => acc + Math.max(0, Number(s.reps) || 0), 0) /
    Math.max(1, topWeightSets.length);

  // Exercício com peso corporal (0 kg): sugerir progressão por repetições em vez de "+1kg"
  if (maxWeight <= 0) {
    const nextReps = Math.max(repFloor, topWeightBestReps + 1);
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      currentWeight: 0,
      suggestedWeight: 0,
      suggestedReps: `${nextReps} reps`,
      suggestedRestSeconds: smartRest,
      status: 'maintain',
      reason: `Exercício com peso corporal (${topWeightBestReps} reps na sessão anterior). Busque completar ${nextReps} reps mantendo o controle técnico.`,
      actionText: `Buscar ${nextReps} reps (+1 rep)`,
    };
  }

  // Incremento recomendado de carga baseado em grupamento e tipo de exercício
  const loadIncrement = isLowerBody && isCompound ? 5 : isCompound ? 2.5 : 1;

  // REGRA 1: Séries na carga de topo atingiram o teto de repetições
  // SOBRECARGA PROGRESSIVA CONFIRMADA!
  if (topWeightAvgReps >= repCeiling || topWeightBestReps >= repCeiling) {
    const newWeight = Math.round((maxWeight + loadIncrement) * 10) / 10;
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      currentWeight: maxWeight,
      suggestedWeight: newWeight,
      suggestedReps: `${repFloor} a ${repFloor + 2}`,
      suggestedRestSeconds: smartRest,
      status: 'progress',
      reason: `Meta batida com folga! Na sessão anterior você completou ${topWeightBestReps} reps com ${maxWeight}kg. Sua força aumentou!`,
      actionText: `Subir para ${newWeight}kg (+${loadIncrement}kg)`,
    };
  }

  // REGRA 2: Repetições na carga de topo abaixo do teto, mas dentro da faixa útil
  if (topWeightAvgReps >= repFloor) {
    const targetNextReps = Math.min(repCeiling, Math.round(topWeightAvgReps + 1));
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      currentWeight: maxWeight,
      suggestedWeight: maxWeight,
      suggestedReps: `${targetNextReps} reps`,
      suggestedRestSeconds: smartRest,
      status: 'maintain',
      reason: `Na sessão anterior você fez ${topWeightAvgReps.toFixed(0)} reps com ${maxWeight}kg. Hoje busque ${targetNextReps} reps com a mesma carga antes de subir peso.`,
      actionText: `Manter ${maxWeight}kg (Buscar +1 rep)`,
    };
  }

  // REGRA 3: Não atingiu o piso de repetições na carga de topo
  const adjustedWeight = Math.max(1, Math.round((maxWeight - (isCompound ? 2.5 : 1)) * 10) / 10);
  return {
    exerciseId: exercise.id,
    exerciseName: exercise.name,
    currentWeight: maxWeight,
    suggestedWeight: maxWeight,
    suggestedReps: targetRepsRange,
    suggestedRestSeconds: smartRest + 30,
    status: 'maintain',
    reason: `Repetições ficaram em ${topWeightAvgReps.toFixed(0)} (abaixo da meta). Descanse bem entre séries (${smartRest + 30}s) e mantenha a execução limpa. Se necessário reduza para ${adjustedWeight}kg.`,
    actionText: `Manter ${maxWeight}kg com foco na forma`,
  };
}
