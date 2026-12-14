import type { Exercise, WorkoutSessionLog } from '@/domain/schemas';
import { estimate1RM } from '@/domain/utils/oneRepMax';

export interface WeeklyVolumePoint {
  weekKey: string;
  labelVi: string;
  totalVolumeKg: number;
  sessionsCount: number;
}

export interface Exercise1RMPoint {
  dateIso: string;
  labelVi: string;
  estimated1RMKg: number;
  bestWeightKg: number;
  bestReps: number;
}

export interface PersonalRecordRow {
  exerciseId: string;
  exerciseNameVi: string;
  best1RMKg: number;
  bestWeightKg: number;
  bestSessionVolumeKg: number;
  achievedAtIso: string;
}

export interface OverallAnalyticsSummary {
  totalCompletedSessions: number;
  totalVolumeKg: number;
  totalWorkingSets: number;
  averageDurationMinutes: number;
}

function getWeekStartKey(date: Date): { key: string; labelVi: string } {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return {
    key: `${yyyy}-${mm}-${dd}`,
    labelVi: `${dd}/${mm}`,
  };
}

/**
 * Tính tổng hợp KPI toàn bộ lịch sử tập luyện đã hoàn thành.
 */
export function computeOverallAnalyticsSummary(
  logs: readonly WorkoutSessionLog[]
): OverallAnalyticsSummary {
  const completed = logs.filter((l) => l.status === 'completed');
  if (completed.length === 0) {
    return {
      totalCompletedSessions: 0,
      totalVolumeKg: 0,
      totalWorkingSets: 0,
      averageDurationMinutes: 0,
    };
  }

  let totalVolumeKg = 0;
  let totalWorkingSets = 0;
  let totalDuration = 0;

  for (const log of completed) {
    totalDuration += log.durationMinutes ?? 0;
    let sessionVol = 0;
    for (const entry of log.entries) {
      for (const s of entry.sets) {
        if (s.isCompleted && s.setType === 'working') {
          totalWorkingSets += 1;
          sessionVol += s.weight * s.reps;
        }
      }
    }
    totalVolumeKg += log.totalVolumeKg ?? sessionVol;
  }

  return {
    totalCompletedSessions: completed.length,
    totalVolumeKg: Math.round(totalVolumeKg),
    totalWorkingSets,
    averageDurationMinutes: Math.round(totalDuration / completed.length),
  };
}

/**
 * Tổng hợp khối lượng tạ (Volume) theo từng tuần (mặc định 8 tuần gần nhất).
 */
export function computeWeeklyVolumeSeries(
  logs: readonly WorkoutSessionLog[],
  weeksCount = 8
): WeeklyVolumePoint[] {
  const completed = logs.filter((l) => l.status === 'completed');
  const map = new Map<string, WeeklyVolumePoint>();

  for (const log of completed) {
    const dt = new Date(log.endedAt ?? log.startedAt);
    if (Number.isNaN(dt.getTime())) continue;
    const { key, labelVi } = getWeekStartKey(dt);
    const existing = map.get(key) ?? {
      weekKey: key,
      labelVi,
      totalVolumeKg: 0,
      sessionsCount: 0,
    };

    let sessionVol = log.totalVolumeKg ?? 0;
    if (sessionVol === 0) {
      for (const entry of log.entries) {
        for (const s of entry.sets) {
          if (s.isCompleted && s.setType === 'working') {
            sessionVol += s.weight * s.reps;
          }
        }
      }
    }

    existing.totalVolumeKg = Math.round(existing.totalVolumeKg + sessionVol);
    existing.sessionsCount += 1;
    map.set(key, existing);
  }

  return Array.from(map.values())
    .sort((a, b) => a.weekKey.localeCompare(b.weekKey))
    .slice(-weeksCount);
}

/**
 * Tính chuỗi tiến độ 1RM ước tính theo thời gian cho một bài tập cụ thể.
 */
