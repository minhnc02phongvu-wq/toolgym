import { EXERCISE_BY_ID } from '@/data/exercises';
import { roundWeightToEquipment } from '@/domain/engines/equipmentFilterEngine';
import type {
  EquipmentProfile,
  Exercise,
  PlannedExercise,
  ReadinessInput,
  ReadinessStatus,
} from '@/domain/schemas';

/**
 * Kiểu tra cứu danh mục bài tập (hỗ trợ cả Map và Object thuần).
 */
export type ExerciseCatalogLookup =
  | ReadonlyMap<string, Exercise>
  | Readonly<Record<string, Exercise>>;

/**
 * Màu sắc trực quan cho badge trạng thái sẵn sàng (Xanh / Vàng / Đỏ).
 */
export type ReadinessVisualColor = 'green' | 'yellow' | 'red';

/**
 * Kết quả chấm điểm sẵn sàng đầu ngày (0–100).
 */
export interface ReadinessScoreResult {
  score: number;
  status: ReadinessStatus;
  statusLabelVi: string;
  visualColor: ReadinessVisualColor;
}

/**
 * Tùy chọn điều chỉnh buổi tập theo mức độ sẵn sàng.
 */
export interface ReadinessAdjustmentOptions {
  /** Có cho phép tăng nhẹ RPE (+0.5, tối đa 9.5) khi ở trạng thái Sung sức (`peak`) hay không. */
  boostPeakRpe?: boolean;
}

/**
 * Kết quả điều chỉnh buổi tập hôm nay theo mức độ sẵn sàng (không làm thay đổi giáo án gốc).
 */
export interface SessionReadinessAdjustmentResult {
  readinessScore: number;
  status: ReadinessStatus;
  statusLabelVi: string;
  visualColor: ReadinessVisualColor;
  volumeMultiplier: number;
  loadMultiplier: number;
  adjustedExercises: PlannedExercise[];
  summaryNoteVi: string;
  recommendationsVi: string[];
  originalTotalSets: number;
  adjustedTotalSets: number;
  estimatedMinutes: number;
}

/**
 * Giới hạn giá trị số trong khoảng [min, max] và xử lý an toàn trường hợp NaN/Infinity.
 */
