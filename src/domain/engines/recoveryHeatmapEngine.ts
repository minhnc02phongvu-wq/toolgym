import { ALL_MUSCLE_IDS, MUSCLE_METADATA } from '@/data/constants/muscleMetadata';
import type {
  Exercise,
  MuscleGroupId,
  MuscleReadinessStatus,
  MuscleRecoveryEntry,
  WorkoutSessionLog,
} from '@/domain/schemas';

export interface MuscleRecoveryDetail extends MuscleRecoveryEntry {
  nameVi: string;
  standardRecoveryHours: number;
  hoursRemaining: number;
  recentSetsCount: number;
  manualDeltaPercent: number;
  reasonVi: string;
}

export interface RecoveryHeatmapResult {
  updatedAt: string;
  entries: Record<MuscleGroupId, MuscleRecoveryDetail>;
  readyMuscles: MuscleGroupId[];
  recoveringMuscles: MuscleGroupId[];
  fatiguedMuscles: MuscleGroupId[];
  overallReadinessPercent: number;
}

const MAX_LOOKBACK_HOURS = 168; // 7 ngày

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

/**
 * Phân loại trạng thái phục hồi theo ngưỡng chuẩn UI/UX:
 * - 0% – 33%: fatigued (Đỏ - Cần nghỉ)
 * - 34% – 74%: recovering (Vàng - Đang phục hồi)
 * - 75% – 100%: ready (Xanh - Sẵn sàng tập)
 */
export function classifyReadinessStatus(readinessPercent: number): MuscleReadinessStatus {
  if (readinessPercent <= 33) return 'fatigued';
  if (readinessPercent <= 74) return 'recovering';
  return 'ready';
}

/**
 * Trả về biến CSS SVG tương ứng với trạng thái phục hồi.
 */
export function getRecoveryColorVar(status: MuscleReadinessStatus): string {
  switch (status) {
    case 'fatigued':
      return 'var(--recovery-red-svg)';
    case 'recovering':
      return 'var(--recovery-yellow-svg)';
    case 'ready':
    default:
      return 'var(--recovery-green-svg)';
  }
}

/**
 * Tính bản đồ nhiệt phục hồi cho toàn bộ 14 nhóm cơ từ lịch sử buổi tập.
 * - Nhóm cơ chính chịu trọng số mệt mỏi 1.0 mỗi hiệp hoàn thành.
 * - Nhóm cơ phụ chịu trọng số 0.5 mỗi hiệp hoàn thành.
 * - Độ mỏi phân rã theo hàm mũ dựa trên `standardRecoveryHours` của từng nhóm cơ.
 */
