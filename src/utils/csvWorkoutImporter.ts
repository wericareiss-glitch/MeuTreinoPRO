/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Exercise, MuscleGroup, SetType, WorkoutSessionSummary } from '../types/workout';
import { EXERCISE_DATABASE, MUSCLE_NAMES } from '../data/exerciseDatabase';
import { getStoredCustomExercises } from './exerciseFilters';

export type CsvImportSource = 'strong' | 'hevy' | 'unknown';
export type CsvWeightUnit = 'kg' | 'lbs';

export interface CsvImportPreview {
  source: CsvImportSource;
  detectedUnit: CsvWeightUnit;
  effectiveUnit: CsvWeightUnit;
  totalParsedSessions: number;
  newSessions: WorkoutSessionSummary[];
  duplicateCount: number;
  skippedRows: number;
  totalSets: number;
  totalTonnageKg: number;
  dateRange: { earliest: string; latest: string } | null;
  error?: string;
}

const LB_TO_KG = 0.45359237;

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 0, january: 0, janeiro: 0, enero: 0,
  feb: 1, february: 1, fevereiro: 1, febrero: 1,
  mar: 2, march: 2, marco: 2, marzo: 2,
  apr: 3, april: 3, abril: 3,
  may: 4, maio: 4, mayo: 4,
  jun: 5, june: 5, junho: 5, junio: 5,
  jul: 6, july: 6, julho: 6, julio: 6,
  aug: 7, august: 7, agosto: 7,
  sep: 8, sept: 8, september: 8, setembro: 8, septiembre: 8,
  oct: 9, october: 9, outubro: 9, octubre: 9,
  nov: 10, november: 10, novembro: 10, noviembre: 10,
  dec: 11, december: 11, dezembro: 11, diciembre: 11,
};

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizeHeader(header: string): string {
  return normalizeText(header.replace(/^\uFEFF/, '')).replace(/[\s_-]+/g, ' ');
}

function detectDelimiter(headerLine: string): ',' | ';' {
  let commaCount = 0;
  let semicolonCount = 0;
  let inQuotes = false;
  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') commaCount++;
      else if (ch === ';') semicolonCount++;
    }
  }
  return semicolonCount > commaCount ? ';' : ',';
}

/**
 * Parser RFC-4180 leve que suporta vírgula/ponto-e-vírgula, aspas escapadas e quebras de linha em campos.
 */
export function parseCsvRows(rawText: string): string[][] {
  const cleanText = rawText.replace(/^\uFEFF/, '');
  const firstNewline = cleanText.search(/\r?\n/);
  const headerSample = firstNewline >= 0 ? cleanText.slice(0, firstNewline) : cleanText;
  const delimiter = detectDelimiter(headerSample);

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }

  return rows;
}

export function detectCsvSource(headers: string[]): CsvImportSource {
  const norm = headers.map(normalizeHeader);
  const hasHevyCols =
    norm.includes('exercise title') &&
    (norm.includes('start time') || norm.includes('title') || norm.includes('set index'));
  if (hasHevyCols) return 'hevy';

  const hasStrongCols =
    (norm.includes('exercise name') || norm.includes('exercise')) &&
    (norm.includes('date') || norm.includes('workout name'));
  if (hasStrongCols) return 'strong';

  return 'unknown';
}

