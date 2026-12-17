/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Lightweight muscle display names & split mappings decoupled from the full exercise catalog.
 */

import { MuscleGroup, SplitOption } from '../types/workout';

export const MUSCLE_NAMES: Record<MuscleGroup, string> = {
  quadriceps: 'Quadríceps',
  hamstrings: 'Isquiotibiais',
  glutes: 'Glúteos',
  calves: 'Panturrilhas',
  chest: 'Peitoral',
  back: 'Costas / Dorsal',
  shoulders: 'Deltoide Lateral',
  rear_delts: 'Deltoide Posterior',
  triceps: 'Tríceps',
  biceps: 'Bíceps',
  abs: 'Abdómen & Core',
};

export const SPLIT_MUSCLES: Record<SplitOption, MuscleGroup[]> = {
  fullbody: ['quadriceps', 'hamstrings', 'glutes', 'chest', 'back', 'shoulders', 'rear_delts', 'triceps', 'biceps', 'calves', 'abs'],
  upper_lower: ['chest', 'back', 'shoulders', 'rear_delts', 'triceps', 'biceps', 'quadriceps', 'hamstrings', 'glutes', 'calves', 'abs'],
  ppl: ['chest', 'shoulders', 'triceps', 'back', 'rear_delts', 'biceps', 'quadriceps', 'hamstrings', 'glutes', 'calves', 'abs'],
  abcde: ['chest', 'back', 'quadriceps', 'hamstrings', 'glutes', 'shoulders', 'rear_delts', 'biceps', 'triceps', 'calves', 'abs'],
  upper: ['chest', 'back', 'shoulders', 'rear_delts', 'triceps', 'biceps'],
  lower: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'abs'],
  push: ['chest', 'shoulders', 'triceps'],
  pull: ['back', 'rear_delts', 'biceps'],
  legs: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'abs'],
};
