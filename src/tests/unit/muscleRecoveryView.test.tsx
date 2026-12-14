import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MuscleRecoveryView } from '@/components/analytics/MuscleRecoveryView';

describe('Kiểm thử giao diện MuscleRecoveryView (Bản đồ nhiệt phục hồi #16)', () => {
  it('hiển thị chú thích Đỏ/Vàng/Xanh, chọn nhóm cơ và gọi callback hiệu chỉnh tay', () => {
    const onChangeOverride = vi.fn();
    render(
      <MuscleRecoveryView
        workoutLogs={[]}
        todayTargetMuscles={['chest', 'triceps']}
        onChangeManualOverride={onChangeOverride}
      />
    );

    expect(screen.getByText('Bản đồ nhiệt phục hồi cơ bắp (14 nhóm cơ)')).toBeInTheDocument();
    expect(screen.getByText(/Đỏ \(0–33%\): Cần nghỉ/i)).toBeInTheDocument();
    expect(screen.getByText(/Vàng \(34–74%\): Đang hồi phục/i)).toBeInTheDocument();
    expect(screen.getByText(/Xanh \(75–100%\): Sẵn sàng/i)).toBeInTheDocument();

    // Chọn nhóm cơ Đùi trước
    const quadButtons = screen.getAllByRole('button', { name: /Đùi trước/i });
    fireEvent.click(quadButtons[0]!);
    expect(screen.getByRole('heading', { name: /Đùi trước/i })).toBeInTheDocument();

    // Bấm hiệu chỉnh tay đánh dấu còn mỏi
    fireEvent.click(screen.getByRole('button', { name: /Đánh dấu còn mỏi \(-25%\)/i }));
    expect(onChangeOverride).toHaveBeenCalledWith('quads', -25);
  });
});
