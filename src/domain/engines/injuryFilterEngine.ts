import {
  INJURY_GUIDELINES,
  JOINT_STRESS_TAG_LABELS_VI,
} from '@/data/presets/injuryGuidelines';
import { filterExercisesByEquipment } from '@/domain/engines/equipmentFilterEngine';
import type {
  EquipmentProfile,
  Exercise,
  InjuryRecord,
  InjuryRegion,
  JointStressTag,
} from '@/domain/schemas';

/**
 * Mức độ an toàn của một bài tập đối với hồ sơ chấn thương hiện tại.
 */
export type ExerciseSafetyStatus = 'safe' | 'caution' | 'contraindicated';

/**
 * Kết quả đánh giá chi tiết mức độ an toàn của một bài tập.
 */
export interface ExerciseInjuryEvaluation {
  status: ExerciseSafetyStatus;
  /** Hệ số điều chỉnh mức tạ khuyến nghị: 1 (an toàn), 0.85 (nhẹ), 0.75 (gián tiếp trung bình), 0 (loại bỏ). */
  loadModifier: number;
  warningsVi: string[];
  matchedRegions: InjuryRegion[];
  matchedStressTags: JointStressTag[];
  triggeringInjuries: InjuryRecord[];
}

/**
 * Tùy chọn cho hàm lọc danh sách bài tập an toàn.
 */
export interface FilterSafeExercisesOptions {
  /** Có giữ lại các bài ở mức Cần thận trọng (caution) hay không. Mặc định là true (chỉ loại contraindicated). */
  includeCaution?: boolean;
}

/**
 * Chi tiết một bài tập đi kèm kết quả đánh giá chấn thương.
 */
export interface InjuryImpactItem {
  exercise: Exercise;
  evaluation: ExerciseInjuryEvaluation;
}

/**
 * Tổng hợp tác động của hồ sơ chấn thương lên toàn bộ kho bài tập.
 */
export interface InjuryImpactSummary {
  totalCount: number;
  safeCount: number;
  cautionCount: number;
  contraindicatedCount: number;
  /** Tổng số bài vẫn có thể tập (An toàn + Cần thận trọng). */
  allowedCount: number;
  activeInjuryCount: number;
  safeExercises: Exercise[];
  cautionExercises: InjuryImpactItem[];
  contraindicatedExercises: InjuryImpactItem[];
}

/**
 * Tổng hợp kết quả giao thoa giữa bộ lọc Thiết bị (#1) và bộ lọc Chấn thương (#2).
 */
export interface CombinedAvailabilitySummary {
  totalCatalogCount: number;
  equipmentAvailableCount: number;
  combinedAllowedCount: number;
  combinedSafeOnlyCount: number;
  blockedByInjuryCount: number;
  combinedAllowedExercises: Exercise[];
  /** True khi số bài khả dụng còn lại dưới 5 bài, cần cảnh báo và gợi ý giải pháp. */
  isCriticallyLow: boolean;
}

const STATUS_SEVERITY_RANK: Record<ExerciseSafetyStatus, number> = {
  safe: 0,
  caution: 1,
  contraindicated: 2,
};

interface SingleInjuryImpact {
  status: Exclude<ExerciseSafetyStatus, 'safe'>;
  loadModifier: number;
  warningVi: string;
  matchedTags: JointStressTag[];
}

/**
 * Đánh giá tác động của một bản ghi chấn thương đơn lẻ lên bài tập.
 */
