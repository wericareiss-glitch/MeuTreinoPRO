/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type MuscleGroup = 
  | 'quadriceps'
  | 'hamstrings'
  | 'glutes'
  | 'calves'
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'rear_delts'
  | 'triceps'
  | 'biceps'
  | 'abs';

export type EquipmentRequirement = 'full_gym' | 'cables_free' | 'dumbbells_only';

export interface Exercise {
  id: string;
  name: string;
  category: string;
  muscleKey: MuscleGroup;
  equip: EquipmentRequirement[];
  profile: string;
  stability: 'Máxima' | 'Alta' | 'Média' | 'Livre';
  target: string;
  bio: string;
  cue: string;
  notes?: string;
  isCustom?: boolean;
}

export type WeightUnit = 'kg' | 'lb';

export interface ExerciseGoal {
  exerciseName: string;
  targetWeightKg?: number;
  targetReps?: number;
  target1RMKg?: number;
  achievedAt?: string;
  updatedAt: string;
}

export interface AchievedGoalMilestone {
  id: string;
  exerciseName: string;
  goalLabel: string;
  targetWeightKg?: number;
  targetReps?: number;
  target1RMKg?: number;
  achievedWeightKg?: number;
  achievedReps?: number;
  achievedAt: string;
}

export type SplitOption = 
  | 'fullbody' 
  | 'upper_lower' 
  | 'ppl' 
  | 'abcde' 
  | 'upper' 
  | 'lower' 
  | 'push' 
  | 'pull' 
  | 'legs';
export type StrategyOption = 'single' | 'synergy';
export type PeriodizationStrategy = 'hypertrophy' | 'strength' | 'metabolic';
export type LevelOption = 'beginner' | 'intermediate' | 'advanced';
export type GenderOption = 'male' | 'female';
export type FocusOption = 'glutes' | 'strength' | 'v_taper' | 'balanced';

export interface PeriodizationPhaseConfig {
  id: PeriodizationStrategy;
  label: string;
  shortLabel: string;
  repRange: string;
  repBadge: string;
  restRecommended: number;
  intensityPct: string;
  stimulus: string;
}

export const PERIODIZATION_PHASES: Record<PeriodizationStrategy, PeriodizationPhaseConfig> = {
  strength: {
    id: 'strength',
    label: 'Fase de Força Pura',
    shortLabel: 'Força',
    repRange: '3-5',
    repBadge: '3-5 reps',
    restRecommended: 120,
    intensityPct: '85–92% 1RM',
    stimulus: 'Tensão Neural & Recrutamento Miofibrilar Máximo',
  },
  hypertrophy: {
    id: 'hypertrophy',
    label: 'Fase de Hipertrofia',
    shortLabel: 'Hipertrofia',
    repRange: '8-12',
    repBadge: '8-12 reps',
    restRecommended: 75,
    intensityPct: '70–80% 1RM',
    stimulus: 'Tensão Mecânica Ótima & Volume Efetivo',
  },
  metabolic: {
    id: 'metabolic',
    label: 'Fase Metabólica',
    shortLabel: 'Metabólico',
    repRange: '15+',
    repBadge: '15+ reps',
    restRecommended: 45,
    intensityPct: '55–65% 1RM',
    stimulus: 'Estresse Metabólico, Pump & Densidade Sarcoplasmática',
  },
};

export type SetType = 'working' | 'warmup' | 'drop' | 'failure';

export interface WorkoutItem {
  id: string;
  muscleKey: MuscleGroup;
  exercise: Exercise;
  sets: number;
  reps: string;
  rest: number;
  tagRole?: string;
  supersetGroup?: string;
}

