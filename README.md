# GYM Count

Ứng dụng đếm reps, theo dõi hiệp tập tại nhà và mô phỏng kỹ thuật 3D cho iOS (**Capacitor iOS + TypeScript, 100% Offline-first**), tích hợp Kho Ảnh riêng tư dạng Card Stack, bảo vệ Streak ngày nghỉ phục hồi và tự động cập nhật OTA siêu gọn nhẹ qua GitHub Pages.

## Kiến trúc chính

- **Mô phỏng Kỹ thuật 3D Vector (`src/client/exercise-demo.ts`):** Hình thể khung xương 3D chiếu phối cảnh 60fps trên `<canvas>` (< 30 KB, 100% offline), hỗ trợ kéo xoay 360°, 3 góc nhìn (`3/4`, `Ngang`, `Chính diện`), tốc độ `0.5x / 1x`, đạo cụ (xà đơn, xà kép, ghế tập, tạ đơn) và hướng dẫn nhịp độ + lỗi cần tránh cho toàn bộ 17 bài tập.
- **Trải nghiệm Tập tại nhà Thực chiến (`src/client/storage.ts`, `src/client/app.ts`):**
  - **Thư viện 17 bài tập 6 nhóm cơ** & Bài tập tùy chỉnh (tạo/sửa/xóa, tách riêng `reps` và `seconds`).
  - **Buổi tập mẫu (Workout Templates):** Preset sẵn `Push`, `Pull`, `Chân & Bụng`, `Toàn thân` + tạo routine cá nhân, đánh dấu hoàn thành & chuyển bài 1 chạm.
  - **Progressive Overload:** Hiển thị kết quả **Buổi trước** ngay dưới PR để vượt ngưỡng.
  - **Lịch nhiệt tương tác & Rest Day:** Chạm ô ngày xem chi tiết buổi tập và bật/tắt **Ngày nghỉ phục hồi** giúp giữ nguyên Streak không bị reset.
- **Native iOS (`ios/App/App/`):**
  - `UIApplication.shared.isIdleTimerDisabled = true` + `GlobalWakeLock` giữ màn hình luôn sáng.
  - `AVAudioSession` `.ambient` + `.mixWithOthers` phát `pop_ding.wav` không ngắt nhạc nền Spotify/Apple Music.
  - `PrivacyInfo.xcprivacy` khai báo `CA92.1` (`UserDefaults`) và `C617.1` (`FileTimestamp`).
  - `@capacitor/local-notifications` thông báo hết giờ nghỉ nền (kèm lưu `restEndsAtMs`).
- **Kho Ảnh Riêng Tư (`src/client/photo-vault.ts`):** Chụp trực tiếp trong app và lưu nén hoàn toàn trong `Directory.Data/progress-vault/` (không lưu vào Photos Album iPhone), Card Stack vuốt chuyển 1 tay, sửa ghi chú và Lightbox zoom.
- **PWA Web Offline (`public/sw.js`) & OTA siêu nhẹ (`src/client/ota-updater.ts`):** Bundle `dist/` gọn nhẹ dưới 500 KB (không còn ONNX/WASM), cập nhật OTA tức thì kèm tự động rollback sau 3 giây nếu lỗi.

## Phát triển & Kiểm thử

```bash
npm install
npm run typecheck   # tsc --noEmit
npm run lint        # eslint
npm test            # vitest run
npm run build       # vite build + tạo dist/version.json
npm run test:e2e    # Playwright headless mobile audit (375x812 & 430x932)
```
