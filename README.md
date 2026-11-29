# Media Downloader (`v0.0.1-beta`)

Ứng dụng desktop đa nền tảng (**macOS & Windows**) xây dựng bằng **Electron + React + TypeScript**, tích hợp sẵn `yt-dlp` và `FFmpeg`:

- **Tải Video & Audio** từ **YouTube** (kèm Chapters, Metadata, Artwork) và **TikTok** (không watermark).
- **Hàng đợi thông minh**: Checkbox chọn mục cần tải, ước lượng dung lượng trước khi tải, tuỳ chỉnh số luồng tải song song, hỗ trợ Proxy.
- **Cắt MP3 (Split)**: Thanh Histogram toàn bài, kéo chọn trực tiếp bằng chuột, gợi ý tách bài tự động 3 tầng (*Chapters → Khoảng lặng → Ngưỡng min histogram*), hiệu ứng âm thanh (EQ, Fade In/Out, Tốc độ, Âm lượng/Chuẩn hoá, Lọc âm/Giọng nói) áp dụng cho cả nghe thử lẫn xuất file.
- **Ghép MP3 (Join)**: Sắp xếp thứ tự, ghép nhanh không giảm chất lượng hoặc chuẩn hoá + chèn khoảng lặng.

---

## Cài đặt & chạy từ mã nguồn

```bash
npm install
npm run prepare:bins
npm start
```

## Đóng gói theo hệ điều hành

### macOS (`.dmg` / `.zip` — Apple Silicon & Intel)
```bash
npm run prepare:bins
npm run build:mac
```

### Windows (`.exe` NSIS installer & Portable)
```bash
npm run prepare:bins
npm run build:win
```

## Tự động build & phát hành phiên bản mới (GitHub Actions)
Khi gắn tag phiên bản (ví dụ `v0.0.1-beta`, `v0.1.0`, `v1.0.0`) và push lên GitHub, workflow `.github/workflows/release.yml` sẽ tự động build song song cả **macOS** và **Windows** rồi đính kèm toàn bộ file cài đặt vào **GitHub Releases**.

---

## Giấy phép & Lưu ý
- Phát hành theo giấy phép **GPL-3.0** (xem tệp `LICENSE`), sử dụng `yt-dlp` (The Unlicense) và `FFmpeg` (GPL-3.0).
- **Miễn trừ trách nhiệm**: Ứng dụng chỉ phục vụ mục đích học tập và sử dụng cá nhân. Người dùng tự chịu trách nhiệm tuân thủ điều khoản sử dụng và bản quyền nội dung của các nền tảng nguồn.
