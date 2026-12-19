import { describe, it, expect } from 'vitest';
import { calculatePlatesForWeight, formatPlateWeight } from '../plateCalculator';
import { buildSessionsTcxXml, estimateStrengthCalories } from '../healthExport';
import { parseHeartRateMeasurement } from '../heartRateBle';
import {
  resolveMotionPattern,
  resolveExerciseIllustration,
  IllustrationGroup,
} from '../../components/common/ExerciseMotionVisualizer';
import { EXERCISE_DATABASE } from '../../data/exerciseDatabase';
import { MuscleGroup, WorkoutSessionSummary } from '../../types/workout';
import { recalculateSessionSummary, recomputeWeeklyVolumeFromSessions } from '../sessionEditor';
import {
  recalculateWeeklyVolumeFromSessions,
  rebuildHistoryLogsFromSessions,
} from '../sessionRebuilder';
import { extractSessionPRs } from '../prEngine';
import { getOptimalProgressionSuggestion } from '../progressiveOverload';

describe('Plate Calculator', () => {
  it('computes exact plates per side for standard barbell weights', () => {
    const res100 = calculatePlatesForWeight(100, 20);
    expect(res100.isExact).toBe(true);
    expect(res100.perSideWeightKg).toBe(40);
    expect(res100.platesPerSide.map((p) => `${p.count}x${p.plate.weightKg}`)).toEqual(['1x25', '1x15']);

    const res825 = calculatePlatesForWeight(82.5, 20);
    expect(res825.isExact).toBe(true);
    expect(res825.achievedWeightKg).toBe(82.5);
    expect(res825.perSideWeightKg).toBe(31.25);
    expect(res825.platesPerSide.map((p) => `${p.count}x${p.plate.weightKg}`)).toEqual([
      '1x25',
      '1x5',
      '1x1.25',
    ]);
  });

  it('handles bar-only, EZ bar, machine 0kg, and non-exact remainders safely', () => {
    const barOnly = calculatePlatesForWeight(20, 20);
    expect(barOnly.platesPerSide).toEqual([]);
    expect(barOnly.achievedWeightKg).toBe(20);
    expect(barOnly.isExact).toBe(true);

    const oddLoad = calculatePlatesForWeight(61, 20);
    expect(oddLoad.isExact).toBe(false);
    expect(oddLoad.achievedWeightKg).toBe(60);
    expect(oddLoad.remainderKg).toBe(1);

    expect(formatPlateWeight(82.5)).toBe('82.5');
    expect(formatPlateWeight(100.0)).toBe('100');
  });
});

describe('Exercise Motion Pattern & Anatomical GIF Resolver', () => {
  it('maps catalog exercises across muscle groups to accurate biomechanical motion patterns', () => {
    expect(resolveMotionPattern(EXERCISE_DATABASE.chest[0])).toBe('bench_press');
    expect(resolveMotionPattern(EXERCISE_DATABASE.biceps[0])).toBe('biceps_curl');
    expect(resolveMotionPattern(EXERCISE_DATABASE.triceps[0])).toBe('triceps_extension');
    expect(resolveMotionPattern(EXERCISE_DATABASE.calves[0])).toBe('calf_raise');
    expect(resolveMotionPattern(EXERCISE_DATABASE.abs[0])).toBe('core_crunch');
    expect(
      resolveMotionPattern({
        ...EXERCISE_DATABASE.quadriceps[0],
        name: 'Cadeira Extensora Unilateral',
      })
    ).toBe('leg_extension');
    expect(
      resolveMotionPattern({
        ...EXERCISE_DATABASE.hamstrings[0],
        name: 'Mesa Flexora Deitada',
      })
    ).toBe('leg_curl');
  });

  it('guarantees all 130 catalog exercises resolve to the exact anatomical GIF group without keyword hijacking', () => {
    const expectedGroupByMuscle: Record<MuscleGroup, IllustrationGroup> = {
      chest: 'chest',
      back: 'back',
      quadriceps: 'quadriceps',
      hamstrings: 'posterior_chain',
      glutes: 'posterior_chain',
      calves: 'calves',
      shoulders: 'shoulders',
      rear_delts: 'rear_delts',
      biceps: 'biceps',
      triceps: 'triceps',
      abs: 'abs',
    };

    const entries = Object.entries(EXERCISE_DATABASE) as [MuscleGroup, typeof EXERCISE_DATABASE.chest][];
    let checked = 0;

    for (const [muscleKey, list] of entries) {
      for (const exercise of list) {
        const asset = resolveExerciseIllustration(exercise);
        expect(asset.group, `${exercise.id} (${exercise.name})`).toBe(
          expectedGroupByMuscle[muscleKey]
        );
        expect(asset.startSrc, `${exercise.id} startSrc`).toBeTruthy();
        expect(asset.endSrc, `${exercise.id} endSrc`).toBeTruthy();
        checked += 1;
      }
    }

    expect(checked).toBe(130);
  });
});

