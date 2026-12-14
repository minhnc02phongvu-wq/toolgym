import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AUDIO_SETTINGS, type AudioSettings } from '@/domain/schemas';
import { useAppDatabase } from '@/hooks/useAppDatabase';
import { useRestTimer } from '@/hooks/useRestTimer';
import { audioTimerService } from '@/services/audioTimerService';
import { loggerService } from '@/services/loggerService';
import { storageRepository } from '@/storage/storageRepository';
import { RestTimerBar } from '@/components/workout/RestTimerBar';
import App from '@/App';

interface MockOscillatorNode {
  type: OscillatorType;
  frequency: {
    value: number;
    setValueAtTime: ReturnType<typeof vi.fn>;
  };
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  onended: (() => void) | null;
}

interface MockGainNode {
  gain: {
    value: number;
    setValueAtTime: ReturnType<typeof vi.fn>;
    linearRampToValueAtTime: ReturnType<typeof vi.fn>;
    exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  };
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}

function createMockAudioContextEnvironment() {
  const createdOscillators: MockOscillatorNode[] = [];
  const createdGains: MockGainNode[] = [];
  const resumeSpy = vi.fn().mockResolvedValue(undefined);
  const closeSpy = vi.fn().mockResolvedValue(undefined);

  class MockAudioContext {
    public state: AudioContextState = 'running';
    public currentTime = 1.5;
    public destination = {} as AudioDestinationNode;
    public resume = resumeSpy;
    public close = closeSpy;

    public createOscillator(): OscillatorNode {
      const osc: MockOscillatorNode = {
        type: 'sine',
        frequency: {
          value: 440,
          setValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        onended: null,
      };
      createdOscillators.push(osc);
      return osc as unknown as OscillatorNode;
    }

    public createGain(): GainNode {
      const gain: MockGainNode = {
        gain: {
          value: 1,
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      createdGains.push(gain);
      return gain as unknown as GainNode;
    }
  }

  return {
    MockAudioContext,
    createdOscillators,
    createdGains,
    resumeSpy,
    closeSpy,
  };
}

/**
 * Harness kết nối trực tiếp useRestTimer và RestTimerBar để kiểm thử toàn bộ chu trình tương tác.
 */
const RestTimerTestHarness: React.FC<{
  initialAudioSettings?: AudioSettings;
  defaultRestSeconds?: number;
}> = ({ initialAudioSettings = DEFAULT_AUDIO_SETTINGS, defaultRestSeconds = 90 }) => {
  const [audioSettings, setAudioSettings] = React.useState<AudioSettings>(initialAudioSettings);
  const timer = useRestTimer({ audioSettings, defaultRestSeconds });

  const handleUpdateAudioSettings = (updates: Partial<AudioSettings>) => {
    setAudioSettings((prev) => ({ ...prev, ...updates }));
  };

  return (
    <RestTimerBar
      timer={timer}
      audioSettings={audioSettings}
      onUpdateAudioSettings={handleUpdateAudioSettings}
    />
  );
};

describe('Kiểm thử tích hợp Bộ đếm thời gian nghỉ thông minh (useRestTimer + RestTimerBar + Web Audio API)', () => {
  const originalAudioContext = (globalThis as { AudioContext?: unknown }).AudioContext;
  const originalTitle = document.title;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-13T10:00:00.000Z'));
    document.title = 'Tool Gym — Trợ lý Tập luyện Thông minh';
    audioTimerService.reset();
    loggerService.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    audioTimerService.reset();
    document.title = originalTitle;
    if (originalAudioContext !== undefined) {
      Object.defineProperty(globalThis, 'AudioContext', {
        configurable: true,
        writable: true,
        value: originalAudioContext,
      });
    } else {
      delete (globalThis as { AudioContext?: unknown }).AudioContext;
    }
  });

  it('đếm ngược chuẩn xác theo Date.now(), đổi màu tiến trình và phát âm báo đúng 1 lần khi về 00:00', async () => {
    const mockEnv = createMockAudioContextEnvironment();
    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      writable: true,
      value: mockEnv.MockAudioContext,
    });

    const playCompleteSpy = vi.spyOn(audioTimerService, 'playTimerComplete');
    const playTickSpy = vi.spyOn(audioTimerService, 'playCountdownTick');

    render(
      <RestTimerTestHarness
        initialAudioSettings={{
          enabled: true,
          tone: 'beep_triple',
          volume: 0.8,
          countdownTickEnabled: true,
        }}
      />
    );

    const clockEl = screen.getByTestId('rest-timer-clock');
    const progressEl = screen.getByRole('progressbar', { name: 'Tiến trình thời gian nghỉ' });

    expect(clockEl).toHaveTextContent('00:00');
    expect(progressEl).toHaveAttribute('data-color-stage', 'idle');

    // Bấm nút nhanh 60s
    fireEvent.click(screen.getByRole('button', { name: '60s' }));
    expect(clockEl).toHaveTextContent('01:00');
    expect(progressEl).toHaveAttribute('data-color-stage', 'blue');
    expect(document.title).toContain('01:00');

    // Tiến 40 giây -> còn 20s (vẫn ở vùng xanh dương > 15s)
    act(() => {
      vi.advanceTimersByTime(40_000);
    });
    expect(clockEl).toHaveTextContent('00:20');
    expect(progressEl).toHaveAttribute('data-color-stage', 'blue');
    expect(playCompleteSpy).not.toHaveBeenCalled();

    // Tiến thêm 5 giây -> còn 15s (chuyển sang vùng vàng 15s cuối)
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(clockEl).toHaveTextContent('00:15');
    expect(progressEl).toHaveAttribute('data-color-stage', 'yellow');

    // Tiến từng giây ở 3 giây cuối -> phát tiếng tick nhẹ tại mốc 3, 2, 1
    act(() => {
      vi.advanceTimersByTime(12_000); // còn 3s
    });
    expect(clockEl).toHaveTextContent('00:03');
    expect(playTickSpy).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(1_000); // còn 2s
    });
    expect(clockEl).toHaveTextContent('00:02');
    expect(playTickSpy).toHaveBeenCalledTimes(2);

    act(() => {
      vi.advanceTimersByTime(1_000); // còn 1s
    });
    expect(clockEl).toHaveTextContent('00:01');
    expect(playTickSpy).toHaveBeenCalledTimes(3);

    // Tiến 1 giây cuối -> về 00:00, chuyển xanh lá và gọi playTimerComplete ĐÚNG 1 lần
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(clockEl).toHaveTextContent('00:00');
    expect(progressEl).toHaveAttribute('data-color-stage', 'green');
    expect(playCompleteSpy).toHaveBeenCalledTimes(1);
    expect(document.title).toBe('Tool Gym — Trợ lý Tập luyện Thông minh');

    // Cho thời gian trôi thêm nữa -> không được phát âm thanh thêm lần nào
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(playCompleteSpy).toHaveBeenCalledTimes(1);

    // Kiểm tra Web Audio API đã tạo dao động cho 3 tick + 3 beep của kiểu beep_triple = 6 oscillator
    expect(mockEnv.createdOscillators.length).toBe(6);
  });

  it('không bị trễ khi tab nền bị giảm tốc (tính chuẩn theo chênh lệch Date.now())', () => {
    const mockEnv = createMockAudioContextEnvironment();
    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      writable: true,
      value: mockEnv.MockAudioContext,
    });
    const playCompleteSpy = vi.spyOn(audioTimerService, 'playTimerComplete');

    render(<RestTimerTestHarness />);

    fireEvent.click(screen.getByRole('button', { name: '90s' }));
    expect(screen.getByTestId('rest-timer-clock')).toHaveTextContent('01:30');

    // Mô phỏng tab bị ngủ đông 85 giây mà không bắn interval đều đặn
    const startMs = Date.now();
    vi.setSystemTime(startMs + 85_000);
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    // Đồng hồ lập tức nhảy chính xác về 00:05
    expect(screen.getByTestId('rest-timer-clock')).toHaveTextContent('00:05');
    expect(playCompleteSpy).not.toHaveBeenCalled();

    // Nhảy tiếp 10 giây quá mốc kết thúc -> hoàn thành ngay và phát chuông đúng 1 lần
    vi.setSystemTime(startMs + 95_000);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(screen.getByTestId('rest-timer-clock')).toHaveTextContent('00:00');
    expect(playCompleteSpy).toHaveBeenCalledTimes(1);
  });

  it('hỗ trợ pause/resume chuẩn xác, +15s/-15s (tối thiểu 5s) và skip không phát chuông', () => {
    const mockEnv = createMockAudioContextEnvironment();
    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      writable: true,
      value: mockEnv.MockAudioContext,
    });
    const playCompleteSpy = vi.spyOn(audioTimerService, 'playTimerComplete');

    render(<RestTimerTestHarness />);
    const clockEl = screen.getByTestId('rest-timer-clock');

    fireEvent.click(screen.getByRole('button', { name: '60s' }));
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(clockEl).toHaveTextContent('00:50');

    // Tạm dừng -> trôi thời gian 30 giây vẫn giữ nguyên 00:50
    fireEvent.click(screen.getByRole('button', { name: 'Tạm dừng đếm ngược' }));
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(clockEl).toHaveTextContent('00:50');

    // Cộng +15s khi đang tạm dừng -> 01:05
    fireEvent.click(screen.getByRole('button', { name: 'Tăng 15 giây' }));
    expect(clockEl).toHaveTextContent('01:05');

    // Tiếp tục -> đếm tiếp xuống 00:10
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục đếm ngược' }));
    act(() => {
      vi.advanceTimersByTime(55_000);
    });
    expect(clockEl).toHaveTextContent('00:10');

    // Trừ -15s khi đang còn 10s -> bị kẹp ở mức tối thiểu 5 giây (00:05)
    fireEvent.click(screen.getByRole('button', { name: 'Giảm 15 giây' }));
    expect(clockEl).toHaveTextContent('00:05');

    // Bỏ qua -> về 00:00, khôi phục document.title và không phát âm báo hoàn thành
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua thời gian nghỉ' }));
    expect(clockEl).toHaveTextContent('00:00');
    expect(document.title).toBe('Tool Gym — Trợ lý Tập luyện Thông minh');
    expect(playCompleteSpy).not.toHaveBeenCalled();
  });

  it('tôn trọng nút Bật/Tắt âm thanh, hỗ trợ Thử loa và xử lý an toàn khi thiếu AudioContext', async () => {
    const mockEnv = createMockAudioContextEnvironment();
    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      writable: true,
      value: mockEnv.MockAudioContext,
    });

    render(<RestTimerTestHarness />);

    // Tắt âm thanh -> khi hết giờ KHÔNG tạo oscillator
    fireEvent.click(screen.getByRole('button', { name: 'Tắt âm thanh thông báo' }));
    fireEvent.click(screen.getByRole('button', { name: '60s' }));
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByTestId('rest-timer-clock')).toHaveTextContent('00:00');
    expect(mockEnv.createdOscillators).toHaveLength(0);

    // Bấm nút Thử loa -> vẫn phát thử âm thanh qua Web Audio API
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Thử loa' }));
      await Promise.resolve();
    });
    expect(mockEnv.createdOscillators.length).toBeGreaterThanOrEqual(3);

    // Khi trình duyệt không hỗ trợ AudioContext -> không văng lỗi và ghi log cảnh báo
    audioTimerService.reset();
    delete (globalThis as { AudioContext?: unknown }).AudioContext;
    const result = await audioTimerService.playTimerComplete({
      enabled: true,
      tone: 'chime',
      volume: 0.7,
      countdownTickEnabled: true,
    });
    expect(result).toBe(false);
    expect(
      loggerService.getLogs().some((entry) => entry.context === 'AudioTimerService')
    ).toBe(true);
  });
});

