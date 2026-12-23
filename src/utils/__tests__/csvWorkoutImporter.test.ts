// @vitest-environment happy-dom
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  parseCsvRows,
  detectCsvSource,
  inferMuscleGroupFromName,
  parseWorkoutHistoryCsv,
} from '../csvWorkoutImporter';

describe('csvWorkoutImporter', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('parses RFC-4180 CSV rows with quoted commas and semicolon delimiters', () => {
    const commaCsv = 'Date,Workout Name,Exercise Name,Weight,Reps\n2026-02-10 18:00:00,"Push, Day A","Bench Press (Barbell)",80,8';
    const rows = parseCsvRows(commaCsv);
    expect(rows).toHaveLength(2);
    expect(rows[1][1]).toBe('Push, Day A');
    expect(rows[1][2]).toBe('Bench Press (Barbell)');

    const semiCsv = 'Date;Workout Name;Exercise Name;Weight;Reps\n2026-02-10 18:00:00;Upper A;Lat Pulldown;60;10';
    const semiRows = parseCsvRows(semiCsv);
    expect(semiRows).toHaveLength(2);
    expect(semiRows[1][2]).toBe('Lat Pulldown');
  });

  it('imports Strong CSV workouts with set types, duration, and excludes warmups from working totals', () => {
    const strongCsv = [
      'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Notes,Workout Notes',
      '2026-01-15 18:00:00,Push A,1h 10m,Bench Press (Barbell),W,40,12,,Great session',
      '2026-01-15 18:00:00,Push A,1h 10m,Bench Press (Barbell),1,80,8,,Great session',
      '2026-01-15 18:00:00,Push A,1h 10m,Bench Press (Barbell),F,80,7,,Great session',
      '2026-01-15 18:00:00,Push A,1h 10m,Triceps Pushdown (Cable),D,30,12,,Great session',
    ].join('\n');

    const preview = parseWorkoutHistoryCsv(strongCsv);
    expect(preview.error).toBeUndefined();
    expect(preview.source).toBe('strong');
    expect(preview.detectedUnit).toBe('kg');
    expect(preview.totalParsedSessions).toBe(1);
    expect(preview.newSessions).toHaveLength(1);

    const session = preview.newSessions[0];
    expect(session.splitName).toBe('Push A');
    expect(session.durationMinutes).toBe(70);
    expect(session.notes).toBe('Great session');
    expect(session.totalSets).toBe(3); // excludes warmup
    // 80*8 + 80*7 + 30*12 = 640 + 560 + 360 = 1560
    expect(session.totalVolumeLoadKg).toBe(1560);
    expect(session.completedExercises[0].muscleKey).toBe('chest');
    expect(session.completedExercises[0].sets[0].setType).toBe('warmup');
    expect(session.completedExercises[0].sets[2].setType).toBe('failure');
    expect(session.completedExercises[1].muscleKey).toBe('triceps');
    expect(session.completedExercises[1].sets[0].setType).toBe('drop');
  });

  it('imports Hevy CSV workouts with lbs-to-kg conversion, start/end duration, and duplicate detection', () => {
    const hevyCsv = [
      'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_lbs,reps,distance_km,duration_seconds,rpe',
      'Lower Body,15 Nov 2025, 18:00,15 Nov 2025, 19:05,Heavy legs,Squat (Barbell),,,0,normal,225,5,,,8.5',
    ].join('\n');

    // Note: quote Hevy dates that contain commas as exported by Hevy
    const validHevyCsv = [
      'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_lbs,reps,distance_km,duration_seconds,rpe',
      '"Lower Body","15 Nov 2025, 18:00","15 Nov 2025, 19:05","Heavy legs","Squat (Barbell)",,,0,normal,225,5,,,8.5',
      '"Lower Body","15 Nov 2025, 18:00","15 Nov 2025, 19:05","Heavy legs","Romanian Deadlift (Barbell)",,,0,normal,185,8,,,8',
    ].join('\n');

    expect(detectCsvSource(parseCsvRows(validHevyCsv)[0])).toBe('hevy');

    const previewLbs = parseWorkoutHistoryCsv(validHevyCsv);
    expect(previewLbs.source).toBe('hevy');
    expect(previewLbs.detectedUnit).toBe('lbs');
    expect(previewLbs.effectiveUnit).toBe('lbs');
    expect(previewLbs.newSessions).toHaveLength(1);

    const session = previewLbs.newSessions[0];
    expect(session.durationMinutes).toBe(65);
    // 225 lbs -> ~102 kg (rounded to nearest 0.5)
    expect(session.completedExercises[0].sets[0].weight).toBe(102);
    expect(session.completedExercises[0].muscleKey).toBe('quadriceps');
    expect(session.completedExercises[1].muscleKey).toBe('hamstrings');

    // Manual override to kg keeps raw numbers untouched
    const previewKgOverride = parseWorkoutHistoryCsv(validHevyCsv, { unitOverride: 'kg' });
    expect(previewKgOverride.effectiveUnit).toBe('kg');
    expect(previewKgOverride.newSessions[0].completedExercises[0].sets[0].weight).toBe(225);

    // Duplicate detection against existing sessions
    const secondPass = parseWorkoutHistoryCsv(validHevyCsv, {
      existingSessions: previewLbs.newSessions,
    });
    expect(secondPass.duplicateCount).toBe(1);
    expect(secondPass.newSessions).toHaveLength(0);
    expect(hevyCsv.length).toBeGreaterThan(0);
  });

  it('infers muscle groups and rejects unsupported CSV formats gracefully', () => {
    expect(inferMuscleGroupFromName('Face Pull (Cable)')).toBe('rear_delts');
    expect(inferMuscleGroupFromName('Hip Thrust Machine')).toBe('glutes');
    expect(inferMuscleGroupFromName('Standing Calf Raise')).toBe('calves');
    expect(inferMuscleGroupFromName('Hammer Curl')).toBe('biceps');

    const bad = parseWorkoutHistoryCsv('foo,bar,baz\n1,2,3');
    expect(bad.source).toBe('unknown');
    expect(bad.error).toBe('unsupported_format');

    const empty = parseWorkoutHistoryCsv('');
    expect(empty.error).toBe('empty_csv');
  });

  it('preserves explicit ISO timezones and parses MM:SS duration strings accurately', () => {
    const csv = [
      'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps',
      '2026-03-10T18:30:00Z,Push UTC,45:30,Bench Press (Barbell),1,80,8',
      '2026-03-11T15:00:00-03:00,Pull Offset,01:05:10,Lat Pulldown,1,65,10',
    ].join('\n');

    const preview = parseWorkoutHistoryCsv(csv);
    expect(preview.error).toBeUndefined();
    expect(preview.newSessions).toHaveLength(2);

    const pullSession = preview.newSessions.find((s) => s.splitName === 'Pull Offset');
    const pushSession = preview.newSessions.find((s) => s.splitName === 'Push UTC');
    expect(pushSession?.date).toBe('2026-03-10T18:30:00.000Z');
    expect(pushSession?.durationMinutes).toBe(46);
    expect(pullSession?.date).toBe('2026-03-11T18:00:00.000Z');
    expect(pullSession?.durationMinutes).toBe(65);
  });

  it('handles European/US thousands separators, rejects impossible dates, and prioritizes specific multi-word muscle names', () => {
    expect(inferMuscleGroupFromName('Close Grip Bench Press')).toBe('triceps');
    expect(inferMuscleGroupFromName('Upright Row (Barbell)')).toBe('shoulders');
    expect(inferMuscleGroupFromName('Abdominal na Corda')).toBe('abs');

    const csv = [
      'Date,Workout Name,Exercise Name,Weight,Reps',
      '2026-13-45 10:00:00,Bad Date,Bench Press,100,8',
      '2026-02-15 10:00:00,Heavy Leg,"Leg Press","1.200,5",10',
    ].join('\n');

    const preview = parseWorkoutHistoryCsv(csv);
    expect(preview.skippedRows).toBe(1);
    expect(preview.newSessions).toHaveLength(1);
    expect(preview.newSessions[0].completedExercises[0].sets[0].weight).toBe(1200.5);
  });
});
