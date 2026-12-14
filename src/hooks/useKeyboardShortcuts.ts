import { useEffect, useRef } from 'react';

export interface UseKeyboardShortcutsOptions {
  enabled?: boolean;
  onToggleRestTimerPause?: () => void;
  onIncreaseRestTime?: () => void;
  onDecreaseRestTime?: () => void;
  onSkipRestTimer?: () => void;
  onDuplicateSelectedSet?: () => void;
  onToggleShortcutsHelp?: () => void;
  onToggleGymFloorMode?: () => void;
  onEscape?: () => void;
}

const NON_TEXT_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'range',
  'color',
  'file',
]);

/**
 * Kiểm tra phần tử đang focus có phải ô nhập liệu văn bản/số hay không.
 */
export function isTextEditingElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  const tagName = target.tagName.toLowerCase();
  if (tagName === 'textarea' || tagName === 'select') {
    return true;
  }
  if (tagName === 'input') {
    const inputType = (target as HTMLInputElement).type?.toLowerCase() || 'text';
    return !NON_TEXT_INPUT_TYPES.has(inputType);
  }
  return false;
}

/**
 * Kiểm tra phần tử đang focus có phải nút bấm tương tác để tránh xung đột phím Space.
 */
function isInteractiveButtonElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return Boolean(target.closest('button, a, [role="button"]'));
}

/**
 * Hook lắng nghe phím tắt toàn cục phục vụ thao tác nhanh trên sàn tập:
 * - Space: Tạm dừng / Tiếp tục đồng hồ nghỉ
 * - + / = và -: Tăng / Giảm 15 giây đồng hồ nghỉ
 * - S: Bỏ qua đồng hồ nghỉ
 * - F: Bật / Tắt Chế độ hiển thị phòng tập (Gym Floor Mode)
 * - Ctrl/Cmd + D: Nhân bản hiệp đang chọn (hoạt động cả khi đang focus ô nhập liệu)
 * - ?: Mở / Đóng bảng tra cứu phím tắt
 * - Esc: Đóng bảng tra cứu hoặc thoát Chế độ phòng tập
 */
export function useKeyboardShortcuts(options: UseKeyboardShortcutsOptions): void {
  const { enabled = true } = options;
  const handlersRef = useRef<UseKeyboardShortcutsOptions>(options);
  handlersRef.current = options;

  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return;

      const handlers = handlersRef.current;
      const key = event.key;
      const lowerKey = key.toLowerCase();
      const hasModifier = event.ctrlKey || event.metaKey;

      // 1. Ctrl/Cmd + D: Nhân bản hiệp đang chọn (ưu tiên hoạt động cả trong ô nhập liệu)
      if (hasModifier && !event.altKey && lowerKey === 'd') {
        if (handlers.onDuplicateSelectedSet) {
          event.preventDefault();
          handlers.onDuplicateSelectedSet();
        }
        return;
      }

      // 2. Esc: Luôn hoạt động để đóng popover/bảng phím tắt
      if (key === 'Escape') {
        handlers.onEscape?.();
        return;
      }

      // 3. Bỏ qua các phím tắt đơn nếu người dùng đang gõ trong ô input/textarea/select
      if (hasModifier || event.altKey || isTextEditingElement(event.target)) {
        return;
      }

      // 4. Space: Tạm dừng / Tiếp tục đồng hồ nghỉ (tránh nuốt phím khi đang focus nút bấm)
      if (key === ' ' || event.code === 'Space') {
        if (isInteractiveButtonElement(event.target)) {
          return;
        }
        if (handlers.onToggleRestTimerPause) {
          event.preventDefault();
          handlers.onToggleRestTimerPause();
        }
        return;
      }

      // 5. + hoặc = : Cộng 15s đồng hồ nghỉ
      if (key === '+' || key === '=') {
        if (handlers.onIncreaseRestTime) {
          event.preventDefault();
          handlers.onIncreaseRestTime();
        }
        return;
      }

      // 6. - : Trừ 15s đồng hồ nghỉ
      if (key === '-' || key === '_') {
        if (handlers.onDecreaseRestTime) {
          event.preventDefault();
          handlers.onDecreaseRestTime();
        }
        return;
      }

      // 7. S : Bỏ qua đồng hồ nghỉ
      if (lowerKey === 's') {
        if (handlers.onSkipRestTimer) {
          event.preventDefault();
          handlers.onSkipRestTimer();
        }
        return;
      }

      // 8. F : Bật / Tắt Chế độ hiển thị phòng tập (Gym Floor Mode)
      if (lowerKey === 'f') {
        if (handlers.onToggleGymFloorMode) {
          event.preventDefault();
          handlers.onToggleGymFloorMode();
        }
        return;
      }

      // 9. ? : Mở / Đóng bảng tra cứu phím tắt
      if (key === '?') {
        if (handlers.onToggleShortcutsHelp) {
          event.preventDefault();
          handlers.onToggleShortcutsHelp();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [enabled]);
}
