import {
  AppDatabaseStateSchema,
  BackupEnvelopeSchema,
  type AppDatabaseState,
  type BackupEnvelope,
} from '@/domain/schemas';

const FORBIDDEN_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Kết quả kiểm tra tính hợp lệ dữ liệu.
 */
export interface ValidationResult<T> {
  success: boolean;
  data?: T;
  errors: string[];
}

/**
 * Quét đệ quy mọi đối tượng và mảng để phát hiện khóa nguy hiểm gây Prototype Pollution
 * (`__proto__`, `constructor`, `prototype`).
 */
export function findPrototypePollutionKey(value: unknown, path = '$'): string | null {
  if (value === null || typeof value !== 'object') {
    return null;
  }

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const hit = findPrototypePollutionKey(value[i], `${path}[${i}]`);
      if (hit) return hit;
    }
    return null;
  }

  // Dùng Object.getOwnPropertyNames để bắt chính xác thuộc tính __proto__ sau JSON.parse
  const ownKeys = Object.getOwnPropertyNames(value);
  for (const key of ownKeys) {
    if (FORBIDDEN_PROTO_KEYS.has(key)) {
      return `${path}.${key}`;
    }
    const nested = (value as Record<string, unknown>)[key];
    const hit = findPrototypePollutionKey(nested, `${path}.${key}`);
    if (hit) return hit;
  }

  return null;
}

/**
 * Ném lỗi rõ ràng bằng tiếng Việt nếu payload chứa khóa Prototype Pollution.
 */
export function assertSafeJsonStructure(value: unknown): void {
  const dangerousPath = findPrototypePollutionKey(value);
  if (dangerousPath) {
    throw new Error(
      `Phát hiện khóa không an toàn có nguy cơ gây Prototype Pollution tại "${dangerousPath}".`
    );
  }
}

/**
 * Chuyển đổi danh sách lỗi Zod thành thông điệp tiếng Việt dễ hiểu.
 */
function formatZodIssuesVi(issues: readonly { path: (string | number)[]; message: string }[]): string[] {
  return issues.map((issue) => {
    const pathText = issue.path.length > 0 ? issue.path.join('.') : 'gốc dữ liệu';
    return `Trường "${pathText}": ${issue.message}`;
  });
}

/**
 * Kiểm tra toàn bộ cấu trúc AppDatabaseState bằng Zod và kiểm tra bảo mật Prototype Pollution.
 */
export function validateDatabaseState(raw: unknown): ValidationResult<AppDatabaseState> {
  try {
    assertSafeJsonStructure(raw);
  } catch (error) {
    return {
      success: false,
      errors: [error instanceof Error ? error.message : 'Dữ liệu chứa cấu trúc không an toàn.'],
    };
  }

  const parsed = AppDatabaseStateSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      errors: formatZodIssuesVi(parsed.error.issues),
    };
  }

  return {
    success: true,
    data: parsed.data,
    errors: [],
  };
}

/**
 * Kiểm tra gói sao lưu JSON (BackupEnvelope) trước khi khôi phục dữ liệu.
 */
export function validateBackupEnvelope(raw: unknown): ValidationResult<BackupEnvelope> {
  try {
    assertSafeJsonStructure(raw);
  } catch (error) {
    return {
      success: false,
      errors: [error instanceof Error ? error.message : 'Tệp sao lưu chứa khóa không an toàn.'],
    };
  }

  const parsed = BackupEnvelopeSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      errors: formatZodIssuesVi(parsed.error.issues),
    };
  }

  return {
    success: true,
    data: parsed.data,
    errors: [],
  };
}
