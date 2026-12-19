/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Exercise, MuscleGroup } from '../types/workout';

export type AnatomyViewSide = 'front' | 'back';

export interface TempoRecommendation {
  code: string;
  eccentricSec: number;
  bottomPauseSec: number;
  concentricSec: number;
  topPauseSec: number;
  labelPt: string;
  labelEn: string;
  labelEs: string;
}

export interface ExerciseAnatomyProfile {
  primary: MuscleGroup;
  secondary: MuscleGroup[];
  defaultView: AnatomyViewSide;
  visibleSides: AnatomyViewSide[];
  isCompound: boolean;
  executionSteps: string[];
  tempo: TempoRecommendation;
  breathingPt: string;
  breathingEn: string;
  breathingEs: string;
}

/**
 * Maps each muscle group to its primary anatomical viewing plane.
 * Shoulders and calves appear on both front & back silhouettes, while
 * defaultView determines which silhouette takes primary focus in compact previews.
 */
export const MUSCLE_DEFAULT_VIEW: Record<MuscleGroup, AnatomyViewSide> = {
  quadriceps: 'front',
  chest: 'front',
  shoulders: 'front',
  biceps: 'front',
  abs: 'front',
  back: 'back',
  rear_delts: 'back',
  triceps: 'back',
  glutes: 'back',
  hamstrings: 'back',
  calves: 'back',
};

export const MUSCLE_VISIBLE_SIDES: Record<MuscleGroup, AnatomyViewSide[]> = {
  quadriceps: ['front'],
  chest: ['front'],
  shoulders: ['front', 'back'],
  biceps: ['front'],
  abs: ['front'],
  back: ['back'],
  rear_delts: ['back'],
  triceps: ['back'],
  glutes: ['back'],
  hamstrings: ['back'],
  calves: ['back', 'front'],
};

/**
 * Curated secondary (synergist) muscle map for specific catalog IDs where
 * biomechanical recruitment benefits from exact specification.
 */
