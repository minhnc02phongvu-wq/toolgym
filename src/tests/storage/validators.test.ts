import { describe, expect, it } from 'vitest';
import {
  assertSafeJsonStructure,
  findPrototypePollutionKey,
  validateBackupEnvelope,
  validateDatabaseState,
} from '@/storage/validators';
import { createSampleDatabaseState } from '@/tests/fixtures/sampleData';

describe('Kiểm thử kiểm tra hợp lệ và chống Prototype Pollution (validators)', () => {
  it('chấp nhận cấu trúc AppDatabaseState hợp lệ', () => {
    const sample = createSampleDatabaseState();
    const result = validateDatabaseState(sample);
    expect(result.success).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.data?.userProfile.displayName).toBe('Nguyễn Minh Tuấn');
  });

  it('từ chối dữ liệu sai kiểu hoặc vi phạm ràng buộc Zod kèm thông báo tiếng Việt', () => {
    const invalidState = {
      ...createSampleDatabaseState(),
      userProfile: {
        ...createSampleDatabaseState().userProfile,
        bodyWeightKg: -10,
      },
    };
    const result = validateDatabaseState(invalidState);
    expect(result.success).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors[0]).toContain('Trường');
  });

  it('phát hiện và chặn khóa __proto__ ở cấp gốc từ JSON.parse', () => {
    const malicious = JSON.parse('{"__proto__": {"isAdmin": true}, "schemaVersion": 1}');
    expect(findPrototypePollutionKey(malicious)).toBe('$.__proto__');
    expect(() => assertSafeJsonStructure(malicious)).toThrow(/Prototype Pollution/);

    const result = validateDatabaseState(malicious);
    expect(result.success).toBe(false);
    expect(result.errors[0]).toContain('Prototype Pollution');
  });

  it('phát hiện và chặn khóa constructor và prototype ở các nhánh lồng nhau', () => {
    const withConstructor = JSON.parse(
      '{"data": {"nested": [{"constructor": {"prototype": {"x": 1}}}]}}'
    );
    expect(findPrototypePollutionKey(withConstructor)).toBe('$.data.nested[0].constructor');

    const withPrototype = JSON.parse('{"userProfile": {"prototype": {}}}');
    const envelopeCheck = validateBackupEnvelope(withPrototype);
    expect(envelopeCheck.success).toBe(false);
    expect(envelopeCheck.errors[0]).toContain('Prototype Pollution');
  });
});
