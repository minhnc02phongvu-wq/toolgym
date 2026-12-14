import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  CalendarDays,
  Database,
  Dumbbell,
  Menu,
  Moon,
  Settings,
  Sliders,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import type { NavTabId, ThemeMode, UserProfile } from '@/domain/schemas';

export interface NavItemConfig {
  id: NavTabId;
  labelVi: string;
  shortLabelVi: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const APP_NAV_ITEMS: readonly NavItemConfig[] = [
  {
    id: 'overview',
    labelVi: 'Tổng quan & Phục hồi',
    shortLabelVi: 'Tổng quan',
    icon: Activity,
  },
  {
    id: 'workout-log',
    labelVi: 'Ghi nhật ký buổi tập',
    shortLabelVi: 'Nhật ký',
    icon: Dumbbell,
  },
  {
    id: 'workout-plan',
    labelVi: 'Lịch tập & Giáo án',
    shortLabelVi: 'Giáo án',
    icon: CalendarDays,
  },
  {
    id: 'exercise-library',
    labelVi: 'Thư viện bài tập',
    shortLabelVi: 'Bài tập',
    icon: BookOpen,
  },
  {
    id: 'analytics',
    labelVi: 'Thống kê 1RM & Volume',
    shortLabelVi: 'Thống kê',
    icon: BarChart3,
  },
  {
    id: 'settings',
    labelVi: 'Cài đặt & Dữ liệu',
    shortLabelVi: 'Cài đặt',
    icon: Settings,
  },
];

interface AppShellProps {
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  gymFloorMode: boolean;
  onToggleGymFloorMode: () => void;
  userProfile: UserProfile;
  isUsingFallbackStorage: boolean;
  onOpenSettingsModal: () => void;
  restTimerSlot?: React.ReactNode;
  children: React.ReactNode;
}

const GOAL_LABEL_VI: Record<UserProfile['goal'], string> = {
  hypertrophy: 'Tăng cơ (Hypertrophy)',
  strength: 'Tăng sức mạnh (Strength)',
  fat_loss: 'Giảm mỡ & Giữ cơ',
  general_fitness: 'Thể lực tổng quát',
};

/**
 * Khung giao diện chính gồm Sidebar 6 mục tiếng Việt, Top Status Bar và khu vực nội dung.
 */
export const AppShell: React.FC<AppShellProps> = ({
  activeTab,
  onSelectTab,
  theme,
  onToggleTheme,
  gymFloorMode,
  onToggleGymFloorMode,
  userProfile,
  isUsingFallbackStorage,
  onOpenSettingsModal,
  restTimerSlot,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeNav = APP_NAV_ITEMS.find((item) => item.id === activeTab) ?? APP_NAV_ITEMS[0]!;

  const handleNavClick = (tab: NavTabId) => {
    onSelectTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-bg-primary text-text-primary">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:w-72 lg:flex-col border-r border-border-subtle bg-bg-surface shrink-0 no-print">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-border-subtle">
          <div className="w-9 h-9 rounded-control bg-accent-primary text-white flex items-center justify-center shadow-md">
            <Dumbbell className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-base tracking-tight leading-tight">Tool Gym</div>
            <div className="text-[11px] text-text-muted">Trợ lý Tập luyện Cá nhân</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1.5" aria-label="Điều hướng chính">
          {APP_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-control text-sm font-medium transition-colors text-left tap-target ${
                  isActive
                    ? 'bg-accent-soft text-accent-primary border border-accent-primary/30'
                    : 'text-text-secondary hover:bg-bg-elevated hover:text-text-primary border border-transparent'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="truncate">{item.labelVi}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-border-subtle space-y-2.5 bg-bg-elevated/40">
          <div className="flex items-center justify-between text-xs">
            <span className="text-text-muted">Lưu trữ cục bộ</span>
            <span
              className={`inline-flex items-center gap-1.5 font-medium ${
                isUsingFallbackStorage ? 'text-status-warning' : 'text-status-success'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              {isUsingFallbackStorage ? 'Bộ nhớ tạm (RAM)' : 'IndexedDB Sẵn sàng'}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSettingsModal}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-control bg-bg-elevated hover:bg-bg-muted border border-border-subtle text-xs font-medium text-text-primary transition-colors tap-target"
          >
            <Sliders className="w-4 h-4" />
            Hồ sơ & Sao lưu nhanh
          </button>
        </div>
      </aside>

      {/* Drawer điều hướng trên Mobile/Tablet */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden bg-black/60 backdrop-blur-sm"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-72 h-full bg-bg-surface border-r border-border-strong flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-16 px-4 flex items-center justify-between border-b border-border-subtle">
              <span className="font-bold text-base">Tool Gym</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Đóng menu điều hướng"
                className="p-2 rounded-control hover:bg-bg-elevated tap-target"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1.5">
              {APP_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = item.id === activeTab;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-control text-sm font-medium transition-colors text-left tap-target ${
                      isActive
                        ? 'bg-accent-soft text-accent-primary border border-accent-primary/30'
                        : 'text-text-secondary hover:bg-bg-elevated hover:text-text-primary'
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <span>{item.labelVi}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Cột chính: Top Status Bar + Nội dung */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="min-h-16 px-4 lg:px-6 py-2 border-b border-border-subtle bg-bg-surface/90 backdrop-blur flex flex-wrap items-center justify-between gap-2.5 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu điều hướng"
              className="lg:hidden p-2 rounded-control bg-bg-elevated border border-border-subtle text-text-primary tap-target"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold truncate">{activeNav.labelVi}</h1>
              <p className="text-xs text-text-secondary truncate hidden sm:block">
                {userProfile.displayName} • {GOAL_LABEL_VI[userProfile.goal]} • Đơn vị:{' '}
                <span className="font-mono uppercase">{userProfile.preferredUnit}</span>
              </p>
            </div>
          </div>

          {restTimerSlot && (
            <div className="order-3 w-full xl:order-2 xl:w-auto xl:flex-1 xl:flex xl:justify-center">
              {restTimerSlot}
            </div>
          )}

          <div className="order-2 xl:order-3 flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleGymFloorMode}
              aria-pressed={gymFloorMode}
              aria-label="Bật hoặc tắt Chế độ Sàn tập (phím F)"
              title="Bật/tắt Chế độ Sàn tập (phím F) với chữ cỡ đại và độ tương phản cao"
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs font-medium border transition-colors tap-target focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary ${
                gymFloorMode
                  ? 'bg-status-warning/20 border-status-warning text-status-warning'
                  : 'bg-bg-elevated border-border-subtle text-text-secondary hover:text-text-primary'
              }`}
            >
              <Zap className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden md:inline">Chế độ Sàn tập</span>
              <kbd className="hidden md:inline-block px-1.5 py-0.5 text-[10px] font-mono rounded bg-bg-primary/70 border border-border-subtle text-text-muted">
                F
              </kbd>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                theme === 'dark' ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'
              }
              title={theme === 'dark' ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-control bg-bg-elevated hover:bg-bg-muted border border-border-subtle text-xs font-medium text-text-primary transition-colors tap-target"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span className="hidden sm:inline">{theme === 'dark' ? 'Sáng' : 'Tối'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenSettingsModal}
              aria-label="Mở cài đặt hồ sơ và sao lưu JSON"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-control bg-accent-primary hover:bg-accent-hover text-white text-xs font-medium transition-colors tap-target"
            >
              <Sliders className="w-4 h-4" />
              <span className="hidden sm:inline">Hồ sơ & Sao lưu</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