describe('Kiểm thử lưu trữ audioSettings vào UserProfile và hiển thị trên AppShell mọi tab', () => {
  beforeEach(async () => {
    await storageRepository.resetState();
  });

  it('lưu tùy chọn âm thanh (audioSettings) vào UserProfile qua useAppDatabase', async () => {
    const Probe: React.FC = () => {
      const { database, isLoading, updateAudioSettings } = useAppDatabase();
      if (isLoading || !database) return <div>Đang tải...</div>;
      return (
        <div>
          <span data-testid="audio-enabled">{String(database.userProfile.audioSettings.enabled)}</span>
          <span data-testid="audio-tone">{database.userProfile.audioSettings.tone}</span>
          <span data-testid="audio-volume">{database.userProfile.audioSettings.volume}</span>
          <button
            type="button"
            onClick={() =>
              void updateAudioSettings({
                enabled: false,
                tone: 'chime',
                volume: 0.45,
              })
            }
          >
            Cập nhật âm thanh
          </button>
        </div>
      );
    };

    render(<Probe />);

    await waitFor(() => {
      expect(screen.getByTestId('audio-enabled')).toHaveTextContent('true');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Cập nhật âm thanh' }));

    await waitFor(() => {
      expect(screen.getByTestId('audio-enabled')).toHaveTextContent('false');
      expect(screen.getByTestId('audio-tone')).toHaveTextContent('chime');
      expect(screen.getByTestId('audio-volume')).toHaveTextContent('0.45');
    });

    const persisted = await storageRepository.loadState();
    expect(persisted.userProfile.audioSettings).toEqual({
      enabled: false,
      tone: 'chime',
      volume: 0.45,
      countdownTickEnabled: true,
    });
  });

  it('hiển thị Mini Rest Timer Pill trên Top Status Bar ở mọi tab trong App', async () => {
    render(<App />);

    await waitFor(() => {
      expect(
        screen.getByRole('region', { name: 'Bộ đếm thời gian nghỉ thông minh' })
      ).toBeInTheDocument();
    });

    // Bấm chọn 120s trên Top Status Bar ở tab Tổng quan
    fireEvent.click(screen.getByRole('button', { name: '120s' }));
    expect(screen.getByTestId('rest-timer-clock')).toHaveTextContent('02:00');

    // Chuyển sang tab Thư viện bài tập -> Mini Rest Timer Pill vẫn giữ nguyên trạng thái đếm
    fireEvent.click(screen.getAllByRole('button', { name: /Thư viện bài tập/i })[0]!);
    expect(
      screen.getByRole('region', { name: 'Bộ đếm thời gian nghỉ thông minh' })
    ).toBeInTheDocument();
    expect(screen.getByTestId('rest-timer-clock')).toHaveTextContent('02:00');

    // Bỏ qua đồng hồ để dọn sạch trạng thái sau test
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua thời gian nghỉ' }));
  });
});
