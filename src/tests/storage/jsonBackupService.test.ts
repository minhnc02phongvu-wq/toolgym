import { describe, expect, it } from 'vitest';
import { exportDatabaseToJson, importDatabaseFromJson } from '@/storage/jsonBackupService';
import { createSampleDatabaseState } from '@/tests/fixtures/sampleData';

describe('Kiểm thử dịch vụ sao lưu JSON (jsonBackupService)', () => {
  it('xuất và nhập khôi phục dữ liệu (round-trip) chính xác kèm báo cáo tiến trình 100%', async () => {
    const sample = createSampleDatabaseState();
    const exportProgresses: number[] = [];

    const exported = await exportDatabaseToJson(sample, (percent) => {
      exportProgresses.push(percent);
    });

    expect(exported.fileName).toMatch(/^tool-gym-backup-\d{4}-\d{2}-\d{2}\.json$/);
    expect(exported.byteSize).toBeGreaterThan(100);
    expect(exportProgresses.at(-1)).toBe(100);

    const importProgresses: number[] = [];
    const imported = await importDatabaseFromJson(exported.jsonContent, (percent) => {
      importProgresses.push(percent);
    });

    expect(importProgresses.at(-1)).toBe(100);
    expect(imported.userProfile.displayName).toBe(sample.userProfile.displayName);
    expect(imported.workoutLogs).toHaveLength(sample.workoutLogs.length);
    expect(imported.workoutPlans).toHaveLength(sample.workoutPlans.length);
    expect(imported.injuries).toHaveLength(sample.injuries.length);
  });

  it('từ chối tệp JSON bị sửa đổi làm sai lệch mã checksum', async () => {
    const sample = createSampleDatabaseState();
    const exported = await exportDatabaseToJson(sample);
    const tampered = exported.jsonContent.replace('Nguyễn Minh Tuấn', 'Người dùng bị giả mạo');

    await expect(importDatabaseFromJson(tampered)).rejects.toThrow(/checksum/i);
  });

  it('từ chối tệp JSON chứa khóa nguy hiểm __proto__', async () => {
    const maliciousJson = '{"__proto__": {"polluted": true}, "appName": "Tool Gym"}';
    await expect(importDatabaseFromJson(maliciousJson)).rejects.toThrow(/Prototype Pollution/);
  });

  it('từ chối chuỗi rỗng hoặc JSON lỗi cú pháp', async () => {
    await expect(importDatabaseFromJson('   ')).rejects.toThrow(/trống/);
    await expect(importDatabaseFromJson('{invalid json')).rejects.toThrow(/định dạng JSON/);
  });
});
