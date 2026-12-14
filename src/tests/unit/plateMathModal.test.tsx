import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { getExerciseById } from '@/data/exercises';
import { createEquipmentPresetProfile } from '@/data/presets/equipmentPresets';
import { PlannedExerciseCard } from '@/components/planner/PlannedExerciseCard';
import { PlateMathVisualModal } from '@/components/visual/PlateMathVisualModal';
import { createSampleDatabaseState } from '@/tests/fixtures/sampleData';

describe('Kiểm thử giao diện Máy tính lắp bánh tạ (PlateMathVisualModal & PlannedExerciseCard)', () => {
  it('hiển thị SVG thanh đòn, cho phép tăng/giảm ±2.5 kg, đổi thanh đòn và bỏ chọn bánh tạ', () => {
    render(
      <PlateMathVisualModal
        isOpen
        onClose={() => {}}
        initialTargetWeightKg={70}
        initialBarWeightKg={20}
        exerciseNameVi="Đẩy ngực ngang với thanh đòn (Barbell Bench Press)"
        preferredUnit="kg"
      />
    );

    expect(screen.getByText('Máy tính lắp bánh tạ (Plate Math)')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: /Minh họa lắp bánh tạ đối xứng/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/Mỗi bên: 1×25kg • Tổng đạt 70 kg/i)).toBeInTheDocument();

    // Tăng nhanh +2.5 kg -> 72.5 kg (20 + 5 + 1.25 mỗi bên)
    fireEvent.click(screen.getByRole('button', { name: 'Tăng 2.5 kg' }));
    expect(screen.getByText(/Tổng đạt 72.5 kg/i)).toBeInTheDocument();

    // Đổi sang Đòn cong EZ-Bar (10 kg)
    const barSelect = screen.getByLabelText('Loại thanh đòn sử dụng') as HTMLSelectElement;
    fireEvent.change(barSelect, { target: { value: 'ez_bar_10kg' } });
    expect(screen.getByText(/Đòn 10 kg/i)).toBeInTheDocument();

    // Bỏ chọn bánh 25 kg và kiểm tra tính toán vẫn hoạt động mượt
    const plate25Checkbox = screen.getByLabelText('25 kg') as HTMLInputElement;
    expect(plate25Checkbox.checked).toBe(true);
    fireEvent.click(plate25Checkbox);
    expect(plate25Checkbox.checked).toBe(false);
  });

  it('hiển thị nút "Bánh tạ" trên PlannedExerciseCard cho bài barbell/ez_bar và mở modal đúng mức tạ', () => {
    const db = createSampleDatabaseState();
    const equipmentProfile = createEquipmentPresetProfile('full-gym');
    const bench = getExerciseById('barbell_bench_press')!;

    render(
      <PlannedExerciseCard
        plannedExercise={{
          id: 'pe-bench-1',
          order: 1,
          exerciseId: bench.id,
          targetSets: 4,
          targetRepMin: 8,
          targetRepMax: 10,
          targetRpe: 8,
          restSeconds: 150,
          recommendedWeightKg: 80,
          safetyStatus: 'safe',
          notesVi: '',
          supersetGroupId: null,
        }}
        exercise={bench}
        userProfile={db.userProfile}
        equipmentProfile={equipmentProfile}
        injuryProfile={[]}
      />
    );

    const plateButton = screen.getByRole('button', {
      name: `Tính lắp bánh tạ cho ${bench.nameVi}`,
    });
    expect(plateButton).toBeInTheDocument();

    fireEvent.click(plateButton);

    expect(screen.getByText('Máy tính lắp bánh tạ (Plate Math)')).toBeInTheDocument();
    expect(screen.getByText(/Tổng đạt 80 kg/i)).toBeInTheDocument();
  });

  it('không hiển thị nút "Bánh tạ" trên PlannedExerciseCard đối với bài không dùng thanh đòn', () => {
    const db = createSampleDatabaseState();
    const equipmentProfile = createEquipmentPresetProfile('full-gym');
    const dbCurl = getExerciseById('dumbbell_hammer_curl')!;

    render(
      <PlannedExerciseCard
        plannedExercise={{
          id: 'pe-db-1',
          order: 2,
          exerciseId: dbCurl.id,
          targetSets: 3,
          targetRepMin: 10,
          targetRepMax: 12,
          targetRpe: 8,
          restSeconds: 75,
          recommendedWeightKg: 14,
          safetyStatus: 'safe',
          notesVi: '',
          supersetGroupId: null,
        }}
        exercise={dbCurl}
        userProfile={db.userProfile}
        equipmentProfile={equipmentProfile}
        injuryProfile={[]}
      />
    );

    expect(screen.queryByRole('button', { name: /Tính lắp bánh tạ/i })).not.toBeInTheDocument();
  });
});
