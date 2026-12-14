import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createDefaultEquipmentProfiles } from '@/data/presets/equipmentPresets';
import { ALL_EXERCISES } from '@/data/exercises';
import { EquipmentProfilePanel } from '@/components/planner/EquipmentProfilePanel';

describe('Kiểm thử giao diện EquipmentProfilePanel', () => {
  it('hiển thị đúng số bài tập khả dụng ban đầu và cho phép chuyển nhanh Preset', async () => {
    const profiles = createDefaultEquipmentProfiles('2026-12-13T08:00:00.000Z');
    const onSave = vi.fn().mockResolvedValue(undefined);

    render(
      <EquipmentProfilePanel
        profiles={profiles}
        activeProfileId="full-gym"
        onSaveEquipmentState={onSave}
      />
    );

    expect(
      screen.getByText(`${ALL_EXERCISES.length} / ${ALL_EXERCISES.length} bài tập khả dụng`)
    ).toBeInTheDocument();

    // Chuyển sang preset "Chỉ Tạ đơn & Ghế"
    fireEvent.click(screen.getByText('Chỉ Tạ đơn & Ghế'));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
      expect(onSave.mock.calls[0]?.[1]).toBe('dumbbell-only');
    });
  });

  it('cho phép bật/tắt thiết bị, cấu hình bước nhảy tạ đòn và lưu cấu hình mới', async () => {
    const profiles = createDefaultEquipmentProfiles('2026-12-13T08:00:00.000Z');
    const onSave = vi.fn().mockResolvedValue(undefined);

    render(
      <EquipmentProfilePanel
        profiles={profiles}
        activeProfileId="dumbbell-only"
        onSaveEquipmentState={onSave}
      />
    );

    // Đổi bước nhảy tạ đòn sang 1.25 kg
    fireEvent.click(screen.getByRole('button', { name: '1.25 kg' }));

    // Bật thêm Xà đơn
    const pullUpCheckbox = screen.getByLabelText('Xà đơn');
    fireEvent.click(pullUpCheckbox);

    // Nhấn nút lưu
    fireEvent.click(screen.getByRole('button', { name: /Lưu & Áp dụng cấu hình/i }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalled();
      const [savedProfiles, activeId] = onSave.mock.calls.at(-1)!;
      expect(activeId).toBe('dumbbell-only');
      const updated = savedProfiles.find((p: { id: string }) => p.id === 'dumbbell-only');
      expect(updated?.barbellIncrementKg).toBe(1.25);
      expect(updated?.availableEquipment).toContain('pull_up_bar');
    });
  });
});
