import {
  DEFAULT_PLATE_WEIGHTS_KG,
  DEFAULT_PLATE_WEIGHTS_LB,
  STANDARD_PLATES_KG,
  STANDARD_PLATES_LB,
  type PlateSpec,
} from '@/data/constants/plateConfigs';
import type { WeightUnit } from '@/domain/schemas';

/**
 * Trạng thái kết quả tính toán lắp bánh tạ đối xứng hai bên thanh đòn.
 */
export type PlateDistributionStatus =
  | 'exact'
  | 'approximate'
  | 'bar_only'
  | 'below_bar'
  | 'invalid';

/**
 * Thông tin một bánh tạ được lắp trên một bên thanh đòn, kèm thông số vẽ SVG.
 */
export interface LoadedPlateItem {
  weight: number;
  unit: WeightUnit;
  colorHex: string;
  textColorHex: string;
  label: string;
  /** Tỷ lệ đường kính bánh tạ so với bánh lớn nhất (0.4 -> 1.0) */
  diameterRatio: number;
  /** Tỷ lệ độ dày bánh tạ để vẽ bề rộng trực quan trên SVG (0.45 -> 1.0) */
  thicknessRatio: number;
}

/**
 * Thông tin nhóm các bánh tạ cùng trọng lượng trên một bên thanh đòn (vd: 2×20kg).
 */
export interface GroupedPlateItem {
  weight: number;
  count: number;
  unit: WeightUnit;
  colorHex: string;
  textColorHex: string;
  label: string;
}

/**
 * Kết quả đầy đủ của bộ tính toán lắp bánh tạ.
 */
export interface PlateDistributionResult {
  targetWeight: number;
  barWeight: number;
  unit: WeightUnit;
  perSideTarget: number;
  perSideWeight: number;
  perSidePlates: LoadedPlateItem[];
  groupedPerSide: GroupedPlateItem[];
  achievedWeight: number;
  remainder: number;
  isExact: boolean;
  status: PlateDistributionStatus;
  summaryVi: string;
}

const THICKNESS_BY_KG: Readonly<Record<number, number>> = {
  25: 1.0,
  20: 0.9,
  15: 0.8,
  10: 0.72,
  5: 0.62,
  2.5: 0.54,
  1.25: 0.46,
};

const THICKNESS_BY_LB: Readonly<Record<number, number>> = {
  45: 0.96,
  35: 0.86,
  25: 0.76,
  10: 0.64,
  5: 0.54,
  2.5: 0.46,
};

/**
 * Làm tròn tối đa 2 chữ số thập phân để tránh sai số dấu phẩy động IEEE 754.
 */
function roundTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Định dạng số trọng lượng gọn gàng (loại bỏ .00 dư thừa).
 */
