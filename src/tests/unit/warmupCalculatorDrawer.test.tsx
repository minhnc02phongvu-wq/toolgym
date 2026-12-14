import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { getExerciseById } from '@/data/exercises';
import { createEquipmentPresetProfile } from '@/data/presets/equipmentPresets';
import { WarmupCalculatorDrawer } from '@/components/calculators/WarmupCalculatorDrawer';
import { PlannedExerciseCard } from '@/components/planner/PlannedExerciseCard';
import { createSampleDatabaseState } from '@/tests/fixtures/sampleData';

describe('Kiểm thử giao diện Khởi động tự động (WarmupCalculatorDrawer & PlannedExerciseCard)', () => {
  it('hiển thị đầy đủ 3 hiệp khởi động, cho phép chỉnh thử mức tạ và mở lắp bánh tạ nhanh', () => {
    const fullGym = createEquipmentPresetProfile('full-gym');
    const bench = getExerciseById('barbell_bench_press')!;

    render(
      <WarmupCalculatorDrawer
        isOpen
        onClose={() => {}}
        exercise={bench}
        initialWorkingWeightKg={100}
        initialBarWeightKg={20}
        equipmentProfile={fullGym}
        preferredUnit="kg"
        isRecommended
      />
    );

    expect(screen.getByText(/Lộ trình khởi động —/i)).toBeInTheDocument();
    expect(screen.getByText('40%')).toBeInTheDocument();
    expect(screen.getByText('60%')).toBeInTheDocument();
    expect(screen.getByText('80%')).toBeInTheDocument();
    expect(screen.getByText('40 kg')).toBeInTheDocument();
    expect(screen.getByText('60 kg')).toBeInTheDocument();
    expect(screen.getByText('80 kg')).toBeInTheDocument();
    expect(screen.getByText('10 rep')).toBeInTheDocument();
    expect(screen.getByText('90s')).toBeInTheDocument();

    // Chỉnh thử mức tạ làm việc xuống 80 kg -> 40% = 32.5 kg, 60% = 47.5 kg, 80% = 65 kg (bước 2.5 kg)
    const input = screen.getByLabelText('Mức tạ làm việc (kg)') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '80' } });
    expect(screen.getByText('32.5 kg')).toBeInTheDocument();
    expect(screen.getByText('47.5 kg')).toBeInTheDocument();
    expect(screen.getByText('65 kg')).toBeInTheDocument();

    // Bấm nút xem lắp bánh tạ của hiệp khởi động 3 (65 kg)
    fireEvent.click(
      screen.getByRole('button', { name: 'Xem lắp bánh tạ hiệp khởi động 3' })
    );
    expect(screen.getByText('Máy tính lắp bánh tạ (Plate Math)')).toBeInTheDocument();
    expect(screen.getByText(/Tổng đạt 65 kg/i)).toBeInTheDocument();
  });

  it('hiển thị nút "Khởi động" và huy hiệu "Nên khởi động" trên PlannedExerciseCard cho bài compound nặng đầu buổi', () => {
    const db = createSampleDatabaseState();
    const equipmentProfile = createEquipmentPresetProfile('full-gym');
    const bench = getExerciseById('barbell_bench_press')!;

    render(
      <PlannedExerciseCard
        plannedExercise={{
          id: 'pe-bench-warmup',
          order: 1,
          exerciseId: bench.id,
          targetSets: 4,
          targetRepMin: 6,
          targetRepMax: 8,
          targetRpe: 8,
          restSeconds: 150,
          recommendedWeightKg: 80,
          safetyStatus: 'safe',
          notesVi: '',
          supersetGroupId: null,
        }}
        exercise={bench}
        indexInDay={0}
        userProfile={db.userProfile}
        equipmentProfile={equipmentProfile}
        injuryProfile={[]}
      />
    );

    expect(screen.getByText(/Nên khởi động/i)).toBeInTheDocument();

    const warmupButton = screen.getByRole('button', {
      name: `Tính hiệp khởi động cho ${bench.nameVi}`,
    });
    expect(warmupButton).toBeInTheDocument();

    fireEvent.click(warmupButton);
    expect(screen.getByText(/Lộ trình khởi động —/i)).toBeInTheDocument();
  });
});
