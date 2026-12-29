/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import { Calendar, Flame, Dumbbell, Activity } from 'lucide-react';
import { WorkoutSessionSummary, CardioSession } from '../types/workout';
import { useI18n } from '../utils/i18n';
import { isConditioningSession } from '../utils/conditioningFilter';
import { subscribeToAppResume } from '../utils/appLifecycle';

interface ConsistencyCalendarProps {
  sessions: WorkoutSessionSummary[];
  cardioSessions?: CardioSession[];
  weeklyFrequencyGoal?: number;
}

interface DayData {
  dateStr: string; // YYYY-MM-DD
  dateObj: Date;
  dayOfMonth: number;
  dayOfWeek: number; // 0 = Dom, 1 = Seg...
  isToday: boolean;
  isFuture: boolean;
  workouts: WorkoutSessionSummary[];
  conditioningWorkouts: WorkoutSessionSummary[];
  cardios: CardioSession[];
}

function toLocalDateKey(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export const ConsistencyCalendar: React.FC<ConsistencyCalendarProps> = ({
  sessions = [],
  cardioSessions = [],
  weeklyFrequencyGoal = 4,
}) => {
  const { t, tr, dateLocale } = useI18n();
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [todayKey, setTodayKey] = useState<string>(() => toLocalDateKey(new Date()));

  // Atualiza automaticamente a data atual na virada exata da meia-noite ou ao retomar o app (zero polling periódico)
  useEffect(() => {
    let midnightTimer: ReturnType<typeof setTimeout> | null = null;

    const clearMidnightTimer = () => {
      if (midnightTimer !== null) {
        clearTimeout(midnightTimer);
        midnightTimer = null;
      }
    };

    const syncToday = () => {
      const next = toLocalDateKey(new Date());
      setTodayKey((curr) => (curr === next ? curr : next));
    };

    const scheduleMidnightSync = () => {
      clearMidnightTimer();
      const now = new Date();
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        1,
        0
      );
      const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());
      midnightTimer = setTimeout(() => {
        midnightTimer = null;
        syncToday();
        if (typeof document === 'undefined' || document.visibilityState === 'visible') {
          scheduleMidnightSync();
        }
      }, msUntilMidnight);
    };

    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      scheduleMidnightSync();
    }

    const unsubscribeResume = subscribeToAppResume(() => {
      syncToday();
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        scheduleMidnightSync();
      }
    });

    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') {
        clearMidnightTimer();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearMidnightTimer();
      unsubscribeResume();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Mapeia 5 semanas completas (Domingo a Sábado) terminando na semana atual em O(N)
  const days = useMemo(() => {
    const strengthByDate = new Map<string, WorkoutSessionSummary[]>();
    const conditioningByDate = new Map<string, WorkoutSessionSummary[]>();
    const cardiosByDate = new Map<string, CardioSession[]>();

    for (const s of sessions) {
      const sDate = new Date(s.date);
      if (Number.isNaN(sDate.getTime())) continue;
      const key = toLocalDateKey(sDate);
      const targetMap = isConditioningSession(s) ? conditioningByDate : strengthByDate;
      const arr = targetMap.get(key);
      if (arr) arr.push(s);
      else targetMap.set(key, [s]);
    }

    for (const c of cardioSessions) {
      const cDate = new Date(c.date);
      if (Number.isNaN(cDate.getTime())) continue;
      const key = toLocalDateKey(cDate);
      const arr = cardiosByDate.get(key);
      if (arr) arr.push(c);
      else cardiosByDate.set(key, [c]);
    }

    const list: DayData[] = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const currentWeekSunday = new Date(today);
    currentWeekSunday.setDate(today.getDate() - today.getDay());
    currentWeekSunday.setHours(0, 0, 0, 0);

    const startDate = new Date(currentWeekSunday);
    startDate.setDate(currentWeekSunday.getDate() - 28);
    startDate.setHours(0, 0, 0, 0);

    for (let i = 0; i < 35; i++) {
      const d = new Date(startDate);
      d.setDate(startDate.getDate() + i);
      d.setHours(0, 0, 0, 0);

      const dateStr = toLocalDateKey(d);
      const isToday = d.getTime() === today.getTime();
      const isFuture = d.getTime() > today.getTime();

      list.push({
        dateStr,
        dateObj: d,
        dayOfMonth: d.getDate(),
        dayOfWeek: d.getDay(),
        isToday,
        isFuture,
        workouts: isFuture ? [] : strengthByDate.get(dateStr) || [],
        conditioningWorkouts: isFuture ? [] : conditioningByDate.get(dateStr) || [],
        cardios: isFuture ? [] : cardiosByDate.get(dateStr) || [],
      });
    }

    void todayKey;
    return list;
  }, [sessions, cardioSessions, todayKey]);

  const selectedDay = useMemo(
    () => (selectedDayKey ? days.find((d) => d.dateStr === selectedDayKey) || null : null),
    [days, selectedDayKey]
  );

  // Estatísticas de consistência (streak real ilimitado usando TODAS as sessões, não limitado aos 35 dias do grid)
  const stats = useMemo(() => {
    let daysWithWorkout = 0;
    let daysWithCardio = 0;
    let totalTonnageKg = 0;

    const activeDateSet = new Set<string>();
    sessions.forEach((s) => {
      const d = new Date(s.date);
      if (!isNaN(d.getTime())) activeDateSet.add(toLocalDateKey(d));
    });
    cardioSessions.forEach((c) => {
      const d = new Date(c.date);
      if (!isNaN(d.getTime())) activeDateSet.add(toLocalDateKey(d));
    });

    const cursor = new Date();
    cursor.setHours(0, 0, 0, 0);
    let streakCount = 0;
    const todayStr = toLocalDateKey(cursor);
    if (!activeDateSet.has(todayStr)) {
      // Se hoje ainda não treinou, não quebra a sequência vinda de ontem
      cursor.setDate(cursor.getDate() - 1);
    }
    while (activeDateSet.has(toLocalDateKey(cursor))) {
      streakCount++;
      cursor.setDate(cursor.getDate() - 1);
      if (streakCount > 3650) break;
    }
    const currentStreak = streakCount;

    const elapsedDays = days.filter((d) => !d.isFuture);

    elapsedDays.forEach((d) => {
      if (d.workouts.length > 0) {
        daysWithWorkout++;
        d.workouts.forEach((w) => {
          totalTonnageKg += w.totalVolumeLoadKg || 0;
        });
      }
      if (d.cardios.length > 0 || d.conditioningWorkouts.length > 0) {
        daysWithCardio++;
      }
    });

    const totalActiveDays = elapsedDays.filter(
      (d) => d.workouts.length > 0 || d.cardios.length > 0 || d.conditioningWorkouts.length > 0
    ).length;
    const expectedDays = Math.max(1, elapsedDays.length * (weeklyFrequencyGoal / 7));
    const consistencyRate = Math.min(100, Math.round((totalActiveDays / expectedDays) * 100));

    void todayKey;
    return {
      daysWithWorkout,
      daysWithCardio,
      totalActiveDays,
      totalTonnageKg,
      currentStreak,
      consistencyRate,
    };
  }, [days, sessions, cardioSessions, weeklyFrequencyGoal, todayKey]);

  const weekDayLabels = t.calendar.weekdaysShort;

  return (
    <div className="bg-[#0b1220]/80 rounded-2xl border border-slate-800 p-3 sm:p-4 shadow-xl">
      {/* Header do Calendário */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
            <Calendar className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs sm:text-sm font-black text-white flex items-center gap-1.5">
              <span>{t.calendar.title}</span>
              <span className="text-[11px] font-bold text-slate-400 font-mono tabular-nums">{tr('(5 sem.)', '(5 wks)', '(5 sem.)')}</span>
            </h3>
            <span className="text-[11px] text-slate-400">
              {t.calendar.subtitle}
            </span>
          </div>
        </div>

        {/* Badge Streak */}
        <div className="flex items-center gap-1.5 text-amber-300">
          <Flame className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
          <span className="text-xs font-bold font-mono tabular-nums">{stats.currentStreak} {t.calendar.daysLabel}</span>
        </div>
      </div>

      {/* Grid de Dias */}
      <div className="space-y-1.5">
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center text-[11px] font-bold text-slate-400 uppercase tracking-wider py-1 border-b border-slate-800/80">
          {weekDayLabels.map((lbl, idx) => (
            <span key={idx}>{lbl}</span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {days.map((day) => {
            const hasWorkout = day.workouts.length > 0;
            const hasCardio = day.cardios.length > 0 || day.conditioningWorkouts.length > 0;
            const isSelected = selectedDay?.dateStr === day.dateStr;

            let bgClass = 'bg-slate-900/60 border-slate-800/80 text-slate-500 hover:border-slate-700';
            if (day.isFuture) {
              bgClass = 'bg-slate-950/30 border-slate-800/40 text-slate-700 opacity-45 cursor-default';
            } else if (hasWorkout && hasCardio) {
              bgClass = 'bg-gradient-to-br from-emerald-600 to-amber-500 border-emerald-400 text-white font-bold shadow-sm shadow-emerald-500/20 ring-1 ring-amber-400/30';
            } else if (hasWorkout) {
              bgClass = 'bg-emerald-600/90 hover:bg-emerald-500 border-emerald-400/80 text-white font-bold';
            } else if (hasCardio) {
              bgClass = 'bg-amber-500/90 hover:bg-amber-400 border-amber-300/80 text-slate-950 font-bold';
            } else if (day.isToday) {
              bgClass = 'bg-slate-800 border-dashed border-emerald-400/80 text-emerald-300 font-bold';
            }

            return (
              <button
                key={day.dateStr}
                type="button"
                disabled={day.isFuture}
                onClick={() => !day.isFuture && setSelectedDayKey((curr) => (curr === day.dateStr ? null : day.dateStr))}
                className={`min-h-[44px] h-11 sm:min-h-[40px] sm:h-10 rounded-xl flex flex-col items-center justify-center relative border transition-[background-color,border-color,color,transform,opacity] touch-manipulation ${
                  day.isFuture ? '' : 'cursor-pointer active:scale-95'
                } ${bgClass} ${
                  isSelected ? 'ring-2 ring-white scale-105 z-10' : ''
                }`}
                title={`${day.dateStr}${hasWorkout ? ` · ${t.calendar.legendStrength}` : ''}${hasCardio ? ` · ${t.calendar.legendCardio}` : ''}`}
              >
                <span className="text-[11px] sm:text-xs font-mono tabular-nums">{day.dayOfMonth}</span>
                <div className="flex items-center gap-0.5 mt-0.5">
                  {hasWorkout && <span className="w-1.5 h-1.5 rounded-full bg-emerald-200" />}
                  {hasCardio && <span className="w-1.5 h-1.5 rounded-full bg-amber-200" />}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Legenda de Cores */}
      <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-slate-800/80 text-[11px] text-slate-400 flex-wrap">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-md bg-emerald-500" />
            <span>{t.calendar.legendStrength}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-md bg-amber-500" />
            <span>{t.calendar.legendCardio}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-md bg-gradient-to-r from-emerald-500 to-amber-500" />
            <span>{t.calendar.legendCombined}</span>
          </div>
        </div>

        <span className="font-mono tabular-nums font-bold text-slate-300">
          {t.calendar.consistencyLabel}: <strong className="text-emerald-400">{stats.consistencyRate}%</strong>
        </span>
      </div>

      {/* Detalhe do Dia Selecionado */}
      {selectedDay && (
        <div className="mt-3 p-3 bg-slate-950 rounded-xl border border-emerald-500/30 animate-fadeIn space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-white">
              📅 {selectedDay.dateObj.toLocaleDateString(dateLocale, { weekday: 'long', day: '2-digit', month: 'long' })}
            </span>
            <button
              type="button"
              onClick={() => setSelectedDayKey(null)}
              className="min-h-[44px] sm:min-h-[32px] px-3 sm:px-2 py-1 -mr-2 sm:mr-0 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-semibold text-slate-400 hover:text-white hover:bg-slate-800/70 cursor-pointer active:scale-95 touch-manipulation"
            >
              {t.common.close} ✕
            </button>
          </div>

          {selectedDay.workouts.length === 0 &&
          selectedDay.cardios.length === 0 &&
          selectedDay.conditioningWorkouts.length === 0 ? (
            <p className="text-xs text-slate-400 italic">{t.calendar.noTrainingDay} {t.calendar.restDayHint}</p>
          ) : (
            <div className="space-y-1.5">
              {selectedDay.workouts.map((w, wIdx) => (
                <div key={wIdx} className="bg-emerald-950/30 border border-emerald-500/30 rounded-lg p-2 text-xs flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Dumbbell className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <div>
                      <span className="font-bold text-white">{w.splitName || t.calendar.legendStrength}</span>
                      <span className="text-[11px] text-slate-400 block font-mono tabular-nums">
                        {w.totalSets || 0} {t.calendar.setsCountLabel} · {(w.totalVolumeLoadKg || 0).toLocaleString(dateLocale)} {t.calendar.kgLifted}
                      </span>
                    </div>
                  </div>
                </div>
              ))}

              {selectedDay.conditioningWorkouts.map((cw, cwIdx) => (
                <div key={`cw_${cwIdx}`} className="bg-amber-950/30 border border-amber-500/30 rounded-lg p-2 text-xs flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Activity className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <div>
                      <span className="font-bold text-white">{cw.splitName || t.calendar.legendCardio}</span>
                      <span className="text-[11px] text-slate-400 block font-mono tabular-nums">
                        {cw.durationMinutes
                          ? `${cw.durationMinutes} ${t.workout.minutesAbbr}`
                          : `${cw.totalSets || 0} ${tr('blocos', 'rounds', 'rondas')}`}
                      </span>
                    </div>
                  </div>
                </div>
              ))}

              {selectedDay.cardios.map((c, cIdx) => (
                <div key={cIdx} className="bg-amber-950/30 border border-amber-500/30 rounded-lg p-2 text-xs flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Activity className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <div>
                      <span className="font-bold text-white capitalize">{c.type || t.calendar.legendCardio}</span>
                      <span className="text-[11px] text-slate-400 block font-mono tabular-nums">
                        {Math.round(c.durationSeconds / 60)} {t.workout.minutesAbbr} · {c.distanceKm ? `${c.distanceKm} km · ` : ''}{c.calories || 0} kcal
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
