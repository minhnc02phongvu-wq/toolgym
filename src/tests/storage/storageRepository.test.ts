import { describe, expect, it } from 'vitest';
import { loggerService } from '@/services/loggerService';
import { IndexedDbAdapter } from '@/storage/indexedDbAdapter';
import { storageRepository } from '@/storage/storageRepository';

describe('Kiểm thử storageRepository, MemoryFallback và Logger Ring Buffer', () => {
  it('ghi và đọc dữ liệu qua storageRepository với IndexedDB', async () => {
    const loaded = await storageRepository.loadState();
    expect(loaded.schemaVersion).toBe(1);

    const updated = await storageRepository.saveState({
      ...loaded,
      userProfile: {
        ...loaded.userProfile,
        displayName: 'Lê Văn Hùng',
      },
    });
    expect(updated.userProfile.displayName).toBe('Lê Văn Hùng');

    const reloaded = await storageRepository.loadState();
    expect(reloaded.userProfile.displayName).toBe('Lê Văn Hùng');
  });

  it('tự động chuyển sang MemoryFallback khi IndexedDB ném lỗi bảo mật', async () => {
    const originalIndexedDb = globalThis.indexedDB;
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {
        open: () => {
          throw new Error('Blocked by privacy policy');
        },
      },
    });

    try {
      const adapter = new IndexedDbAdapter();
      await adapter.set('test_key', { hello: 'world' });
      expect(adapter.isUsingFallback()).toBe(true);
      const val = await adapter.get<{ hello: string }>('test_key');
      expect(val).toEqual({ hello: 'world' });
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', {
        configurable: true,
        value: originalIndexedDb,
      });
    }
  });

  it('giới hạn bộ đệm vòng của loggerService ở mức tối đa 200 bản ghi', () => {
    loggerService.clear();
    for (let i = 1; i <= 215; i += 1) {
      loggerService.info('TestContext', `Thông điệp số ${i}`);
    }
    const logs = loggerService.getLogs();
    expect(logs).toHaveLength(200);
    expect(logs[0]?.message).toBe('Thông điệp số 16');
    expect(logs.at(-1)?.message).toBe('Thông điệp số 215');
  });
});
