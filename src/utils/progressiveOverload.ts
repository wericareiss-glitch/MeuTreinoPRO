/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Exercise, WorkoutLogs, WorkoutSessionSummary, ProgressionSuggestion, SetType } from '../types/workout';
import { calculate1RM, parseDecimalNumber } from './storage';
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

interface AnalyzedSessionAppearance {
  sets: { weight: number; reps: number; setType?: SetType }[];
  maxWeight: number;
  topWeightBestReps: number;
  topWeightAvgReps: number;
  best1RM: number;
  totalVolume: number;
  allTopSetsFailure: boolean;
}

function summarizeAppearance(
  rawSets: { weight: number; reps: number; setType?: SetType }[]
): AnalyzedSessionAppearance {
  const maxWeight = Math.max(0, ...rawSets.map((s) => s.weight));
  const topWeightSets = rawSets.filter((s) => s.weight === maxWeight);
  const topWeightBestReps = Math.max(0, ...topWeightSets.map((s) => s.reps));
  const topWeightAvgReps =
    topWeightSets.reduce((acc, s) => acc + s.reps, 0) / Math.max(1, topWeightSets.length);

  let best1RM = 0;
  let totalVolume = 0;
  for (const s of rawSets) {
    totalVolume += s.weight * s.reps;
    if (s.weight > 0 && s.reps > 0) {
      const est = calculate1RM(s.weight, s.reps);
      if (est !== null && est > best1RM) best1RM = est;
    }
  }

  const allTopSetsFailure =
    topWeightSets.length > 0 &&
    topWeightSets.every((s) => s.setType === 'failure' || s.setType === 'drop');

  return {
    sets: rawSets,
    maxWeight,
    topWeightBestReps,
    topWeightAvgReps,
    best1RM,
    totalVolume,
    allTopSetsFailure,
  };
}

