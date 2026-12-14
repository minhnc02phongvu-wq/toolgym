/**
 * Dịch vụ ghi nhật ký hệ thống nội bộ với bộ đệm vòng tối đa 200 bản ghi.
 */

export type LogLevel = 'INFO' | 'WARN' | 'ERROR';

export interface LogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  context: string;
  message: string;
  details?: string;
}

const MAX_LOG_CAPACITY = 200;

class LoggerService {
  private buffer: LogEntry[] = [];
  private listeners = new Set<() => void>();
  private sequence = 0;

  private push(level: LogLevel, context: string, message: string, details?: unknown): void {
    this.sequence += 1;
    let serializedDetails: string | undefined;
    if (details !== undefined) {
      if (details instanceof Error) {
        serializedDetails = `${details.name}: ${details.message}`;
      } else if (typeof details === 'string') {
        serializedDetails = details;
      } else {
        try {
          serializedDetails = JSON.stringify(details);
        } catch {
          serializedDetails = String(details);
        }
      }
    }

    const entry: LogEntry = {
      id: `log_${Date.now()}_${this.sequence}`,
      timestamp: new Date().toISOString(),
      level,
      context,
      message,
      details: serializedDetails,
    };

    this.buffer.push(entry);
    if (this.buffer.length > MAX_LOG_CAPACITY) {
      this.buffer.shift();
    }

    this.notify();
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  public info(context: string, message: string, details?: unknown): void {
    this.push('INFO', context, message, details);
  }

  public warn(context: string, message: string, details?: unknown): void {
    this.push('WARN', context, message, details);
  }

  public error(context: string, message: string, details?: unknown): void {
    this.push('ERROR', context, message, details);
  }

  public getLogs(): readonly LogEntry[] {
    return [...this.buffer];
  }

  public getCapacity(): number {
    return MAX_LOG_CAPACITY;
  }

  public clear(): void {
    this.buffer = [];
    this.notify();
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public exportLogsText(): string {
    return this.buffer
      .map((item) => {
        const detailSuffix = item.details ? ` | Chi tiết: ${item.details}` : '';
        return `[${item.timestamp}] [${item.level}] [${item.context}] ${item.message}${detailSuffix}`;
      })
      .join('\n');
  }
}

export const loggerService = new LoggerService();
