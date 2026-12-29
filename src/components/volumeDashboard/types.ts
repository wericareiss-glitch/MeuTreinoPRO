/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MuscleGroup } from '../../types/workout';
import {
  VolumeLandmarks,
  VolumeZoneResult,
  MuscleRoutineContributor,
} from '../../utils/volumeEngine';

export interface VolumeChartEntry {
  key: MuscleGroup;
  name: string;
  fullName: string;
  sets: number;
  directSets: number;
  indirectSets: number;
  effectiveSets: number;
  plannedDirect: number;
  plannedIndirect: number;
  plannedEffective: number;
  plannedDisplay: number;
  plannedZone: VolumeZoneResult;
  contributors: MuscleRoutineContributor[];
  target: number;
  isActive: boolean;
  landmarks: VolumeLandmarks;
  zone: VolumeZoneResult;
  statusLabel: string;
}
