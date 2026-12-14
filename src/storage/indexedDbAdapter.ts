import { loggerService } from '@/services/loggerService';

const DB_NAME = 'tool_gym_db';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';

/**
 * Giao diện chuẩn cho lớp lưu trữ khóa-giá trị bất đồng bộ.
 */
export interface AsyncKeyValueAdapter {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
  clear(): Promise<void>;
  isUsingFallback(): boolean;
}

/**
 * Adapter IndexedDB có cơ chế tự động chuyển sang bộ nhớ tạm (MemoryFallback)
 * nếu trình duyệt chặn IndexedDB (chế độ ẩn danh nghiêm ngặt, iframe sandbox, v.v.).
 */
export class IndexedDbAdapter implements AsyncKeyValueAdapter {
  private memoryFallback = new Map<string, unknown>();
  private fallbackActive = false;
  private dbPromise: Promise<IDBDatabase | null> | null = null;

  private isIndexedDbSupported(): boolean {
    try {
      return typeof globalThis !== 'undefined' && 'indexedDB' in globalThis && globalThis.indexedDB != null;
    } catch {
      return false;
    }
  }

  private async getDatabase(): Promise<IDBDatabase | null> {
    if (this.fallbackActive) {
      return null;
    }

    if (!this.isIndexedDbSupported()) {
      this.activateFallback('Môi trường hiện tại không hỗ trợ IndexedDB.');
      return null;
    }

    if (this.dbPromise) {
      return this.dbPromise;
    }

    this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const request = globalThis.indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };

        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => {
            db.close();
            this.dbPromise = null;
          };
          resolve(db);
        };

        request.onerror = () => {
          this.activateFallback(
            'Không thể mở cơ sở dữ liệu IndexedDB, chuyển sang bộ nhớ tạm.',
            request.error
          );
          resolve(null);
        };

        request.onblocked = () => {
          this.activateFallback('Kết nối IndexedDB bị chặn bởi phiên bản cũ đang mở.');
          resolve(null);
        };
      } catch (error) {
        this.activateFallback('Lỗi bảo mật khi truy cập IndexedDB, chuyển sang bộ nhớ tạm.', error);
        resolve(null);
      }
    });

    return this.dbPromise;
  }

  private activateFallback(reason: string, error?: unknown): void {
    if (!this.fallbackActive) {
      this.fallbackActive = true;
      this.dbPromise = null;
      loggerService.warn('IndexedDbAdapter', reason, error);
    }
  }

  public isUsingFallback(): boolean {
    return this.fallbackActive;
  }

  public async get<T>(key: string): Promise<T | null> {
    const db = await this.getDatabase();
    if (!db) {
      return (this.memoryFallback.get(key) as T | undefined) ?? null;
    }

    return new Promise<T | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);

        req.onsuccess = () => {
          resolve((req.result as T | undefined) ?? null);
        };

        req.onerror = () => {
          this.activateFallback('Lỗi đọc dữ liệu từ IndexedDB.', req.error);
          resolve((this.memoryFallback.get(key) as T | undefined) ?? null);
        };
      } catch (error) {
        this.activateFallback('Ngoại lệ khi đọc dữ liệu IndexedDB.', error);
        resolve((this.memoryFallback.get(key) as T | undefined) ?? null);
      }
    });
  }

  public async set<T>(key: string, value: T): Promise<void> {
    // Luôn đồng bộ bản sao vào memoryFallback để phòng trường hợp IndexedDB lỗi giữa chừng
    this.memoryFallback.set(key, value);

    const db = await this.getDatabase();
    if (!db) {
      return;
    }

    return new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(value, key);

        tx.oncomplete = () => {
          resolve();
        };

        req.onerror = () => {
          this.activateFallback('Không thể ghi vào IndexedDB, dữ liệu được giữ trong bộ nhớ tạm.', req.error);
          resolve();
        };

        tx.onerror = () => {
          this.activateFallback('Giao dịch ghi IndexedDB thất bại.', tx.error);
          resolve();
        };
      } catch (error) {
        this.activateFallback('Ngoại lệ khi ghi dữ liệu IndexedDB.', error);
        resolve();
      }
    });
  }

  public async remove(key: string): Promise<void> {
    this.memoryFallback.delete(key);
    const db = await this.getDatabase();
    if (!db) {
      return;
    }

    return new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => {
          this.activateFallback('Không thể xóa khóa trong IndexedDB.', tx.error);
          resolve();
        };
      } catch (error) {
        this.activateFallback('Ngoại lệ khi xóa khóa IndexedDB.', error);
        resolve();
      }
    });
  }

  public async clear(): Promise<void> {
    this.memoryFallback.clear();
    const db = await this.getDatabase();
    if (!db) {
      return;
    }

    return new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => {
          this.activateFallback('Không thể dọn sạch IndexedDB.', tx.error);
          resolve();
        };
      } catch (error) {
        this.activateFallback('Ngoại lệ khi dọn sạch IndexedDB.', error);
        resolve();
      }
    });
  }
}

export const indexedDbAdapter = new IndexedDbAdapter();