function formatNumberClean(value: number): string {
  const rounded = roundTwoDecimals(value);
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/**
 * Chọn màu chữ tương phản dễ đọc dựa trên màu nền bánh tạ.
 */
function resolveTextColorForPlate(colorHex: string): string {
  const normalized = colorHex.toUpperCase();
  if (normalized === '#F8FAFC' || normalized === '#EAB308' || normalized === '#94A3B8') {
    return '#0F172A';
  }
  return '#FFFFFF';
}

/**
 * Tra cứu thông số màu sắc và tỷ lệ kích thước chuẩn cho một cỡ bánh tạ.
 */
export function resolvePlateVisualSpec(
  weight: number,
  unit: WeightUnit,
  maxAvailableWeight: number
): LoadedPlateItem {
  const catalog: readonly PlateSpec[] =
    unit === 'lb' ? STANDARD_PLATES_LB : STANDARD_PLATES_KG;
  const matched = catalog.find((item) => Math.abs(item.weight - weight) < 0.001);

  if (matched) {
    const thicknessMap = unit === 'lb' ? THICKNESS_BY_LB : THICKNESS_BY_KG;
    const thicknessRatio =
      thicknessMap[matched.weight] ?? Math.max(0.45, Math.min(1, matched.diameterRatio * 0.9));
    return {
      weight: matched.weight,
      unit,
      colorHex: matched.colorHex,
      textColorHex: resolveTextColorForPlate(matched.colorHex),
      label: matched.label,
      diameterRatio: matched.diameterRatio,
      thicknessRatio,
    };
  }

  // Fallback hợp lý cho các cỡ bánh tạ lẻ tùy biến ngoài bảng IPF/LB chuẩn
  const safeMax = maxAvailableWeight > 0 ? maxAvailableWeight : weight;
  const ratio = Math.max(0.42, Math.min(1, 0.42 + (weight / safeMax) * 0.58));
  return {
    weight: roundTwoDecimals(weight),
    unit,
    colorHex: '#64748B',
    textColorHex: '#FFFFFF',
    label: `${formatNumberClean(weight)} ${unit}`,
    diameterRatio: roundTwoDecimals(ratio),
    thicknessRatio: roundTwoDecimals(Math.max(0.46, ratio * 0.85)),
  };
}

/**
 * Gom nhóm các bánh tạ giống nhau theo thứ tự từ lớn đến nhỏ.
 */
function groupPerSidePlates(plates: readonly LoadedPlateItem[]): GroupedPlateItem[] {
  const grouped = new Map<number, GroupedPlateItem>();

  for (const plate of plates) {
    const existing = grouped.get(plate.weight);
    if (existing) {
      existing.count += 1;
    } else {
      grouped.set(plate.weight, {
        weight: plate.weight,
        count: 1,
        unit: plate.unit,
        colorHex: plate.colorHex,
        textColorHex: plate.textColorHex,
        label: plate.label,
      });
    }
  }

  return Array.from(grouped.values());
}

/**
 * Tính toán phân bổ cặp bánh tạ đối xứng hai bên thanh đòn từ lớn đến nhỏ.
 *
 * @param targetWeight Mức tạ tổng mục tiêu (bao gồm cả thanh đòn).
 * @param barWeight Trọng lượng thanh đòn (mặc định thường là 20 kg hoặc 45 lb).
 * @param availablePlatePairs Danh sách các cỡ bánh tạ hiện có (tính cho một cặp 2 bên). Nếu bỏ qua sẽ dùng bộ chuẩn theo đơn vị.
 * @param unit Đơn vị tính ('kg' hoặc 'lb', mặc định 'kg').
 */
export function calculatePlateDistribution(
  targetWeight: number,
  barWeight: number,
  availablePlatePairs?: readonly number[],
  unit: WeightUnit = 'kg'
): PlateDistributionResult {
  const normalizedUnit: WeightUnit = unit === 'lb' ? 'lb' : 'kg';

  // Kiểm tra dữ liệu đầu vào hợp lệ
  if (
    !Number.isFinite(targetWeight) ||
    targetWeight <= 0 ||
    !Number.isFinite(barWeight) ||
    barWeight < 0
  ) {
    return {
      targetWeight: Number.isFinite(targetWeight) ? roundTwoDecimals(targetWeight) : 0,
      barWeight: Number.isFinite(barWeight) && barWeight >= 0 ? roundTwoDecimals(barWeight) : 0,
      unit: normalizedUnit,
      perSideTarget: 0,
      perSideWeight: 0,
      perSidePlates: [],
      groupedPerSide: [],
      achievedWeight: 0,
      remainder: 0,
      isExact: false,
      status: 'invalid',
      summaryVi: 'Mức tạ mục tiêu hoặc trọng lượng thanh đòn không hợp lệ (cần > 0).',
    };
  }

  const cleanTarget = roundTwoDecimals(targetWeight);
  const cleanBar = roundTwoDecimals(barWeight);

  // Trường hợp mục tiêu nhẹ hơn thanh đòn
  if (cleanTarget < cleanBar - 0.009) {
    return {
      targetWeight: cleanTarget,
      barWeight: cleanBar,
      unit: normalizedUnit,
      perSideTarget: 0,
      perSideWeight: 0,
      perSidePlates: [],
      groupedPerSide: [],
      achievedWeight: cleanBar,
      remainder: roundTwoDecimals(cleanTarget - cleanBar),
      isExact: false,
      status: 'below_bar',
      summaryVi: `Mục tiêu ${formatNumberClean(cleanTarget)} ${normalizedUnit} nhẹ hơn thanh đòn (${formatNumberClean(cleanBar)} ${normalizedUnit}).`,
    };
  }

  // Trường hợp mục tiêu đúng bằng thanh đòn không
  if (Math.abs(cleanTarget - cleanBar) < 0.01) {
    return {
      targetWeight: cleanTarget,
      barWeight: cleanBar,
      unit: normalizedUnit,
      perSideTarget: 0,
      perSideWeight: 0,
      perSidePlates: [],
      groupedPerSide: [],
      achievedWeight: cleanBar,
      remainder: 0,
      isExact: true,
      status: 'bar_only',
      summaryVi: `Chỉ dùng thanh đòn ${formatNumberClean(cleanBar)} ${normalizedUnit}, không cần lắp thêm bánh tạ.`,
    };
  }

  // Chuẩn hóa danh sách bánh tạ khả dụng theo thứ tự giảm dần
  const rawPlates =
    availablePlatePairs !== undefined
      ? availablePlatePairs
      : normalizedUnit === 'lb'
        ? DEFAULT_PLATE_WEIGHTS_LB
        : DEFAULT_PLATE_WEIGHTS_KG;

  const sortedPlates = Array.from(
    new Set(
      rawPlates
        .filter((weight) => Number.isFinite(weight) && weight > 0)
        .map((weight) => roundTwoDecimals(weight))
    )
  ).sort((a, b) => b - a);

  const perSideTarget = roundTwoDecimals((cleanTarget - cleanBar) / 2);
  const maxPlateWeight = sortedPlates[0] ?? 0;

  // Chuyển sang phần nghìn (milli) để tránh sai số dấu phẩy động khi trừ liên tiếp
  let remainingMilli = Math.round(((cleanTarget - cleanBar) / 2) * 1000);
  const perSidePlates: LoadedPlateItem[] = [];
  let perSideWeightMilli = 0;

  for (const plateWeight of sortedPlates) {
    const plateMilli = Math.round(plateWeight * 1000);
    if (plateMilli <= 0 || remainingMilli < plateMilli) {
      continue;
    }

    const count = Math.floor(remainingMilli / plateMilli);
    if (count <= 0) {
      continue;
    }

    const visualSpec = resolvePlateVisualSpec(plateWeight, normalizedUnit, maxPlateWeight);
    // Giới hạn hợp lý tối đa 40 bánh mỗi cỡ để bảo vệ giao diện khi người dùng nhập số quá lớn
    const safePushCount = Math.min(count, 40);
    for (let i = 0; i < safePushCount; i += 1) {
      perSidePlates.push(visualSpec);
    }

    perSideWeightMilli += count * plateMilli;
    remainingMilli -= count * plateMilli;
  }

  const perSideWeight = roundTwoDecimals(perSideWeightMilli / 1000);
  const achievedWeight = roundTwoDecimals(cleanBar + perSideWeight * 2);
  const remainder = roundTwoDecimals(cleanTarget - achievedWeight);
  const isExact = Math.abs(remainder) < 0.01;
  const status: PlateDistributionStatus = isExact ? 'exact' : 'approximate';
  const groupedPerSide = groupPerSidePlates(perSidePlates);

  let summaryVi: string;
  if (isExact) {
    const plateSummary = groupedPerSide
      .map((item) => `${item.count}×${formatNumberClean(item.weight)}${normalizedUnit}`)
      .join(' + ');
    summaryVi = `Mỗi bên: ${plateSummary} • Tổng đạt ${formatNumberClean(achievedWeight)} ${normalizedUnit}`;
  } else {
    const signedDiff = roundTwoDecimals(achievedWeight - cleanTarget);
    const diffText =
      signedDiff >= 0
        ? `+${formatNumberClean(signedDiff)}`
        : formatNumberClean(signedDiff);
    summaryVi = `Mục tiêu ${formatNumberClean(cleanTarget)} ${normalizedUnit} -> Lắp gần nhất ${formatNumberClean(achievedWeight)} ${normalizedUnit} (lệch ${diffText} ${normalizedUnit})`;
  }

  return {
    targetWeight: cleanTarget,
    barWeight: cleanBar,
    unit: normalizedUnit,
    perSideTarget,
    perSideWeight,
    perSidePlates,
    groupedPerSide,
    achievedWeight,
    remainder,
    isExact,
    status,
    summaryVi,
  };
}
