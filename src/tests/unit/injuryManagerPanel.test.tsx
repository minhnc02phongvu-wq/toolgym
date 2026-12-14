import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createEquipmentPresetProfile } from '@/data/presets/equipmentPresets';
import { ALL_EXERCISES } from '@/data/exercises';
import { InjuryManagerPanel } from '@/components/planner/InjuryManagerPanel';
import type { InjuryRecord } from '@/domain/schemas';

describe('Kiểm thử giao diện InjuryManagerPanel', () => {
  it('hiển thị trạng thái an toàn ban đầu và cho phép thêm vùng chấn thương mới kèm ghi chú', async () => {
    const fullGym = createEquipmentPresetProfile('full-gym');
    const onSave = vi.fn().mockResolvedValue(undefined);

    render(
      <InjuryManagerPanel
        injuryProfile={[]}
        equipmentProfile={fullGym}
        onSaveInjuryProfile={onSave}
      />
    );

    expect(
      screen.getByText(`${ALL_EXERCISES.length} / ${ALL_EXERCISES.length} bài được phép tập`)
    ).toBeInTheDocument();

    // Chọn vùng đầu gối & mức Nặng
    fireEvent.change(screen.getByLabelText('Chọn vùng chấn thương'), {
      target: { value: 'knee' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Nặng' }));

    const noteBox = screen.getByPlaceholderText(/Ví dụ: Đau âm ỉ thắt lưng/i);
    fireEvent.change(noteBox, { target: { value: 'Đau sụn chêm gối trái' } });

    fireEvent.click(screen.getByRole('button', { name: /Thêm vùng hạn chế/i }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
      const [savedList] = onSave.mock.calls[0]!;
      expect(savedList).toHaveLength(1);
      expect(savedList[0].region).toBe('knee');
      expect(savedList[0].severity).toBe('severe');
      expect(savedList[0].notesVi).toBe('Đau sụn chêm gối trái');
      expect(savedList[0].isActive).toBe(true);
    });
  });

  it('hiển thị cảnh báo khi giao giữa thiết bị và nhiều chấn thương khiến bài khả dụng < 5 và cho phép tạm ngưng/xóa', async () => {
    const bodyweightOnly = createEquipmentPresetProfile('bodyweight-only');
    const onSave = vi.fn().mockResolvedValue(undefined);

    const heavyInjuries: InjuryRecord[] = [
      {
        id: 'inj_1',
        region: 'shoulder',
        severity: 'severe',
        isActive: true,
        notesVi: 'Viêm gân vai',
        reportedAt: '2026-12-13T08:00:00.000Z',
        resolvedAt: null,
      },
      {
        id: 'inj_2',
        region: 'lower_back',
        severity: 'severe',
        isActive: true,
        notesVi: 'Đau thắt lưng',
        reportedAt: '2026-12-13T08:00:00.000Z',
        resolvedAt: null,
      },
      {
        id: 'inj_3',
        region: 'knee',
        severity: 'severe',
        isActive: true,
        notesVi: 'Đau gối',
        reportedAt: '2026-12-13T08:00:00.000Z',
        resolvedAt: null,
      },
      {
        id: 'inj_4',
        region: 'neck',
        severity: 'severe',
        isActive: true,
        notesVi: 'Đau cổ',
        reportedAt: '2026-12-13T08:00:00.000Z',
        resolvedAt: null,
      },
    ];

    render(
      <InjuryManagerPanel
        injuryProfile={heavyInjuries}
        equipmentProfile={bodyweightOnly}
        onSaveInjuryProfile={onSave}
      />
    );

    // Hộp cảnh báo khả dụng < 5 bài phải xuất hiện
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/Cảnh báo khả dụng thấp/i)).toBeInTheDocument();

    // Bấm tạm ngưng vùng đầu tiên
    const pauseButtons = screen.getAllByRole('button', { name: 'Tạm ngưng' });
    fireEvent.click(pauseButtons[0]!);

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
      const [updatedList] = onSave.mock.calls[0]!;
      expect(updatedList[0].isActive).toBe(false);
    });

    // Bấm xóa vùng đầu tiên
    fireEvent.click(screen.getByRole('button', { name: 'Xóa chấn thương Khớp vai' }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(2);
      const [remainingList] = onSave.mock.calls[1]!;
      expect(remainingList).toHaveLength(3);
    });
  });
});