function evaluateSingleInjury(
  exercise: Pick<Exercise, 'contraindicatedRegions' | 'jointStressTags'>,
  injury: InjuryRecord
): SingleInjuryImpact | null {
  const guideline = INJURY_GUIDELINES[injury.region];
  const regionNameVi = guideline?.nameVi ?? injury.region;
  const guidelineTags = guideline?.jointStressTags ?? [];

  const isDirectRegionMatch = exercise.contraindicatedRegions.includes(injury.region);
  const matchedTags = exercise.jointStressTags.filter((tag) => guidelineTags.includes(tag));
  const hasTagMatch = matchedTags.length > 0;

  if (!isDirectRegionMatch && !hasTagMatch) {
    return null;
  }

  const tagSummaryVi = matchedTags
    .map((tag) => JOINT_STRESS_TAG_LABELS_VI[tag] ?? tag)
    .join(', ');

  if (injury.severity === 'severe') {
    const reasonDetail = isDirectRegionMatch
      ? 'nằm trong vùng chống chỉ định trực tiếp'
      : `tạo tải trọng khớp liên quan (${tagSummaryVi})`;

    return {
      status: 'contraindicated',
      loadModifier: 0,
      matchedTags,
      warningVi: `Chống chỉ định tuyệt đối: ${regionNameVi} đang chấn thương mức Nặng và bài tập này ${reasonDetail}. Cần loại bỏ hoàn toàn (0% tải).`,
    };
  }

  if (injury.severity === 'moderate') {
    if (isDirectRegionMatch) {
      return {
        status: 'contraindicated',
        loadModifier: 0,
        matchedTags,
        warningVi: `Chống chỉ định: ${regionNameVi} đang ở mức Trung bình và bài tập tác động trực tiếp lên vùng tổn thương. Khuyến nghị loại bỏ khỏi lịch tập.`,
      };
    }

    return {
      status: 'caution',
      loadModifier: 0.75,
      matchedTags,
      warningVi: `Cần thận trọng: ${regionNameVi} đang đau mức Trung bình; bài tập gây áp lực gián tiếp (${tagSummaryVi}). Giảm mức tạ tối đa còn 75% và theo dõi cảm giác khớp.`,
    };
  }

  // Mức nhẹ (mild): giữ bài tập nhưng cảnh báo giảm tải còn 85%
  const mildDetail = isDirectRegionMatch
    ? 'tác động vào vùng đang đau nhẹ'
    : `có yếu tố tải trọng khớp (${tagSummaryVi})`;

  return {
    status: 'caution',
    loadModifier: 0.85,
    matchedTags,
    warningVi: `Cần thận trọng: ${regionNameVi} đang đau mức Nhẹ và bài tập ${mildDetail}. Giảm tải còn 85%, khởi động kỹ và dừng ngay nếu đau nhói.`,
  };
}

/**
 * Đánh giá mức độ an toàn của một bài tập đối với danh sách chấn thương hiện tại.
 * - Chỉ xét các bản ghi có `isActive === true`.
 * - Nếu nhiều chấn thương cùng ảnh hưởng, hệ thống luôn áp dụng ngưỡng khắt khe nhất
 *   (trạng thái nghiêm trọng nhất và hệ số tải `loadModifier` thấp nhất).
 */
export function evaluateExerciseSafety(
  exercise: Pick<Exercise, 'contraindicatedRegions' | 'jointStressTags'>,
  injuryProfile: readonly InjuryRecord[]
): ExerciseInjuryEvaluation {
  const activeInjuries = injuryProfile.filter((item) => item.isActive);

  if (activeInjuries.length === 0) {
    return {
      status: 'safe',
      loadModifier: 1,
      warningsVi: [],
      matchedRegions: [],
      matchedStressTags: [],
      triggeringInjuries: [],
    };
  }

  let worstStatus: ExerciseSafetyStatus = 'safe';
  let minLoadModifier = 1;
  const warningsVi: string[] = [];
  const matchedRegionsSet = new Set<InjuryRegion>();
  const matchedStressTagsSet = new Set<JointStressTag>();
  const triggeringInjuries: InjuryRecord[] = [];

  for (const injury of activeInjuries) {
    const impact = evaluateSingleInjury(exercise, injury);
    if (!impact) {
      continue;
    }

    triggeringInjuries.push(injury);
    matchedRegionsSet.add(injury.region);
    for (const tag of impact.matchedTags) {
      matchedStressTagsSet.add(tag);
    }

    if (!warningsVi.includes(impact.warningVi)) {
      warningsVi.push(impact.warningVi);
    }

    if (STATUS_SEVERITY_RANK[impact.status] > STATUS_SEVERITY_RANK[worstStatus]) {
      worstStatus = impact.status;
    }

    if (impact.loadModifier < minLoadModifier) {
      minLoadModifier = impact.loadModifier;
    }
  }

  if (worstStatus === 'safe') {
    return {
      status: 'safe',
      loadModifier: 1,
      warningsVi: [],
      matchedRegions: [],
      matchedStressTags: [],
      triggeringInjuries: [],
    };
  }

  return {
    status: worstStatus,
    loadModifier: minLoadModifier,
    warningsVi,
    matchedRegions: Array.from(matchedRegionsSet),
    matchedStressTags: Array.from(matchedStressTagsSet),
    triggeringInjuries,
  };
}

