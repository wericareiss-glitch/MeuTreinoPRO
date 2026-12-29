/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WorkoutLogs } from '../../types/workout';

/**
 * Parses numeric strings supporting both dot (22.5) and Brazilian comma (22,5) decimal separators.
 */
export function parseDecimalNumber(val: string | number | undefined | null): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : NaN;
  if (typeof val !== 'string') return NaN;
  const normalized = val.trim().replace(',', '.');
  if (!normalized) return NaN;
  return parseFloat(normalized);
}

/**
 * Calculates total Volume Load (Sets * Reps * Weight in kg) for completed sets
 */
export function calculateVolumeLoad(logs: WorkoutLogs): number {
  let totalVolume = 0;
  Object.values(logs).forEach((entry) => {
    if (entry.done && entry.setType !== 'warmup') {
      const w = parseDecimalNumber(entry.weight) || 0;
      const r = parseInt(entry.reps, 10) || 0;
      if (w > 0 && r > 0) {
        totalVolume += w * r;
      }
    }
  });
  return Math.round(totalVolume);
}

/**
 * Estimates 1RM (One Rep Max) using standard Epley formula
 */
export function calculate1RM(
  weight: string | number,
  reps: string | number
): number | null {
  const w = parseDecimalNumber(weight);
  const r = typeof reps === 'number' ? reps : parseInt(reps, 10);
  if (isNaN(w) || isNaN(r) || w <= 0 || r <= 0) return null;

  if (r <= 1) return Math.round(w * 10) / 10;
  const cappedReps = Math.min(r, 30);
  const est = w * (1 + cappedReps / 30);
  return Math.round(est * 10) / 10;
}

/**
 * Estimates 6RM (~85% of 1RM) for hypertrophy working weight calibration
 */
export function calculate6RM(
  weight: string | number,
  reps: string | number
): number | null {
  const oneRm = calculate1RM(weight, reps);
  if (!oneRm || oneRm <= 0) return null;
  const sixRm = oneRm / (1 + 6 / 30);
  return Math.round(sixRm * 2) / 2;
}

/**
 * Estimates recommended weight for the next set based on current weight and reps
 */
export function estimateNextSetWeight(
  currentWeight: number,
  currentReps: number,
  targetReps = currentReps
): number | null {
  const oneRm = calculate1RM(currentWeight, currentReps);
  if (!oneRm || oneRm <= 0) return null;
  const safeTargetReps = Number.isFinite(targetReps)
    ? Math.min(30, Math.max(1, targetReps))
    : Math.min(30, Math.max(1, currentReps));
  const nextWeight = oneRm / (1 + safeTargetReps / 30);
  return Math.round(nextWeight * 2) / 2;
}

/**
 * Returns the Unix timestamp (ms) for Monday 00:00:00.000 of the current calendar week (local time).
 * Used uniformly across WorkoutContext, cloud sync, and notifications so weekly volume always matches.
 */
export function getStartOfCurrentWeekMs(referenceDate: Date = new Date()): number {
  const start = new Date(referenceDate);
  const day = start.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  start.setDate(start.getDate() + diffToMonday);
  start.setHours(0, 0, 0, 0);
  return start.getTime();
}
