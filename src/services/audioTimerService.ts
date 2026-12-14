import type { AudioSettings } from '@/domain/schemas';
import { loggerService } from '@/services/loggerService';

type AudioContextConstructor = typeof AudioContext;

interface GlobalWithAudio {
  AudioContext?: AudioContextConstructor;
  webkitAudioContext?: AudioContextConstructor;
}

interface ToneStep {
  frequencyHz: number;
  offsetSeconds: number;
  durationSeconds: number;
  waveType: OscillatorType;
  gainMultiplier?: number;
}

/**
 * Giới hạn giá trị âm lượng trong khoảng hợp lệ [0, 1].
 */
function clampVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 0.7;
  return Math.min(1, Math.max(0, volume));
}

/**
 * Lấy hàm khởi tạo AudioContext gốc của trình duyệt (kể cả tiền tố WebKit).
 */
function getAudioContextConstructor(): AudioContextConstructor | null {
  const host = globalThis as unknown as GlobalWithAudio;
  return host.AudioContext ?? host.webkitAudioContext ?? null;
}

/**
 * Lên lịch phát một nốt âm đơn lẻ qua Web Audio API với đường bao (envelope) mượt,
 * tránh tiếng nổ lách tách (click/pop) khi bật tắt dao động.
 */
function scheduleToneStep(
  ctx: AudioContext,
  step: ToneStep,
  baseVolume: number,
  baseTime: number
): void {
  const osc = ctx.createOscillator();
  const gainNode = ctx.createGain();

  const startTime = baseTime + step.offsetSeconds;
  const endTime = startTime + step.durationSeconds;
  const peakGain = Math.max(0.001, clampVolume(baseVolume) * (step.gainMultiplier ?? 0.45));

  try {
    osc.type = step.waveType;
  } catch {
    // Bỏ qua nếu môi trường giả lập không hỗ trợ gán thuộc tính type
  }

  if (osc.frequency && typeof osc.frequency.setValueAtTime === 'function') {
    osc.frequency.setValueAtTime(step.frequencyHz, startTime);
  } else if (osc.frequency) {
    osc.frequency.value = step.frequencyHz;
  }

  if (gainNode.gain && typeof gainNode.gain.setValueAtTime === 'function') {
    gainNode.gain.setValueAtTime(0.0001, startTime);
    if (typeof gainNode.gain.linearRampToValueAtTime === 'function') {
      gainNode.gain.linearRampToValueAtTime(peakGain, startTime + 0.012);
    } else {
      gainNode.gain.setValueAtTime(peakGain, startTime);
    }
    if (typeof gainNode.gain.exponentialRampToValueAtTime === 'function') {
      gainNode.gain.exponentialRampToValueAtTime(0.0001, endTime);
    } else {
      gainNode.gain.setValueAtTime(0.0001, endTime);
    }
  } else if (gainNode.gain) {
    gainNode.gain.value = peakGain;
  }

  osc.connect(gainNode);
  gainNode.connect(ctx.destination);

  if (typeof osc.onended !== 'undefined') {
    osc.onended = () => {
      try {
        osc.disconnect();
        gainNode.disconnect();
      } catch {
        // Bỏ qua lỗi giải phóng nút âm thanh nếu đã ngắt kết nối
      }
    };
  }

  osc.start(startTime);
  osc.stop(endTime);
}

/**
 * Tạo danh sách các nốt âm tương ứng với kiểu âm báo người dùng chọn.
 */
function buildTonePattern(tone: AudioSettings['tone']): readonly ToneStep[] {
  switch (tone) {
    case 'beep_single':
      return [
        {
          frequencyHz: 880,
          offsetSeconds: 0,
          durationSeconds: 0.32,
          waveType: 'sine',
          gainMultiplier: 0.5,
        },
      ];
    case 'chime':
      return [
        {
          frequencyHz: 523.25,
          offsetSeconds: 0,
          durationSeconds: 0.24,
          waveType: 'sine',
          gainMultiplier: 0.4,
        },
        {
          frequencyHz: 659.25,
          offsetSeconds: 0.11,
          durationSeconds: 0.26,
          waveType: 'sine',
          gainMultiplier: 0.42,
        },
        {
          frequencyHz: 783.99,
          offsetSeconds: 0.22,
          durationSeconds: 0.3,
          waveType: 'sine',
          gainMultiplier: 0.45,
        },
        {
          frequencyHz: 1046.5,
          offsetSeconds: 0.34,
          durationSeconds: 0.45,
          waveType: 'triangle',
          gainMultiplier: 0.38,
        },
      ];
    case 'beep_triple':
    default:
      return [
        {
          frequencyHz: 880,
          offsetSeconds: 0,
          durationSeconds: 0.14,
          waveType: 'sine',
          gainMultiplier: 0.48,
        },
        {
          frequencyHz: 880,
          offsetSeconds: 0.21,
          durationSeconds: 0.14,
          waveType: 'sine',
          gainMultiplier: 0.48,
        },
        {
          frequencyHz: 1046.5,
          offsetSeconds: 0.42,
          durationSeconds: 0.22,
          waveType: 'sine',
          gainMultiplier: 0.55,
        },
      ];
  }
}