const EXPLICIT_SYNERGISTS: Partial<Record<string, MuscleGroup[]>> = {
  // Quadriceps
  quad_extensora: [],
  quad_sissy_squat: [],
  quad_barbell_back_squat: ['glutes', 'back'],
  quad_front_squat_bb: ['glutes', 'abs'],
  quad_hack_reverse: ['glutes', 'hamstrings'],
  quad_bulgarian: ['glutes'],
  quad_walking_lunges: ['glutes'],
  quad_front_foot_elevated_lunge: ['glutes'],
  quad_stepdown: ['glutes'],
  quad_hack: ['glutes'],
  quad_legpress: ['glutes'],
  quad_smith_squat: ['glutes'],
  quad_unilateral_legpress: ['glutes'],
  quad_horizontal_legpress_both: ['glutes'],
  quad_pendulum_machine: ['glutes'],

  // Hamstrings
  ham_seated_curl: ['calves'],
  ham_lying_curl: ['calves'],
  ham_standing_unilateral_curl: ['calves'],
  ham_seated_curl_unilateral: ['calves'],
  ham_cable_leg_curl: ['calves'],
  ham_nordic_curl: ['glutes', 'calves'],
  ham_stiff_barbell: ['glutes', 'back'],
  ham_rdl_dumbbells: ['glutes', 'back'],
  ham_rdl_barbell: ['glutes', 'back'],
  ham_smith_rdl: ['glutes', 'back'],
  ham_single_leg_rdl: ['glutes'],
  ham_deadlift_conventional: ['glutes', 'back', 'quadriceps'],
  ham_sumo_deadlift: ['glutes', 'quadriceps', 'back'],
  ham_trap_bar_deadlift: ['quadriceps', 'glutes', 'back'],
  ham_good_morning: ['glutes', 'back'],

  // Glutes
  glute_hip_thrust: ['hamstrings'],
  glute_smith_hip_thrust: ['hamstrings'],
  glute_machine_hip_thrust: ['hamstrings'],
  glute_single_hip_thrust_db: ['hamstrings'],
  glute_abductor_lean: [],
  glute_abduction_cable_standing: [],
  glute_adductor_machine: ['quadriceps'],
  glute_cable_kickback: ['hamstrings'],
  glute_machine_kickback: ['hamstrings'],
  glute_45_hyperextension: ['hamstrings', 'back'],
  glute_smith_reverse_lunge: ['quadriceps', 'hamstrings'],
  glute_stepup: ['quadriceps'],
  glute_cable_pull_through: ['hamstrings'],

  // Calves
  calf_standing: [],
  calf_seated: [],
  calf_legpress_45: [],
  calf_hack_machine: [],
  calf_horizontal_legpress: [],
  calf_single_db: [],
  calf_donkey_raise: [],
  calf_tibialis_raise: [],

  // Chest
  chest_flat_barbell: ['triceps', 'shoulders'],
  chest_flat_db_press: ['triceps', 'shoulders'],
  chest_incline_barbell: ['shoulders', 'triceps'],
  chest_incline_db: ['shoulders', 'triceps'],
  chest_incline_smith: ['shoulders', 'triceps'],
  chest_machine_press: ['triceps', 'shoulders'],
  chest_incline_machine: ['shoulders', 'triceps'],
  chest_decline_press: ['triceps'],
  chest_dips_weighted: ['triceps', 'shoulders'],
  chest_floor_press_db: ['triceps', 'shoulders'],
  chest_pec_deck: ['shoulders'],
  chest_cable_crossover: ['shoulders'],
  chest_low_to_high_cable: ['shoulders'],
  chest_flat_db_fly: ['shoulders'],
  chest_incline_db_fly: ['shoulders'],

  // Back
  back_lat_pulldown: ['biceps', 'rear_delts'],
  back_neutral_pulldown: ['biceps'],
  back_pullup_wide: ['biceps', 'rear_delts'],
  back_chinup_supinated: ['biceps'],
  back_seated_cable_row: ['biceps', 'rear_delts'],
  back_barbell_bent_row: ['biceps', 'rear_delts', 'hamstrings'],
  back_one_arm_db_row: ['biceps', 'rear_delts'],
  back_chest_supported_row: ['rear_delts', 'biceps'],
  back_t_bar_row: ['biceps', 'rear_delts'],
  back_single_arm_lat_pulldown: ['biceps'],
  back_cable_pullover_rope: ['triceps'],
  back_pullover_db: ['chest', 'triceps'],
  back_seal_row: ['rear_delts', 'biceps'],
  back_shrug_barbell: ['shoulders'],

  // Shoulders
  sh_military_press_barbell: ['triceps', 'abs'],
  sh_seated_db_press: ['triceps'],
  sh_machine_shoulder_press: ['triceps'],
  sh_smith_overhead_press: ['triceps'],
  sh_arnold_press: ['triceps'],
  sh_db_lateral: [],
  sh_cable_lateral: [],
  sh_machine_lateral_raise: [],
  sh_incline_lateral_db: [],
  sh_front_raise_cable_db: [],
  sh_upright_row_wide: ['back', 'biceps'],
  sh_rotator_cuff_external: ['rear_delts'],

  // Rear Delts
  rear_pecdeck_reverse: ['back'],
  rear_facepull: ['back'],
  rear_cross_cable_reverse_fly: ['back'],
  rear_bent_over_db: ['back'],
  rear_single_arm_cable_rear: [],
  rear_wide_elbow_row: ['back', 'biceps'],

  // Triceps
  tri_jm_press_close_grip: ['chest', 'shoulders'],
  tri_dip_machine: ['chest', 'shoulders'],
  tri_pushdown_rope: [],
  tri_cable_pushdown_vbar: [],
  tri_ez_bar_skullcrusher: [],
  tri_skullcrusher_db: [],
  tri_overhead_cable: [],
  tri_db_overhead_single: [],
  tri_cross_body_cable: [],
  tri_kickback_cable_db: [],

  // Biceps
  bi_ez_bar_standing_curl: [],
  bi_incline_curl: [],
  bi_preacher_machine: [],
  bi_preacher_curl_ez: [],
  bi_hammer_db: [],
  bi_cable_rope_hammer: [],
  bi_cable_behind_back: [],
  bi_concentration_curl: [],
  bi_spider_curl_db: [],
  bi_high_cable_curl: [],
  bi_zottman_curl: [],
  bi_reverse_curl_forearm: [],
  bi_wrist_curl: [],

  // Abs
  abs_machine_crunch: [],
  abs_cable_crunch: [],
  abs_hanging_raise: ['quadriceps'],
  abs_declined_crunch: [],
  abs_ab_wheel_rollout: ['shoulders', 'back'],
  abs_pallof_press: ['shoulders'],
  abs_woodchopper_cable: ['shoulders'],
  abs_plank_weighted: ['shoulders', 'glutes'],
  abs_cable_oblique_crunch: [],
};

const VALID_MUSCLES = new Set<MuscleGroup>([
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
]);

