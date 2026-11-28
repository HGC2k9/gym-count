# GYM Count

Ứng dụng đếm reps & thời gian giữ tĩnh cho tập thể hình (iOS Capacitor + TypeScript, **100% Offline-first**), tích hợp AI Camera **RTMPose-Tiny ONNX** chạy cục bộ trên thiết bị, Kho Ảnh riêng tư dạng Card Stack và hệ thống tự động cập nhật OTA qua GitHub Pages.

## Kiến trúc chính

- **RTMPose-Tiny ONNX 100% Offline (`src/client/pose-counter.ts`, `public/models/rtmpose/`):** Nhận diện 17 điểm khớp COCO qua `onnxruntime-web` (WASM SIMD, giải phóng tensor mỗi frame, throttle ~20fps, canvas overlay 60fps), hỗ trợ đổi cam trước/sau, độ nhạy `Strict / Easy`, chọn hướng khớp ưu tiên và hiển thị HUD `FPS • Confidence %`.
- **Thư viện 17 bài tập chuẩn quốc tế & Bài tập tùy chỉnh (`src/client/exercises.ts`):** Đầy đủ 6 nhóm cơ, hỗ trợ tạo/sửa/xóa bài tập tùy chỉnh với 15 preset AI, tách riêng thống kê `reps` và `seconds` (`Plank`, `Dead Hang`), lịch nhiệt tháng căn chuẩn thứ `T2–CN`.
- **Native iOS (`ios/App/App/`):**
  - `UIApplication.shared.isIdleTimerDisabled = true` + `GlobalWakeLock` giữ màn hình luôn sáng.
  - `AVAudioSession` `.ambient` + `.mixWithOthers` phát `pop_ding.wav` không ngắt nhạc nền Spotify/Apple Music.
  - `PrivacyInfo.xcprivacy` khai báo `CA92.1` (`UserDefaults`) và `C617.1` (`FileTimestamp`).
  - `@capacitor/local-notifications` thông báo hết giờ nghỉ nền (kèm lưu `restEndsAtMs` qua `@capacitor/preferences`).
- **Kho Ảnh Riêng Tư (`src/client/photo-vault.ts`):** Chụp trực tiếp trong app và lưu nén hoàn toàn trong `Directory.Data/progress-vault/` (không chạm Photos Album iPhone, không lưu `inlineDataUrl` nặng vào `UserDefaults`), hiển thị Stacked Photo Deck vuốt chuyển 1 tay, sửa ghi chú và Lightbox zoom.
- **PWA Web Offline (`public/sw.js`):** Cache toàn bộ asset tĩnh cho trình duyệt Safari khi ngoại tuyến.

## Phát triển & Kiểm thử

```bash
npm install
npm run typecheck   # tsc --noEmit
npm run lint        # eslint
npm test            # vitest run
npm run build       # vite build + tạo dist/version.json
npm run test:e2e    # Playwright headless mobile audit (375x812 & 430x932)
```

## Cập nhật OTA qua GitHub Pages

1. Bật **Settings -> Pages -> Source: GitHub Actions** trên repository GitHub.
2. Mỗi lần push lên `main`, workflow `.github/workflows/deploy-ota.yml` chạy `typecheck`, `lint`, `test`, `npm run build` và deploy `dist/` kèm `version.json` lên `https://<user>.github.io/<repo>/`.
3. App iOS mở lên ngay từ local (0ms), kiểm tra nhẹ `version.json` và tự động rollback sau 3 giây nếu bundle OTA lỗi. Các file `.wasm` / `.onnx` trùng SHA-256 sẽ được tái sử dụng từ bản local mà không cần tải lại từ mạng.

## Đóng gói & Cài đặt file `.ipa`

1. Workflow `.github/workflows/build-ipa.yml` tự động đồng bộ `npx cap sync ios`, archive Xcode unsigned Release trên `macos-15` và xuất artifact **`GYM-Count.ipa`**.
2. Tải artifact `GYM-Count-ios-unsigned` về máy và cài trực tiếp lên iPhone qua **AltStore**, **SideStore**, hoặc ký bằng tài khoản Apple Developer trong **Xcode** (`ios/App/App.xcodeproj`).
