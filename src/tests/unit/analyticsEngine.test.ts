import { describe, expect, it } from 'vitest';
import { EXERCISE_BY_ID } from '@/data/exercises';
import {
  computeExercise1RMSeries,
  computeOverallAnalyticsSummary,
  computeWeeklyVolumeSeries,
  extractPersonalRecords,
} from '@/domain/engines/analyticsEngine';
import type { WorkoutSessionLog } from '@/domain/schemas';

const SAMPLE_LOGS: WorkoutSessionLog[] = [
  {
    id: 'log_1',
    planId: null,
    planDayId: null,
    titleVi: 'Buổi 1',
    startedAt: '2026-12-01T08:00:00.000Z',
    endedAt: '2026-12-01T08:50:00.000Z',
    durationMinutes: 50,
    sessionRpe: 8,
    status: 'completed',
    totalVolumeKg: 1600,
    completedSetsCount: 2,
    notesVi: '',
    entries: [
      {
        id: 'e1',
        exerciseId: 'barbell_bench_press',
        order: 1,
        restSeconds: 150,
        notesVi: '',
        sets: [
          {
            id: 's1',
            setNumber: 1,
            setType: 'working',
            weight: 80,
            unit: 'kg',
            reps: 10,
            rpe: 8,
            isCompleted: true,
            completedAt: '2026-12-01T08:20:00.000Z',
          },
          {
            id: 's2',
            setNumber: 2,
            setType: 'working',
            weight: 80,
            unit: 'kg',
            reps: 10,
            rpe: 8.5,
            isCompleted: true,
            completedAt: '2026-12-01T08:25:00.000Z',
          },
        ],
      },
    ],
  },
  {
    id: 'log_2',
    planId: null,
    planDayId: null,
    titleVi: 'Buổi 2',
    startedAt: '2026-12-08T08:00:00.000Z',
    endedAt: '2026-12-08T08:40:00.000Z',
    durationMinutes: 40,
    sessionRpe: 8.5,
    status: 'completed',
    totalVolumeKg: 900,
    completedSetsCount: 1,
    notesVi: '',
    entries: [
      {
        id: 'e2',
        exerciseId: 'barbell_bench_press',
        order: 1,
        restSeconds: 150,
        notesVi: '',
        sets: [
          {
            id: 's3',
            setNumber: 1,
            setType: 'working',
            weight: 90,
            unit: 'kg',
            reps: 10,
            rpe: 9,
            isCompleted: true,
            completedAt: '2026-12-08T08:20:00.000Z',
          },
        ],
      },
    ],
  },
];

describe('Kiểm thử phân tích tiến độ & 1RM (analyticsEngine)', () => {
  it('tính chính xác KPI tổng quan', () => {
    const summary = computeOverallAnalyticsSummary(SAMPLE_LOGS);
    expect(summary.totalCompletedSessions).toBe(2);
    expect(summary.totalVolumeKg).toBe(2500);
    expect(summary.totalWorkingSets).toBe(3);
    expect(summary.averageDurationMinutes).toBe(45);
  });

  it('tổng hợp Volume theo tuần và chuỗi 1RM tăng dần theo thời gian', () => {
    const weekly = computeWeeklyVolumeSeries(SAMPLE_LOGS);
    expect(weekly).toHaveLength(2);
    expect(weekly[0]?.totalVolumeKg).toBe(1600);
    expect(weekly[1]?.totalVolumeKg).toBe(900);

    const series = computeExercise1RMSeries(SAMPLE_LOGS, 'barbell_bench_press');
    expect(series).toHaveLength(2);
    expect(series[1]!.estimated1RMKg).toBeGreaterThan(series[0]!.estimated1RMKg);
  });

  it('trích xuất chính xác bảng Kỷ lục cá nhân (PR)', () => {
    const prs = extractPersonalRecords(SAMPLE_LOGS, EXERCISE_BY_ID);
    expect(prs).toHaveLength(1);
    expect(prs[0]?.bestWeightKg).toBe(90);
    expect(prs[0]?.bestSessionVolumeKg).toBe(1600);
  });

  it('xử lý mảng log rỗng an toàn', () => {
    expect(computeOverallAnalyticsSummary([]).totalCompletedSessions).toBe(0);
    expect(computeWeeklyVolumeSeries([])).toEqual([]);
    expect(extractPersonalRecords([], EXERCISE_BY_ID)).toEqual([]);
  });
});
