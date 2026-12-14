import { z } from 'zod';
import { BodyRegionSchema, IsoDateStringSchema, type BodyRegion } from './common.types';

/**
 * Vùng cơ thể / khớp áp dụng quy tắc hạn chế chấn thương.
 */
export type InjuryRegion = BodyRegion;

/**
 * Mức độ nghiêm trọng của tình trạng đau hoặc chấn thương.
 */
export const InjurySeveritySchema = z.enum(['mild', 'moderate', 'severe']);
export type InjurySeverity = z.infer<typeof InjurySeveritySchema>;

/**
 * Nhãn tiếng Việt chuẩn cho 3 mức độ chấn thương.
 */
export const INJURY_SEVERITY_LABELS_VI: Record<InjurySeverity, string> = {
  mild: 'Nhẹ',
  moderate: 'Trung bình',
  severe: 'Nặng',
};

/**
 * Bản ghi chấn thương / vùng cần hạn chế tải để hệ thống tự cảnh báo hoặc đổi bài an toàn.
 */
export const InjuryRecordSchema = z.object({
  id: z.string().min(2, 'Mã bản ghi chấn thương không được để trống.'),
  region: BodyRegionSchema,
  severity: InjurySeveritySchema,
  isActive: z.boolean().default(true),
  notesVi: z.string().max(300, 'Ghi chú tối đa 300 ký tự.').default(''),
  reportedAt: IsoDateStringSchema,
  resolvedAt: IsoDateStringSchema.nullable().default(null),
});

export type InjuryRecord = z.infer<typeof InjuryRecordSchema>;

/**
 * Hồ sơ tập hợp các vùng chấn thương / hạn chế vận động của người tập.
 */
export type InjuryProfile = InjuryRecord[];