/**
 * Lọc danh sách bài tập an toàn theo hồ sơ chấn thương.
 * Mặc định loại bỏ các bài `contraindicated` và giữ lại các bài `safe` cùng `caution`.
 * Truyền `{ includeCaution: false }` nếu chỉ muốn giữ các bài an toàn tuyệt đối (`safe`).
 */
export function filterSafeExercises(
  catalog: readonly Exercise[],
  injuryProfile: readonly InjuryRecord[],
  options?: FilterSafeExercisesOptions
): Exercise[] {
  const includeCaution = options?.includeCaution ?? true;

  return catalog.filter((exercise) => {
    const evaluation = evaluateExerciseSafety(exercise, injuryProfile);
    if (evaluation.status === 'contraindicated') {
      return false;
    }
    if (evaluation.status === 'caution' && !includeCaution) {
      return false;
    }
    return true;
  });
}

/**
 * Thống kê tổng hợp số lượng bài tập An toàn / Cần thận trọng / Bị loại trừ
 * trên toàn bộ danh mục bài tập hiện có.
 */
export function summarizeInjuryImpact(
  catalog: readonly Exercise[],
  injuryProfile: readonly InjuryRecord[]
): InjuryImpactSummary {
  const safeExercises: Exercise[] = [];
  const cautionExercises: InjuryImpactItem[] = [];
  const contraindicatedExercises: InjuryImpactItem[] = [];

  for (const exercise of catalog) {
    const evaluation = evaluateExerciseSafety(exercise, injuryProfile);
    if (evaluation.status === 'safe') {
      safeExercises.push(exercise);
    } else if (evaluation.status === 'caution') {
      cautionExercises.push({ exercise, evaluation });
    } else {
      contraindicatedExercises.push({ exercise, evaluation });
    }
  }

  return {
    totalCount: catalog.length,
    safeCount: safeExercises.length,
    cautionCount: cautionExercises.length,
    contraindicatedCount: contraindicatedExercises.length,
    allowedCount: safeExercises.length + cautionExercises.length,
    activeInjuryCount: injuryProfile.filter((item) => item.isActive).length,
    safeExercises,
    cautionExercises,
    contraindicatedExercises,
  };
}

/**
 * Đánh giá giao thoa đồng thời giữa bộ lọc Thiết bị (#1) và bộ lọc Chấn thương (#2).
 * Dùng để phát hiện tình huống tập hợp bài tập khả dụng bị thu hẹp quá mức (< 5 bài).
 */
export function evaluateCombinedAvailability(
  catalog: readonly Exercise[],
  equipmentProfile: Pick<EquipmentProfile, 'availableEquipment'>,
  injuryProfile: readonly InjuryRecord[],
  options?: FilterSafeExercisesOptions
): CombinedAvailabilitySummary {
  const equipmentAvailable = filterExercisesByEquipment(catalog, equipmentProfile);
  const combinedAllowedExercises = filterSafeExercises(equipmentAvailable, injuryProfile, options);
  const combinedSafeOnlyCount = filterSafeExercises(equipmentAvailable, injuryProfile, {
    includeCaution: false,
  }).length;

  return {
    totalCatalogCount: catalog.length,
    equipmentAvailableCount: equipmentAvailable.length,
    combinedAllowedCount: combinedAllowedExercises.length,
    combinedSafeOnlyCount,
    blockedByInjuryCount: equipmentAvailable.length - combinedAllowedExercises.length,
    combinedAllowedExercises,
    isCriticallyLow: combinedAllowedExercises.length < 5,
  };
}