/**
 * Analisa as últimas 5 sessões do exercício (tendência de 1RM, contexto de falha/drop-set,
 * platô e regressão por fadiga) para sugerir progressão de carga, consolidação ou micro-deload.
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
  const matchedReps =
    rawRange
      .match(/\d+/g)
      ?.map((n) => parseInt(n, 10))
      .filter((n) => !isNaN(n) && n > 0) || [];
  const repFloor = matchedReps.length >= 1 ? matchedReps[0] : 8;
  const repCeiling =
    matchedReps.length >= 2
      ? Math.max(matchedReps[0], matchedReps[matchedReps.length - 1])
      : isOpenPlusRange
      ? repFloor + 5
      : matchedReps[0] || 10;

  // 1. Coletar até as últimas 5 aparições concluídas deste exercício (da mais recente para a mais antiga)
  const targetNameLower = exercise.name.trim().toLowerCase();
  const safeSessions = sessions || [];
  const sortedSessions =
    safeSessions.length > 1
      ? [...safeSessions].sort((a, b) => {
          const ta = new Date(a?.date || 0).getTime();
          const tb = new Date(b?.date || 0).getTime();
          return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
        })
      : safeSessions;

  const recentAppearances: AnalyzedSessionAppearance[] = [];
  for (const session of sortedSessions) {
    const foundEx = (session.completedExercises || []).find(
      (e) =>
        (e.exerciseId && e.exerciseId === exercise.id) ||
        (e.name || '').trim().toLowerCase() === targetNameLower
    );
    if (foundEx && Array.isArray(foundEx.sets) && foundEx.sets.length > 0) {
      const workingSets = foundEx.sets.filter((st) => st?.setType !== 'warmup');
      if (workingSets.length === 0) continue;
      const normalized = workingSets
        .map((s) => {
          const parsedW = parseDecimalNumber(s?.weight);
          const parsedR = parseDecimalNumber(s?.reps);
          return {
            weight: Number.isFinite(parsedW) && parsedW > 0 ? parsedW : 0,
            reps: Number.isFinite(parsedR) && parsedR > 0 ? Math.round(parsedR) : 0,
            setType: s?.setType,
          };
        })
        .filter((s) => s.reps > 0);
      if (normalized.length > 0) {
        recentAppearances.push(summarizeAppearance(normalized));
        if (recentAppearances.length >= 5) break;
      }
    }
  }

  // Fallback: se não achou em sessões salvas, buscar no histórico de logs
  if (recentAppearances.length === 0) {
    const fallbackSets: { weight: number; reps: number; setType?: SetType }[] = [];
    for (let s = 1; s <= 6; s++) {
      const hist = historyLogs[`${exercise.id}_${s}`];
      if (hist && hist.setType !== 'warmup' && (hist.weight || hist.reps)) {
        const parsedW = parseDecimalNumber(hist.weight);
        const parsedR = parseInt(hist.reps, 10);
        fallbackSets.push({
          weight: Number.isFinite(parsedW) && parsedW > 0 ? parsedW : 0,
          reps: Number.isFinite(parsedR) && parsedR > 0 ? parsedR : 0,
          setType: hist.setType,
        });
      }
    }
    if (fallbackSets.length > 0) {
      recentAppearances.push(summarizeAppearance(fallbackSets));
    }
  }

  // Sem histórico: Calibração de Linha de Base
  if (recentAppearances.length === 0) {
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
      sessionsAnalyzed: 0,
    };
  }

  const latest = recentAppearances[0];
  const { maxWeight, topWeightBestReps, topWeightAvgReps, allTopSetsFailure } = latest;
  const sessionsAnalyzed = recentAppearances.length;
  const oldestAnalyzed = recentAppearances[recentAppearances.length - 1];
  const trendDelta1RMKg =
    sessionsAnalyzed >= 2 && latest.best1RM > 0 && oldestAnalyzed.best1RM > 0
      ? Math.round((latest.best1RM - oldestAnalyzed.best1RM) * 10) / 10
      : undefined;

  // Exercício com peso corporal (0 kg): progressão por repetições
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
      sessionsAnalyzed,
    };
  }

  const isDumbbellOnly =
    Array.isArray(exercise.equip) &&
    exercise.equip.length === 1 &&
    exercise.equip[0] === 'dumbbells_only';
  const loadIncrement = isLowerBody && isCompound ? 5 : isCompound ? 2.5 : isDumbbellOnly ? 2 : 1;
  const unit = getWeightUnit();
  const maxWeightText = formatWeight(maxWeight, unit);

  // REGRA 0 (Multi-sessão): Queda consecutiva de rendimento -> Micro-Deload inteligente (-10%)
  if (sessionsAnalyzed >= 3) {
    const [s0, s1, s2] = recentAppearances;
    const twoConsecutiveDrops =
      s0.best1RM > 0 &&
      s1.best1RM > 0 &&
      s2.best1RM > 0 &&
      s0.best1RM < s1.best1RM &&
      s1.best1RM < s2.best1RM;
    const sharpFatigueDrop =
      s0.best1RM > 0 && s2.best1RM > 0 && s0.best1RM <= s2.best1RM * 0.92;

    if (twoConsecutiveDrops || sharpFatigueDrop) {
      const roundStep = isCompound ? 2.5 : 1;
      const rawDeload = Math.round((maxWeight * 0.9) / roundStep) * roundStep;
      const deloadWeight = Math.max(
        roundStep,
        rawDeload >= maxWeight && maxWeight > roundStep
          ? Math.floor((maxWeight - roundStep) / roundStep) * roundStep
          : rawDeload
      );
      const deloadWeightText = formatWeight(deloadWeight, unit);
      return {
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        currentWeight: maxWeight,
        suggestedWeight: deloadWeight,
        suggestedReps: targetRepsRange,
        suggestedRestSeconds: smartRest + 30,
        status: 'deload',
        reason: L(
          `Queda de rendimento nas últimas ${sessionsAnalyzed} sessões (sinal de fadiga acumulada). Faça um micro-deload com ${deloadWeightText} (-10%) e foco técnico para supercompensar na próxima semana.`,
          `Performance dipped across the last ${sessionsAnalyzed} sessions (accumulated fatigue signal). Run a quick micro-deload at ${deloadWeightText} (-10%) with crisp form to rebound stronger.`,
          `Caída de rendimiento en las últimas ${sessionsAnalyzed} sesiones (señal de fatiga acumulada). Haz una micro-descarga con ${deloadWeightText} (-10%) y técnica limpia para volver más fuerte.`
        ),
        actionText: L(
          `Micro-deload: ${deloadWeightText} (-10%)`,
          `Micro-deload: ${deloadWeightText} (-10%)`,
          `Micro-descarga: ${deloadWeightText} (-10%)`
        ),
        sessionsAnalyzed,
        trendDelta1RMKg,
        lastSessionAllFailure: allTopSetsFailure,
      };
    }
  }

  // REGRA 1 (Multi-sessão): Platô real (3+ sessões sem evoluir carga nem 1RM e abaixo do teto)
  if (sessionsAnalyzed >= 3 && topWeightAvgReps < repCeiling && topWeightBestReps < repCeiling) {
    const [s0, s1, s2] = recentAppearances;
    const weightStagnant = s0.maxWeight <= s1.maxWeight && s1.maxWeight <= s2.maxWeight;
    const oneRmStagnant =
      s0.best1RM > 0 && s2.best1RM > 0 && s0.best1RM <= s2.best1RM + 0.5;
    if (weightStagnant && oneRmStagnant) {
      const nextRepTarget = Math.min(repCeiling, Math.round(topWeightAvgReps + 1));
      return {
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        currentWeight: maxWeight,
        suggestedWeight: maxWeight,
        suggestedReps: `${nextRepTarget} reps`,
        suggestedRestSeconds: smartRest + 15,
        status: 'plateau',
        reason: L(
          `Platô detectado nas últimas 3 sessões em ${maxWeightText} (1RM estável). Experimente aumentar 15s de descanso, buscar +1 rep na primeira série ou trocar para uma variação equivalente.`,
          `Plateau detected across the last 3 sessions at ${maxWeightText} (flat 1RM). Try +15s rest, pushing +1 rep on set 1, or swapping to an equivalent variation.`,
          `Estancamiento detectado en las últimas 3 sesiones con ${maxWeightText} (1RM estable). Prueba +15s de descanso, buscar +1 rep en la serie 1 o cambiar a una variación equivalente.`
        ),
        actionText: L(
          `Platô (3 sessões) em ${maxWeightText}`,
          `Plateau (3 sessions) at ${maxWeightText}`,
          `Estancado (3 sesiones) en ${maxWeightText}`
        ),
        sessionsAnalyzed,
        trendDelta1RMKg,
        lastSessionAllFailure: allTopSetsFailure,
      };
    }
  }

  // REGRA 2: Séries na carga de topo atingiram o teto de repetições
  if (topWeightAvgReps >= repCeiling || topWeightBestReps >= repCeiling) {
    // Contexto de falha/drop-set: se TODAS as séries de topo foram até a falha ou drop-set,
    // consolidar a carga com séries limpas antes de subir peso evita estagnação precoce.
    if (allTopSetsFailure) {
      return {
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        currentWeight: maxWeight,
        suggestedWeight: maxWeight,
        suggestedReps: `${repCeiling} reps`,
        suggestedRestSeconds: smartRest + 15,
        status: 'maintain',
        reason: L(
          `Você bateu ${topWeightBestReps} reps com ${maxWeightText}, mas levando todas as séries de topo à falha/drop-set. Consolide ${maxWeightText} com execução limpa hoje antes de subir carga.`,
          `You hit ${topWeightBestReps} reps at ${maxWeightText}, but every top set went to failure/drop-set. Consolidate ${maxWeightText} cleanly today before increasing load.`,
          `Alcanzaste ${topWeightBestReps} reps con ${maxWeightText}, pero llevando todas las series al fallo/drop-set. Consolida ${maxWeightText} con técnica limpia hoy antes de subir peso.`
        ),
        actionText: L(
          `Consolidar ${maxWeightText} (sem falha total)`,
          `Consolidate ${maxWeightText} (clean reps)`,
          `Consolidar ${maxWeightText} (sin fallo total)`
        ),
        sessionsAnalyzed,
        trendDelta1RMKg,
        lastSessionAllFailure: true,
      };
    }

    const newWeight = Math.round((maxWeight + loadIncrement) * 10) / 10;
    const newWeightText = formatWeight(newWeight, unit);
    const deltaText = formatWeightDelta(loadIncrement, unit);
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      currentWeight: maxWeight,
      suggestedWeight: newWeight,
      suggestedReps: L(
        `${repFloor} a ${repFloor + 2}`,
        `${repFloor}–${repFloor + 2}`,
        `${repFloor} a ${repFloor + 2}`
      ),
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
      sessionsAnalyzed,
      trendDelta1RMKg,
      lastSessionAllFailure: false,
    };
  }

  // REGRA 3: Repetições na carga de topo abaixo do teto, mas dentro da faixa útil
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
      sessionsAnalyzed,
      trendDelta1RMKg,
      lastSessionAllFailure: allTopSetsFailure,
    };
  }

  // REGRA 4: Não atingiu o piso de repetições na carga de topo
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
    sessionsAnalyzed,
    trendDelta1RMKg,
    lastSessionAllFailure: allTopSetsFailure,
  };
}