function parseFlexibleNumber(raw: string | undefined): number {
  if (!raw) return 0;
  let cleaned = raw.trim().replace(/[^0-9.,-]/g, '');
  if (!cleaned) return 0;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    // Whichever appears last is the decimal separator; strip the thousands separator
    if (lastComma > lastDot) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (lastComma >= 0) {
    // Treat "1,200" (exact 3-digit grouping) as thousands, otherwise decimal comma ("82,5")
    cleaned = /^-?\d{1,3}(,\d{3})+$/.test(cleaned)
      ? cleaned.replace(/,/g, '')
      : cleaned.replace(',', '.');
  }
  const n = parseFloat(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function buildValidatedLocalDate(
  year: number,
  monthZeroBased: number,
  day: number,
  hour: number,
  minute: number,
  second: number
): string | null {
  if (monthZeroBased < 0 || monthZeroBased > 11 || day < 1 || day > 31) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) return null;
  const dt = new Date(year, monthZeroBased, day, hour, minute, second);
  if (
    isNaN(dt.getTime()) ||
    dt.getFullYear() !== year ||
    dt.getMonth() !== monthZeroBased ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return dt.toISOString();
}

export function parseFlexibleWorkoutDate(raw: string | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  const str = raw.trim();

  // 1. ISO com fuso explícito (ex: 2025-11-15T18:30:00Z ou +03:00) preserva o instante exato
  if (/^\d{4}-\d{1,2}-\d{1,2}T\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(str)) {
    const dt = new Date(str);
    if (!isNaN(dt.getTime())) return dt.toISOString();
  }

  // 2. ISO local / YYYY-MM-DD HH:mm:ss
  const isoLike = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (isoLike) {
    const [, y, m, d, hh = '12', mm = '00', ss = '00'] = isoLike;
    return buildValidatedLocalDate(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss));
  }

  // 2. Hevy format: "15 Nov 2025, 18:30" or "15 Nov 2025 18:30"
  const hevyDayFirst = str.match(/^(\d{1,2})\s+([A-Za-zÀ-ÿ]+)\.?\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2}))?/);
  if (hevyDayFirst) {
    const [, d, monStr, y, hh = '12', mm = '00'] = hevyDayFirst;
    const monthIdx = MONTH_NAME_MAP[normalizeText(monStr)];
    if (monthIdx !== undefined) {
      const dt = new Date(Number(y), monthIdx, Number(d), Number(hh), Number(mm), 0);
      if (!isNaN(dt.getTime())) return dt.toISOString();
    }
  }

  // 3. US format: "Nov 15, 2025, 18:30"
  const monthFirst = str.match(/^([A-Za-zÀ-ÿ]+)\.?\s+(\d{1,2}),?\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2}))?/);
  if (monthFirst) {
    const [, monStr, d, y, hh = '12', mm = '00'] = monthFirst;
    const monthIdx = MONTH_NAME_MAP[normalizeText(monStr)];
    if (monthIdx !== undefined) {
      const dt = new Date(Number(y), monthIdx, Number(d), Number(hh), Number(mm), 0);
      if (!isNaN(dt.getTime())) return dt.toISOString();
    }
  }

  // 4. DD/MM/YYYY [HH:mm]
  const brFormat = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (brFormat) {
    const [, d, m, y, hh = '12', mm = '00'] = brFormat;
    return buildValidatedLocalDate(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), 0);
  }

  // 5. Fallback native Date parser
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) return parsed.toISOString();

  return null;
}

function parseDurationMinutes(rawDuration?: string, startIso?: string, endIso?: string): number | undefined {
  if (startIso && endIso) {
    const diffMs = new Date(endIso).getTime() - new Date(startIso).getTime();
    if (Number.isFinite(diffMs) && diffMs > 0) {
      const mins = Math.round(diffMs / 60000);
      if (mins >= 1 && mins <= 1440) return mins;
    }
  }
  if (!rawDuration || !rawDuration.trim()) return undefined;
  const text = rawDuration.trim().toLowerCase();

  // "1h 15m" / "45m" / "52 min" / "3600s"
  const hMatch = text.match(/(\d+)\s*h/);
  const mMatch = text.match(/(\d+)\s*m/);
  const sMatch = text.match(/(\d+)\s*s/);
  if (hMatch || mMatch || sMatch) {
    const hours = hMatch ? parseInt(hMatch[1], 10) : 0;
    const mins = mMatch ? parseInt(mMatch[1], 10) : 0;
    const secs = sMatch ? parseInt(sMatch[1], 10) : 0;
    const total = Math.round(hours * 60 + mins + secs / 60);
    return total > 0 ? Math.min(1440, total) : undefined;
  }

  // "HH:MM:SS" or "MM:SS"
  const colonParts = text.split(':').map((p) => parseInt(p, 10));
  if (colonParts.length === 3 && colonParts.every(Number.isFinite)) {
    const total = Math.round(colonParts[0] * 60 + colonParts[1] + colonParts[2] / 60);
    return total > 0 ? Math.min(1440, total) : undefined;
  }
  if (colonParts.length === 2 && colonParts.every(Number.isFinite)) {
    const total = Math.round(colonParts[0] + colonParts[1] / 60);
    return total > 0 ? Math.min(1440, total) : undefined;
  }

  const numeric = parseFloat(text);
  if (Number.isFinite(numeric) && numeric > 0) {
    // Strong às vezes exporta duração em segundos (> 240) ou minutos
    const mins = numeric > 240 ? Math.round(numeric / 60) : Math.round(numeric);
    return mins > 0 ? Math.min(1440, mins) : undefined;
  }
  return undefined;
}

