import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTIVE_SESSION_DRAFT_KEY } from '@/hooks/useWorkoutSession';
import { localStorageAdapter } from '@/storage/localStorageAdapter';
import { storageRepository } from '@/storage/storageRepository';
import { createSampleDatabaseState } from '@/tests/fixtures/sampleData';
import App from '@/App';

describe('Kiểm thử tích hợp Chế độ hiển thị phòng tập (Gym Floor Mode #14)', () => {
  beforeEach(async () => {
    localStorageAdapter.removeItem(ACTIVE_SESSION_DRAFT_KEY);
    storageRepository.saveQuickPreferences({ activeTab: 'overview', gymFloorMode: false });
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.clear();
    }
    const sample = createSampleDatabaseState();
    await storageRepository.resetState();
    await storageRepository.saveState(sample);
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorageAdapter.removeItem(ACTIVE_SESSION_DRAFT_KEY);
  });

  it('bật/tắt chế độ phòng tập tức thì bằng phím F và thoát bằng phím Esc', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Giáo án hôm nay')).toBeInTheDocument();
    });

    // Nhấn phím F để bật Chế độ hiển thị phòng tập
    fireEvent.keyDown(window, { key: 'f', code: 'KeyF' });

    await waitFor(() => {
      expect(screen.getByTestId('gym-floor-mode-view')).toBeInTheDocument();
    });

    const rootView = screen.getByTestId('gym-floor-mode-view');
    expect(rootView).toHaveAttribute('data-mode', 'gym-floor');
    expect(
      screen.getByRole('heading', { name: 'Chưa có buổi tập nào đang chạy' })
    ).toBeInTheDocument();

    // Nhấn Esc để thoát về giao diện chuẩn
    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });

    await waitFor(() => {
      expect(screen.queryByTestId('gym-floor-mode-view')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Giáo án hôm nay')).toBeInTheDocument();

    // Nhấn phím F lần nữa để bật lại, rồi nhấn phím F để tắt
    fireEvent.keyDown(window, { key: 'F', code: 'KeyF' });
    await waitFor(() => {
      expect(screen.getByTestId('gym-floor-mode-view')).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: 'f', code: 'KeyF' });
    await waitFor(() => {
      expect(screen.queryByTestId('gym-floor-mode-view')).not.toBeInTheDocument();
    });
  });

  it('đồng bộ real-time khi bấm "Hoàn thành hiệp & Nghỉ": Rest Timer tự chạy và dữ liệu hiệp cập nhật vào activeSession', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Giáo án hôm nay')).toBeInTheDocument();
    });

    // Bắt đầu buổi tập từ tab Tổng quan -> chuyển sang QuickWorkoutLogger
    fireEvent.click(screen.getByRole('button', { name: /Bắt đầu tập buổi này/i }));
    await waitFor(() => {
      expect(screen.getByLabelText('Tên buổi tập đang ghi')).toHaveValue('Thân trên A');
    });

    // Bấm nút Chế độ Sàn tập trên Top Bar để chuyển sang GymFloorModeView
    const toggleBtn = screen.getByRole('button', {
      name: /Bật hoặc tắt Chế độ Sàn tập \(phím F\)/i,
    });
    fireEvent.click(toggleBtn);

    await waitFor(() => {
      expect(screen.getByTestId('gym-floor-mode-view')).toBeInTheDocument();
    });

    // Kiểm tra thông tin bài tập đầu tiên (Đẩy ngực ngang với thanh đòn) & QuickFormCuesCard variant gym-floor
    expect(screen.getByText(/Hiệp 1 \/ 4/)).toBeInTheDocument();
    expect(screen.getByTestId('gym-floor-target-kpi')).toHaveTextContent(/40 kg × 5 rep • RPE 8/);

    // Điều chỉnh nhanh tạ +2.5 kg và +1 rep cho hiệp hiện tại
    fireEvent.click(screen.getByRole('button', { name: /Tăng 2\.5 kg cho hiệp hiện tại/i }));
    fireEvent.click(screen.getByRole('button', { name: /Tăng 1 rep cho hiệp hiện tại/i }));

    expect(screen.getByTestId('gym-floor-target-kpi')).toHaveTextContent(/42\.5 kg × 6 rep/);

    // Bấm nút khổng lồ "Hoàn thành hiệp & Nghỉ (Enter)"
    const completeSetBtn = screen.getByRole('button', {
      name: /Hoàn thành hiệp & Nghỉ/i,
    });
    fireEvent.click(completeSetBtn);

    // 1. Hiệp hiện tại chuyển sang Hiệp 2 / 4 (tức Hiệp 1 đã hoàn thành)
    await waitFor(() => {
      expect(screen.getByText(/Hiệp 2 \/ 4/)).toBeInTheDocument();
    });

    // 2. Rest Timer tự động chạy (150s = 02:30) với thanh tiến trình 14px trạng thái blue
    expect(screen.getByTestId('gym-floor-rest-clock')).toHaveTextContent('02:30');
    expect(screen.getByTestId('gym-floor-timer-progress')).toHaveAttribute('data-stage', 'blue');

    // 3. Dữ liệu hiệp 1 đã được lưu real-time vào activeSession (localStorage draft)
    const rawDraft = localStorageAdapter.getItem(ACTIVE_SESSION_DRAFT_KEY);
    expect(rawDraft).not.toBeNull();
    const parsedDraft = JSON.parse(rawDraft!) as {
      entries: Array<{
        sets: Array<{ weight: number; reps: number; isCompleted: boolean }>;
      }>;
    };
    expect(parsedDraft.entries[0]?.sets[0]?.isCompleted).toBe(true);
    expect(parsedDraft.entries[0]?.sets[0]?.weight).toBe(42.5);
    expect(parsedDraft.entries[0]?.sets[0]?.reps).toBe(6);

    // 4. Thoát về giao diện chuẩn bằng phím Esc và kiểm tra QuickWorkoutLogger đồng bộ
    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('gym-floor-mode-view')).not.toBeInTheDocument();
    });

    const completeBtnInLogger = screen.getByRole('button', {
      name: /Hoàn thành hiệp 1 bài Đẩy ngực ngang với thanh đòn/i,
    });
    expect(completeBtnInLogger).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('rest-timer-clock')).toHaveTextContent('02:30');

    // Dọn dẹp timer trước khi kết thúc test
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua thời gian nghỉ' }));
  });

  it('cho phép bắt đầu buổi tập hôm nay ngay từ màn hình chờ của Chế độ phòng tập', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Giáo án hôm nay')).toBeInTheDocument();
    });

    // Bật Chế độ phòng tập khi chưa có buổi tập nào
    fireEvent.keyDown(window, { key: 'f', code: 'KeyF' });
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Chưa có buổi tập nào đang chạy' })
      ).toBeInTheDocument();
    });

    // Bấm "Bắt đầu buổi tập hôm nay ngay"
    fireEvent.click(screen.getByRole('button', { name: /Bắt đầu buổi tập hôm nay ngay/i }));

    await waitFor(() => {
      expect(screen.getByText(/Hiệp 1 \/ 4/)).toBeInTheDocument();
    });
    expect(screen.getByText('Thân trên A')).toBeInTheDocument();
  });
});