export function computeExercise1RMSeries(
  logs: readonly WorkoutSessionLog[],
  exerciseId: string
): Exercise1RMPoint[] {
  const completed = logs
    .filter((l) => l.status === 'completed')
    .sort((a, b) => (a.endedAt ?? a.startedAt).localeCompare(b.endedAt ?? b.startedAt));

  const points: Exercise1RMPoint[] = [];

  for (const log of completed) {
    const dateIso = log.endedAt ?? log.startedAt;
    const dt = new Date(dateIso);
    if (Number.isNaN(dt.getTime())) continue;

    let best1RM = 0;
    let bestWeight = 0;
    let bestReps = 0;

    for (const entry of log.entries) {
      if (entry.exerciseId !== exerciseId) continue;
      for (const s of entry.sets) {
        if (!s.isCompleted || s.setType !== 'working' || s.weight <= 0 || s.reps <= 0) {
          continue;
        }
        const oneRm = s.estimated1RM ?? estimate1RM(s.weight, s.reps);
        if (oneRm > best1RM) {
          best1RM = oneRm;
          bestWeight = s.weight;
          bestReps = s.reps;
        }
      }
    }

    if (best1RM > 0) {
      const dd = String(dt.getDate()).padStart(2, '0');
      const mm = String(dt.getMonth() + 1).padStart(2, '0');
      points.push({
        dateIso,
        labelVi: `${dd}/${mm}`,
        estimated1RMKg: Math.round(best1RM * 10) / 10,
        bestWeightKg: bestWeight,
        bestReps,
      });
    }
  }

  return points;
}

/**
 * Trích xuất bảng Kỷ lục cá nhân (PR) cho tất cả bài tập đã từng tập.
 */
export function extractPersonalRecords(
  logs: readonly WorkoutSessionLog[],
  catalogMap: ReadonlyMap<string, Exercise>
): PersonalRecordRow[] {
  const completed = logs.filter((l) => l.status === 'completed');
  const prMap = new Map<string, PersonalRecordRow>();

  for (const log of completed) {
    const dateIso = log.endedAt ?? log.startedAt;
    for (const entry of log.entries) {
      let sessionBest1RM = 0;
      let sessionBestWeight = 0;
      let sessionVol = 0;

      for (const s of entry.sets) {
        if (!s.isCompleted || s.setType !== 'working' || s.weight <= 0 || s.reps <= 0) {
          continue;
        }
        const oneRm = s.estimated1RM ?? estimate1RM(s.weight, s.reps);
        if (oneRm > sessionBest1RM) sessionBest1RM = oneRm;
        if (s.weight > sessionBestWeight) sessionBestWeight = s.weight;
        sessionVol += s.weight * s.reps;
      }

      if (sessionBest1RM <= 0) continue;

      const existing = prMap.get(entry.exerciseId);
      const ex = catalogMap.get(entry.exerciseId);
      const nameVi = ex ? ex.nameVi : entry.exerciseId;

      if (!existing) {
        prMap.set(entry.exerciseId, {
          exerciseId: entry.exerciseId,
          exerciseNameVi: nameVi,
          best1RMKg: Math.round(sessionBest1RM * 10) / 10,
          bestWeightKg: sessionBestWeight,
          bestSessionVolumeKg: Math.round(sessionVol),
          achievedAtIso: dateIso,
        });
      } else {
        if (sessionBest1RM > existing.best1RMKg) {
          existing.best1RMKg = Math.round(sessionBest1RM * 10) / 10;
          existing.achievedAtIso = dateIso;
        }
        if (sessionBestWeight > existing.bestWeightKg) {
          existing.bestWeightKg = sessionBestWeight;
        }
        if (sessionVol > existing.bestSessionVolumeKg) {
          existing.bestSessionVolumeKg = Math.round(sessionVol);
        }
      }
    }
  }

  return Array.from(prMap.values()).sort((a, b) => b.best1RMKg - a.best1RMKg);
}
