import { describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION } from '@/domain/schemas';
import { createDefaultDatabaseState, migrateDatabaseState } from '@/storage/migrations';
import { createSampleDatabaseState } from '@/tests/fixtures/sampleData';

describe('Kiểm thử nâng cấp dữ liệu (migrations)', () => {
  it('khởi tạo trạng thái mặc định hợp lệ khi DB trống hoặc null', () => {
    const resNull = migrateDatabaseState(null);
    expect(resNull.migrated).toBe(true);
    expect(resNull.fromVersion).toBe(0);
    expect(resNull.state.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(resNull.state.userProfile.displayName).toBe('Người tập Tool Gym');
    expect(resNull.state.equipmentProfile.availableEquipment.length).toBeGreaterThan(5);
  });

  it('nâng cấp dữ liệu phiên bản cũ v0 thiếu trường mà vẫn giữ nguyên thông tin hợp lệ của người dùng', () => {
    const legacyRaw = {
      schemaVersion: 0,
      userProfile: {
        displayName: 'Trần Hoàng Nam',
        bodyWeightKg: 82,
        preferredUnit: 'lb',
      },
      workoutLogs: [],
    };

    const result = migrateDatabaseState(legacyRaw);
    expect(result.migrated).toBe(true);
    expect(result.fromVersion).toBe(0);
    expect(result.state.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(result.state.userProfile.displayName).toBe('Trần Hoàng Nam');
    expect(result.state.userProfile.bodyWeightKg).toBe(82);
    expect(result.state.userProfile.preferredUnit).toBe('lb');
    // Các trường thiếu phải được điền từ mặc định
    expect(result.state.userProfile.preferences.theme).toBe('dark');
    expect(result.state.equipmentProfile.availablePlatesKg.length).toBeGreaterThan(0);
  });

  it('giữ nguyên dữ liệu v1 hợp lệ và không đánh dấu migrated', () => {
    const sample = createSampleDatabaseState();
    const result = migrateDatabaseState(sample);

    expect(result.migrated).toBe(false);
    expect(result.fromVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(result.state.userProfile.displayName).toBe('Nguyễn Minh Tuấn');
    expect(result.state.workoutLogs).toHaveLength(1);
    expect(result.state.workoutPlans).toHaveLength(1);
  });

  it('tạo dữ liệu mặc định có đầy đủ danh sách bánh tạ kg và lb', () => {
    const defaults = createDefaultDatabaseState('2026-12-13T00:00:00.000Z');
    expect(defaults.equipmentProfile.availablePlatesKg).toContain(20);
    expect(defaults.equipmentProfile.availablePlatesLb).toContain(45);
  });
});