/**
 * Dịch vụ tổng hợp âm thanh Web Audio API phục vụ bộ đếm thời gian nghỉ thông minh.
 * Không phụ thuộc file MP3 bên ngoài, hoạt động hoàn toàn ngoại tuyến.
 */
class AudioTimerService {
  private cachedContext: AudioContext | null = null;
  private cachedConstructor: AudioContextConstructor | null = null;
  private hasLoggedUnsupported = false;

  /**
   * Lấy hoặc khởi tạo AudioContext an toàn, tự nhận diện khi constructor thay đổi (hữu ích cho kiểm thử).
   */
  private getOrCreateContext(): AudioContext | null {
    const Ctor = getAudioContextConstructor();
    if (!Ctor) {
      if (!this.hasLoggedUnsupported) {
        this.hasLoggedUnsupported = true;
        loggerService.warn(
          'AudioTimerService',
          'Trình duyệt hiện tại không hỗ trợ Web Audio API (AudioContext).'
        );
      }
      return null;
    }

    if (
      this.cachedContext &&
      this.cachedConstructor === Ctor &&
      this.cachedContext.state !== 'closed'
    ) {
      return this.cachedContext;
    }

    try {
      this.cachedContext = new Ctor();
      this.cachedConstructor = Ctor;
      return this.cachedContext;
    } catch (error) {
      loggerService.error('AudioTimerService', 'Không thể khởi tạo AudioContext.', error);
      return null;
    }
  }

  /**
   * Mở khóa AudioContext an toàn khi người dùng tương tác (bấm bắt đầu đếm giờ).
   */
  public async unlock(): Promise<boolean> {
    const ctx = this.getOrCreateContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try {
        await ctx.resume();
      } catch (error) {
        loggerService.warn(
          'AudioTimerService',
          'Không thể kích hoạt AudioContext do trình duyệt yêu cầu tương tác người dùng.',
          error
        );
        return false;
      }
    }
    return true;
  }

  /**
   * Thực thi phát danh sách nốt âm trên AudioContext một cách an toàn.
   */
  private playSteps(steps: readonly ToneStep[], volume: number): Promise<boolean> | boolean {
    const ctx = this.getOrCreateContext();
    if (!ctx) return false;

    const executeSchedule = (): boolean => {
      try {
        const baseTime = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
        for (const step of steps) {
          scheduleToneStep(ctx, step, volume, baseTime);
        }
        return true;
      } catch (error) {
        loggerService.error('AudioTimerService', 'Lỗi khi phát tín hiệu âm thanh.', error);
        return false;
      }
    };

    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      return ctx
        .resume()
        .then(() => executeSchedule())
        .catch((error) => {
          loggerService.warn(
            'AudioTimerService',
            'Trình duyệt tạm chặn phát âm thanh vì chưa có tương tác người dùng.',
            error
          );
          return false;
        });
    }

    return executeSchedule();
  }

  /**
   * Phát âm báo hoàn thành thời gian nghỉ theo cấu hình âm thanh của người dùng.
   */
  public async playTimerComplete(settings: AudioSettings): Promise<boolean> {
    if (!settings.enabled) {
      return false;
    }
    const safeVolume = clampVolume(settings.volume);
    if (safeVolume <= 0) {
      return false;
    }

    const pattern = buildTonePattern(settings.tone);
    return Promise.resolve(this.playSteps(pattern, safeVolume));
  }

  /**
   * Phát tiếng tick nhẹ cho 3 giây đếm ngược cuối cùng (nếu người dùng bật).
   */
  public async playCountdownTick(settings: AudioSettings): Promise<boolean> {
    if (!settings.enabled || !settings.countdownTickEnabled) {
      return false;
    }
    const safeVolume = clampVolume(settings.volume);
    if (safeVolume <= 0) {
      return false;
    }

    const tickStep: ToneStep = {
      frequencyHz: 680,
      offsetSeconds: 0,
      durationSeconds: 0.06,
      waveType: 'triangle',
      gainMultiplier: 0.25,
    };
    return Promise.resolve(this.playSteps([tickStep], safeVolume));
  }

  /**
   * Phát âm thanh thử loa ngay trên giao diện để người tập kiểm tra mức âm lượng và kiểu chuông.
   */
  public async testSpeaker(settings: AudioSettings): Promise<boolean> {
    const testVolume = clampVolume(settings.volume) > 0 ? clampVolume(settings.volume) : 0.6;
    const pattern = buildTonePattern(settings.tone);
    const played = await Promise.resolve(this.playSteps(pattern, testVolume));
    if (played) {
      loggerService.info(
        'AudioTimerService',
        `Đã phát thử âm thanh kiểu "${settings.tone}" ở mức âm lượng ${Math.round(testVolume * 100)}%.`
      );
    }
    return played;
  }

  /**
   * Đóng và đặt lại AudioContext nội bộ (phục vụ dọn dẹp tài nguyên hoặc kiểm thử).
   */
  public reset(): void {
    if (this.cachedContext && typeof this.cachedContext.close === 'function') {
      try {
        void this.cachedContext.close();
      } catch {
        // Bỏ qua lỗi khi đóng ngữ cảnh âm thanh
      }
    }
    this.cachedContext = null;
    this.cachedConstructor = null;
    this.hasLoggedUnsupported = false;
  }
}

export const audioTimerService = new AudioTimerService();
