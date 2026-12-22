/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Exercise, WorkoutLogs, WorkoutSessionSummary, ProgressionSuggestion } from '../types/workout';
import { parseDecimalNumber } from './storage';
import { getCurrentLanguage, pickLang } from './i18n';
import { formatWeight, formatWeightDelta, getWeightUnit } from './weightUnit';

/**
 * Retorna o descanso biomecânico ideal baseado na exigência sistêmica e articular do exercício.
 * Multiarticulares pesados exigem maior tempo de recuperação para ressintese de fosfocreatina (ATP-CP).
 */
export function getSmartExerciseRest(exercise: Exercise): { restSeconds: number; label: string; isCompound: boolean } {
  const lang = getCurrentLanguage();
  const L = (pt: string, en: string, es: string) => pickLang(lang, pt, en, es);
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
      label: L('Composto Pesado (Pernas / Quadril)', 'Heavy Compound (Legs / Hips)', 'Compuesto Pesado (Piernas / Cadera)'),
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
      label: L('Multiarticular Superior', 'Upper Body Compound', 'Multiarticular Superior'),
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
      label: L('Cabo / Máquina Estabilizada', 'Cable / Stabilized Machine', 'Polea / Máquina Estabilizada'),
      isCompound: false,
    };
  }

  // Isoladores e músculos menores (Bíceps, Tríceps, Deltoide Lateral, Panturrilhas, Abdômen)
  return {
    restSeconds: 60,
    label: L('Isolador / Menor Fadiga Sistêmica', 'Isolation / Lower Systemic Fatigue', 'Aislado / Menor Fatiga Sistémica'),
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
  const lang = getCurrentLanguage();
  const L = (pt: string, en: string, es: string) => pickLang(lang, pt, en, es);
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

  // 1. Verificar registros em sessões anteriores ordenadas da mais recente para a mais antiga
  const prevSets: { weight: number; reps: number }[] = [];
  const targetNameLower = exercise.name.trim().toLowerCase();

  const sortedSessions = [...(sessions || [])].sort((a, b) => {
    const ta = new Date(a?.date || 0).getTime();
    const tb = new Date(b?.date || 0).getTime();
    return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
  });

  // Buscar primeiro na última sessão concluída que teve este exercício
  for (const session of sortedSessions) {
    const foundEx = (session.completedExercises || []).find(
      (e) =>
        (e.exerciseId && e.exerciseId === exercise.id) ||
        (e.name || '').trim().toLowerCase() === targetNameLower
    );
    if (foundEx && Array.isArray(foundEx.sets) && foundEx.sets.length > 0) {
      const workingSets = foundEx.sets.filter((st) => st?.setType !== 'warmup');
      const setsToAnalyze = workingSets.length > 0 ? workingSets : foundEx.sets;
      setsToAnalyze.forEach((s) => {
        const parsedW = parseDecimalNumber(s?.weight);
        const parsedR = parseDecimalNumber(s?.reps);
        prevSets.push({
          weight: Number.isFinite(parsedW) && parsedW > 0 ? parsedW : 0,
          reps: Number.isFinite(parsedR) && parsedR > 0 ? Math.round(parsedR) : 0,
        });
      });
      break;
    }
  }

  // Se não achou em sessões salvas, buscar no histórico de logs
  if (prevSets.length === 0) {
    for (let s = 1; s <= 6; s++) {
      const hist = historyLogs[`${exercise.id}_${s}`];
      if (hist && hist.setType !== 'warmup' && (hist.weight || hist.reps)) {
        const parsedW = parseDecimalNumber(hist.weight);
        const parsedR = parseInt(hist.reps, 10);
        prevSets.push({
          weight: Number.isFinite(parsedW) && parsedW > 0 ? parsedW : 0,
          reps: Number.isFinite(parsedR) && parsedR > 0 ? parsedR : 0,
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
      reason: L(
        'Primeiro registro deste exercício. Recomendamos iniciar com carga moderada para calibrar a técnica.',
        'First record for this exercise. Start with a moderate load to dial in your form.',
        'Primer registro de este ejercicio. Comienza con una carga moderada para calibrar la técnica.'
      ),
      actionText: L('Calibrar carga inicial', 'Calibrate starting load', 'Calibrar carga inicial'),
    };
  }

  // Analisar os pesos e repetições pareados corretamente na carga de topo
  const safeWeightOf = (w: number | string) => {
    const parsed = parseDecimalNumber(w);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  };
  const maxWeight = Math.max(...prevSets.map((s) => safeWeightOf(s.weight)));
  const topWeightSets = prevSets.filter((s) => safeWeightOf(s.weight) === maxWeight);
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
      reason: L(
        `Exercício com peso corporal (${topWeightBestReps} reps na sessão anterior). Busque completar ${nextReps} reps mantendo o controle técnico.`,
        `Bodyweight exercise (${topWeightBestReps} reps last session). Aim for ${nextReps} reps with clean control.`,
        `Ejercicio con peso corporal (${topWeightBestReps} reps en la sesión anterior). Busca completar ${nextReps} reps con buen control.`
      ),
      actionText: L(
        `Buscar ${nextReps} reps (+1 rep)`,
        `Aim for ${nextReps} reps (+1 rep)`,
        `Buscar ${nextReps} reps (+1 rep)`
      ),
    };
  }

  // Incremento recomendado de carga baseado em grupamento e tipo de exercício
  const loadIncrement = isLowerBody && isCompound ? 5 : isCompound ? 2.5 : 1;
  const unit = getWeightUnit();
  const maxWeightText = formatWeight(maxWeight, unit);

  // REGRA 1: Séries na carga de topo atingiram o teto de repetições
  if (topWeightAvgReps >= repCeiling || topWeightBestReps >= repCeiling) {
    const newWeight = Math.round((maxWeight + loadIncrement) * 10) / 10;
    const newWeightText = formatWeight(newWeight, unit);
    const deltaText = formatWeightDelta(loadIncrement, unit);
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      currentWeight: maxWeight,
      suggestedWeight: newWeight,
      suggestedReps: L(`${repFloor} a ${repFloor + 2}`, `${repFloor}–${repFloor + 2}`, `${repFloor} a ${repFloor + 2}`),
      suggestedRestSeconds: smartRest,
      status: 'progress',
      reason: L(
        `Meta batida com folga! Na sessão anterior você completou ${topWeightBestReps} reps com ${maxWeightText}. Sua força aumentou!`,
        `Target hit! Last session you completed ${topWeightBestReps} reps at ${maxWeightText}. Time to progress!`,
        `¡Meta superada! En la sesión anterior hiciste ${topWeightBestReps} reps con ${maxWeightText}. ¡Tu fuerza aumentó!`
      ),
      actionText: L(
        `Subir para ${newWeightText} (${deltaText})`,
        `Increase to ${newWeightText} (${deltaText})`,
        `Subir a ${newWeightText} (${deltaText})`
      ),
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
      reason: L(
        `Na sessão anterior você fez ${topWeightAvgReps.toFixed(0)} reps com ${maxWeightText}. Hoje busque ${targetNextReps} reps com a mesma carga antes de subir peso.`,
        `Last session you averaged ${topWeightAvgReps.toFixed(0)} reps at ${maxWeightText}. Aim for ${targetNextReps} reps before adding load.`,
        `En la sesión anterior hiciste ${topWeightAvgReps.toFixed(0)} reps con ${maxWeightText}. Hoy busca ${targetNextReps} reps antes de subir peso.`
      ),
      actionText: L(
        `Manter ${maxWeightText} (Buscar +1 rep)`,
        `Hold ${maxWeightText} (Aim for +1 rep)`,
        `Mantener ${maxWeightText} (Buscar +1 rep)`
      ),
    };
  }

  // REGRA 3: Não atingiu o piso de repetições na carga de topo
  const adjustedWeight = Math.max(1, Math.round((maxWeight - (isCompound ? 2.5 : 1)) * 10) / 10);
  const adjustedWeightText = formatWeight(adjustedWeight, unit);
  return {
    exerciseId: exercise.id,
    exerciseName: exercise.name,
    currentWeight: maxWeight,
    suggestedWeight: maxWeight,
    suggestedReps: targetRepsRange,
    suggestedRestSeconds: smartRest + 30,
    status: 'maintain',
    reason: L(
      `Repetições ficaram em ${topWeightAvgReps.toFixed(0)} (abaixo da meta). Descanse bem entre séries (${smartRest + 30}s) e mantenha a execução limpa. Se necessário reduza para ${adjustedWeightText}.`,
      `Reps averaged ${topWeightAvgReps.toFixed(0)} (below target). Rest well (${smartRest + 30}s) and keep clean form, or drop to ${adjustedWeightText} if needed.`,
      `Las reps quedaron en ${topWeightAvgReps.toFixed(0)} (bajo la meta). Descansa bien (${smartRest + 30}s) y mantén buena técnica, o baja a ${adjustedWeightText} si hace falta.`
    ),
    actionText: L(
      `Manter ${maxWeightText} com foco na forma`,
      `Hold ${maxWeightText} with strict form`,
      `Mantener ${maxWeightText} cuidando la técnica`
    ),
  };
}
