import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTIVE_SESSION_DRAFT_KEY } from '@/hooks/useWorkoutSession';
import { localStorageAdapter } from '@/storage/localStorageAdapter';
import { storageRepository } from '@/storage/storageRepository';
import { createSampleDatabaseState } from '@/tests/fixtures/sampleData';
import App from '@/App';

describe('Kiểm thử tích hợp Nhật ký tập luyện nhanh (Quick Workout Logger #13)', () => {
  beforeEach(async () => {
    localStorageAdapter.removeItem(ACTIVE_SESSION_DRAFT_KEY);
    storageRepository.saveQuickPreferences({ activeTab: 'overview' });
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

  it('bắt đầu từ Giáo án hôm nay, nhập tạ/rep, nhấn Enter kích hoạt Rest Timer, auto-save draft và khôi phục khi tải lại trang', async () => {
    const { unmount } = render(<App />);

    // Chờ dữ liệu nạp xong ở tab Tổng quan
    await waitFor(() => {
      expect(screen.getByText('Giáo án hôm nay')).toBeInTheDocument();
    });

    // Bấm "Bắt đầu tập buổi này" ngay từ thẻ Giáo án hôm nay
    const startBtn = screen.getByRole('button', { name: /Bắt đầu tập buổi này/i });
    fireEvent.click(startBtn);

    // Chuyển sang màn hình ghi nhật ký với bài Đẩy ngực ngang với thanh đòn
    await waitFor(() => {
      expect(screen.getByLabelText('Tên buổi tập đang ghi')).toHaveValue('Thân trên A');
    });

    // Kiểm tra cột phải hiển thị Thành tích buổi trước của bài Bench Press (80 kg × 6 rep từ sampleData)
    const prevPerfSection = screen.getByRole('region', { name: 'Thành tích buổi trước' });
    expect(within(prevPerfSection).getByText(/80 kg × 6 rep/)).toBeInTheDocument();

    // Kiểm tra auto-save draft đã có trong localStorage
    const rawDraftInitial = localStorageAdapter.getItem(ACTIVE_SESSION_DRAFT_KEY);
    expect(rawDraftInitial).not.toBeNull();

    // Nhập Tạ = 90 kg, Rep = 5 cho hiệp 1 Bench Press
    const weightInput1 = screen.getByLabelText(/Tạ hiệp 1 bài Đẩy ngực ngang với thanh đòn/i);
    const repInput1 = screen.getByLabelText(/Rep hiệp 1 bài Đẩy ngực ngang với thanh đòn/i);
    const repInput2 = screen.getByLabelText(/Rep hiệp 2 bài Đẩy ngực ngang với thanh đòn/i);

    fireEvent.change(weightInput1, { target: { value: '90' } });
    fireEvent.change(repInput1, { target: { value: '5' } });

    // Nhấn Enter ở ô Rep hiệp 1 -> tick hoàn thành, nhảy focus sang hiệp 2 và kích hoạt Rest Timer (150s = 02:30)
    fireEvent.keyDown(repInput1, { key: 'Enter', code: 'Enter' });

    const completeBtn1 = screen.getByRole('button', {
      name: /Hoàn thành hiệp 1 bài Đẩy ngực ngang với thanh đòn/i,
    });
    expect(completeBtn1).toHaveAttribute('aria-pressed', 'true');
    expect(document.activeElement).toBe(repInput2);

    // Rest Timer tự động chạy với thời lượng nghỉ 150s (02:30)
    expect(screen.getByTestId('rest-timer-clock')).toHaveTextContent('02:30');

    // Volume thực tế hiện tại = 90 * 5 = 450 kg
    expect(screen.getByTestId('live-volume-kg')).toHaveTextContent('450 kg');

    // Dừng đồng hồ để tránh giữ interval và mô phỏng F5 (unmount + remount App)
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua thời gian nghỉ' }));
    unmount();

    // Đảm bảo vẫn đang ở tab workout-log khi remount và bản nháp được khôi phục đầy đủ
    render(<App />);
    await waitFor(() => {
      expect(screen.getByLabelText('Tên buổi tập đang ghi')).toHaveValue('Thân trên A');
    });

    const restoredWeight1 = screen.getByLabelText(
      /Tạ hiệp 1 bài Đẩy ngực ngang với thanh đòn/i
    ) as HTMLInputElement;
    expect(restoredWeight1.value).toBe('90');
    expect(screen.getByTestId('live-volume-kg')).toHaveTextContent('450 kg');
  });

  it('hỗ trợ phím tắt Ctrl+D nhân bản set, Space/+/-/S/? và bỏ qua khi đang gõ trong ô nhập', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Giáo án hôm nay')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Bắt đầu tập buổi này/i }));
    await waitFor(() => {
      expect(screen.getByLabelText('Tên buổi tập đang ghi')).toBeInTheDocument();
    });

    // Ban đầu Bench Press có 4 hiệp -> nhấn focus hiệp 1 rồi bấm Ctrl+D để nhân bản thành 5 hiệp
    const weightInput1 = screen.getByLabelText(/Tạ hiệp 1 bài Đẩy ngực ngang với thanh đòn/i);
    fireEvent.focus(weightInput1);

    fireEvent.keyDown(weightInput1, { key: 'd', ctrlKey: true });

    await waitFor(() => {
      expect(
        screen.getByLabelText(/Tạ hiệp 5 bài Đẩy ngực ngang với thanh đòn/i)
      ).toBeInTheDocument();
    });

    // Khi đang focus trong ô input, bấm 's' KHÔNG được làm ảnh hưởng đồng hồ nghỉ
    fireEvent.click(screen.getByRole('button', { name: '60s' }));
    expect(screen.getByTestId('rest-timer-clock')).toHaveTextContent('01:00');
    fireEvent.keyDown(weightInput1, { key: 's' });
    expect(screen.getByTestId('rest-timer-clock')).toHaveTextContent('01:00');

    // Khi bỏ focus khỏi ô input (nhấn trên document.body), các phím tắt toàn cục hoạt động chuẩn:
    ;(document.activeElement as HTMLElement | null)?.blur();

    // '+' tăng +15s -> 01:15
    fireEvent.keyDown(window, { key: '+' });
    expect(screen.getByTestId('rest-timer-clock')).toHaveTextContent('01:15');

    // '-' giảm -15s -> 01:00
    fireEvent.keyDown(window, { key: '-' });
    expect(screen.getByTestId('rest-timer-clock')).toHaveTextContent('01:00');

    // 'Space' tạm dừng -> 'Space' tiếp tục
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    expect(screen.getByRole('button', { name: 'Tiếp tục đếm ngược' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    expect(screen.getByRole('button', { name: 'Tạm dừng đếm ngược' })).toBeInTheDocument();

    // '?' mở bảng tra cứu phím tắt, bấm '?' lần nữa hoặc Esc để đóng
    fireEvent.keyDown(window, { key: '?' });
    expect(
      screen.getByRole('dialog', { name: 'Bảng tra cứu phím tắt sàn tập' })
    ).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(
      screen.queryByRole('dialog', { name: 'Bảng tra cứu phím tắt sàn tập' })
    ).not.toBeInTheDocument();

    // 'S' bỏ qua đồng hồ nghỉ
    fireEvent.keyDown(window, { key: 's' });
    expect(screen.getByTestId('rest-timer-clock')).toHaveTextContent('00:00');
  });

  it('chèn Khởi động tự động (không tính vào totalVolumeKg), kết thúc buổi tập lưu WorkoutLog + PR và xóa draft', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Giáo án hôm nay')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Bắt đầu tập buổi này/i }));
    await waitFor(() => {
      expect(screen.getByLabelText('Tên buổi tập đang ghi')).toBeInTheDocument();
    });

    // Nhập hiệp chính 1 & 2 của Bench Press: 100 kg × 5 rep (estimated 1RM = 116.7 kg > mốc cũ 96 kg -> PR!)
    const w1 = screen.getByLabelText(/Tạ hiệp 1 bài Đẩy ngực ngang với thanh đòn/i);
    const r1 = screen.getByLabelText(/Rep hiệp 1 bài Đẩy ngực ngang với thanh đòn/i);
    const w2 = screen.getByLabelText(/Tạ hiệp 2 bài Đẩy ngực ngang với thanh đòn/i);
    const r2 = screen.getByLabelText(/Rep hiệp 2 bài Đẩy ngực ngang với thanh đòn/i);

    fireEvent.change(w1, { target: { value: '100' } });
    fireEvent.change(r1, { target: { value: '5' } });
    fireEvent.change(w2, { target: { value: '100' } });
    fireEvent.change(r2, { target: { value: '5' } });

    // Bấm "Khởi động tự động" cho Bench Press -> chèn 3 hiệp khởi động lên trước (hiệp 1, 2, 3 là warmup)
    fireEvent.click(
      screen.getByRole('button', { name: /Khởi động tự động cho Đẩy ngực ngang với thanh đòn/i })
    );

    // Tick hoàn thành hiệp khởi động #1 và 2 hiệp chính (#4, #5)
    fireEvent.click(
      screen.getByRole('button', {
        name: /Hoàn thành hiệp 1 bài Đẩy ngực ngang với thanh đòn/i,
      })
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: /Hoàn thành hiệp 4 bài Đẩy ngực ngang với thanh đòn/i,
      })
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: /Hoàn thành hiệp 5 bài Đẩy ngực ngang với thanh đòn/i,
      })
    );

    // Chỉ tính Volume của 2 hiệp chính (100*5 + 100*5 = 1000 kg), hiệp khởi động không tính vào Volume!
    expect(screen.getByTestId('live-volume-kg')).toHaveTextContent('1000 kg');

    // Bấm "Kết thúc buổi tập"
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Kết thúc buổi tập/i }));
    });

    // Hiển thị SessionSummaryModal với tổng Volume 1000 kg, số hiệp 3 / 11 và PR mới cho Bench Press
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'Hoàn thành buổi tập!' })).toBeInTheDocument();
    });
    expect(screen.getByTestId('summary-volume-kg')).toHaveTextContent('1000 kg');
    expect(screen.getByTestId('summary-completed-sets')).toHaveTextContent('3 / 11');
    expect(screen.getByTestId('pr-item-barbell_bench_press')).toHaveTextContent('1RM ~116.7 kg');

    // Bản nháp trong localStorage phải bị xóa sạch
    expect(localStorageAdapter.getItem(ACTIVE_SESSION_DRAFT_KEY)).toBeNull();

    // Kiểm tra CSDL đã lưu WorkoutLog với totalVolumeKg chính xác và cập nhật userProfile.estimated1RMs
    const persisted = await storageRepository.loadState();
    const latestLog = persisted.workoutLogs[0];
    expect(latestLog).toBeDefined();
    expect(latestLog?.status).toBe('completed');
    expect(latestLog?.totalVolumeKg).toBe(1000);
    expect(persisted.userProfile.estimated1RMs.barbell_bench_press).toBe(116.7);

    // Đóng modal tổng kết và kiểm tra lịch sử hiển thị buổi vừa lưu
    fireEvent.click(screen.getByRole('button', { name: /Đóng & Xem lịch sử/i }));
    const historySection = screen.getByRole('region', { name: 'Lịch sử các buổi tập đã lưu' });
    expect(within(historySection).getByText('Thân trên A')).toBeInTheDocument();
    expect(within(historySection).getByText('1000 kg')).toBeInTheDocument();
  });

  it('hỗ trợ bắt đầu buổi tập từ tab Lịch tập & Giáo án và hủy buổi tập xóa sạch draft', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Giáo án hôm nay')).toBeInTheDocument();
    });

    // Chuyển sang tab Lịch tập & Giáo án
    fireEvent.click(screen.getAllByRole('button', { name: /Lịch tập & Giáo án/i })[0]!);
    await waitFor(() => {
      expect(screen.getByText('Giáo án Upper / Lower 4 buổi')).toBeInTheDocument();
    });

    // Bấm "Bắt đầu tập buổi này" ở WorkoutPlannerView
    fireEvent.click(screen.getByRole('button', { name: /Bắt đầu tập buổi này/i }));
    await waitFor(() => {
      expect(screen.getByLabelText('Tên buổi tập đang ghi')).toHaveValue('Thân trên A');
    });
    expect(localStorageAdapter.getItem(ACTIVE_SESSION_DRAFT_KEY)).not.toBeNull();

    // Bấm "Hủy buổi tập" -> "Xác nhận hủy" -> xóa draft và quay lại màn hình khởi tạo
    fireEvent.click(screen.getByRole('button', { name: /Hủy buổi tập/i }));
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận hủy/i }));

    await waitFor(() => {
      expect(screen.queryByLabelText('Tên buổi tập đang ghi')).not.toBeInTheDocument();
    });
    expect(localStorageAdapter.getItem(ACTIVE_SESSION_DRAFT_KEY)).toBeNull();
  });
});