function normalizeText(value: string | undefined | null): string {
  return (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Fallback heuristic inference for custom or newly imported exercises.
 */
function inferSecondaryMuscles(exercise: Exercise, primary: MuscleGroup): MuscleGroup[] {
  const explicit = EXPLICIT_SYNERGISTS[exercise.id];
  if (explicit) {
    return explicit.filter((m) => m !== primary && VALID_MUSCLES.has(m));
  }

  const text = normalizeText(`${exercise.name} ${exercise.target} ${exercise.bio}`);
  const isExplicitIsolation =
    exercise.category === 'isolation' ||
    /\b(isolad|isolation|aislamiento|extensora|flexora|curl|rosca|crucifixo|fly|pec deck|peck deck|elevacao lateral|lateral raise|kickback|coice|abdu|adut|crunch|panturrilha|calf|tibial)\b/.test(
      text
    );

  const inferred: MuscleGroup[] = [];

  switch (primary) {
    case 'chest':
      if (/\b(supino|press|dip|paralela|flexao|push ?up)\b/.test(text)) {
        inferred.push('triceps', 'shoulders');
      } else {
        inferred.push('shoulders');
      }
      break;
    case 'back':
      if (/\b(pullover|pulldown reto|straight arm)\b/.test(text)) {
        inferred.push('triceps');
      } else if (/\b(encolhimento|shrug)\b/.test(text)) {
        inferred.push('shoulders');
      } else {
        inferred.push('biceps', 'rear_delts');
      }
      break;
    case 'quadriceps':
      if (!isExplicitIsolation) {
        inferred.push('glutes');
        if (/\b(agachamento livre|back squat|sentadilla)\b/.test(text)) {
          inferred.push('back');
        }
      }
      break;
    case 'hamstrings':
      if (/\b(stiff|rdl|terra|deadlift|peso muerto|good morning)\b/.test(text)) {
        inferred.push('glutes', 'back');
      } else if (/\b(flexora|leg curl|nordic)\b/.test(text)) {
        inferred.push('calves');
      }
      break;
    case 'glutes':
      if (/\b(afundo|lunge|step|zancada|bulgaro|agachamento)\b/.test(text)) {
        inferred.push('quadriceps', 'hamstrings');
      } else if (!/\b(abdu|adut)\b/.test(text)) {
        inferred.push('hamstrings');
      }
      break;
    case 'shoulders':
      if (/\b(desenvolvimento|press|ohp|militar|arnold)\b/.test(text)) {
        inferred.push('triceps');
      } else if (/\b(remada alta|upright row)\b/.test(text)) {
        inferred.push('back', 'biceps');
      } else if (/\b(manguito|rotacao externa|external rotation)\b/.test(text)) {
        inferred.push('rear_delts');
      }
      break;
    case 'rear_delts':
      inferred.push('back');
      break;
    case 'triceps':
      if (/\b(supino|bench|mergulho|dip|paralela)\b/.test(text)) {
        inferred.push('chest', 'shoulders');
      }
      break;
    case 'biceps':
      if (/\b(chin ?up|barra fixa)\b/.test(text)) {
        inferred.push('back');
      }
      break;
    case 'abs':
      if (/\b(prancha|plank|roda|rollout|pallof)\b/.test(text)) {
        inferred.push('shoulders');
      }
      break;
    case 'calves':
      break;
  }

  return Array.from(new Set(inferred)).filter((m) => m !== primary && VALID_MUSCLES.has(m));
}

/**
 * Splits a dense execution cue string into crisp, scannable numbered steps.
 */
export function parseExecutionSteps(cue: string | undefined | null): string[] {
  const trimmed = (cue || '').trim();
  if (!trimmed) return [];

  // Split by sentence-ending punctuation followed by whitespace, preserving abbreviations like "1s." or "30°"
  const rawParts = trimmed
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim().replace(/\s+/g, ' '))
    .filter((part) => part.length > 0);

  if (rawParts.length <= 1) {
    return rawParts;
  }

  // Merge ultra-short fragments (e.g. "< 14 chars") with the next/previous step
  const steps: string[] = [];
  for (const part of rawParts) {
    if (steps.length > 0 && part.length < 14) {
      steps[steps.length - 1] = `${steps[steps.length - 1]} ${part}`;
    } else {
      steps.push(part);
    }
  }
  return steps;
}

/**
 * Derives a recommended eccentric-pause-concentric-pause tempo from the exercise's resistance profile.
 */
export function getRecommendedTempo(profile: string | undefined | null): TempoRecommendation {
  const norm = normalizeText(profile);

  if (/isometri|prancha|plank|anti-rotac/.test(norm)) {
    return {
      code: '2-2-2-0',
      eccentricSec: 2,
      bottomPauseSec: 2,
      concentricSec: 2,
      topPauseSec: 0,
      labelPt: 'Controle isométrico sustentado',
      labelEn: 'Sustained isometric control',
      labelEs: 'Control isométrico sostenido',
    };
  }

  if (/alongament|estirament|lengthened|excentric|nordic/.test(norm)) {
    return {
      code: '3-1-1-0',
      eccentricSec: 3,
      bottomPauseSec: 1,
      concentricSec: 1,
      topPauseSec: 0,
      labelPt: '3s descida · 1s alongado · 1s subida',
      labelEn: '3s lower · 1s stretched · 1s lift',
      labelEs: '3s bajada · 1s estirado · 1s subida',
    };
  }

  if (/encurtament|pico|shortened|acortament|contrac/.test(norm)) {
    return {
      code: '2-0-1-1',
      eccentricSec: 2,
      bottomPauseSec: 0,
      concentricSec: 1,
      topPauseSec: 1,
      labelPt: '2s volta · 1s subida · 1s pico contraído',
      labelEn: '2s return · 1s lift · 1s peak squeeze',
      labelEs: '2s retorno · 1s subida · 1s pausa pico',
    };
  }

  if (/tensao continua|tensão continua|constant tension|cabo|suave/.test(norm)) {
    return {
      code: '2-0-2-0',
      eccentricSec: 2,
      bottomPauseSec: 0,
      concentricSec: 2,
      topPauseSec: 0,
      labelPt: '2s excêntrica · 2s concêntrica contínua',
      labelEn: '2s eccentric · 2s continuous concentric',
      labelEs: '2s excéntrica · 2s concéntrica continua',
    };
  }

  return {
    code: '2-1-1-0',
    eccentricSec: 2,
    bottomPauseSec: 1,
    concentricSec: 1,
    topPauseSec: 0,
    labelPt: '2s controle · 1s pausa · 1s explosivo',
    labelEn: '2s control · 1s pause · 1s explosive',
    labelEs: '2s control · 1s pausa · 1s explosivo',
  };
}

function getBreathingGuidance(primary: MuscleGroup, isCompound: boolean): {
  pt: string;
  en: string;
  es: string;
} {
  if (primary === 'abs') {
    return {
      pt: 'Expire totalmente ao contrair o abdômen para esvaziar o diafragma e maximizar o encurtamento.',
      en: 'Exhale fully as you contract your abs to empty the diaphragm and maximize shortening.',
      es: 'Exhala por completo al contraer el abdomen para vaciar el diafragma y maximizar el acortamiento.',
    };
  }

  if (isCompound) {
    return {
      pt: 'Inspire no abdômen (bracing) antes da descida, mantenha o tronco firme na reversão e expire ao vencer a carga.',
      en: 'Breathe into your belly (brace) before lowering, stay tight at the bottom, and exhale through the drive.',
      es: 'Inhala hacia el abdomen (bracing) antes de bajar, mantén firmeza abajo y exhala al vencer la carga.',
    };
  }

  return {
    pt: 'Inspire controlando a fase excêntrica e expire de forma constante durante a contração muscular.',
    en: 'Inhale smoothly during the controlled lowering phase and exhale steadily during contraction.',
    es: 'Inhala controlando la fase excéntrica y exhala de forma constante durante la contracción.',
  };
}

export function getExerciseAnatomy(exercise: Exercise): ExerciseAnatomyProfile {
  const primary: MuscleGroup = VALID_MUSCLES.has(exercise.muscleKey)
    ? exercise.muscleKey
    : 'chest';
  const secondary = inferSecondaryMuscles(exercise, primary);
  const defaultView = MUSCLE_DEFAULT_VIEW[primary];

  const sideSet = new Set<AnatomyViewSide>(MUSCLE_VISIBLE_SIDES[primary]);
  for (const sec of secondary) {
    for (const side of MUSCLE_VISIBLE_SIDES[sec]) {
      sideSet.add(side);
    }
  }
  const visibleSides: AnatomyViewSide[] =
    defaultView === 'front'
      ? (['front', 'back'] as AnatomyViewSide[]).filter((s) => sideSet.has(s))
      : (['back', 'front'] as AnatomyViewSide[]).filter((s) => sideSet.has(s));

  const isCompound = secondary.length > 0 || exercise.category === 'compound';
  const executionSteps = parseExecutionSteps(exercise.cue);
  const tempo = getRecommendedTempo(exercise.profile);
  const breathing = getBreathingGuidance(primary, isCompound);

  return {
    primary,
    secondary,
    defaultView,
    visibleSides,
    isCompound,
    executionSteps,
    tempo,
    breathingPt: breathing.pt,
    breathingEn: breathing.en,
    breathingEs: breathing.es,
  };
}