function mapSetType(rawOrderOrType: string | undefined): SetType {
  const v = normalizeText(rawOrderOrType || '');
  if (v === 'w' || v === 'warmup' || v === 'warm up' || v === 'aquecimento') return 'warmup';
  if (v === 'd' || v === 'drop' || v === 'dropset' || v === 'drop set') return 'drop';
  if (v === 'f' || v === 'failure' || v === 'falha') return 'failure';
  return 'working';
}

const MUSCLE_KEYWORDS: Array<{ muscle: MuscleGroup; patterns: string[] }> = [
  {
    muscle: 'rear_delts',
    patterns: ['rear delt', 'reverse fly', 'face pull', 'crucifixo inverso', 'posterior de ombro', 'deltoide posterior'],
  },
  {
    muscle: 'chest',
    patterns: ['bench press', 'chest press', 'chest fly', 'incline press', 'decline press', 'pec deck', 'pec fly', 'push up', 'push-up', 'supino', 'crucifixo', 'peitoral', 'peito', 'voador', 'crossover'],
  },
  {
    muscle: 'quadriceps',
    patterns: ['squat', 'leg press', 'leg extension', 'hack', 'lunge', 'split squat', 'bulgarian', 'step up', 'sissy', 'agachamento', 'extensora', 'passada', 'afundo', 'quadriceps'],
  },
  {
    muscle: 'hamstrings',
    patterns: ['leg curl', 'hamstring', 'romanian deadlift', 'rdl', 'stiff', 'good morning', 'nordic', 'flexora', 'posterior de coxa', 'isquiotibiais'],
  },
  {
    muscle: 'glutes',
    patterns: ['hip thrust', 'glute', 'kickback', 'abduction', 'abductor', 'elevacao pelvica', 'gluteo', 'abdutora'],
  },
  {
    muscle: 'calves',
    patterns: ['calf', 'calves', 'panturrilha', 'gemeos', 'soleo'],
  },
  {
    muscle: 'back',
    patterns: ['deadlift', 'pull up', 'pull-up', 'chin up', 'chin-up', 'lat pulldown', 'pulldown', 'row', 'pullover', 'shrug', 't-bar', 'barra fixa', 'puxada', 'pulley', 'remada', 'costas', 'dorsal', 'levantamento terra'],
  },
  {
    muscle: 'shoulders',
    patterns: ['overhead press', 'shoulder press', 'military press', 'arnold press', 'lateral raise', 'front raise', 'upright row', 'desenvolvimento', 'elevacao lateral', 'elevacao frontal', 'ombro', 'deltoide'],
  },
  {
    muscle: 'triceps',
    patterns: ['tricep', 'pushdown', 'skullcrusher', 'skull crusher', 'overhead extension', 'close grip bench', 'dip', 'frances', 'testa', 'corda', 'paralela'],
  },
  {
    muscle: 'biceps',
    patterns: ['bicep', 'curl', 'hammer', 'preacher', 'scott', 'concentrated', 'rosca'],
  },
  {
    muscle: 'abs',
    patterns: ['crunch', 'plank', 'ab wheel', 'hanging leg', 'leg raise', 'sit up', 'sit-up', 'russian twist', 'woodchop', 'abdominal', 'prancha', 'infra', 'obliquo'],
  },
];

const SPECIFIC_MUSCLE_OVERRIDES: Array<{ muscle: MuscleGroup; patterns: string[] }> = [
  { muscle: 'triceps', patterns: ['close grip bench', 'supino fechado', 'triceps corda', 'tricep pushdown'] },
  { muscle: 'shoulders', patterns: ['upright row', 'remada alta'] },
  { muscle: 'abs', patterns: ['abdominal na corda', 'cable crunch', 'abdominal infra', 'abdominal supra'] },
];

