import type { AppDatabaseState, BackupEnvelope } from '@/domain/schemas';
import { nowIso, toLocalDateKey } from '@/domain/utils/dateUtils';
import { loggerService } from '@/services/loggerService';
import { migrateDatabaseState } from './migrations';
import { normalizeDatabaseState } from './normalizers';
import { assertSafeJsonStructure, validateBackupEnvelope } from './validators';

export type ProgressCallback = (percent: number, stageMessageVi: string) => void;

export interface BackupExportResult {
  jsonContent: string;
  fileName: string;
  byteSize: number;
  checksum: string;
}

/**
 * Tính mã băm kiểm tra toàn vẹn dữ liệu bằng thuật toán FNV-1a 64-bit mô phỏng ổn định trên mọi môi trường JS.
 */
export function computeDeterministicChecksum(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;

  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (code + i) & 0xffff;
    h2 = Math.imul(h2, 0x85ebca6b);
  }

  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}`;
}

/**
 * Xuất toàn bộ cơ sở dữ liệu ứng dụng thành chuỗi JSON sao lưu kèm checksum và thanh tiến trình.
 */
export async function exportDatabaseToJson(
  state: AppDatabaseState,
  onProgress?: ProgressCallback
): Promise<BackupExportResult> {
  onProgress?.(10, 'Đang chuẩn hóa dữ liệu trước khi đóng gói...');
  const normalized = normalizeDatabaseState(state);

  onProgress?.(45, 'Đang tính mã kiểm tra toàn vẹn dữ liệu...');
  const serializedData = JSON.stringify(normalized);
  const checksum = computeDeterministicChecksum(serializedData);

  const envelope: BackupEnvelope = {
    appName: 'Tool Gym',
    backupFormatVersion: 1,
    exportedAt: nowIso(),
    checksum,
    data: normalized,
  };

  onProgress?.(80, 'Đang tạo tệp sao lưu JSON...');
  const jsonContent = JSON.stringify(envelope, null, 2);
  const fileName = `tool-gym-backup-${toLocalDateKey()}.json`;
  const byteSize = new TextEncoder().encode(jsonContent).byteLength;

  onProgress?.(100, 'Xuất tệp sao lưu hoàn tất.');
  loggerService.info('JsonBackupService', `Đã xuất bản sao lưu ${fileName} (${byteSize} bytes).`);

  return {
    jsonContent,
    fileName,
    byteSize,
    checksum,
  };
}

/**
 * Đọc, kiểm tra bảo mật, xác minh checksum và khôi phục dữ liệu từ chuỗi JSON sao lưu.
 */
export async function importDatabaseFromJson(
  jsonText: string,
  onProgress?: ProgressCallback
): Promise<AppDatabaseState> {
  onProgress?.(10, 'Đang phân tích cú pháp tệp JSON...');
  if (!jsonText.trim()) {
    throw new Error('Nội dung tệp sao lưu đang trống.');
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(jsonText);
  } catch {
    throw new Error('Tệp không đúng định dạng JSON hợp lệ.');
  }

  onProgress?.(35, 'Đang kiểm tra an toàn cấu trúc dữ liệu...');
  assertSafeJsonStructure(parsedRaw);

  onProgress?.(60, 'Đang xác minh phiên bản và lược đồ dữ liệu...');
  const envelopeCheck = validateBackupEnvelope(parsedRaw);
  if (!envelopeCheck.success || !envelopeCheck.data) {
    throw new Error(`Tệp sao lưu không hợp lệ: ${envelopeCheck.errors[0] ?? 'Sai cấu trúc chuẩn.'}`);
  }

  const envelope = envelopeCheck.data;

  onProgress?.(80, 'Đang đối chiếu mã kiểm tra toàn vẹn (checksum)...');
  const expectedChecksum = computeDeterministicChecksum(JSON.stringify(envelope.data));
  if (envelope.checksum !== expectedChecksum) {
    throw new Error(
      'Mã kiểm tra toàn vẹn (checksum) không khớp. Tệp sao lưu có thể đã bị chỉnh sửa hoặc hỏng.'
    );
  }

  const { state } = migrateDatabaseState(envelope.data);
  const finalState = normalizeDatabaseState(state);

  onProgress?.(100, 'Khôi phục dữ liệu từ bản sao lưu thành công.');
  loggerService.info('JsonBackupService', 'Đã nhập và khôi phục dữ liệu từ bản sao lưu JSON.');

  return finalState;
}
