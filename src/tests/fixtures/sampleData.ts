import type { AppDatabaseState } from '@/domain/schemas';
import { createDefaultDatabaseState } from '@/storage/migrations';

/**
 * Tạo dữ liệu mẫu đầy đủ cho các kịch bản kiểm thử đơn vị và tích hợp.
 */
export function createSampleDatabaseState(): AppDatabaseState {
  const base = createDefaultDatabaseState('2026-12-13T08:00:00.000Z');

  return {
    ...base,
    userProfile: {
      ...base.userProfile,
      displayName: 'Nguyễn Minh Tuấn',
      bodyWeightKg: 74.5,
      heightCm: 175,
      preferredUnit: 'kg',
      goal: 'strength',
      experienceLevel: 'intermediate',
    },
    injuries: [
      {
        id: 'inj_shoulder_01',
        region: 'shoulder',
        severity: 'mild',
        isActive: true,
        notesVi: 'Đau nhẹ khớp vai phải khi đẩy tạ quá sâu',
        reportedAt: '2026-12-10T09:00:00.000Z',
        resolvedAt: null,
      },
    ],
    workoutPlans: [
      {
        id: 'plan_upper_lower_01',
        nameVi: 'Giáo án Upper / Lower 4 buổi',
        descriptionVi: 'Tập trung cân bằng sức mạnh thân trên và thân dưới.',
        splitType: 'upper_lower',
        goal: 'strength',
        isActive: true,
        days: [
          {
            id: 'day_upper_a',
            dayLabelVi: 'Thân trên A',
            focusVi: 'Đẩy ngang & Kéo dọc',
            weekdayIndex: 1,
            estimatedMinutes: 60,
            exercises: [
              {
                id: 'pe_01',
                exerciseId: 'barbell_bench_press',
                order: 1,
                targetSets: 4,
                targetRepMin: 5,
                targetRepMax: 8,
                targetRpe: 8,
                restSeconds: 150,
                supersetGroupId: null,
                notesVi: 'Giữ bả vai ổn định',
              },
              {
                id: 'pe_02',
                exerciseId: 'pull_up',
                order: 2,
                targetSets: 4,
                targetRepMin: 6,
                targetRepMax: 10,
                targetRpe: 8,
                restSeconds: 120,
                supersetGroupId: null,
                notesVi: 'Kéo hết tầm',
              },
            ],
          },
        ],
        createdAt: '2026-12-01T08:00:00.000Z',
        updatedAt: '2026-12-10T08:00:00.000Z',
      },
    ],
    workoutLogs: [
      {
        id: 'log_01',
        planId: 'plan_upper_lower_01',
        planDayId: 'day_upper_a',
        titleVi: 'Buổi Thân trên A',
        startedAt: '2026-12-12T17:30:00.000Z',
        endedAt: '2026-12-12T18:25:00.000Z',
        durationMinutes: 55,
        sessionRpe: 8,
        status: 'completed',
        entries: [
          {
            id: 'entry_01',
            exerciseId: 'barbell_bench_press',
            order: 1,
            sets: [
              {
                id: 'set_01',
                setNumber: 1,
                setType: 'working',
                weight: 80,
                unit: 'kg',
                reps: 6,
                rpe: 8,
                isCompleted: true,
                completedAt: '2026-12-12T17:40:00.000Z',
              },
            ],
            notesVi: 'Cảm giác thanh đòn ổn định',
          },
        ],
        notesVi: 'Buổi tập đạt mục tiêu RPE 8.',
      },
    ],
    recovery: {
      updatedAt: '2026-12-13T07:00:00.000Z',
      muscleStates: {},
      checkIns: [
        {
          id: 'chk_01',
          date: '2026-12-13',
          sleepHours: 7.5,
          sleepQuality: 4,
          energyLevel: 4,
          sorenessLevel: 2,
          stressLevel: 2,
          bodyWeightKg: 74.5,
          notesVi: 'Ngủ ngon, sẵn sàng tập buổi chân',
          createdAt: '2026-12-13T07:00:00.000Z',
        },
      ],
    },
    lastModifiedAt: '2026-12-13T08:00:00.000Z',
  };
}
