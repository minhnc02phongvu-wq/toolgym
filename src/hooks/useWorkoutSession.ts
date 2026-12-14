import { useCallback, useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import { getExerciseById } from '@/data/exercises';
import { evaluateExerciseSafety } from '@/domain/engines/injuryFilterEngine';
import { calculateVolumeAndLoad } from '@/domain/engines/volumeLoadCalculator';
import { generateWarmupSets } from '@/domain/engines/warmupGeneratorEngine';
import {
  formatBilingualExerciseName,
  LoggedExerciseEntrySchema,
  WorkoutSessionLogSchema,
  type EquipmentProfile,
  type Exercise,
  type InjuryRecord,
  type LoggedExerciseEntry,
  type LoggedSet,
  type PersonalRecordSummary,
  type PlannedExercise,
  type SetType,
  type TodayReadinessState,
  type UserProfile,
  type WeightUnit,
  type WorkoutDayPlan,
  type WorkoutSessionLog,
} from '@/domain/schemas';
import { nowIso } from '@/domain/utils/dateUtils';
import { estimate1RM } from '@/domain/utils/oneRepMax';
import { convertWeight, toKilograms } from '@/domain/utils/unitConversion';
import { loggerService } from '@/services/loggerService';
import { localStorageAdapter } from '@/storage/localStorageAdapter';

export const ACTIVE_SESSION_DRAFT_KEY = 'tool_gym_active_session_draft_v1';

const ActiveSessionEntrySchema = LoggedExerciseEntrySchema.extend({
  restSeconds: z.number().int().min(15).max(600).default(90),
});

const ActiveWorkoutSessionSchema = z.object({
  id: z.string().min(2),
  planId: z.string().nullable().default(null),
  planDayId: z.string().nullable().default(null),
  titleVi: z.string().min(1),
  startedAt: z.string().min(10),
  unit: z.enum(['kg', 'lb']).default('kg'),
  entries: z.array(ActiveSessionEntrySchema),
  notesVi: z.string().max(600).default(''),
  readinessScore: z.number().min(0).max(100).nullable().optional(),
});

export type ActiveSessionEntry = z.infer<typeof ActiveSessionEntrySchema>;
export type ActiveWorkoutSession = z.infer<typeof ActiveWorkoutSessionSchema>;

export interface SetValuePatch {
  weightKg?: number;
  weight?: number;
  reps?: number;
  rpe?: number | null;
  setType?: SetType;
}

export interface SessionProgressMetrics {
  totalSets: number;
  completedSets: number;
  progressPercent: number;
  totalVolumeKg: number;
}

export interface FinishSessionResult {
  log: WorkoutSessionLog;
  totalSetsCount: number;
  completedSetsCount: number;
  totalVolumeKg: number;
  personalRecords: PersonalRecordSummary[];
}

export interface UseWorkoutSessionOptions {
  userProfile: UserProfile | null;
  equipmentProfile: EquipmentProfile | null;
  injuries: readonly InjuryRecord[];
  workoutLogs: readonly WorkoutSessionLog[];
  activePlanId?: string | null;
  onSetCompleted?: (restSeconds: number, exerciseNameVi: string) => void;
  onSaveWorkoutLog: (
    log: WorkoutSessionLog,
    updated1RMs?: Readonly<Record<string, number>>
  ) => Promise<WorkoutSessionLog>;
}

export interface UseWorkoutSessionReturn {
  activeSession: ActiveWorkoutSession | null;
  metrics: SessionProgressMetrics;
  startSessionFromPlanDay: (
    day: WorkoutDayPlan,
    exercisesToUse?: readonly PlannedExercise[],
    readinessCheck?: TodayReadinessState | null,
    planIdOverride?: string | null
  ) => ActiveWorkoutSession;
  startQuickEmptySession: (titleVi?: string) => ActiveWorkoutSession;
  toggleSetComplete: (entryId: string, setIndex: number) => void;
  updateSetValues: (entryId: string, setIndex: number, patch: SetValuePatch) => void;
  addSet: (entryId: string) => void;
  duplicateSet: (entryId: string, setIndex: number) => void;
  removeSet: (entryId: string, setIndex: number) => void;
  insertWarmupSets: (entryId: string) => { insertedCount: number; noteVi: string };
  swapExerciseInSession: (entryId: string, targetExercise: Exercise) => void;
  addExerciseToSession: (exercise: Exercise) => ActiveSessionEntry;
  removeExerciseFromSession: (entryId: string) => void;
  updateSessionTitle: (titleVi: string) => void;
  updateSessionNotes: (notesVi: string) => void;
  updateEntryNotes: (entryId: string, notesVi: string) => void;
  finishSession: (options?: {
    sessionRpe?: number | null;
    notesVi?: string;
  }) => Promise<FinishSessionResult>;
  abandonSession: () => void;
}

function createUniqueId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function toWeightKg(weight: number, unit: WeightUnit): number {
  return unit === 'kg' ? weight : toKilograms(weight, 'lb');
}

function fromWeightKg(weightKg: number, targetUnit: WeightUnit): number {
  return targetUnit === 'kg'
    ? Number(weightKg.toFixed(1))
    : convertWeight(weightKg, 'kg', 'lb', 1);
}

function renumberSets(sets: readonly LoggedSet[]): LoggedSet[] {
  return sets.map((setItem, index) => ({
    ...setItem,
    setNumber: index + 1,
  }));
}

function computeSetEstimated1RM(weight: number, unit: WeightUnit, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  return estimate1RM(toWeightKg(weight, unit), reps);
}

/**
 * Tính tổng khối lượng thực tế (chỉ tính các hiệp chính 'working' đã đánh dấu hoàn thành).
 */
export function calculateSessionWorkingVolumeKg(
  entries: readonly LoggedExerciseEntry[]
): number {
  let total = 0;
  for (const entry of entries) {
    for (const setItem of entry.sets) {
      if (setItem.setType === 'working' && setItem.isCompleted) {
        const weightKg = toWeightKg(setItem.weight, setItem.unit);
        total += weightKg * setItem.reps;
      }
    }
  }
  return Math.round(total * 10) / 10;
}

function loadSessionDraft(): ActiveWorkoutSession | null {
  try {
    const raw = localStorageAdapter.getItem(ACTIVE_SESSION_DRAFT_KEY);
    if (!raw) return null;
    const parsed = ActiveWorkoutSessionSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      localStorageAdapter.removeItem(ACTIVE_SESSION_DRAFT_KEY);
      return null;
    }
    return parsed.data;
  } catch (error) {
    loggerService.warn(
      'useWorkoutSession',
      'Không thể khôi phục bản nháp buổi tập từ localStorage, đã tự làm sạch.',
      error
    );
    localStorageAdapter.removeItem(ACTIVE_SESSION_DRAFT_KEY);
    return null;
  }
}

