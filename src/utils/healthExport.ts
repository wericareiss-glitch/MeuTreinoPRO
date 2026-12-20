/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WorkoutSessionSummary } from '../types/workout';
import { isConditioningExercise } from './conditioningFilter';

export type TcxExportLang = 'pt' | 'en' | 'es';

const TCX_LABELS: Record<
  TcxExportLang,
  { defaultSplit: string; sets: string; volume: string }
> = {
  pt: { defaultSplit: 'Treino de Força', sets: 'Séries', volume: 'Volume' },
  en: { defaultSplit: 'Strength Workout', sets: 'Sets', volume: 'Volume' },
  es: { defaultSplit: 'Entrenamiento de Fuerza', sets: 'Series', volume: 'Volumen' },
};

function escapeXml(raw: string): string {
  return String(raw || '')
    // Remove caracteres de controle inválidos em XML 1.0
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Estima calorias gastas em musculação usando fórmula padrão MET (MET médio ~5.0 para treino resistido vigoroso)
 * combinada com volume total de séries/carga.
 */
export function estimateStrengthCalories(
  session: WorkoutSessionSummary,
  athleteWeightKg: number = 75
): number {
  const safeWeight = Number.isFinite(athleteWeightKg) && athleteWeightKg > 25 ? athleteWeightKg : 75;
  const durationMin =
    session.durationMinutes && session.durationMinutes > 0
      ? session.durationMinutes
      : Math.max(15, Math.round((session.totalSets || 10) * 2.4));
  // kcal = MET * 3.5 * weightKg / 200 * minutes
  const met = (session.totalVolumeLoadKg || 0) >= 8000 ? 5.5 : 4.8;
  return Math.max(25, Math.round(((met * 3.5 * safeWeight) / 200) * durationMin));
}

/**
 * Gera um arquivo TCX (Training Center XML) válido compatível com
 * Apple Health (via HealthFit/RunGap), Google Health Connect, Strava e Garmin Connect.
 */
export function buildSessionsTcxXml(
  sessions: WorkoutSessionSummary[],
  athleteWeightKg: number = 75,
  lang: TcxExportLang = 'pt'
): string {
  const labels = TCX_LABELS[lang] || TCX_LABELS.pt;
  const validSessions = sessions.filter((s) => s && s.date);
  const activitiesXml = validSessions
    .map((session) => {
      const startDate = new Date(session.date);
      const safeStartIso = Number.isNaN(startDate.getTime())
        ? new Date().toISOString()
        : startDate.toISOString();
      const durationSeconds =
        session.durationMinutes && session.durationMinutes > 0
          ? Math.round(session.durationMinutes * 60)
          : Math.max(900, Math.round((session.totalSets || 10) * 145));
      const calories = estimateStrengthCalories(session, athleteWeightKg);

      const exSummary = (session.completedExercises || [])
        .map((ex) => {
          const allSets = ex.sets || [];
          const exIsCond = isConditioningExercise(ex);
          const workingSets = exIsCond
            ? allSets
            : allSets.filter((st) => st.setType !== 'warmup');
          const effectiveSets = workingSets.length > 0 ? workingSets : allSets;
          const setsCount = effectiveSets.length;
          const maxW = exIsCond
            ? 0
            : effectiveSets.reduce((m, st) => Math.max(m, Number(st.weight) || 0), 0);
          return `${ex.name} (${setsCount}x${maxW > 0 ? ` @ ${maxW}kg` : ''})`;
        })
        .join(' · ');

      const notesParts = [
        session.splitName || labels.defaultSplit,
        `${labels.sets}: ${session.totalSets || 0}`,
        `${labels.volume}: ${Math.round(session.totalVolumeLoadKg || 0)} kg`,
        exSummary,
        session.notes?.trim() || '',
      ].filter(Boolean);

      return `    <Activity Sport="Other">
      <Id>${escapeXml(safeStartIso)}</Id>
      <Lap StartTime="${escapeXml(safeStartIso)}">
        <TotalTimeSeconds>${durationSeconds}</TotalTimeSeconds>
        <DistanceMeters>0</DistanceMeters>
        <Calories>${calories}</Calories>
        <Intensity>Active</Intensity>
        <TriggerMethod>Manual</TriggerMethod>
      </Lap>
      <Notes>${escapeXml(notesParts.join(' | ').slice(0, 900))}</Notes>
      <Creator xsi:type="Device_t">
        <Name>MeuTreino Pro</Name>
        <UnitId>0</UnitId>
        <ProductID>0</ProductID>
      </Creator>
    </Activity>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase
  xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2 http://www.garmin.com/xmlschemas/TrainingCenterDatabasev2.xsd">
  <Activities>
${activitiesXml}
  </Activities>
</TrainingCenterDatabase>
`;
}

/**
 * Faz o download do arquivo .tcx gerado diretamente no dispositivo do usuário.
 */
export function downloadTcxFile(
  sessions: WorkoutSessionSummary[],
  athleteWeightKg: number = 75,
  filenamePrefix: string = 'meutreino-health',
  lang: TcxExportLang = 'pt'
): boolean {
  if (typeof document === 'undefined' || sessions.length === 0) return false;
  const xml = buildSessionsTcxXml(sessions, athleteWeightKg, lang);
  const blob = new Blob([xml], { type: 'application/vnd.garmin.tcx+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const a = document.createElement('a');
  a.href = url;
  const safePrefix =
    String(filenamePrefix || 'meutreino-health')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'meutreino-health';
  a.download = `${safePrefix}-${dateStamp}.tcx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
