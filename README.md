# GYM Count

Ứng dụng đếm reps, quản lý lịch tập tại nhà theo thứ và hướng dẫn động tác bằng mô hình **3D Khối Cơ Bắp Three.js** dành cho iOS (**Capacitor iOS + TypeScript, 100% Offline-first**).

## Kiến trúc chính

- **Mô hình 3D Khối Cơ Bắp (`src/client/exercise-demo-3d.ts`):** Dựng hình thể 3D giải phẫu có khối (Three.js core, ánh sáng studio 3 điểm, phát sáng nhóm cơ chính + đạo cụ xà đơn, xà kép, ghế tập, tạ đơn) chạy 60fps 100% offline cho toàn bộ **17 bài tập built-in**; hỗ trợ xoay 360°, chuyển góc `3/4 / Ngang / Chính diện`, tốc độ `0.5x / 1x` và tạm dừng.
- **Lịch tập theo Thứ & Bảo vệ Streak (`src/client/storage.ts`, `src/client/app.ts`):**
  - Cài đặt **Lịch tuần (`T2` → `CN`)** với danh sách bài tập từng ngày hoặc chế độ **Ngày nghỉ phục hồi (Rest Day)**.
  - Thẻ **Lịch hôm nay** ở đầu tab Tập luyện giúp chuyển bài 1 chạm kèm dấu check hoàn thành; **getWorkoutStreak()** tự động giữ nguyên chuỗi qua cả Rest Day theo lịch lẫn Rest Day đánh dấu tay.
  - Hiển thị **Buổi trước (Progressive Overload)** ngay trên khu vực đếm chính và **Chi tiết ngày** khi chạm vào bất kỳ ô nào trên Lịch nhiệt.
- **Kho Ảnh Riêng Tư tối giản (`src/client/photo-vault.ts`):** Lưu nội bộ trong `Directory.Data/progress-vault/` (không lưu Photos Album iPhone), giao diện Card Stack vuốt chuyển 1 tay, so sánh Trước – Sau và phóng to toàn màn hình.
- **Native iOS & Âm thanh đa tầng (`ios/App/App/`, `src/client/feedback.ts`):**
  - `UIApplication.shared.isIdleTimerDisabled = true` + `AVAudioSession` `.ambient` (`.mixWithOthers`).
  - Âm thanh tách bạch: tick nhẹ khi bấm `+1/+5/+10`, `pop_ding.wav` khi lưu hiệp/hết giờ nghỉ và hợp âm chime khi phá PR.
  - `PrivacyInfo.xcprivacy` (`CA92.1`, `C617.1`), PWA `public/sw.js` & OTA siêu gọn qua GitHub Pages.

## Phát triển & Kiểm thử

```bash
npm install
npm run typecheck   # tsc --noEmit
npm run lint        # eslint
npm test            # vitest run
npm run build       # vite build + tạo dist/version.json
npm run test:e2e    # Playwright headless mobile audit (375x812 & 430x932)
```
