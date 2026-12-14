import { describe, expect, it } from 'vitest';
import { ALL_MUSCLE_IDS } from '@/data/constants/muscleMetadata';
import { EXERCISE_BY_ID } from '@/data/exercises';
import {
  buildHeatmapMuscleColors,
  classifyReadinessStatus,
  computeRecoveryState,
  explainTodayRecommendationVi,
} from '@/domain/engines/recoveryHeatmapEngine';
import type { WorkoutSessionLog } from '@/domain/schemas';

function createCompletedChestLog(completedAtIso: string, setsCount = 5): WorkoutSessionLog {
  return {
    id: `log_${completedAtIso}`,
    planId: null,
    planDayId: null,
    titleVi: 'Ngày Đẩy Ngực',
    startedAt: completedAtIso,
    endedAt: completedAtIso,
    durationMinutes: 50,
    sessionRpe: 8,
    status: 'completed',
    totalVolumeKg: 3000,
    completedSetsCount: setsCount,
    personalRecords: [],
    notesVi: '',
    entries: [
      {
        id: 'entry_bench',
        exerciseId: 'barbell_bench_press',
        order: 1,
        restSeconds: 150,
        notesVi: '',
        sets: Array.from({ length: setsCount }, (_, idx) => ({
          id: `set_${idx + 1}`,
          setNumber: idx + 1,
          setType: 'working' as const,
          weight: 80,
          unit: 'kg' as const,
          reps: 8,
          rpe: 8,
          isCompleted: true,
          completedAt: completedAtIso,
        })),
      },
    ],
  };
}

describe('Kiểm thử bản đồ nhiệt phục hồi cơ bắp (recoveryHeatmapEngine)', () => {
  it('trả về 100% Sẵn sàng (Xanh) cho toàn bộ 14 nhóm cơ khi chưa có lịch sử tập', () => {
    const nowIso = '2026-12-13T10:00:00.000Z';
    const result = computeRecoveryState([], EXERCISE_BY_ID, nowIso);

    expect(result.readyMuscles).toHaveLength(ALL_MUSCLE_IDS.length);
    expect(result.fatiguedMuscles).toHaveLength(0);
    expect(result.overallReadinessPercent).toBe(100);
    for (const id of ALL_MUSCLE_IDS) {
      expect(result.entries[id].status).toBe('ready');
      expect(result.entries[id].readinessPercent).toBe(100);
    }
  });

  it('tính mỏi chính xác tại mốc 0h: nhóm cơ chính (1.0) mỏi hơn nhóm cơ phụ (0.5)', () => {
    const nowIso = '2026-12-13T10:00:00.000Z';
    const log = createCompletedChestLog(nowIso, 5);
    const result = computeRecoveryState([log], EXERCISE_BY_ID, nowIso);

    const chest = result.entries.chest;
    const frontDelts = result.entries.front_delts;
    const quads = result.entries.quads;

    expect(chest.status).toBe('fatigued');
    expect(chest.readinessPercent).toBeLessThanOrEqual(33);
    expect(frontDelts.fatigueScore).toBeLessThan(chest.fatigueScore);
    expect(frontDelts.fatigueScore).toBeGreaterThan(0);
    expect(quads.status).toBe('ready');
    expect(quads.readinessPercent).toBe(100);
  });

  it('phục hồi dần theo thời gian 24h (Vàng) -> 72h (Xanh >= 75%)', () => {
    const trainedAt = '2026-12-10T10:00:00.000Z';
    const log = createCompletedChestLog(trainedAt, 5);

    const after24h = computeRecoveryState([log], EXERCISE_BY_ID, '2026-12-11T10:00:00.000Z');
    const after72h = computeRecoveryState([log], EXERCISE_BY_ID, '2026-12-13T10:00:00.000Z');

    expect(after24h.entries.chest.readinessPercent).toBeGreaterThan(33);
    expect(after24h.entries.chest.status).toBe('recovering');
    expect(after72h.entries.chest.readinessPercent).toBeGreaterThanOrEqual(75);
    expect(after72h.entries.chest.status).toBe('ready');
  });

  it('hỗ trợ hiệu chỉnh tay (manualOverrides) và kẹp biên 0..100', () => {
    const nowIso = '2026-12-13T10:00:00.000Z';
    const result = computeRecoveryState([], EXERCISE_BY_ID, nowIso, {
      quads: -75,
      chest: 50,
    });

    expect(result.entries.quads.readinessPercent).toBe(25);
    expect(result.entries.quads.status).toBe('fatigued');
    expect(result.entries.chest.readinessPercent).toBe(100);
    expect(classifyReadinessStatus(33)).toBe('fatigued');
    expect(classifyReadinessStatus(50)).toBe('recovering');
    expect(classifyReadinessStatus(75)).toBe('ready');
  });

  it('tạo bảng màu CSS và giải thích lý do gợi ý buổi tập hôm nay chính xác', () => {
    const nowIso = '2026-12-13T10:00:00.000Z';
    const log = createCompletedChestLog(nowIso, 5);
    const heatmap = computeRecoveryState([log], EXERCISE_BY_ID, nowIso);
    const colors = buildHeatmapMuscleColors(heatmap);

    expect(colors.chest).toBe('var(--recovery-red-svg)');
    expect(colors.quads).toBe('var(--recovery-green-svg)');

    const warningMsg = explainTodayRecommendationVi(heatmap, ['chest', 'front_delts']);
    expect(warningMsg).toContain('Cảnh báo');
    expect(warningMsg).toContain('Cơ ngực');

    const optimalMsg = explainTodayRecommendationVi(heatmap, ['quads', 'hamstrings']);
    expect(optimalMsg).toContain('Tối ưu');
  });
});