function persistSessionDraft(session: ActiveWorkoutSession | null): void {
  if (!session) {
    localStorageAdapter.removeItem(ACTIVE_SESSION_DRAFT_KEY);
    return;
  }
  localStorageAdapter.setItem(ACTIVE_SESSION_DRAFT_KEY, JSON.stringify(session));
}

/**
 * Hook quản lý toàn bộ vòng đời buổi tập đang diễn ra (Quick Workout Logger):
 * - Khởi tạo từ ngày giáo án hoặc buổi tập tự do.
 * - Tự động lưu nháp vào localStorage mỗi lần thao tác và tự khôi phục khi F5.
 * - Hỗ trợ thao tác hiệp, chèn hiệp khởi động tự động, đổi bài tại chỗ và phát hiện PR khi hoàn tất.
 */
export function useWorkoutSession(
  options: UseWorkoutSessionOptions
): UseWorkoutSessionReturn {
  const {
    userProfile,
    equipmentProfile,
    injuries,
    workoutLogs,
    activePlanId = null,
    onSetCompleted,
    onSaveWorkoutLog,
  } = options;

  const [activeSession, setActiveSession] = useState<ActiveWorkoutSession | null>(() =>
    loadSessionDraft()
  );
  const activeSessionRef = useRef<ActiveWorkoutSession | null>(activeSession);
  activeSessionRef.current = activeSession;

  const commitSession = useCallback((nextSession: ActiveWorkoutSession | null) => {
    activeSessionRef.current = nextSession;
    setActiveSession(nextSession);
    persistSessionDraft(nextSession);
  }, []);

  const defaultUnit: WeightUnit = userProfile?.preferredUnit ?? 'kg';
  const defaultRestSeconds = userProfile?.preferences.defaultRestSeconds ?? 90;

  const resolvePlannedWeightKg = useCallback(
    (planned: PlannedExercise, exercise: Exercise | undefined): number => {
      if (typeof planned.recommendedWeightKg === 'number') {
        return Math.max(0, planned.recommendedWeightKg);
      }
      if (exercise && userProfile && equipmentProfile) {
        const safety = evaluateExerciseSafety(exercise, injuries);
        const calc = calculateVolumeAndLoad(
          exercise,
          {
            bodyWeightKg: userProfile.bodyWeightKg,
            experienceLevel: userProfile.experienceLevel,
            preferredUnit: userProfile.preferredUnit,
            goal: userProfile.goal,
            gender: userProfile.gender,
            estimated1RMs: userProfile.estimated1RMs,
          },
          equipmentProfile,
          safety
        );
        return calc.weightKg;
      }
      return 0;
    },
    [equipmentProfile, injuries, userProfile]
  );

  const startSessionFromPlanDay = useCallback(
    (
      day: WorkoutDayPlan,
      exercisesToUse?: readonly PlannedExercise[],
      readinessCheck?: TodayReadinessState | null,
      planIdOverride?: string | null
    ): ActiveWorkoutSession => {
      const sourceExercises = exercisesToUse ?? day.exercises;
      const entries: ActiveSessionEntry[] = sourceExercises.map((planned, index) => {
        const exercise = getExerciseById(planned.exerciseId);
        const weightKg = resolvePlannedWeightKg(planned, exercise);
        const displayWeight = fromWeightKg(weightKg, defaultUnit);
        const targetReps = Math.max(1, planned.targetRepMin || 8);
        const setsCount = Math.max(1, planned.targetSets || 3);

        const sets: LoggedSet[] = Array.from({ length: setsCount }, (_, idx) => ({
          id: createUniqueId('set'),
          setNumber: idx + 1,
          setType: 'working',
          weight: displayWeight,
          unit: defaultUnit,
          reps: targetReps,
          rpe: planned.targetRpe ?? null,
          isCompleted: false,
          completedAt: null,
        }));

        return {
          id: createUniqueId('entry'),
          exerciseId: planned.exerciseId,
          order: index + 1,
          sets,
          notesVi: planned.notesVi ?? '',
          restSeconds: planned.restSeconds || defaultRestSeconds,
          targetRepMin: planned.targetRepMin,
          targetRepMax: planned.targetRepMax,
          targetRpe: planned.targetRpe,
        };
      });

      const session: ActiveWorkoutSession = {
        id: createUniqueId('log'),
        planId: planIdOverride ?? readinessCheck?.planId ?? activePlanId ?? null,
        planDayId: day.id,
        titleVi: day.dayLabelVi,
        startedAt: nowIso(),
        unit: defaultUnit,
        entries,
        notesVi: '',
        readinessScore: readinessCheck?.readinessScore ?? null,
      };

      commitSession(session);
      return session;
    },
    [activePlanId, commitSession, defaultRestSeconds, defaultUnit, resolvePlannedWeightKg]
  );

  const startQuickEmptySession = useCallback(
    (titleVi?: string): ActiveWorkoutSession => {
      const session: ActiveWorkoutSession = {
        id: createUniqueId('log'),
        planId: null,
        planDayId: null,
        titleVi: titleVi?.trim() ? titleVi.trim() : 'Buổi tập tự do',
        startedAt: nowIso(),
        unit: defaultUnit,
        entries: [],
        notesVi: '',
        readinessScore: null,
      };
      commitSession(session);
      return session;
    },
    [commitSession, defaultUnit]
  );

  const toggleSetComplete = useCallback(
    (entryId: string, setIndex: number) => {
      const current = activeSessionRef.current;
      if (!current) return;

      let completedMeta: { restSeconds: number; exerciseNameVi: string } | null = null;

      const nextEntries = current.entries.map((entry) => {
        if (entry.id !== entryId) return entry;
        const targetSet = entry.sets[setIndex];
        if (!targetSet) return entry;

        const nextCompleted = !targetSet.isCompleted;
        const nextSets = entry.sets.map((setItem, idx) => {
          if (idx !== setIndex) return setItem;
          return {
            ...setItem,
            isCompleted: nextCompleted,
            completedAt: nextCompleted ? nowIso() : null,
            estimated1RM: nextCompleted
              ? computeSetEstimated1RM(setItem.weight, setItem.unit, setItem.reps)
              : setItem.estimated1RM,
          };
        });

        if (nextCompleted) {
          const exercise = getExerciseById(entry.exerciseId);
          completedMeta = {
            restSeconds: entry.restSeconds || defaultRestSeconds,
            exerciseNameVi: exercise ? formatBilingualExerciseName(exercise) : entry.exerciseId,
          };
        }

        return { ...entry, sets: nextSets };
      });

      commitSession({ ...current, entries: nextEntries });

      if (completedMeta && onSetCompleted) {
        const meta = completedMeta as { restSeconds: number; exerciseNameVi: string };
        onSetCompleted(meta.restSeconds, meta.exerciseNameVi);
      }
    },
    [commitSession, defaultRestSeconds, onSetCompleted]
  );

  const updateSetValues = useCallback(
    (entryId: string, setIndex: number, patch: SetValuePatch) => {
      const current = activeSessionRef.current;
      if (!current) return;

      const nextEntries = current.entries.map((entry) => {
        if (entry.id !== entryId) return entry;
        if (!entry.sets[setIndex]) return entry;

        const nextSets = entry.sets.map((setItem, idx) => {
          if (idx !== setIndex) return setItem;

          let nextWeight = setItem.weight;
          if (patch.weightKg !== undefined) {
            const safeKg = Number.isFinite(patch.weightKg)
              ? Math.min(2000, Math.max(0, patch.weightKg))
              : 0;
            nextWeight = fromWeightKg(safeKg, setItem.unit);
          } else if (patch.weight !== undefined) {
            nextWeight = Number.isFinite(patch.weight)
              ? Number(Math.min(2000, Math.max(0, patch.weight)).toFixed(2))
              : 0;
          }

          const nextReps =
            patch.reps !== undefined
              ? Number.isFinite(patch.reps)
                ? Math.min(500, Math.max(0, Math.round(patch.reps)))
                : 0
              : setItem.reps;

          let nextRpe = setItem.rpe;
          if (patch.rpe !== undefined) {
            if (patch.rpe === null || !Number.isFinite(patch.rpe)) {
              nextRpe = null;
            } else {
              nextRpe = Number(Math.min(10, Math.max(5, patch.rpe)).toFixed(1));
            }
          }

          const nextSetType = patch.setType ?? setItem.setType;
          const nextEstimated1RM = computeSetEstimated1RM(nextWeight, setItem.unit, nextReps);

          return {
            ...setItem,
            weight: nextWeight,
            reps: nextReps,
            rpe: nextRpe,
            setType: nextSetType,
            estimated1RM: nextEstimated1RM,
          };
        });

        return { ...entry, sets: nextSets };
      });

      commitSession({ ...current, entries: nextEntries });
    },
    [commitSession]
  );

  const addSet = useCallback(
    (entryId: string) => {
      const current = activeSessionRef.current;
      if (!current) return;

      const nextEntries = current.entries.map((entry) => {
        if (entry.id !== entryId) return entry;
        const lastWorking = [...entry.sets]
          .reverse()
          .find((item) => item.setType === 'working');
        const template = lastWorking ?? entry.sets[entry.sets.length - 1];

        const nextSet: LoggedSet = {
          id: createUniqueId('set'),
          setNumber: entry.sets.length + 1,
          setType: 'working',
          weight: template?.weight ?? 0,
          unit: template?.unit ?? current.unit,
          reps: template?.reps ?? entry.targetRepMin ?? 8,
          rpe: template?.rpe ?? entry.targetRpe ?? null,
          isCompleted: false,
          completedAt: null,
        };

        return {
          ...entry,
          sets: renumberSets([...entry.sets, nextSet]),
        };
      });

      commitSession({ ...current, entries: nextEntries });
    },
    [commitSession]
  );

  const duplicateSet = useCallback(
    (entryId: string, setIndex: number) => {
      const current = activeSessionRef.current;
      if (!current) return;

      const nextEntries = current.entries.map((entry) => {
        if (entry.id !== entryId) return entry;
        const source = entry.sets[setIndex];
        if (!source) return entry;

        const cloned: LoggedSet = {
          ...source,
          id: createUniqueId('set'),
          isCompleted: false,
          completedAt: null,
          isPR: undefined,
        };

        const nextSets = [
          ...entry.sets.slice(0, setIndex + 1),
          cloned,
          ...entry.sets.slice(setIndex + 1),
        ];

        return {
          ...entry,
          sets: renumberSets(nextSets),
        };
      });

      commitSession({ ...current, entries: nextEntries });
    },
    [commitSession]
  );

  const removeSet = useCallback(
    (entryId: string, setIndex: number) => {
      const current = activeSessionRef.current;
      if (!current) return;

      const nextEntries = current.entries.map((entry) => {
        if (entry.id !== entryId) return entry;
        if (setIndex < 0 || setIndex >= entry.sets.length) return entry;
        const filtered = entry.sets.filter((_, idx) => idx !== setIndex);
        return {
          ...entry,
          sets: renumberSets(filtered),
        };
      });

      commitSession({ ...current, entries: nextEntries });
    },
    [commitSession]
  );

  const insertWarmupSets = useCallback(
    (entryId: string): { insertedCount: number; noteVi: string } => {
      const current = activeSessionRef.current;
      if (!current) {
        return { insertedCount: 0, noteVi: 'Chưa có buổi tập nào đang chạy.' };
      }

      const targetEntry = current.entries.find((item) => item.id === entryId);
      if (!targetEntry) {
        return { insertedCount: 0, noteVi: 'Không tìm thấy bài tập trong buổi.' };
      }

      const exercise = getExerciseById(targetEntry.exerciseId);
      const workingSets = targetEntry.sets.filter((s) => s.setType === 'working');
      const referenceSet =
        workingSets.find((s) => s.weight > 0) ??
        targetEntry.sets.find((s) => s.weight > 0) ??
        null;
      const workingWeightKg = referenceSet
        ? toWeightKg(referenceSet.weight, referenceSet.unit)
        : 0;

      const warmupPlan = generateWarmupSets({
        workingWeightKg,
        isCompound: exercise?.mechanic === 'compound',
        exercise,
        equipmentProfile: equipmentProfile ?? undefined,
      });

      if (warmupPlan.sets.length === 0) {
        return { insertedCount: 0, noteVi: warmupPlan.noteVi };
      }

      const entryUnit = referenceSet?.unit ?? current.unit;
      const generatedSets: LoggedSet[] = warmupPlan.sets.map((w) => ({
        id: createUniqueId('warmup'),
        setNumber: w.setNumber,
        setType: 'warmup',
        weight: fromWeightKg(w.weightKg, entryUnit),
        unit: entryUnit,
        reps: w.reps,
        rpe: null,
        isCompleted: false,
        completedAt: null,
      }));

      const nextEntries = current.entries.map((entry) => {
        if (entry.id !== entryId) return entry;
        // Giữ lại hiệp khởi động đã hoàn thành (nếu có) và các hiệp chính/drop/failure
        const preservedSets = entry.sets.filter(
          (s) => s.setType !== 'warmup' || s.isCompleted
        );
        const completedWarmups = preservedSets.filter((s) => s.setType === 'warmup');
        const mainSets = preservedSets.filter((s) => s.setType !== 'warmup');
        return {
          ...entry,
          sets: renumberSets([...completedWarmups, ...generatedSets, ...mainSets]),
        };
      });

      commitSession({ ...current, entries: nextEntries });
      return {
        insertedCount: generatedSets.length,
        noteVi: warmupPlan.noteVi,
      };
    },
    [commitSession, equipmentProfile]
  );

  const swapExerciseInSession = useCallback(
    (entryId: string, targetExercise: Exercise) => {
      const current = activeSessionRef.current;
      if (!current) return;

      const safety = evaluateExerciseSafety(targetExercise, injuries);
      const calc =
        userProfile && equipmentProfile
          ? calculateVolumeAndLoad(
              targetExercise,
              {
                bodyWeightKg: userProfile.bodyWeightKg,
                experienceLevel: userProfile.experienceLevel,
                preferredUnit: userProfile.preferredUnit,
                goal: userProfile.goal,
                gender: userProfile.gender,
                estimated1RMs: userProfile.estimated1RMs,
              },
              equipmentProfile,
              safety
            )
          : null;

      const nextEntries = current.entries.map((entry) => {
        if (entry.id !== entryId) return entry;
        const recommendedWeight = calc
          ? fromWeightKg(calc.weightKg, current.unit)
          : 0;
        const recommendedReps = calc?.repsMin ?? 8;
        const recommendedRpe = calc?.targetRpe ?? null;

        const completedSets = entry.sets.filter((s) => s.isCompleted);
        const uncompletedCount = Math.max(
          1,
          entry.sets.length - completedSets.length || calc?.sets || 3
        );
        const nextUncompleted: LoggedSet[] = Array.from(
          { length: uncompletedCount },
          (_, idx) => ({
            id: createUniqueId('set'),
            setNumber: completedSets.length + idx + 1,
            setType: 'working',
            weight: recommendedWeight,
            unit: current.unit,
            reps: recommendedReps,
            rpe: recommendedRpe,
            isCompleted: false,
            completedAt: null,
          })
        );

        return {
          ...entry,
          exerciseId: targetExercise.id,
          restSeconds: calc?.restSeconds ?? entry.restSeconds,
          targetRepMin: calc?.repsMin,
          targetRepMax: calc?.repsMax,
          targetRpe: calc?.targetRpe,
          sets: renumberSets([...completedSets, ...nextUncompleted]),
        };
      });

      commitSession({ ...current, entries: nextEntries });
    },
    [commitSession, equipmentProfile, injuries, userProfile]
  );

  const addExerciseToSession = useCallback(
    (exercise: Exercise): ActiveSessionEntry => {
      const current =
        activeSessionRef.current ?? startQuickEmptySession('Buổi tập tự do');
      const safety = evaluateExerciseSafety(exercise, injuries);
      const calc =
        userProfile && equipmentProfile
          ? calculateVolumeAndLoad(
              exercise,
              {
                bodyWeightKg: userProfile.bodyWeightKg,
                experienceLevel: userProfile.experienceLevel,
                preferredUnit: userProfile.preferredUnit,
                goal: userProfile.goal,
                gender: userProfile.gender,
                estimated1RMs: userProfile.estimated1RMs,
              },
              equipmentProfile,
              safety
            )
          : null;

      const setsCount = calc?.sets ?? 3;
      const weight = calc ? fromWeightKg(calc.weightKg, current.unit) : 0;
      const reps = calc?.repsMin ?? 8;
      const rpe = calc?.targetRpe ?? null;

      const newEntry: ActiveSessionEntry = {
        id: createUniqueId('entry'),
        exerciseId: exercise.id,
        order: current.entries.length + 1,
        sets: Array.from({ length: setsCount }, (_, idx) => ({
          id: createUniqueId('set'),
          setNumber: idx + 1,
          setType: 'working',
          weight,
          unit: current.unit,
          reps,
          rpe,
          isCompleted: false,
          completedAt: null,
        })),
        notesVi: '',
        restSeconds: calc?.restSeconds ?? defaultRestSeconds,
        targetRepMin: calc?.repsMin,
        targetRepMax: calc?.repsMax,
        targetRpe: calc?.targetRpe,
      };

      commitSession({
        ...current,
        entries: [...current.entries, newEntry],
      });

      return newEntry;
    },
    [
      commitSession,
      defaultRestSeconds,
      equipmentProfile,
      injuries,
      startQuickEmptySession,
      userProfile,
    ]
  );

  const removeExerciseFromSession = useCallback(
    (entryId: string) => {
      const current = activeSessionRef.current;
      if (!current) return;
      const nextEntries = current.entries
        .filter((entry) => entry.id !== entryId)
        .map((entry, idx) => ({ ...entry, order: idx + 1 }));
      commitSession({ ...current, entries: nextEntries });
    },
    [commitSession]
  );

  const updateSessionTitle = useCallback(
    (titleVi: string) => {
      const current = activeSessionRef.current;
      if (!current) return;
      commitSession({ ...current, titleVi: titleVi.slice(0, 120) });
    },
    [commitSession]
  );

  const updateSessionNotes = useCallback(
    (notesVi: string) => {
      const current = activeSessionRef.current;
      if (!current) return;
      commitSession({ ...current, notesVi: notesVi.slice(0, 600) });
    },
    [commitSession]
  );

  const updateEntryNotes = useCallback(
    (entryId: string, notesVi: string) => {
      const current = activeSessionRef.current;
      if (!current) return;
      const nextEntries = current.entries.map((entry) =>
        entry.id === entryId ? { ...entry, notesVi: notesVi.slice(0, 300) } : entry
      );
      commitSession({ ...current, entries: nextEntries });
    },
    [commitSession]
  );

  const finishSession = useCallback(
    async (finishOptions?: {
      sessionRpe?: number | null;
      notesVi?: string;
    }): Promise<FinishSessionResult> => {
      const current = activeSessionRef.current;
      if (!current) {
        throw new Error('Không có buổi tập nào đang chạy để kết thúc.');
      }

      // Tính mốc 1RM lịch sử cho từng bài từ userProfile.estimated1RMs và toàn bộ workoutLogs đã hoàn thành
      const historicalBestByExercise = new Map<string, number>();
      if (userProfile?.estimated1RMs) {
        for (const [exerciseId, val] of Object.entries(userProfile.estimated1RMs)) {
          if (Number.isFinite(val) && val > 0) {
            historicalBestByExercise.set(exerciseId, val);
          }
        }
      }
      for (const pastLog of workoutLogs) {
        if (pastLog.status !== 'completed') continue;
        for (const pastEntry of pastLog.entries) {
          let best = historicalBestByExercise.get(pastEntry.exerciseId) ?? 0;
          for (const s of pastEntry.sets) {
            if (!s.isCompleted || s.setType === 'warmup' || s.weight <= 0 || s.reps <= 0) {
              continue;
            }
            const est =
              typeof s.estimated1RM === 'number' && s.estimated1RM > 0
                ? s.estimated1RM
                : computeSetEstimated1RM(s.weight, s.unit, s.reps);
            if (est > best) {
              best = est;
            }
          }
          if (best > 0) {
            historicalBestByExercise.set(pastEntry.exerciseId, best);
          }
        }
      }

      const sessionBestByExercise = new Map<
        string,
        { best1RMKg: number; weightKg: number; reps: number }
      >();

      // Tính estimated1RM từng hiệp và tìm hiệp tốt nhất mỗi bài trong buổi hiện tại
      const entriesWith1RM: LoggedExerciseEntry[] = current.entries.map((entry, idx) => {
        const mappedSets: LoggedSet[] = entry.sets.map((s, sIdx) => {
          const weightKg = toWeightKg(s.weight, s.unit);
          const est1RM =
            s.isCompleted && s.setType !== 'warmup' && weightKg > 0 && s.reps > 0
              ? estimate1RM(weightKg, s.reps)
              : 0;

          if (est1RM > 0) {
            const currentBest = sessionBestByExercise.get(entry.exerciseId);
            if (!currentBest || est1RM > currentBest.best1RMKg) {
              sessionBestByExercise.set(entry.exerciseId, {
                best1RMKg: est1RM,
                weightKg: Number(weightKg.toFixed(1)),
                reps: s.reps,
              });
            }
          }

          return {
            ...s,
            setNumber: sIdx + 1,
            estimated1RM: est1RM > 0 ? est1RM : undefined,
          };
        });

        return {
          id: entry.id,
          exerciseId: entry.exerciseId,
          order: idx + 1,
          sets: mappedSets,
          notesVi: entry.notesVi ?? '',
          restSeconds: entry.restSeconds,
          targetRepMin: entry.targetRepMin,
          targetRepMax: entry.targetRepMax,
          targetRpe: entry.targetRpe,
        };
      });

      const personalRecords: PersonalRecordSummary[] = [];
      const updated1RMs: Record<string, number> = {};
      const prExerciseSetTarget = new Map<string, number>();

      for (const [exerciseId, sessionBest] of sessionBestByExercise.entries()) {
        const previousBest = Number(
          (historicalBestByExercise.get(exerciseId) ?? 0).toFixed(1)
        );
        if (sessionBest.best1RMKg > previousBest) {
          const ex = getExerciseById(exerciseId);
          personalRecords.push({
            exerciseId,
            exerciseNameVi: ex ? formatBilingualExerciseName(ex) : exerciseId,
            previousBest1RMKg: previousBest,
            newBest1RMKg: sessionBest.best1RMKg,
            achievedWeightKg: sessionBest.weightKg,
            achievedReps: sessionBest.reps,
          });
          updated1RMs[exerciseId] = sessionBest.best1RMKg;
          prExerciseSetTarget.set(exerciseId, sessionBest.best1RMKg);
        }
      }

      const finalEntries: LoggedExerciseEntry[] = entriesWith1RM.map((entry) => {
        const prTarget = prExerciseSetTarget.get(entry.exerciseId);
        if (!prTarget) return entry;
        let marked = false;
        return {
          ...entry,
          sets: entry.sets.map((s) => {
            if (!marked && s.estimated1RM === prTarget) {
              marked = true;
              return { ...s, isPR: true };
            }
            return s;
          }),
        };
      });

      const totalVolumeKg = calculateSessionWorkingVolumeKg(finalEntries);
      const totalSetsCount = finalEntries.reduce((sum, e) => sum + e.sets.length, 0);
      const completedSetsCount = finalEntries.reduce(
        (sum, e) => sum + e.sets.filter((s) => s.isCompleted).length,
        0
      );

      const startedMs = Date.parse(current.startedAt);
      const endedIso = nowIso();
      const elapsedMinutes = Number.isNaN(startedMs)
        ? 0
        : Math.min(600, Math.max(1, Math.round((Date.now() - startedMs) / 60000)));

      const logCandidate: WorkoutSessionLog = {
        id: current.id,
        planId: current.planId,
        planDayId: current.planDayId,
        titleVi: current.titleVi.trim() || 'Buổi tập đã hoàn thành',
        startedAt: current.startedAt,
        endedAt: endedIso,
        durationMinutes: elapsedMinutes,
        sessionRpe: finishOptions?.sessionRpe ?? null,
        status: 'completed',
        entries: finalEntries,
        notesVi: (finishOptions?.notesVi ?? current.notesVi).trim().slice(0, 600),
        totalVolumeKg,
        completedSetsCount,
        personalRecords,
      };

      const validatedLog = WorkoutSessionLogSchema.parse(logCandidate);
      const savedLog = await onSaveWorkoutLog(validatedLog, updated1RMs);

      commitSession(null);

      return {
        log: savedLog,
        totalSetsCount,
        completedSetsCount,
        totalVolumeKg,
        personalRecords,
      };
    },
    [commitSession, onSaveWorkoutLog, userProfile?.estimated1RMs, workoutLogs]
  );

  const abandonSession = useCallback(() => {
    commitSession(null);
  }, [commitSession]);

  const metrics = useMemo<SessionProgressMetrics>(() => {
    if (!activeSession) {
      return {
        totalSets: 0,
        completedSets: 0,
        progressPercent: 0,
        totalVolumeKg: 0,
      };
    }

    let totalSets = 0;
    let completedSets = 0;
    for (const entry of activeSession.entries) {
      totalSets += entry.sets.length;
      completedSets += entry.sets.filter((s) => s.isCompleted).length;
    }

    const progressPercent =
      totalSets > 0 ? Math.round((completedSets / totalSets) * 100) : 0;
    const totalVolumeKg = calculateSessionWorkingVolumeKg(activeSession.entries);

    return {
      totalSets,
      completedSets,
      progressPercent,
      totalVolumeKg,
    };
  }, [activeSession]);

  return {
    activeSession,
    metrics,
    startSessionFromPlanDay,
    startQuickEmptySession,
    toggleSetComplete,
    updateSetValues,
    addSet,
    duplicateSet,
    removeSet,
    insertWarmupSets,
    swapExerciseInSession,
    addExerciseToSession,
    removeExerciseFromSession,
    updateSessionTitle,
    updateSessionNotes,
    updateEntryNotes,
    finishSession,
    abandonSession,
  };
}
