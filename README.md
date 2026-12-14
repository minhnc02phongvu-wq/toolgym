# Tool Gym — Ứng dụng Trợ lý Tập Gym Cá Nhân Hóa Trên Máy Tính

Ứng dụng web/desktop **100% tiếng Việt**, hoạt động **Offline-First** (lưu trữ bền vững trên trình duyệt qua IndexedDB + localStorage, hỗ trợ sao lưu/khôi phục JSON) và tối ưu triển khai miễn phí trên **Cloudflare Pages**.

## 1. Tính năng nổi bật (18/18 tính năng hoàn chỉnh)

1. **Nhóm Lõi:** Bộ sinh giáo án tự động (`Smart Workout Generator`), Tính toán Set/Rep/Mức tạ thông minh (`Dynamic Volume & Load`), Thuật toán lũy tiến quá tải (`Progressive Overload`), Điều chỉnh theo mức độ sẵn sàng (`Readiness & Fatigue Adjuster`).
2. **Nhóm Cá nhân hóa:** Bộ lọc dụng cụ tập luyện (`Equipment Profile`), Tùy chỉnh lịch chia nhóm cơ (`Workout Split` + xử lý bỏ lỡ buổi tập), Quản lý chấn thương & vùng hạn chế (`Injury Filter`), Nút đổi bài tập tương đương (`Instant Exercise Swapper`).
3. **Nhóm Trực quan:** Thư viện hướng dẫn kỹ thuật trực quan (SVG giải phẫu 14 nhóm cơ 2 mặt + hoạt ảnh chuyển động), Chế độ hiển thị phòng tập cỡ đại (`Gym Floor Mode` — phím `F`), Danh sách 3 mẹo kỹ thuật nhanh (`Quick Form Cues`).
4. **Nhóm Theo dõi & Phân tích:** Nhật ký tập luyện nhanh (`Quick Workout Logger` + phím tắt bàn phím), Bản đồ nhiệt phục hồi cơ bắp Đỏ/Vàng/Xanh (`Muscle Recovery Heatmap`), Biểu đồ tiến độ 1RM & Volume + Bảng Kỷ lục cá nhân (PR), Xuất/In giáo án nhanh (PDF/In ấn, Markdown `.md`, CSV `.csv`).
5. **Nhóm Phụ trợ:** Bộ đếm thời gian nghỉ thông minh (`Smart Rest Timer` dùng Web Audio API), Tính toán khởi động tự động (`Auto Warm-up`), Tính toán lắp bánh tạ trực quan (`Plate Math`).

## 2. Khởi chạy trên máy tính (Local)

```powershell
npm install
npm run dev
```
Mở trình duyệt tại `http://localhost:5173`.

## 3. Kiểm thử & Build sản xuất

```powershell
npm run typecheck   # Kiểm tra kiểu TypeScript
npm test            # Chạy toàn bộ 31 file test (146 test cases)
npm run build       # Build bản tối ưu vào thư mục dist/
```

## 4. Triển khai Website miễn phí lên Cloudflare Pages

Dự án đã cấu hình sẵn `public/_redirects` (SPA routing) và `wrangler.toml`.

### Cách 1: Kết nối Git (Khuyến nghị — Tự động deploy)
1. Đẩy mã nguồn lên GitHub / GitLab.
2. Đăng nhập **Cloudflare Dashboard** → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Chọn repository và điền cấu hình build:
   - **Framework preset:** `Vite`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Bấm **Save and Deploy** — nhận ngay tên miền `https://tool-gym.pages.dev` miễn phí, băng thông không giới hạn.

### Cách 2: Deploy trực tiếp từ máy bằng Wrangler CLI
```powershell
npm run build
npx wrangler pages deploy dist --project-name=tool-gym
```
