import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createDefaultSplitPresets } from '@/data/presets/splitPresets';
import { SplitCustomizerPanel } from '@/components/planner/SplitCustomizerPanel';

describe('Kiểm thử giao diện SplitCustomizerPanel', () => {
  it('hiển thị danh sách 5 preset và cho phép chuyển nhanh lịch đang dùng', async () => {
    const splits = createDefaultSplitPresets('2026-12-13T08:00:00.000Z');
    const onSave = vi.fn().mockResolvedValue(undefined);

    render(
      <SplitCustomizerPanel
        splits={splits}
        activeSplitId="upper-lower-4"
        onSaveSplitsState={onSave}
      />
    );

    expect(
      screen.getAllByText('Thân trên / Thân dưới 4 buổi/tuần (Upper/Lower 4d)').length
    ).toBeGreaterThanOrEqual(2);
    expect(
      screen.getByText('Toàn thân 3 buổi/tuần (Full Body 3d)')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Đẩy / Kéo / Chân 3 buổi/tuần (PPL 3d)')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Đẩy / Kéo / Chân 6 buổi/tuần (PPL 6d)')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Chia từng nhóm cơ 5 buổi/tuần (Bro Split 5d)')
    ).toBeInTheDocument();

    // Chuyển nhanh sang PPL 6d
    fireEvent.click(screen.getByText('Đẩy / Kéo / Chân 6 buổi/tuần (PPL 6d)'));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
      expect(onSave.mock.calls[0]?.[1]).toBe('ppl-6');
    });
  });

  it('mở bảng mô phỏng bỏ lỡ buổi tập, xem trước và áp dụng điều chỉnh tự động', async () => {
    const splits = createDefaultSplitPresets('2026-12-13T08:00:00.000Z');
    const onSave = vi.fn().mockResolvedValue(undefined);

    render(
      <SplitCustomizerPanel
        splits={splits}
        activeSplitId="ppl-3"
        onSaveSplitsState={onSave}
      />
    );

    // Mở bảng mô phỏng bỏ lỡ buổi tập
    fireEvent.click(screen.getByRole('button', { name: /Bỏ lỡ buổi tập trong tuần/i }));

    // Đổi sang chiến lược merge_priority
    const strategySelect = screen.getByLabelText('Chọn chiến lược xử lý bỏ lỡ');
    fireEvent.change(strategySelect, { target: { value: 'merge_priority' } });

    // Xem trước lịch điều chỉnh
    fireEvent.click(screen.getByRole('button', { name: /Xem trước lịch điều chỉnh/i }));
    expect(screen.getByText(/Đã gộp nhóm cơ trọng tâm/i)).toBeInTheDocument();

    // Áp dụng lịch điều chỉnh
    fireEvent.click(screen.getByRole('button', { name: /Áp dụng lịch điều chỉnh/i }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalled();
      const [savedSplits, nextActiveId] = onSave.mock.calls.at(-1)!;
      expect(nextActiveId).toContain('split_rescheduled_');
      const created = savedSplits.find((s: { id: string }) => s.id === nextActiveId);
      expect(created?.days).toHaveLength(2);
    });
  });
});
