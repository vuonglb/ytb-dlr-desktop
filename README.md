# Media Downloader (`v0.0.2-beta`)

Ứng dụng desktop đa nền tảng (**macOS & Windows**) xây dựng bằng **Electron + React + TypeScript**, tích hợp sẵn `yt-dlp` và `FFmpeg`:

- **Tải Video & Audio** từ **YouTube** (kèm Chapters, Metadata, Artwork) và **TikTok** (không watermark).
- **Hàng đợi thông minh**: Checkbox chọn mục cần tải, ước lượng dung lượng trước khi tải, tuỳ chỉnh số luồng tải song song, hỗ trợ Proxy.
- **Cắt MP3 (Split)**: Thanh Histogram toàn bài, kéo chọn trực tiếp bằng chuột, gợi ý tách bài tự động 3 tầng (*Chapters → Khoảng lặng → Ngưỡng min histogram*), hiệu ứng âm thanh (EQ, Fade In/Out, Tốc độ, Âm lượng/Chuẩn hoá, Lọc âm/Giọng nói) áp dụng cho cả nghe thử lẫn xuất file.
- **Ghép MP3 (Join)**: Sắp xếp thứ tự, ghép nhanh không giảm chất lượng hoặc chuẩn hoá + chèn khoảng lặng.

---

## Giao diện ứng dụng

### Tải Video & Audio (YouTube / TikTok)
![Giao diện tải xuống](images/download.png)

### Cắt MP3 với Histogram & Hiệu ứng âm thanh
![Giao diện cắt MP3](images/split-mp3.png)

---

## Cài đặt & chạy từ mã nguồn

```bash
# Nếu dùng local @vuonglb/audio-core, build core trước khi chạy desktop:
npm --prefix ../ytb-dlr-core run build

npm install
npm run prepare:bins

# Chạy chế độ dev (Vite HMR + Electron):
npm run dev:desktop

# Hoặc build bản production và chạy thử:
npm start
```

## Đóng gói theo hệ điều hành

### macOS (`.dmg` / `.zip` — Apple Silicon & Intel)
```bash
npm run prepare:bins
npm run build:mac
```

### Windows (`.exe` NSIS installer & `.zip`)
```bash
npm run prepare:bins
npm run build:win
```

---

## Lưu ý khi mở lần đầu trên macOS
Ứng dụng chưa được ký bằng tài khoản Apple Developer trả phí (Notarization), nên khi tải file `.dmg` từ GitHub Releases và kéo vào `/Applications`, macOS có thể hiển thị cảnh báo bảo mật ở lần mở đầu tiên:
- **Cách 1**: Mở **System Settings → Privacy & Security** → kéo xuống bấm **Open Anyway**.
- **Cách 2**: Chạy 1 lệnh trong Terminal:
  ```bash
  xattr -cr "/Applications/YouTube Downloader.app"
  ```

---

## Giấy phép & Lưu ý
- Phát hành theo giấy phép **GPL-3.0** (xem tệp `LICENSE`), sử dụng `yt-dlp` (The Unlicense) và `FFmpeg` (GPL-3.0).
- **Miễn trừ trách nhiệm**: Ứng dụng chỉ phục vụ mục đích học tập và sử dụng cá nhân. Người dùng tự chịu trách nhiệm tuân thủ điều khoản sử dụng và bản quyền nội dung của các nền tảng nguồn.