function clampNumber(value: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

/**
 * Làm tròn giá trị RPE về bước 0.5 trong biên hợp lệ [5, 10].
 */
function clampRpeHalfStep(value: number, maxRpe = 10): number {
  const clamped = Math.min(maxRpe, Math.max(5, value));
  return Math.round(clamped * 2) / 2;
}

/**
 * Tra cứu bài tập từ Map hoặc Record một cách an toàn.
 */
function lookupExerciseFromCatalog(
  catalogMap: ExerciseCatalogLookup | undefined,
  exerciseId: string
): Exercise | undefined {
  if (!catalogMap) {
    return EXERCISE_BY_ID.get(exerciseId);
  }
  if (catalogMap instanceof Map || typeof (catalogMap as ReadonlyMap<string, Exercise>).get === 'function') {
    return (catalogMap as ReadonlyMap<string, Exercise>).get(exerciseId);
  }
  return (catalogMap as Readonly<Record<string, Exercise>>)[exerciseId];
}

/**
 * Sao chép sâu một PlannedExercise để tuyệt đối không làm biến đổi dữ liệu giáo án gốc.
 */
function clonePlannedExercise(exercise: PlannedExercise): PlannedExercise {
  return {
    ...exercise,
    ...(exercise.cautionWarningsVi
      ? { cautionWarningsVi: [...exercise.cautionWarningsVi] }
      : {}),
  };
}

/**
 * Tính toán mức tạ mới sau khi nhân hệ số giảm tải và làm tròn theo thiết bị thực tế.
 */
function scaleAndRoundWeightKg(
  originalWeightKg: number | undefined,
  loadMultiplier: number,
  exercise: Exercise | undefined,
  equipmentProfile: Pick<
    EquipmentProfile,
    'dumbbellWeightsKg' | 'dumbbellStepKg' | 'barbellIncrementKg'
  >
): number | undefined {
  if (typeof originalWeightKg !== 'number' || !Number.isFinite(originalWeightKg)) {
    return originalWeightKg;
  }
  if (originalWeightKg <= 0) {
    return 0;
  }

  const rawScaled = Math.max(0, originalWeightKg * loadMultiplier);
  if (rawScaled <= 0) {
    return 0;
  }

  if (exercise) {
    return Math.max(0, roundWeightToEquipment(rawScaled, exercise, equipmentProfile));
  }

  // Dự phòng khi không tìm thấy bài tập trong danh mục: làm tròn theo bước 0.5 kg
  return Math.max(0, Math.round(rawScaled / 0.5) * 0.5);
}

/**
 * Ước tính thời lượng buổi tập (phút) dựa trên tổng số hiệp và thời gian nghỉ.
 */
function estimateSessionMinutes(exercises: readonly PlannedExercise[]): number {
  if (exercises.length === 0) {
    return 0;
  }
  let totalSeconds = 8 * 60; // Khởi động tiêu chuẩn ~8 phút
  for (const item of exercises) {
    const setWorkSeconds = 40;
    const restSeconds = Math.max(15, item.restSeconds);
    totalSeconds += item.targetSets * setWorkSeconds + Math.max(0, item.targetSets - 1) * restSeconds;
    totalSeconds += 90; // Chuyển đổi giữa các bài
  }
  return Math.max(10, Math.round(totalSeconds / 60));
}

/**
 * Phân loại trạng thái, nhãn tiếng Việt và màu sắc từ điểm sẵn sàng 0–100.
 */
function classifyReadinessScore(score: number): Omit<ReadinessScoreResult, 'score'> {
  if (score >= 80) {
    return {
      status: 'peak',
      statusLabelVi: 'Sung sức',
      visualColor: 'green',
    };
  }
  if (score >= 60) {
    return {
      status: 'normal',
      statusLabelVi: 'Bình thường',
      visualColor: 'green',
    };
  }
  if (score >= 40) {
    return {
      status: 'moderate_fatigue',
      statusLabelVi: 'Mệt vừa',
      visualColor: 'yellow',
    };
  }
  return {
    status: 'high_fatigue',
    statusLabelVi: 'Mệt mỏi cao',
    visualColor: 'red',
  };
}

/**
 * Tính điểm sẵn sàng tập luyện đầu ngày (0–100) dựa trên:
 * - Chất lượng giấc ngủ (30%)
 * - Mức năng lượng (30%)
 * - Mức độ đau nhức cơ - đảo ngược (20%)
 * - Căng thẳng/Stress - đảo ngược (20%)
 * - Hiệu chỉnh phụ theo số giờ ngủ nếu người dùng cung cấp.
 */
export function calculateReadinessScore(readiness: ReadinessInput): ReadinessScoreResult {
  const sleepQuality = clampNumber(readiness.sleepQuality, 1, 5, 4);
  const energyLevel = clampNumber(readiness.energyLevel, 1, 5, 4);
  const sorenessLevel = clampNumber(readiness.sorenessLevel, 1, 5, 2);
  const stressLevel = clampNumber(readiness.stressLevel, 1, 5, 2);

  const sleepScore = ((sleepQuality - 1) / 4) * 100;
  const energyScore = ((energyLevel - 1) / 4) * 100;
  const sorenessScore = ((5 - sorenessLevel) / 4) * 100;
  const stressScore = ((5 - stressLevel) / 4) * 100;

  let weightedScore =
    sleepScore * 0.3 +
    energyScore * 0.3 +
    sorenessScore * 0.2 +
    stressScore * 0.2;

  if (typeof readiness.sleepHours === 'number' && Number.isFinite(readiness.sleepHours)) {
    const safeHours = clampNumber(readiness.sleepHours, 0, 24, 7.5);
    if (safeHours < 5) {
      weightedScore -= 10;
    } else if (safeHours < 6) {
      weightedScore -= 5;
    } else if (safeHours >= 8) {
      weightedScore += 3;
    }
  }

  const score = Math.round(Math.min(100, Math.max(0, weightedScore)));
  const classification = classifyReadinessScore(score);

  return {
    score,
    ...classification,
  };
}

/**
 * Tạo tóm tắt và danh sách khuyến nghị tiếng Việt sát với trạng thái đầu ngày.
 */
function buildReadinessGuidanceVi(
  status: ReadinessStatus,
  score: number,
  readiness: ReadinessInput,
  originalTotalSets: number,
  adjustedTotalSets: number
): { summaryNoteVi: string; recommendationsVi: string[] } {
  const recommendationsVi: string[] = [];

  if (status === 'peak') {
    recommendationsVi.push(
      'Cơ thể đang đạt trạng thái sung sức. Bạn có thể tự tin đẩy RPE nhỉnh hơn (+0.5, tối đa 9.5) ở các bài chính.'
    );
    recommendationsVi.push(
      'Giữ kỹ thuật chặt chẽ khi thử mức RPE cao và nghỉ đủ giữa các hiệp nặng.'
    );
  } else if (status === 'normal') {
    recommendationsVi.push(
      'Trạng thái ổn định. Thực hiện đúng số hiệp, mức tạ và RPE theo giáo án gốc đã thiết kế.'
    );
    recommendationsVi.push(
      'Duy trì khởi động 5–8 phút để tối ưu biên độ khớp trước hiệp chính.'
    );
  } else if (status === 'moderate_fatigue') {
    recommendationsVi.push(
      'Giảm bớt 1 hiệp mỗi bài (tối thiểu 2 hiệp), hạ ~10% mức tạ và giảm RPE -1 để tránh tích lũy quá tải.'
    );
    recommendationsVi.push(
      'Ưu tiên kiểm soát nhịp độ (tempo) và chất lượng co cơ thay vì cố đẩy nặng.'
    );
  } else {
    recommendationsVi.push(
      'Cơ thể đang mệt mỏi cao: chuyển sang chế độ phục hồi nhẹ/kỹ thuật (giảm ~35–40% số hiệp, giảm ~20% tạ, RPE ≤ 6.5).'
    );
    recommendationsVi.push(
      'Nếu cảm thấy chóng mặt hoặc đau khớp bất thường, hãy cân nhắc nghỉ ngơi hoặc chỉ giãn cơ, đi bộ nhẹ.'
    );
  }

  // Khuyến nghị cá nhân hóa theo từng chỉ số yếu
  if (readiness.sleepQuality <= 2 || (typeof readiness.sleepHours === 'number' && readiness.sleepHours < 6)) {
    recommendationsVi.push(
      'Giấc ngủ đêm qua chưa đủ sâu/đủ giờ — bổ sung nước điện giải và tránh tập đến kiệt sức hoàn toàn.'
    );
  }
  if (readiness.sorenessLevel >= 4) {
    recommendationsVi.push(
      'Độ đau nhức cơ (DOMS) đang cao — kéo dài thời gian làm nóng khớp và foam rolling nhẹ 5 phút đầu buổi.'
    );
  }
  if (readiness.stressLevel >= 4) {
    recommendationsVi.push(
      'Mức căng thẳng thần kinh cao — hít thở sâu giữa các hiệp và không ép phá kỷ lục 1RM hôm nay.'
    );
  }

  const summaryMap: Record<ReadinessStatus, string> = {
    peak: `Điểm sẵn sàng ${score}% (Sung sức): Giữ nguyên ${adjustedTotalSets} hiệp, tăng nhẹ cường độ RPE (+0.5, tối đa 9.5) để bứt phá hiệu quả.`,
    normal: `Điểm sẵn sàng ${score}% (Bình thường): Giữ nguyên 100% thông số giáo án gốc (${adjustedTotalSets} hiệp).`,
    moderate_fatigue: `Điểm sẵn sàng ${score}% (Mệt vừa): Điều chỉnh từ ${originalTotalSets} xuống ${adjustedTotalSets} hiệp, giảm ~10% tạ và hạ 1 RPE để giữ phong độ an toàn.`,
    high_fatigue: `Điểm sẵn sàng ${score}% (Mệt mỏi cao): Kích hoạt chế độ phục hồi kỹ thuật — giảm từ ${originalTotalSets} xuống ${adjustedTotalSets} hiệp, giảm ~20% tạ và giới hạn RPE ≤ 6.5.`,
  };

  return {
    summaryNoteVi: summaryMap[status],
    recommendationsVi,
  };
}

/**
 * Điều chỉnh danh sách bài tập cho BUỔI TẬP HÔM NAY dựa trên trạng thái sẵn sàng đầu ngày.
 * - Tuyệt đối không mutate mảng đầu vào hay giáo án gốc.
 * - Tự động làm tròn mức tạ mới theo hồ sơ thiết bị hiện tại (`roundWeightToEquipment`).
 */
export function adjustSessionForReadiness(
  exercises: readonly PlannedExercise[],
  readiness: ReadinessInput,
  catalogMap: ExerciseCatalogLookup | undefined,
  equipmentProfile: Pick<
    EquipmentProfile,
    'dumbbellWeightsKg' | 'dumbbellStepKg' | 'barbellIncrementKg'
  >,
  options?: ReadinessAdjustmentOptions
): SessionReadinessAdjustmentResult {
  const scoreResult = calculateReadinessScore(readiness);
  const boostPeakRpe = options?.boostPeakRpe ?? true;

  let loadMultiplier = 1;
  if (scoreResult.status === 'moderate_fatigue') {
    loadMultiplier = 0.9;
  } else if (scoreResult.status === 'high_fatigue') {
    loadMultiplier = 0.8;
  }

  const adjustedExercises: PlannedExercise[] = exercises.map((original) => {
    const cloned = clonePlannedExercise(original);
    const catalogExercise = lookupExerciseFromCatalog(catalogMap, cloned.exerciseId);
    const safeOriginalSets = Math.max(1, Math.round(cloned.targetSets));

    if (scoreResult.status === 'peak') {
      if (boostPeakRpe && typeof cloned.targetRpe === 'number') {
        cloned.targetRpe = clampRpeHalfStep(cloned.targetRpe + 0.5, 9.5);
      }
      cloned.targetSets = safeOriginalSets;
      return cloned;
    }

    if (scoreResult.status === 'normal') {
      cloned.targetSets = safeOriginalSets;
      return cloned;
    }

    if (scoreResult.status === 'moderate_fatigue') {
      // Giảm 1 hiệp, tối thiểu 2 hiệp (nếu bài gốc chỉ có 1 hiệp thì giữ nguyên 1)
      cloned.targetSets = safeOriginalSets <= 1 ? 1 : Math.max(2, safeOriginalSets - 1);
      cloned.recommendedWeightKg = scaleAndRoundWeightKg(
        cloned.recommendedWeightKg,
        loadMultiplier,
        catalogExercise,
        equipmentProfile
      );
      if (typeof cloned.targetRpe === 'number') {
        cloned.targetRpe = clampRpeHalfStep(cloned.targetRpe - 1, 9.5);
      }
      return cloned;
    }

    // high_fatigue: giảm 35–40% số hiệp (hệ số 0.62), tối thiểu 1 hiệp; giảm ~20% tạ; RPE <= 6.5
    cloned.targetSets = Math.max(
      1,
      Math.min(safeOriginalSets, Math.round(safeOriginalSets * 0.62))
    );
    cloned.recommendedWeightKg = scaleAndRoundWeightKg(
      cloned.recommendedWeightKg,
      loadMultiplier,
      catalogExercise,
      equipmentProfile
    );
    if (typeof cloned.targetRpe === 'number') {
      cloned.targetRpe = clampRpeHalfStep(Math.min(6.5, cloned.targetRpe - 2), 6.5);
    } else {
      cloned.targetRpe = 6.5;
    }
    return cloned;
  });

  const originalTotalSets = exercises.reduce(
    (sum, item) => sum + Math.max(1, Math.round(item.targetSets)),
    0
  );
  const adjustedTotalSets = adjustedExercises.reduce((sum, item) => sum + item.targetSets, 0);
  const volumeMultiplier =
    originalTotalSets > 0
      ? Math.round((adjustedTotalSets / originalTotalSets) * 100) / 100
      : 1;

  const estimatedMinutes = estimateSessionMinutes(adjustedExercises);
  const { summaryNoteVi, recommendationsVi } = buildReadinessGuidanceVi(
    scoreResult.status,
    scoreResult.score,
    readiness,
    originalTotalSets,
    adjustedTotalSets
  );

  return {
    readinessScore: scoreResult.score,
    status: scoreResult.status,
    statusLabelVi: scoreResult.statusLabelVi,
    visualColor: scoreResult.visualColor,
    volumeMultiplier,
    loadMultiplier,
    adjustedExercises,
    summaryNoteVi,
    recommendationsVi,
    originalTotalSets,
    adjustedTotalSets,
    estimatedMinutes,
  };
}