export function computeRecoveryState(
  logs: readonly WorkoutSessionLog[],
  catalogMap: ReadonlyMap<string, Exercise>,
  nowIso: string = new Date().toISOString(),
  manualOverrides: Readonly<Partial<Record<MuscleGroupId, number>>> = {}
): RecoveryHeatmapResult {
  const nowMs = Date.parse(nowIso);
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();

  const accumulator: Record<
    MuscleGroupId,
    {
      fatigue: number;
      lastTrainedMs: number | null;
      recentSetsCount: number;
    }
  > = {} as Record<
    MuscleGroupId,
    { fatigue: number; lastTrainedMs: number | null; recentSetsCount: number }
  >;

  for (const muscleId of ALL_MUSCLE_IDS) {
    accumulator[muscleId] = {
      fatigue: 0,
      lastTrainedMs: null,
      recentSetsCount: 0,
    };
  }

  for (const log of logs) {
    if (log.status !== 'completed') continue;

    const timestampStr = log.endedAt ?? log.startedAt;
    const logMs = Date.parse(timestampStr);
    if (!Number.isFinite(logMs)) continue;

    const elapsedHours = (safeNowMs - logMs) / (1000 * 60 * 60);
    if (elapsedHours < 0 || elapsedHours > MAX_LOOKBACK_HOURS) continue;

    for (const entry of log.entries) {
      const exercise = catalogMap.get(entry.exerciseId);
      if (!exercise) continue;

      const completedWorkingSets = entry.sets.filter(
        (s) => s.isCompleted && s.setType === 'working'
      );
      if (completedWorkingSets.length === 0) continue;

      // Trung bình hệ số cường độ từ RPE (mặc định 1.0 ở RPE 8)
      const avgRpe =
        completedWorkingSets.reduce((sum, s) => sum + (s.rpe ?? 8), 0) /
        completedWorkingSets.length;
      const rpeFactor = clamp(0.8 + (avgRpe - 6) * 0.1, 0.75, 1.25);
      const baseSetFatigue = exercise.mechanic === 'compound' ? 18 : 14;

      const applyFatigue = (muscleId: MuscleGroupId, roleWeight: number) => {
        const meta = MUSCLE_METADATA[muscleId];
        const recHours = Math.max(24, meta.standardRecoveryHours);
        // Ở t = 0: decay = 1.0; ở t = recHours: decay ≈ 0.18; ở t >= 1.5*recHours: gần 0
        const decay = Math.exp(-1.75 * (elapsedHours / recHours));
        if (decay < 0.02) return;

        const sessionFatigue =
          completedWorkingSets.length * baseSetFatigue * roleWeight * rpeFactor * decay;

        const acc = accumulator[muscleId];
        acc.fatigue += sessionFatigue;
        acc.recentSetsCount += Math.round(completedWorkingSets.length * roleWeight * 10) / 10;
        if (acc.lastTrainedMs === null || logMs > acc.lastTrainedMs) {
          acc.lastTrainedMs = logMs;
        }
      };

      for (const primary of exercise.primaryMuscles) {
        applyFatigue(primary, 1.0);
      }
      for (const secondary of exercise.secondaryMuscles) {
        applyFatigue(secondary, 0.5);
      }
    }
  }

  const entries = {} as Record<MuscleGroupId, MuscleRecoveryDetail>;
  const readyMuscles: MuscleGroupId[] = [];
  const recoveringMuscles: MuscleGroupId[] = [];
  const fatiguedMuscles: MuscleGroupId[] = [];
  let sumReadiness = 0;

  for (const muscleId of ALL_MUSCLE_IDS) {
    const meta = MUSCLE_METADATA[muscleId];
    const acc = accumulator[muscleId];
    const manualDelta = manualOverrides[muscleId] ?? 0;

    const rawFatigue = clamp(acc.fatigue, 0, 100);
    const baseReadiness = 100 - rawFatigue;
    const readinessPercent = Math.round(clamp(baseReadiness + manualDelta, 0, 100));
    const fatigueScore = Math.round(clamp(100 - readinessPercent, 0, 100));
    const status = classifyReadinessStatus(readinessPercent);

    // Ước tính số giờ còn lại để đạt ngưỡng sẵn sàng (>= 75%)
    let hoursRemaining = 0;
    let estimatedFullRecoveryAt: string | null = null;
    if (readinessPercent < 75 && fatigueScore > 25) {
      // Giải gần đúng: 25 = fatigueScore * exp(-1.75 * dt / recHours)
      const ratio = Math.log(fatigueScore / 25) / 1.75;
      hoursRemaining = Math.max(1, Math.ceil(ratio * meta.standardRecoveryHours));
      estimatedFullRecoveryAt = new Date(
        safeNowMs + hoursRemaining * 60 * 60 * 1000
      ).toISOString();
    }

    let reasonVi = `${meta.nameVi} đã sẵn sàng tập luyện (${readinessPercent}%).`;
    if (status === 'fatigued') {
      reasonVi = `${meta.nameVi} đang mỏi cao (${readinessPercent}%) sau ${acc.recentSetsCount} hiệp gần đây — cần nghỉ thêm khoảng ${hoursRemaining} giờ.`;
    } else if (status === 'recovering') {
      reasonVi = `${meta.nameVi} đang phục hồi (${readinessPercent}%) — còn khoảng ${hoursRemaining} giờ để đạt trạng thái tối ưu.`;
    }

    entries[muscleId] = {
      muscleId,
      nameVi: meta.nameVi,
      standardRecoveryHours: meta.standardRecoveryHours,
      fatigueScore,
      readinessPercent,
      status,
      lastTrainedAt: acc.lastTrainedMs ? new Date(acc.lastTrainedMs).toISOString() : null,
      estimatedFullRecoveryAt,
      hoursRemaining,
      recentSetsCount: acc.recentSetsCount,
      manualDeltaPercent: manualDelta,
      reasonVi,
    };

    if (status === 'ready') readyMuscles.push(muscleId);
    else if (status === 'recovering') recoveringMuscles.push(muscleId);
    else fatiguedMuscles.push(muscleId);

    sumReadiness += readinessPercent;
  }

  return {
    updatedAt: new Date(safeNowMs).toISOString(),
    entries,
    readyMuscles,
    recoveringMuscles,
    fatiguedMuscles,
    overallReadinessPercent: Math.round(sumReadiness / ALL_MUSCLE_IDS.length),
  };
}

/**
 * Tạo bảng màu CSS phục vụ truyền thẳng vào `<MuscleBodyMapSvg mode="heatmap" />`.
 */
export function buildHeatmapMuscleColors(
  heatmap: RecoveryHeatmapResult
): Partial<Record<MuscleGroupId, string>> {
  const colors: Partial<Record<MuscleGroupId, string>> = {};
  for (const muscleId of ALL_MUSCLE_IDS) {
    colors[muscleId] = getRecoveryColorVar(heatmap.entries[muscleId].status);
  }
  return colors;
}

/**
 * Giải thích lý do gợi ý buổi tập hôm nay dựa trên trạng thái phục hồi cơ bắp.
 */
export function explainTodayRecommendationVi(
  heatmap: RecoveryHeatmapResult,
  todayTargetMuscles: readonly MuscleGroupId[]
): string {
  if (todayTargetMuscles.length === 0) {
    return `Hiện có ${heatmap.readyMuscles.length}/14 nhóm cơ ở trạng thái xanh sẵn sàng tập luyện.`;
  }

  const fatiguedInTarget = todayTargetMuscles.filter(
    (m) => heatmap.entries[m].status === 'fatigued'
  );
  const readyInTarget = todayTargetMuscles.filter(
    (m) => heatmap.entries[m].status === 'ready'
  );

  if (fatiguedInTarget.length > 0) {
    const names = fatiguedInTarget.map((m) => heatmap.entries[m].nameVi).join(', ');
    return `Cảnh báo: ${names} trong buổi tập hôm nay đang ở vùng Đỏ (cần nghỉ). Bạn có thể cân nhắc đổi bài, giảm tải bằng kiểm tra sẵn sàng hoặc chuyển sang nhóm cơ Xanh (${heatmap.readyMuscles.slice(0, 3).map((m) => heatmap.entries[m].nameVi).join(', ')}).`;
  }

  if (readyInTarget.length === todayTargetMuscles.length) {
    const names = readyInTarget.map((m) => heatmap.entries[m].nameVi).join(', ');
    return `Tối ưu: Toàn bộ nhóm cơ mục tiêu hôm nay (${names}) đều đang ở vùng Xanh sẵn sàng, trong khi các nhóm cơ vừa tập nặng gần đây được nghỉ phục hồi.`;
  }

  return `Phù hợp: Phần lớn nhóm cơ buổi hôm nay đã phục hồi tốt; các nhóm cơ đang vàng nên khởi động kỹ trước khi vào tạ chính.`;
}