export function inferMuscleGroupFromName(name: string): MuscleGroup {
  const norm = normalizeText(name);
  for (const entry of SPECIFIC_MUSCLE_OVERRIDES) {
    if (entry.patterns.some((p) => norm.includes(p))) {
      return entry.muscle;
    }
  }
  for (const entry of MUSCLE_KEYWORDS) {
    if (entry.patterns.some((p) => norm.includes(p))) {
      return entry.muscle;
    }
  }
  return 'chest';
}

function buildCatalogLookup(userId?: string | null): Map<string, Exercise> {
  const map = new Map<string, Exercise>();
  const custom = getStoredCustomExercises(userId);
  for (const ex of custom) {
    map.set(normalizeText(ex.name), ex);
  }
  for (const list of Object.values(EXERCISE_DATABASE)) {
    for (const ex of list) {
      const key = normalizeText(ex.name);
      if (!map.has(key)) map.set(key, ex);
    }
  }
  return map;
}

function stableHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function buildDuplicateFingerprint(session: WorkoutSessionSummary): string {
  const dayKey = (session.date || '').slice(0, 10);
  const nameKey = normalizeText(session.splitName || '');
  const volBucket = Math.round((session.totalVolumeLoadKg || 0) / 10);
  return `${dayKey}|${nameKey}|${session.totalSets}|${volBucket}`;
}

function findColumnIndex(normHeaders: string[], candidates: string[]): number {
  for (const cand of candidates) {
    const exact = normHeaders.indexOf(cand);
    if (exact >= 0) return exact;
  }
  for (const cand of candidates) {
    const partial = normHeaders.findIndex((h) => h.includes(cand));
    if (partial >= 0) return partial;
  }
  return -1;
}

