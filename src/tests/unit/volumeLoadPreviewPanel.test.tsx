import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createEquipmentPresetProfile } from '@/data/presets/equipmentPresets';
import { VolumeLoadPreviewPanel } from '@/components/calculators/VolumeLoadPreviewPanel';
import { createSampleDatabaseState } from '@/tests/fixtures/sampleData';

describe('Kiểm thử giao diện VolumeLoadPreviewPanel', () => {
  it('cập nhật tức thì Set/Rep/Mức tạ khi đổi mục tiêu, nhập thử 1RM và lưu 1RM vào hồ sơ', async () => {
    const sample = createSampleDatabaseState();
    const fullGym = createEquipmentPresetProfile('full-gym');
    const onSaveUserProfile = vi.fn().mockResolvedValue(undefined);

    render(
      <VolumeLoadPreviewPanel
        userProfile={{
          ...sample.userProfile,
          goal: 'hypertrophy',
          preferredUnit: 'kg',
          estimated1RMs: {},
        }}
        equipmentProfile={fullGym}
        injuryProfile={[]}
        onSaveUserProfile={onSaveUserProfile}
      />
    );

    // Mặc định hypertrophy -> 4 hiệp cho Barbell Bench Press (compound, intermediate)
    expect(screen.getByText('4 hiệp')).toBeInTheDocument();

    // Đổi mục tiêu sang Tăng sức mạnh (strength) -> cập nhật lên 5 hiệp và 3–5 lần
    fireEvent.change(screen.getByLabelText('Chọn mục tiêu tập luyện'), {
      target: { value: 'strength' },
    });
    expect(screen.getByText('5 hiệp')).toBeInTheDocument();
    expect(screen.getByText('3–5 lần')).toBeInTheDocument();

    // Nhập thử 1RM = 100 kg -> mức tạ mục tiêu cập nhật ngay về 85 kg (4 reps @ RPE 8.5 = 85%)
    const input1RM = screen.getByLabelText('Nhập thử 1RM (kg)');
    fireEvent.change(input1RM, { target: { value: '100' } });
    expect(screen.getByTestId('recommended-weight-value')).toHaveTextContent('85 kg');

    // Lưu 1RM vào hồ sơ
    fireEvent.click(screen.getByRole('button', { name: /Lưu$/i }));
    await waitFor(() => {
      expect(onSaveUserProfile).toHaveBeenCalledWith({
        estimated1RMs: {
          barbell_bench_press: 100,
        },
      });
    });

    // Tổng hợp session hiển thị tổng số hiệp > 0
    expect(screen.getByTestId('session-total-sets').textContent).toContain('hiệp');
  });

  it('hiển thị mức tạ theo đơn vị lb khi hồ sơ chọn preferredUnit = lb', () => {
    const sample = createSampleDatabaseState();
    const fullGym = createEquipmentPresetProfile('full-gym');
    const onSaveUserProfile = vi.fn().mockResolvedValue(undefined);

    render(
      <VolumeLoadPreviewPanel
        userProfile={{
          ...sample.userProfile,
          goal: 'strength',
          preferredUnit: 'lb',
          estimated1RMs: { barbell_bench_press: 100 },
        }}
        equipmentProfile={fullGym}
        injuryProfile={[]}
        onSaveUserProfile={onSaveUserProfile}
      />
    );

    expect(screen.getByTestId('recommended-weight-value')).toHaveTextContent('lb');
    expect(screen.getByTestId('session-total-volume')).toHaveTextContent('lb');
  });
});