export interface GeneratedWorkoutRoutine {
  id: string;
  letter: string;
  name: string;
  subtitle: string;
  split: SplitOption;
  muscleGroups: MuscleGroup[];
  items: WorkoutItem[];
  totalSets: number;
  estimatedMinutes: number;
  isCustom?: boolean;
  periodizationStrategy?: PeriodizationStrategy;
  order?: number;
  version?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface SetData {
  weight: string;
  reps: string;
  done: boolean;
  setType?: SetType;
  timestamp?: number;
}

export type WorkoutLogs = Record<string, SetData>;

export interface WorkoutSessionSummary {
  id: string;
  date: string;
  splitName: string;
  routineId?: string;
  durationMinutes?: number;
  totalSets: number;
  totalVolumeLoadKg: number;
  notes?: string;
  completedExercises: {
    exerciseId?: string;
    name: string;
    muscleKey?: MuscleGroup;
    muscleGroup: string;
    sets: { weight: number; reps: number; setType?: SetType }[];
  }[];
  updatedAt?: string;
}

export interface CardioSession {
  id: string;
  date: string;
  durationSeconds: number;
  type: 'esteira' | 'bike' | 'escada' | 'eliptico' | 'corrida_rua' | 'caminhada';
  distanceKm?: number;
  calories?: number;
  avgHeartRate?: number;
  intensity?: 'leve' | 'moderado' | 'intenso' | 'hiit';
  notes?: string;
}

export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'heavy' | 'athlete';
export type NutritionGoal = 'cutting' | 'cutting_aggressive' | 'maintenance' | 'bulking_clean' | 'bulking_aggressive';

export interface NutritionPlan {
  tmb: number; // Taxa Metabólica Basal
  tdee: number; // Gasto Energético Total
  targetCalories: number;
  goal: NutritionGoal;
  activityLevel: ActivityLevel;
  age: number;
  bodyFatPercent?: number;
  proteinGrams: number;
  proteinPerKg: number;
  carbsGrams: number;
  fatsGrams: number;
  fatsPerKg: number;
  waterMl: number;
  calculatedAt: string;
}

export interface UserProfile {
  id: string;
  username: string;
  name: string;
  email?: string;
  password: string;
  weightKg: number;
  heightM: number;
  age?: number;
  bodyFatPercent?: number;
  gender?: GenderOption;
  level?: LevelOption;
  focus?: FocusOption;
  periodizationStrategy?: PeriodizationStrategy;
  frequency?: number; // 2, 3, 4, 5, 6 days per week
  preferredSplit?: SplitOption;
  equip?: EquipmentRequirement;
  restSeconds?: number;
  exercisesPerMuscle?: 1 | 2; // 1 = 1 exercício por músculo, 2 = Base + Complementar
  weeklyBudget: number; // e.g. 80, 96, 120, 144, 160, 192 sets
  muscleBudgets: Record<MuscleGroup, number>; // sets allocated per muscle group
  nutritionPlan?: NutritionPlan;
  customExercises?: Exercise[];
  exerciseGoals?: Record<string, ExerciseGoal>;
  achievedGoals?: AchievedGoalMilestone[];
  weightUnit?: WeightUnit;
  isVisitor?: boolean; // Se o atleta entrou como visitante
  createdAt: string;
  updatedAt?: string;
}

export interface BodyMeasurement {
  id: string;
  date: string;
  weightKg: number;
  waistCm?: number;
  chestCm?: number;
  armsCm?: number;
  thighsCm?: number;
  calvesCm?: number;
  hipsCm?: number;
  bodyFatPercent?: number;
  photoFront?: string; // base64
  photoBack?: string;  // base64
  photoSide?: string;  // base64
  notes?: string;
  updatedAt?: string;
}

export interface ProgressionSuggestion {
  exerciseId: string;
  exerciseName: string;
  currentWeight: number;
  suggestedWeight: number;
  suggestedReps: string;
  suggestedRestSeconds: number;
  status: 'progress' | 'maintain' | 'deload' | 'plateau' | 'baseline';
  reason: string;
  actionText: string;
  sessionsAnalyzed?: number;
  trendDelta1RMKg?: number;
  lastSessionAllFailure?: boolean;
}