export function parseWorkoutHistoryCsv(
  rawCsv: string,
  options?: {
    existingSessions?: WorkoutSessionSummary[];
    userId?: string | null;
    unitOverride?: 'auto' | CsvWeightUnit;
  }
): CsvImportPreview {
  const rows = parseCsvRows(rawCsv);
  if (rows.length < 2) {
    return {
      source: 'unknown',
      detectedUnit: 'kg',
      effectiveUnit: 'kg',
      totalParsedSessions: 0,
      newSessions: [],
      duplicateCount: 0,
      skippedRows: 0,
      totalSets: 0,
      totalTonnageKg: 0,
      dateRange: null,
      error: 'empty_csv',
    };
  }

  const headers = rows[0];
  const normHeaders = headers.map(normalizeHeader);
  const source = detectCsvSource(headers);

  if (source === 'unknown') {
    return {
      source: 'unknown',
      detectedUnit: 'kg',
      effectiveUnit: 'kg',
      totalParsedSessions: 0,
      newSessions: [],
      duplicateCount: 0,
      skippedRows: rows.length - 1,
      totalSets: 0,
      totalTonnageKg: 0,
      dateRange: null,
      error: 'unsupported_format',
    };
  }

  const colWorkoutName =
    source === 'hevy'
      ? findColumnIndex(normHeaders, ['title', 'workout name'])
      : findColumnIndex(normHeaders, ['workout name', 'title']);
  const colStartDate =
    source === 'hevy'
      ? findColumnIndex(normHeaders, ['start time', 'date'])
      : findColumnIndex(normHeaders, ['date', 'start time']);
  const colEndDate = findColumnIndex(normHeaders, ['end time']);
  const colDuration = findColumnIndex(normHeaders, ['duration', 'workout duration']);
  const colExercise =
    source === 'hevy'
      ? findColumnIndex(normHeaders, ['exercise title', 'exercise name'])
      : findColumnIndex(normHeaders, ['exercise name', 'exercise title', 'exercise']);
  const colSetType =
    source === 'hevy'
      ? findColumnIndex(normHeaders, ['set type', 'set index'])
      : findColumnIndex(normHeaders, ['set order', 'set type']);
  const colWeightKg = findColumnIndex(normHeaders, ['weight kg', 'weight kgs', 'weight (kg)']);
  const colWeightLbs = findColumnIndex(normHeaders, ['weight lbs', 'weight lb', 'weight (lbs)', 'weight (lb)']);
  const colWeightGeneric = findColumnIndex(normHeaders, ['weight']);
  const colWeightUnit = findColumnIndex(normHeaders, ['weight unit']);
  const colReps = findColumnIndex(normHeaders, ['reps']);
  const colWorkoutNotes =
    source === 'hevy'
      ? findColumnIndex(normHeaders, ['description', 'workout notes'])
      : findColumnIndex(normHeaders, ['workout notes', 'description']);

  const colWeight = colWeightKg >= 0 ? colWeightKg : colWeightLbs >= 0 ? colWeightLbs : colWeightGeneric;

  // Detecta unidade padrão (kg vs lbs)
  let detectedUnit: CsvWeightUnit = 'kg';
  if (colWeightLbs >= 0 && colWeightKg < 0) {
    detectedUnit = 'lbs';
  } else if (colWeight >= 0 && /lb|lbs/i.test(headers[colWeight] || '')) {
    detectedUnit = 'lbs';
  } else if (colWeightUnit >= 0) {
    const sampleUnit = rows
      .slice(1, 20)
      .map((r) => normalizeText(r[colWeightUnit] || ''))
      .find((u) => u === 'lb' || u === 'lbs' || u === 'kg' || u === 'kgs');
    if (sampleUnit === 'lb' || sampleUnit === 'lbs') {
      detectedUnit = 'lbs';
    }
  }

  const effectiveUnit: CsvWeightUnit =
    options?.unitOverride && options.unitOverride !== 'auto' ? options.unitOverride : detectedUnit;

  const catalog = buildCatalogLookup(options?.userId);

  interface SessionBuilder {
    dateIso: string;
    endIso?: string;
    splitName: string;
    durationMinutes?: number;
    notes: string;
    exercisesMap: Map<
      string,
      {
        exerciseId?: string;
        name: string;
        muscleKey: MuscleGroup;
        muscleGroup: string;
        sets: { weight: number; reps: number; setType: SetType }[];
      }
    >;
  }

  const grouped = new Map<string, SessionBuilder>();
  let skippedRows = 0;

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const rawDate = colStartDate >= 0 ? row[colStartDate] : '';
    const rawExercise = colExercise >= 0 ? row[colExercise] : '';
    const dateIso = parseFlexibleWorkoutDate(rawDate);

    if (!dateIso || !rawExercise) {
      skippedRows++;
      continue;
    }

    const rawReps = colReps >= 0 ? parseFlexibleNumber(row[colReps]) : 0;
    const rawWeight = colWeight >= 0 ? parseFlexibleNumber(row[colWeight]) : 0;
    const reps = Math.round(rawReps);

    // Ignora linhas de descanso/cardio puro sem repetições e sem peso
    if (reps <= 0 && rawWeight <= 0) {
      skippedRows++;
      continue;
    }

    const rowUnitRaw = colWeightUnit >= 0 ? normalizeText(row[colWeightUnit] || '') : '';
    const useLbs =
      options?.unitOverride && options.unitOverride !== 'auto'
        ? options.unitOverride === 'lbs'
        : rowUnitRaw === 'lb' || rowUnitRaw === 'lbs'
        ? true
        : rowUnitRaw === 'kg' || rowUnitRaw === 'kgs'
        ? false
        : effectiveUnit === 'lbs';

    const weightKg = useLbs
      ? Math.round(rawWeight * LB_TO_KG * 2) / 2
      : Math.round(rawWeight * 10) / 10;

    const workoutTitle = (colWorkoutName >= 0 ? row[colWorkoutName] : '').trim() || (source === 'hevy' ? 'Hevy Workout' : 'Strong Workout');
    const sessionKey = `${dateIso.slice(0, 16)}::${normalizeText(workoutTitle)}`;

    let builder = grouped.get(sessionKey);
    if (!builder) {
      const endIso = colEndDate >= 0 ? parseFlexibleWorkoutDate(row[colEndDate]) || undefined : undefined;
      const rawDur = colDuration >= 0 ? row[colDuration] : undefined;
      const wNotes = colWorkoutNotes >= 0 ? (row[colWorkoutNotes] || '').trim() : '';
      builder = {
        dateIso,
        endIso,
        splitName: workoutTitle.slice(0, 160),
        durationMinutes: parseDurationMinutes(rawDur, dateIso, endIso),
        notes: wNotes.slice(0, 4000),
        exercisesMap: new Map(),
      };
      grouped.set(sessionKey, builder);
    }

    const cleanExerciseName = rawExercise.trim().slice(0, 120);
    const exKey = normalizeText(cleanExerciseName);
    let exEntry = builder.exercisesMap.get(exKey);
    if (!exEntry) {
      const matched = catalog.get(exKey);
      const muscleKey = matched?.muscleKey || inferMuscleGroupFromName(cleanExerciseName);
      exEntry = {
        exerciseId: matched?.id,
        name: matched?.name || cleanExerciseName,
        muscleKey,
        muscleGroup: MUSCLE_NAMES[muscleKey] || muscleKey,
        sets: [],
      };
      builder.exercisesMap.set(exKey, exEntry);
    }

    const setType = mapSetType(colSetType >= 0 ? row[colSetType] : undefined);
    exEntry.sets.push({
      weight: Math.min(2000, Math.max(0, weightKg)),
      reps: Math.min(500, Math.max(1, reps || 1)),
      setType,
    });
  }

  const existingIds = new Set((options?.existingSessions || []).map((s) => s.id));
  const existingFingerprints = new Set(
    (options?.existingSessions || []).map((s) => buildDuplicateFingerprint(s))
  );

  const parsedSessions: WorkoutSessionSummary[] = [];
  const newSessions: WorkoutSessionSummary[] = [];
  let duplicateCount = 0;

  for (const builder of grouped.values()) {
    const completedExercises = Array.from(builder.exercisesMap.values()).slice(0, 60);
    if (completedExercises.length === 0) continue;

    let totalSets = 0;
    let totalVolumeLoadKg = 0;
    for (const ex of completedExercises) {
      for (const s of ex.sets) {
        if (s.setType === 'warmup') continue;
        totalSets++;
        totalVolumeLoadKg += s.weight * s.reps;
      }
    }
    // Se um treino só tinha séries marcadas como warmup, conta-as para não perder o registro
    if (totalSets === 0) {
      for (const ex of completedExercises) {
        for (const s of ex.sets) {
          totalSets++;
          totalVolumeLoadKg += s.weight * s.reps;
        }
      }
    }

    totalVolumeLoadKg = Math.min(5000000, Math.round(totalVolumeLoadKg));
    totalSets = Math.min(500, totalSets);

    const idSeed = `${source}|${builder.dateIso}|${builder.splitName}|${totalSets}|${totalVolumeLoadKg}`;
    const session: WorkoutSessionSummary = {
      id: `csv_${source}_${stableHash(idSeed)}`,
      date: builder.dateIso,
      splitName: builder.splitName,
      ...(builder.durationMinutes ? { durationMinutes: builder.durationMinutes } : {}),
      totalSets,
      totalVolumeLoadKg,
      ...(builder.notes ? { notes: builder.notes } : {}),
      completedExercises,
      updatedAt: new Date().toISOString(),
    };

    parsedSessions.push(session);

    const fp = buildDuplicateFingerprint(session);
    if (existingIds.has(session.id) || existingFingerprints.has(fp)) {
      duplicateCount++;
    } else {
      newSessions.push(session);
      existingIds.add(session.id);
      existingFingerprints.add(fp);
    }
  }

  newSessions.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const totalSets = newSessions.reduce((acc, s) => acc + s.totalSets, 0);
  const totalTonnageKg = newSessions.reduce((acc, s) => acc + s.totalVolumeLoadKg, 0);
  const dateRange =
    newSessions.length > 0
      ? {
          earliest: newSessions[newSessions.length - 1].date,
          latest: newSessions[0].date,
        }
      : parsedSessions.length > 0
      ? {
          earliest: parsedSessions.reduce((min, s) => (s.date < min ? s.date : min), parsedSessions[0].date),
          latest: parsedSessions.reduce((max, s) => (s.date > max ? s.date : max), parsedSessions[0].date),
        }
      : null;

  return {
    source,
    detectedUnit,
    effectiveUnit,
    totalParsedSessions: parsedSessions.length,
    newSessions,
    duplicateCount,
    skippedRows,
    totalSets,
    totalTonnageKg,
    dateRange,
  };
}
