/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WorkoutSessionSummary } from '../../types/workout';

export type HiitProtocol = 'tabata' | 'emom' | 'amrap' | 'cardio';

export type TimerPhase = 'idle' | 'prep' | 'work' | 'rest' | 'finished';

export type CardioActivityId = 'esteira' | 'bike' | 'escada' | 'eliptico' | 'corrida' | 'corda';

export const PREP_SECONDS = 5;
export const AMRAP_PRESETS = [8, 10, 12, 15, 20] as const;

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function clampInt(raw: string, min: number, max: number, fallback: number): number {
  const parsed = parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

export interface BuildHiitSessionParams {
  protocol: HiitProtocol;
  phase: TimerPhase;
  elapsedTotalSec: number;
  currentRound: number;
  totalRounds: number;
  workSeconds: number;
  restSeconds: number;
  emomIntervalSec: number;
  amrapMinutes: number;
  amrapCompletedRounds: number;
  cardioActivityLabel: string;
  distanceKm: string;
  notes: string;
  tr: (pt: string, en: string, es: string) => string;
}

export function buildHiitSessionSummary({
  protocol,
  phase,
  elapsedTotalSec,
  currentRound,
  totalRounds,
  workSeconds,
  restSeconds,
  emomIntervalSec,
  amrapMinutes,
  amrapCompletedRounds,
  cardioActivityLabel,
  distanceKm,
  notes,
  tr,
}: BuildHiitSessionParams): WorkoutSessionSummary {
  const nowIso = new Date().toISOString();
  const durationMinutes = Math.max(1, Math.round(elapsedTotalSec / 60));
  const parsedDist = parseFloat(distanceKm.replace(',', '.'));
  const validDist = Number.isFinite(parsedDist) && parsedDist > 0 ? parsedDist : undefined;

  let splitName = '';
  let completedRoundsCount = 1;
  let detailSummary = '';

  const roundsWord = tr('rounds', 'rounds', 'rondas');

  if (protocol === 'tabata') {
    completedRoundsCount = phase === 'finished' ? totalRounds : Math.max(1, currentRound);
    splitName = `HIIT Tabata · ${completedRoundsCount} ${roundsWord} (${workSeconds}s/${restSeconds}s)`;
    detailSummary = tr(
      `${completedRoundsCount}/${totalRounds} rounds · ${workSeconds}s trabalho / ${restSeconds}s descanso`,
      `${completedRoundsCount}/${totalRounds} rounds · ${workSeconds}s work / ${restSeconds}s rest`,
      `${completedRoundsCount}/${totalRounds} rondas · ${workSeconds}s trabajo / ${restSeconds}s descanso`
    );
  } else if (protocol === 'emom') {
    completedRoundsCount = phase === 'finished' ? totalRounds : Math.max(1, currentRound);
    splitName = `EMOM · ${completedRoundsCount}×${emomIntervalSec}s`;
    detailSummary = tr(
      `${completedRoundsCount} rounds a cada ${emomIntervalSec}s`,
      `${completedRoundsCount} rounds every ${emomIntervalSec}s`,
      `${completedRoundsCount} rondas cada ${emomIntervalSec}s`
    );
  } else if (protocol === 'amrap') {
    completedRoundsCount = Math.max(0, amrapCompletedRounds);
    splitName = `AMRAP ${amrapMinutes}min · ${completedRoundsCount} ${roundsWord}`;
    detailSummary = tr(
      `${completedRoundsCount} rounds completados em ${formatClock(elapsedTotalSec)}`,
      `${completedRoundsCount} rounds completed in ${formatClock(elapsedTotalSec)}`,
      `${completedRoundsCount} rondas completadas en ${formatClock(elapsedTotalSec)}`
    );
  } else {
    splitName = validDist
      ? `Cardio ${cardioActivityLabel} · ${validDist.toFixed(1)} km`
      : `Cardio ${cardioActivityLabel} · ${durationMinutes} min`;
    detailSummary = `${cardioActivityLabel} · ${formatClock(elapsedTotalSec)}${validDist ? ` · ${validDist.toFixed(1)} km` : ''}`;
  }

  const combinedNotes = [detailSummary, notes.trim()].filter(Boolean).join(' — ');
  const storedSetsCount = Math.min(200, Math.max(1, completedRoundsCount));

  return {
    id: `hiit_${Date.now()}`,
    date: nowIso,
    splitName,
    durationMinutes,
    totalSets: completedRoundsCount,
    totalVolumeLoadKg: 0,
    notes: combinedNotes,
    completedExercises: [
      {
        exerciseId: `conditioning_${protocol}`,
        name: splitName,
        muscleGroup: tr('Cardio & Condicionamento', 'Cardio & Conditioning', 'Cardio y Acondicionamiento'),
        sets: Array.from({ length: storedSetsCount }, () => ({
          weight: 0,
          reps:
            protocol === 'cardio'
              ? durationMinutes
              : protocol === 'emom'
              ? emomIntervalSec
              : protocol === 'amrap'
              ? amrapMinutes
              : workSeconds,
        })),
      },
    ],
    updatedAt: nowIso,
  };
}
