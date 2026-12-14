import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ALL_MUSCLE_IDS, MUSCLE_METADATA } from '@/data/constants/muscleMetadata';
import { getExerciseById } from '@/data/exercises';
import { createEquipmentPresetProfile } from '@/data/presets/equipmentPresets';
import { PlannedExerciseCard } from '@/components/planner/PlannedExerciseCard';
import { ExerciseMotionSvg, resolveMotionCategory } from '@/components/visual/ExerciseMotionSvg';
import { ExerciseVisualGuideModal } from '@/components/visual/ExerciseVisualGuideModal';
import { MuscleBodyMapSvg } from '@/components/visual/MuscleBodyMapSvg';
import { createSampleDatabaseState } from '@/tests/fixtures/sampleData';

describe('Kiểm thử Tính năng #9: Thư viện hướng dẫn kỹ thuật trực quan (Visual Form & Muscle Guide)', () => {
  describe('MuscleBodyMapSvg — Bản đồ giải phẫu 2 mặt & 14 nhóm cơ', () => {
    it('render đầy đủ 14 vùng data-muscle và tô đúng class/style cho nhóm cơ chính và nhóm cơ phụ', () => {
      const { container } = render(
        <MuscleBodyMapSvg
          mode="exercise"
          primaryMuscles={['chest']}
          secondaryMuscles={['front_delts', 'triceps']}
        />
      );

      const regions = container.querySelectorAll('[data-muscle]');
      expect(regions).toHaveLength(14);

      const renderedIds = new Set(
        Array.from(regions).map((el) => el.getAttribute('data-muscle'))
      );
      for (const muscleId of ALL_MUSCLE_IDS) {
        expect(renderedIds.has(muscleId)).toBe(true);
      }

      // Kiểm tra nhóm cơ chính (chest)
      const chestRegion = container.querySelector('[data-muscle="chest"]') as SVGElement;
      expect(chestRegion).toBeInTheDocument();
      expect(chestRegion).toHaveAttribute('data-role', 'primary');
      expect(chestRegion.getAttribute('class')).toContain('muscle-region--primary');
      expect(chestRegion.style.fill).toBe('var(--muscle-primary)');
      expect(chestRegion.style.stroke).toBe('var(--muscle-primary-stroke)');

      // Kiểm tra nhóm cơ phụ (front_delts & triceps) có opacity 45% + viền đứt
      const frontDeltsRegion = container.querySelector(
        '[data-muscle="front_delts"]'
      ) as SVGElement;
      expect(frontDeltsRegion).toHaveAttribute('data-role', 'secondary');
      expect(frontDeltsRegion.getAttribute('class')).toContain('muscle-region--secondary');
      expect(frontDeltsRegion.style.fill).toBe('var(--muscle-secondary)');
      expect(frontDeltsRegion.style.fillOpacity).toBe('0.45');
      expect(frontDeltsRegion.style.strokeDasharray).toBe('3 2');

      // Kiểm tra nhóm cơ không tác động (quads)
      const quadsRegion = container.querySelector('[data-muscle="quads"]') as HTMLElement;
      expect(quadsRegion).toHaveAttribute('data-role', 'neutral');
      expect(quadsRegion.style.fill).toBe('var(--muscle-neutral)');

      // Kiểm tra chú thích màu tiếng Việt
      expect(screen.getByText('Nhóm cơ chính')).toBeInTheDocument();
      expect(screen.getByText(/Nhóm cơ phụ/i)).toBeInTheDocument();
      expect(screen.getByText('Không tác động')).toBeInTheDocument();
    });

    it('hỗ trợ chế độ heatmap với muscleColors và gọi onSelectMuscle khi nhấn vào nhóm cơ', () => {
      const handleSelect = vi.fn();
      const { container } = render(
        <MuscleBodyMapSvg
          mode="heatmap"
          muscleColors={{
            lats: '#22c55e',
            quads: '#ef4444',
          }}
          onSelectMuscle={handleSelect}
        />
      );

      const latsRegion = container.querySelector('[data-muscle="lats"]') as HTMLElement;
      expect(latsRegion).toHaveAttribute('data-role', 'heatmap');
      expect(latsRegion.style.fill).toBe('#22c55e');

      fireEvent.click(latsRegion);
      expect(handleSelect).toHaveBeenCalledWith('lats');
      expect(screen.getByText(MUSCLE_METADATA.lats.nameVi)).toBeInTheDocument();
    });
  });

  describe('ExerciseMotionSvg — Hoạt ảnh mô phỏng chuyển động bài tập', () => {
    it('ánh xạ chính xác các loại animationType về 6 nhóm chuyển động cơ sinh học', () => {
      expect(resolveMotionCategory('press')).toBe('push_linear');
      expect(resolveMotionCategory('row')).toBe('pull_linear');
      expect(resolveMotionCategory('pulldown')).toBe('pull_linear');
      expect(resolveMotionCategory('hinge')).toBe('hinge_arc');
      expect(resolveMotionCategory('squat')).toBe('squat_vertical');
      expect(resolveMotionCategory('curl')).toBe('isolation_arc');
      expect(resolveMotionCategory('core_hold')).toBe('isometric');
    });

    it('hiển thị khung chuyển động và hỗ trợ nút Phát / Tạm dừng hoạt ảnh', () => {
      const benchPress = getExerciseById('barbell_bench_press')!;
      const { container } = render(<ExerciseMotionSvg exercise={benchPress} />);

      const stage = container.querySelector('[data-motion-category="push_linear"]');
      expect(stage).toBeInTheDocument();
      expect(stage).toHaveAttribute('data-playing', 'true');

      const pauseButton = screen.getByRole('button', {
        name: /Tạm dừng hoạt ảnh chuyển động/i,
      });
      expect(pauseButton).toHaveAttribute('aria-pressed', 'true');

      fireEvent.click(pauseButton);

      expect(stage).toHaveAttribute('data-playing', 'false');
      expect(stage?.className).toContain('motion-stage--paused');

      const playButton = screen.getByRole('button', {
        name: /Phát hoạt ảnh chuyển động/i,
      });
      expect(playButton).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(playButton);
      expect(stage).toHaveAttribute('data-playing', 'true');
    });
  });

  describe('ExerciseVisualGuideModal & tích hợp PlannedExerciseCard', () => {
    it('mở và đóng ExerciseVisualGuideModal, hiển thị đầy đủ tên bài tập, bản đồ cơ và mẹo kỹ thuật', () => {
      const squat = getExerciseById('barbell_back_squat')!;
      const onClose = vi.fn();

      const { rerender } = render(
        <ExerciseVisualGuideModal isOpen={true} onClose={onClose} exercise={squat} />
      );

      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText(new RegExp(squat.nameVi, 'i'))).toBeInTheDocument();
      expect(screen.getByText(squat.formCuesVi[0]!)).toBeInTheDocument();
      expect(screen.getByText(squat.breathingCueVi)).toBeInTheDocument();
      expect(screen.getByText(/Nhóm cơ chính:/i)).toBeInTheDocument();
      expect(screen.getByText('Mặt trước'.toUpperCase())).toBeInTheDocument();

      const closeBtn = screen.getByRole('button', { name: 'Đóng hộp thoại' });
      fireEvent.click(closeBtn);
      expect(onClose).toHaveBeenCalledTimes(1);

      rerender(<ExerciseVisualGuideModal isOpen={false} onClose={onClose} exercise={squat} />);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('nút "Hướng dẫn" trên PlannedExerciseCard mở ExerciseVisualGuideModal đúng bài tập', () => {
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

      const guideButton = screen.getByRole('button', {
        name: new RegExp(`Hướng dẫn kỹ thuật ${exercise.nameVi}`, 'i'),
      });
      fireEvent.click(guideButton);

      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText(exercise.formCuesVi[0]!)).toBeInTheDocument();
      expect(screen.getByText(exercise.breathingCueVi)).toBeInTheDocument();
    });
  });
});
