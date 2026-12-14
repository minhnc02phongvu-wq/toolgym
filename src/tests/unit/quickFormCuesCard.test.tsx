import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { getExerciseById } from '@/data/exercises';
import { createEquipmentPresetProfile } from '@/data/presets/equipmentPresets';
import { PlannedExerciseCard } from '@/components/planner/PlannedExerciseCard';
import { QuickFormCuesCard } from '@/components/visual/QuickFormCuesCard';
import { createSampleDatabaseState } from '@/tests/fixtures/sampleData';

describe('Kiểm thử giao diện QuickFormCuesCard (Mẹo kỹ thuật nhanh)', () => {
  const sampleExercise = {
    id: 'test_bench_press',
    nameVi: 'Đẩy ngực ngang với thanh đòn',
    formCuesVi: [
      'Ép chặt bả vai ra sau và nhấn xuống ghế.',
      'Giữ lưng thẳng, cẳng tay vuông góc mặt sàn.',
      'Đạp gót chân vững và đẩy tạ theo đường hơi cong.',
      'Mẹo thứ tư không nên hiển thị trong danh sách đọc nhanh 3 giây.',
    ],
    commonMistakesVi: [
      'Dang khuỷu tay ngang 90 độ gây đau vai.',
      'Nhấc mông khỏi ghế khi đẩy mức tạ nặng.',
    ],
    breathingCueVi: 'Hít sâu giữ chặt cơ bụng khi hạ tạ, thở ra khi đẩy qua điểm nặng nhất.',
  };

  it('hiển thị đúng tối đa 3 gạch đầu dòng mẹo kỹ thuật và badge nhịp thở ở chế độ detailed', () => {
    render(<QuickFormCuesCard exercise={sampleExercise} variant="detailed" />);

    expect(screen.getByText('Mẹo kỹ thuật nhanh (3)')).toBeInTheDocument();
    expect(screen.getByText('Ép chặt bả vai ra sau và nhấn xuống ghế.')).toBeInTheDocument();
    expect(screen.getByText('Giữ lưng thẳng, cẳng tay vuông góc mặt sàn.')).toBeInTheDocument();
    expect(screen.getByText('Đạp gót chân vững và đẩy tạ theo đường hơi cong.')).toBeInTheDocument();
    expect(
      screen.queryByText('Mẹo thứ tư không nên hiển thị trong danh sách đọc nhanh 3 giây.')
    ).not.toBeInTheDocument();

    // Hiển thị badge nhịp thở rõ ràng
    expect(screen.getByText('Nhịp thở')).toBeInTheDocument();
    expect(screen.getByText(sampleExercise.breathingCueVi)).toBeInTheDocument();

    // Chế độ detailed mặc định mở sẵn mục Lỗi cần tránh và có thể đóng lại
    const mistakesToggle = screen.getByRole('button', { name: /Lỗi cần tránh \(2\)/i });
    expect(mistakesToggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Dang khuỷu tay ngang 90 độ gây đau vai.')).toBeInTheDocument();

    fireEvent.click(mistakesToggle);
    expect(mistakesToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Dang khuỷu tay ngang 90 độ gây đau vai.')).not.toBeInTheDocument();
  });

  it('biến thể compact mặc định thu gọn, bấm "Mẹo kỹ thuật (3)" mở ra đầy đủ và toggle được lỗi cần tránh', () => {
    render(<QuickFormCuesCard exercise={sampleExercise} variant="compact" />);

    const cuesToggle = screen.getByRole('button', { name: /Mẹo kỹ thuật \(3\)/i });
    expect(cuesToggle).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByText('Ép chặt bả vai ra sau và nhấn xuống ghế.')
    ).not.toBeInTheDocument();

    // Mở khung mẹo kỹ thuật
    fireEvent.click(cuesToggle);
    expect(cuesToggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Ép chặt bả vai ra sau và nhấn xuống ghế.')).toBeInTheDocument();
    expect(screen.getByText(sampleExercise.breathingCueVi)).toBeInTheDocument();

    // Ở compact mặc định đóng Lỗi cần tránh, bấm vào để mở
    const mistakesToggle = screen.getByRole('button', { name: /Lỗi cần tránh \(2\)/i });
    expect(mistakesToggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(mistakesToggle);
    expect(mistakesToggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Nhấc mông khỏi ghế khi đẩy mức tạ nặng.')).toBeInTheDocument();
  });

  it('biến thể gym-floor hiển thị ngay 3 mẹo cỡ lớn, nhịp thở và cho phép mở lỗi cần tránh', () => {
    const { container } = render(
      <QuickFormCuesCard exercise={sampleExercise} variant="gym-floor" />
    );

    const card = container.querySelector('[data-variant="gym-floor"]');
    expect(card).toBeInTheDocument();
    expect(screen.getByText('Đọc nhanh 3 giây')).toBeInTheDocument();
    expect(screen.getByText('Ép chặt bả vai ra sau và nhấn xuống ghế.')).toBeInTheDocument();
    expect(screen.getByText(sampleExercise.breathingCueVi)).toBeInTheDocument();

    const mistakesToggle = screen.getByRole('button', { name: /Lỗi cần tránh \(2\)/i });
    expect(mistakesToggle).toHaveAttribute('aria-expanded', 'false');
    expect(mistakesToggle.className).toContain('tap-target');

    fireEvent.click(mistakesToggle);
    expect(mistakesToggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Dang khuỷu tay ngang 90 độ gây đau vai.')).toBeInTheDocument();
  });

  it('tích hợp mượt mà vào PlannedExerciseCard giúp xem nhanh 3 mẹo ngay tại thẻ giáo án', () => {
    const sample = createSampleDatabaseState();
    const plannedExercise = sample.workoutPlans[0]!.days[0]!.exercises[0]!;
    const exercise = getExerciseById(plannedExercise.exerciseId)!;
    const equipmentProfile = createEquipmentPresetProfile('full-gym');

    render(
      <PlannedExerciseCard
        plannedExercise={plannedExercise}
        exercise={exercise}
        userProfile={sample.userProfile}
        equipmentProfile={equipmentProfile}
        injuryProfile={[]}
      />
    );

    const cuesToggle = screen.getByRole('button', { name: /Mẹo kỹ thuật \(3\)/i });
    expect(cuesToggle).toBeInTheDocument();
    fireEvent.click(cuesToggle);

    expect(screen.getByText(exercise.formCuesVi[0]!)).toBeInTheDocument();
    expect(screen.getByText(exercise.formCuesVi[1]!)).toBeInTheDocument();
    expect(screen.getByText(exercise.formCuesVi[2]!)).toBeInTheDocument();
    expect(screen.getByText(exercise.breathingCueVi)).toBeInTheDocument();
  });
});