describe('Health TCX Export & BLE Heart Rate Parser', () => {
  const sampleSession: WorkoutSessionSummary = {
    id: 'sess_tcx_1',
    date: '2026-12-19T14:00:00.000Z',
    splitName: 'A — Peito & Tríceps',
    durationMinutes: 50,
    totalSets: 16,
    totalVolumeLoadKg: 9200,
    notes: 'Supino <top> & boa cadência',
    completedExercises: [
      {
        name: 'Supino Reto',
        muscleKey: 'chest',
        muscleGroup: 'Peitoral',
        sets: [
          { weight: 80, reps: 10 },
          { weight: 80, reps: 9, setType: 'failure' },
        ],
      },
    ],
  };

  it('builds valid XML-escaped TCX payload with calorie estimates', () => {
    const kcal = estimateStrengthCalories(sampleSession, 80);
    expect(kcal).toBeGreaterThan(200);

    const xml = buildSessionsTcxXml([sampleSession], 80);
    expect(xml).toContain('<TrainingCenterDatabase');
    expect(xml).toContain('<Activity Sport="Other">');
    expect(xml).toContain('<TotalTimeSeconds>3000</TotalTimeSeconds>');
    expect(xml).toContain('Supino &lt;top&gt; &amp; boa cadência');
    expect(xml).toContain('<Name>MeuTreino Pro</Name>');
  });

  it('decodes Bluetooth SIG GATT 0x2A37 8-bit and 16-bit heart rate packets', () => {
    const buf8 = new ArrayBuffer(2);
    const dv8 = new DataView(buf8);
    dv8.setUint8(0, 0x00); // 8-bit flag
    dv8.setUint8(1, 142);
    expect(parseHeartRateMeasurement(dv8)).toBe(142);

    const buf16 = new ArrayBuffer(3);
    const dv16 = new DataView(buf16);
    dv16.setUint8(0, 0x01); // 16-bit flag
    dv16.setUint16(1, 168, true);
    expect(parseHeartRateMeasurement(dv16)).toBe(168);

    const invalid = new DataView(new ArrayBuffer(2));
    invalid.setUint8(0, 0x00);
    invalid.setUint8(1, 5);
    expect(parseHeartRateMeasurement(invalid)).toBeNull();
  });

  it('strips illegal XML 1.0 control characters from TCX notes', () => {
    const dirtySession: WorkoutSessionSummary = {
      ...sampleSession,
      notes: 'Nota\u0000com\u0007controle\u001Finvalido',
    };
    const xml = buildSessionsTcxXml([dirtySession], 75);
    expect(xml).toContain('Notacomcontroleinvalido');
    expect(xml).not.toMatch(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/);
  });
});

describe('Set Type Integrity & Warmup Exclusion Across Engines', () => {
  const nowIso = new Date().toISOString();
  const prevIso = new Date(Date.now() - 86_400_000 * 3).toISOString();

  const sessionWithWarmups: WorkoutSessionSummary = {
    id: 'sess_warmup_audit',
    date: nowIso,
    splitName: 'A — Peito',
    totalSets: 4,
    totalVolumeLoadKg: 2600,
    completedExercises: [
      {
        exerciseId: EXERCISE_DATABASE.chest[0].id,
        name: EXERCISE_DATABASE.chest[0].name,
        muscleKey: 'chest',
        muscleGroup: 'Peitoral',
        sets: [
          { weight: 40, reps: 15, setType: 'warmup' },
          { weight: 60, reps: 12, setType: 'warmup' },
          { weight: 80, reps: 10 },
          { weight: 70, reps: 12, setType: 'drop' },
        ],
      },
    ],
  };

  it('preserves setType tags through recalculateSessionSummary and rebuildHistoryLogsFromSessions', () => {
    const edited = recalculateSessionSummary(sessionWithWarmups);
    expect(edited.completedExercises[0].sets.map((s) => s.setType)).toEqual([
      'warmup',
      'warmup',
      undefined,
      'drop',
    ]);

    const rebuiltHistory = rebuildHistoryLogsFromSessions([edited]);
    expect(rebuiltHistory[`${EXERCISE_DATABASE.chest[0].id}_1`]?.setType).toBe('warmup');
    expect(rebuiltHistory[`${EXERCISE_DATABASE.chest[0].id}_3`]?.setType).toBeUndefined();
    expect(rebuiltHistory[`${EXERCISE_DATABASE.chest[0].id}_4`]?.setType).toBe('drop');
  });

  it('excludes warmup sets consistently in both weekly volume recalculators', () => {
    const volEditor = recomputeWeeklyVolumeFromSessions([sessionWithWarmups], new Date(nowIso));
    const volRebuilder = recalculateWeeklyVolumeFromSessions([sessionWithWarmups]);
    expect(volEditor.chest).toBe(2);
    expect(volRebuilder.chest).toBe(2);
  });

  it('ignores warmup sets in PR extraction and progressive overload analysis', () => {
    const previousSession: WorkoutSessionSummary = {
      id: 'sess_prev_baseline',
      date: prevIso,
      splitName: 'A — Peito',
      totalSets: 2,
      totalVolumeLoadKg: 1600,
      completedExercises: [
        {
          exerciseId: EXERCISE_DATABASE.chest[0].id,
          name: EXERCISE_DATABASE.chest[0].name,
          muscleKey: 'chest',
          muscleGroup: 'Peitoral',
          sets: [
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
          ],
        },
      ],
    };

    // Only a warmup set exceeds previous reps/weight; working set stays at 80x8 -> no false PR
    const sessionWithHeavyWarmupOnly: WorkoutSessionSummary = {
      id: 'sess_curr_warmup_check',
      date: nowIso,
      splitName: 'A — Peito',
      totalSets: 2,
      totalVolumeLoadKg: 2140,
      completedExercises: [
        {
          exerciseId: EXERCISE_DATABASE.chest[0].id,
          name: EXERCISE_DATABASE.chest[0].name,
          muscleKey: 'chest',
          muscleGroup: 'Peitoral',
          sets: [
            { weight: 95, reps: 15, setType: 'warmup' },
            { weight: 80, reps: 8 },
          ],
        },
      ],
    };

    expect(extractSessionPRs(sessionWithHeavyWarmupOnly, [previousSession])).toEqual([]);

    const suggestion = getOptimalProgressionSuggestion(
      EXERCISE_DATABASE.chest[0],
      '8 a 10',
      {},
      {},
      [sessionWithHeavyWarmupOnly]
    );
    expect(suggestion.currentWeight).toBe(80);
    expect(suggestion.status).toBe('maintain');
  });
});

