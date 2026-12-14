import { execFile, execFileSync, spawn, ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type Platform = 'youtube' | 'tiktok' | 'facebook' | 'other';
export type DownloadMode = 'video' | 'audio';
export type VideoFormat = 'mp4' | 'mkv';
export type AudioFormat = 'mp3' | 'm4a';
export type TaskStatus =
  | 'pending'
  | 'queued'
  | 'downloading'
  | 'merging'
  | 'completed'
  | 'error'
  | 'cancelled';

export interface VideoInfo {
  id: string;
  platform: Platform;
  isVertical: boolean;
  title: string;
  uploader: string;
  duration: number;
  durationString: string;
  thumbnail: string;
  url: string;
  availableHeights: number[];
  estimatedSizes: Record<string, number>;
}

export interface DownloadRequest {
  url: string;
  platform: Platform;
  isVertical?: boolean;
  title: string;
  customFileName?: string;
  thumbnail: string;
  uploader: string;
  durationString: string;
  mode: DownloadMode;
  quality: string; // e.g. 'best', '2160', '1440', '1080', '720', '576', '480' or '320', '192', '128'
  format: VideoFormat | AudioFormat;
  outputDir: string;
  embedMetadata?: boolean;
  embedArtwork?: boolean;
}

export interface DownloadTask {
  id: string;
  url: string;
  platform: Platform;
  isVertical: boolean;
  title: string;
  customFileName: string;
  thumbnail: string;
  uploader: string;
  durationString: string;
  mode: DownloadMode;
  quality: string;
  format: VideoFormat | AudioFormat;
  outputDir: string;
  embedMetadata: boolean;
  embedArtwork: boolean;
  status: TaskStatus;
  stageText: string;
  progress: number;
  speed: string;
  eta: string;
  fileSize: string;
  filePath: string | null;
  error: string | null;
  createdAt: number;
}

export type BinarySource = 'updated' | 'bundled' | 'system';

export interface DependencyStatus {
  ytDlpPath: string | null;
  ytDlpSource: BinarySource | null;
  ytDlpVersion: string | null;
  ffmpegPath: string | null;
  ffmpegSource: BinarySource | null;
}

export interface YtDlpUpdateResult {
  previousVersion: string | null;
  currentVersion: string;
  updated: boolean;
  path: string;
}

const IS_WIN = process.platform === 'win32';
const YT_DLP_MACOS_ZIP_URL =
  'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos.zip';
const YT_DLP_WIN_ZIP_URL =
  'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_win.zip';
const VIDEO_INFO_CACHE_TTL_MS = 5 * 60 * 1000;
const videoInfoCache = new Map<string, { info: VideoInfo; expiresAt: number }>();
const versionCache = new Map<string, string>();

let configuredUserDataDir: string | null = null;
let configuredBundledBinDir: string | null = null;
let configuredProxy = '';

function getSettingsPath(): string {
  const base =
    configuredUserDataDir ||
    path.join(os.homedir(), 'Library', 'Application Support', 'youtube-downloader');
  return path.join(base, 'settings.json');
}

function loadSettings(): void {
  try {
    const settingsPath = getSettingsPath();
    if (!fs.existsSync(settingsPath)) return;
    const raw = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    if (typeof raw?.proxy === 'string') {
      configuredProxy = raw.proxy.trim();
    }
  } catch {
    // ignore malformed settings
  }
}

function saveSettings(): void {
  try {
    const settingsPath = getSettingsPath();
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
    fs.writeFileSync(
      settingsPath,
      JSON.stringify({ proxy: configuredProxy }, null, 2),
      'utf8'
    );
  } catch {
    // ignore write failure
  }
}

export function configureBinaryPaths(userDataDir: string, bundledBinDir: string): void {
  configuredUserDataDir = userDataDir;
  configuredBundledBinDir = bundledBinDir;
  loadSettings();
}

export function getProxy(): string {
  return configuredProxy;
}

export function setProxy(proxyUrl: string): string {
  configuredProxy = proxyUrl.trim();
  videoInfoCache.clear();
  saveSettings();
  return configuredProxy;
}

function formatYtDlpError(rawErr: string, url: string): string {
  if (/Resolving timed out|Could not resolve host|curl: \((6|28)\)/i.test(rawErr)) {
    return 'Không thể phân giải DNS khi kết nối (lỗi UDP 53 của curl_cffi). Hãy kiểm tra DNS macOS (dùng DNS mặc định từ router) hoặc bật Proxy ở thanh dưới cùng.';
  }
  if (/photo|slideshow|image/i.test(rawErr) && /tiktok/i.test(url)) {
    return 'Link TikTok này là bài đăng dạng ảnh (Photo Slideshow), hiện không hỗ trợ tải như video.';
  }
  if (
    /login|cookies|authentication|private|sign in|session/i.test(rawErr) &&
    /facebook|fb\.watch|fb\.com/i.test(url)
  ) {
    return 'Facebook yêu cầu đăng nhập hoặc video ở chế độ riêng tư. Hãy mở link trong trình duyệt đã đăng nhập, hoặc dùng link công khai / Reel công khai.';
  }
  const lastLine = rawErr
    .trim()
    .split('\n')
    .filter((l) => l.trim())
    .pop();
  return lastLine || 'Không thể xử lý đường dẫn YouTube, TikTok hoặc Facebook này.';
}

function isFacebookHost(host: string): boolean {
  const h = host.toLowerCase();
  if (h === 'fb.watch' || h.endsWith('.fb.watch')) return true;
  if (h === 'fb.com' || h.endsWith('.fb.com')) return true;
  return h.includes('facebook.com');
}

function getUserBinDir(): string {
  const base =
    configuredUserDataDir ||
    path.join(os.homedir(), 'Library', 'Application Support', 'youtube-downloader');
  return path.join(base, 'bin');
}

function getBundledBinDir(): string {
  return configuredBundledBinDir || path.join(__dirname, '..', 'resources', 'bin');
}

const SEARCH_DIRS = [
  '/opt/homebrew/bin',
  '/usr/local/bin',
  '/usr/bin',
  '/bin',
  path.join(os.homedir(), '.local/bin'),
  path.join(os.homedir(), 'bin'),
];

function isExecutable(filePath: string): boolean {
  try {
    fs.accessSync(filePath, IS_WIN ? fs.constants.F_OK : fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function resolveBinary(name: string): { path: string | null; source: BinarySource | null } {
  const binName = IS_WIN ? `${name}.exe` : name;

  const userCandidates =
    name === 'yt-dlp'
      ? IS_WIN
        ? [
            path.join(getUserBinDir(), 'yt-dlp-dir', 'yt-dlp.exe'),
            path.join(getUserBinDir(), 'yt-dlp.exe'),
          ]
        : [
            path.join(getUserBinDir(), 'yt-dlp-dir', 'yt-dlp_macos'),
            path.join(getUserBinDir(), 'yt-dlp'),
          ]
      : [path.join(getUserBinDir(), binName)];

  for (const candidate of userCandidates) {
    if (isExecutable(candidate)) {
      return { path: candidate, source: 'updated' };
    }
  }

  const bundledCandidates =
    name === 'yt-dlp'
      ? IS_WIN
        ? [
            path.join(getBundledBinDir(), 'yt-dlp-dir', 'yt-dlp.exe'),
            path.join(getBundledBinDir(), 'yt-dlp.exe'),
          ]
        : [
            path.join(getBundledBinDir(), 'yt-dlp-dir', 'yt-dlp_macos'),
            path.join(getBundledBinDir(), 'yt-dlp'),
          ]
      : [path.join(getBundledBinDir(), binName)];

  for (const candidate of bundledCandidates) {
    if (isExecutable(candidate)) {
      return { path: candidate, source: 'bundled' };
    }
  }

  if (!IS_WIN) {
    for (const dir of SEARCH_DIRS) {
      const fullPath = path.join(dir, binName);
      if (isExecutable(fullPath)) {
        return { path: fullPath, source: 'system' };
      }
    }
  }

  const envPath = process.env.PATH || '';
  for (const dir of envPath.split(path.delimiter)) {
    if (!dir) continue;
    const fullPath = path.join(dir, binName);
    if (isExecutable(fullPath)) {
      return { path: fullPath, source: 'system' };
    }
  }

  return { path: null, source: null };
}

function buildEnhancedEnv(): NodeJS.ProcessEnv {
  const existingPath = process.env.PATH || '';
  const merged = Array.from(
    new Set([
      getUserBinDir(),
      getBundledBinDir(),
      ...SEARCH_DIRS,
      ...existingPath.split(path.delimiter).filter(Boolean),
    ])
  );
  return {
    ...process.env,
    PATH: merged.join(path.delimiter),
  };
}

function getBinaryVersionCacheKey(binaryPath: string): string | null {
  try {
    const stat = fs.statSync(binaryPath);
    return `${binaryPath}|${stat.mtimeMs}|${stat.size}`;
  } catch {
    return null;
  }
}

function runVersionCommand(binaryPath: string, useCache = true): Promise<string | null> {
  const cacheKey = useCache ? getBinaryVersionCacheKey(binaryPath) : null;
  if (cacheKey) {
    const cached = versionCache.get(cacheKey);
    if (cached) {
      return Promise.resolve(cached);
    }
  }

  return new Promise((resolve) => {
    const proc = spawn(binaryPath, ['--version'], {
      env: buildEnhancedEnv(),
      windowsHide: true,
    });
    let stdout = '';
    proc.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    proc.on('error', () => resolve(null));
    proc.on('close', (code) => {
      if (code === 0) {
        const version = stdout.trim().split('\n')[0] || null;
        if (version && cacheKey) {
          versionCache.set(cacheKey, version);
        }
        resolve(version);
      } else {
        resolve(null);
      }
    });
  });
}

export function checkDependenciesSync(): {
  ytDlpPath: string | null;
  ytDlpSource: BinarySource | null;
  ffmpegPath: string | null;
  ffmpegSource: BinarySource | null;
} {
  const ytDlp = resolveBinary('yt-dlp');
  const ffmpeg = resolveBinary('ffmpeg');
  return {
    ytDlpPath: ytDlp.path,
    ytDlpSource: ytDlp.source,
    ffmpegPath: ffmpeg.path,
    ffmpegSource: ffmpeg.source,
  };
}

export async function checkDependencies(): Promise<DependencyStatus> {
  const base = checkDependenciesSync();
  const ytDlpVersion = base.ytDlpPath ? await runVersionCommand(base.ytDlpPath) : null;
  return {
    ...base,
    ytDlpVersion,
  };
}

async function extractZipWindows(zipPath: string, destDir: string): Promise<void> {
  try {
    await execFileAsync('tar.exe', ['-xf', zipPath, '-C', destDir], {
      windowsHide: true,
    });
  } catch {
    await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Expand-Archive -LiteralPath $env:YT_ZIP_SRC -DestinationPath $env:YT_ZIP_DST -Force',
      ],
      {
        windowsHide: true,
        env: { ...process.env, YT_ZIP_SRC: zipPath, YT_ZIP_DST: destDir },
      }
    );
  }
}

function killProcessTree(proc: ChildProcess, sync = false): void {
  if (IS_WIN && proc.pid) {
    if (sync) {
      try {
        execFileSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore',
        });
      } catch {
        // ignore if process already exited
      }
      return;
    }

    try {
      const killer = spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      });
      killer.on('error', () => {
        // ignore spawn failure
      });
    } catch {
      // ignore if process already exited
    }
    return;
  }

  try {
    proc.kill('SIGTERM');
  } catch {
    return;
  }

  if (!sync) {
    setTimeout(() => {
      if (!proc.killed) {
        try {
          proc.kill('SIGKILL');
        } catch {
          // ignore
        }
      }
    }, 2000);
  }
}

export async function updateYtDlp(): Promise<YtDlpUpdateResult> {
  const before = await checkDependencies();
  const userBinDir = getUserBinDir();
  fs.mkdirSync(userBinDir, { recursive: true });

  const stamp = Date.now();

  if (IS_WIN) {
    const tempZipPath = path.join(userBinDir, `yt-dlp-${stamp}.zip`);
    const tempDirPath = path.join(userBinDir, `yt-dlp-dir.tmp-${stamp}`);
    const targetDirPath = path.join(userBinDir, 'yt-dlp-dir');
    const legacySingleFilePath = path.join(userBinDir, 'yt-dlp.exe');

    try {
      const response = await fetch(YT_DLP_WIN_ZIP_URL, {
        redirect: 'follow',
        headers: { 'User-Agent': 'YouTube-Downloader-App' },
      });
      if (!response.ok) {
        throw new Error(`Không thể tải yt-dlp_win.zip từ GitHub (HTTP ${response.status}).`);
      }
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length < 1_000_000) {
        throw new Error('File yt-dlp_win.zip tải về không hợp lệ.');
      }

      fs.writeFileSync(tempZipPath, buffer);
      fs.mkdirSync(tempDirPath, { recursive: true });
      await extractZipWindows(tempZipPath, tempDirPath);

      const tempBinaryPath = path.join(tempDirPath, 'yt-dlp.exe');
      if (!fs.existsSync(tempBinaryPath)) {
        throw new Error('Không tìm thấy tệp thực thi yt-dlp.exe trong gói cập nhật.');
      }

      const verifiedVersion = await runVersionCommand(tempBinaryPath, false);
      if (!verifiedVersion) {
        throw new Error('Không thể xác minh bản yt-dlp.exe mới tải về.');
      }

      fs.rmSync(targetDirPath, { recursive: true, force: true });
      fs.renameSync(tempDirPath, targetDirPath);
      fs.rmSync(legacySingleFilePath, { force: true });
      versionCache.clear();

      return {
        previousVersion: before.ytDlpVersion,
        currentVersion: verifiedVersion,
        updated: before.ytDlpVersion !== verifiedVersion,
        path: path.join(targetDirPath, 'yt-dlp.exe'),
      };
    } finally {
      fs.rmSync(tempZipPath, { force: true });
      fs.rmSync(tempDirPath, { recursive: true, force: true });
    }
  }

  const tempZipPath = path.join(userBinDir, `yt-dlp-${stamp}.zip`);
  const tempDirPath = path.join(userBinDir, `yt-dlp-dir.tmp-${stamp}`);
  const targetDirPath = path.join(userBinDir, 'yt-dlp-dir');
  const legacySingleFilePath = path.join(userBinDir, 'yt-dlp');

  try {
    const response = await fetch(YT_DLP_MACOS_ZIP_URL, {
      redirect: 'follow',
      headers: {
        'User-Agent': 'YouTube-Downloader-App',
      },
    });

    if (!response.ok) {
      throw new Error(`Không thể tải yt-dlp từ GitHub (HTTP ${response.status}).`);
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (buffer.length < 1_000_000) {
      throw new Error('File yt-dlp tải về không hợp lệ (kích thước quá nhỏ).');
    }

    fs.writeFileSync(tempZipPath, buffer);
    fs.mkdirSync(tempDirPath, { recursive: true });
    await execFileAsync('/usr/bin/unzip', ['-q', '-o', tempZipPath, '-d', tempDirPath]);

    const tempBinaryPath = path.join(tempDirPath, 'yt-dlp_macos');
    if (!fs.existsSync(tempBinaryPath)) {
      throw new Error('Không tìm thấy tệp thực thi yt-dlp_macos trong gói cập nhật.');
    }
    fs.chmodSync(tempBinaryPath, 0o755);

    const verifiedVersion = await runVersionCommand(tempBinaryPath, false);
    if (!verifiedVersion) {
      throw new Error('Không thể xác minh bản yt-dlp mới tải về.');
    }

    fs.rmSync(targetDirPath, { recursive: true, force: true });
    fs.renameSync(tempDirPath, targetDirPath);
    fs.rmSync(legacySingleFilePath, { force: true });
    versionCache.clear();

    return {
      previousVersion: before.ytDlpVersion,
      currentVersion: verifiedVersion,
      updated: before.ytDlpVersion !== verifiedVersion,
      path: path.join(targetDirPath, 'yt-dlp_macos'),
    };
  } finally {
    fs.rmSync(tempZipPath, { force: true });
    fs.rmSync(tempDirPath, { recursive: true, force: true });
  }
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function detectPlatform(url: string, extractorKey?: string): Platform {
  const key = (extractorKey || '').toLowerCase();
  if (key.includes('tiktok')) return 'tiktok';
  if (key.includes('youtube')) return 'youtube';
  if (key.includes('facebook')) return 'facebook';

  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes('tiktok.com')) return 'tiktok';
    if (host.includes('youtube.com') || host.includes('youtu.be')) return 'youtube';
    if (isFacebookHost(host)) return 'facebook';
  } catch {
  }
  if (/facebook\.com|fb\.watch|fb\.com/i.test(url)) return 'facebook';
  return 'other';
}

export async function fetchVideoInfo(url: string): Promise<VideoInfo> {
  const trimmedUrl = url.trim();
  const cached = videoInfoCache.get(trimmedUrl);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.info, estimatedSizes: { ...cached.info.estimatedSizes } };
  }

  const { ytDlpPath } = checkDependenciesSync();
  if (!ytDlpPath) {
    throw new Error('Không tìm thấy yt-dlp trên máy. Hãy cài đặt bằng lệnh: brew install yt-dlp');
  }

  return new Promise((resolve, reject) => {
    const args = [
      '--dump-single-json',
      '--no-playlist',
      '--no-warnings',
      '--skip-download',
    ];
    if (configuredProxy) {
      args.push('--proxy', configuredProxy);
    }
    args.push(trimmedUrl);

    const proc = spawn(ytDlpPath, args, {
      env: buildEnhancedEnv(),
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });

    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    proc.on('error', (err) => {
      reject(new Error(`Không thể chạy yt-dlp: ${err.message}`));
    });

    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(formatYtDlpError(stderr, trimmedUrl)));
        return;
      }

      try {
        const data = JSON.parse(stdout);
        const platform = detectPlatform(data.webpage_url || url.trim(), data.extractor_key);
        const duration = typeof data.duration === 'number' ? data.duration : 0;
        const heightsSet = new Set<number>();
        const estimatedSizes: Record<string, number> = {};

        const getFormatBytes = (fmt: Record<string, unknown>): number => {
          if (typeof fmt.filesize === 'number' && fmt.filesize > 0) return fmt.filesize;
          if (typeof fmt.filesize_approx === 'number' && fmt.filesize_approx > 0) {
            return fmt.filesize_approx;
          }
          if (typeof fmt.tbr === 'number' && fmt.tbr > 0 && duration > 0) {
            return Math.round(((fmt.tbr * 1000) / 8) * duration);
          }
          return 0;
        };

        let bestAudioBytes = 0;
        if (Array.isArray(data.formats)) {
          for (const fmt of data.formats) {
            if (!fmt) continue;
            if (fmt.vcodec === 'none' && fmt.acodec && fmt.acodec !== 'none') {
              const bytes = getFormatBytes(fmt);
              if (bytes > bestAudioBytes) {
                bestAudioBytes = bytes;
              }
            }
          }

          const sizeByHeight = new Map<number, { bytes: number; isMp4: boolean }>();

          for (const fmt of data.formats) {
            if (!fmt || !fmt.vcodec || fmt.vcodec === 'none') continue;
            const w = typeof fmt.width === 'number' ? fmt.width : 0;
            const h = typeof fmt.height === 'number' ? fmt.height : 0;
            const shortEdge = w > 0 && h > 0 ? Math.min(w, h) : h;
            if (shortEdge < 144) continue;

            heightsSet.add(shortEdge);

            const fmtBytes = getFormatBytes(fmt);
            if (fmtBytes <= 0) continue;

            const hasAudio = Boolean(fmt.acodec && fmt.acodec !== 'none');
            const totalBytes = hasAudio ? fmtBytes : fmtBytes + bestAudioBytes;
            const isMp4 = fmt.ext === 'mp4';

            const existing = sizeByHeight.get(shortEdge);
            if (
              !existing ||
              (isMp4 && !existing.isMp4) ||
              (isMp4 === existing.isMp4 && totalBytes > existing.bytes)
            ) {
              sizeByHeight.set(shortEdge, { bytes: totalBytes, isMp4 });
            }
          }

          for (const [h, info] of sizeByHeight.entries()) {
            estimatedSizes[String(h)] = info.bytes;
          }
        }

        const standardHeights = [2160, 1440, 1080, 720, 576, 540, 480, 360];
        const availableHeights = Array.from(heightsSet)
          .filter((h) => standardHeights.includes(h))
          .sort((a, b) => b - a);

        if (availableHeights.length > 0) {
          const topHeight = availableHeights[0];
          if (estimatedSizes[String(topHeight)]) {
            estimatedSizes.best = estimatedSizes[String(topHeight)];
          }
        }
        if (!estimatedSizes.best) {
          const fallbackBytes = getFormatBytes(data);
          if (fallbackBytes > 0) {
            estimatedSizes.best = fallbackBytes;
          }
        }

        const isVertical =
          typeof data.width === 'number' && typeof data.height === 'number'
            ? data.height > data.width
            : platform === 'tiktok';

        const uploaderName =
          platform === 'tiktok' && data.uploader
            ? data.uploader.startsWith('@')
              ? data.uploader
              : `@${data.uploader}`
            : data.uploader || data.channel || data.uploader_id || 'Unknown';

        const defaultTitle =
          platform === 'tiktok'
            ? 'TikTok Video'
            : platform === 'facebook'
              ? 'Facebook Video'
              : 'YouTube Video';

        const infoResult: VideoInfo = {
          id: data.id || crypto.randomUUID(),
          platform,
          isVertical,
          title: data.title || data.description || defaultTitle,
          uploader: uploaderName,
          duration,
          durationString: data.duration_string || formatDuration(duration),
          thumbnail: data.thumbnail || '',
          url: data.webpage_url || trimmedUrl,
          availableHeights:
            availableHeights.length > 0
              ? availableHeights
              : platform === 'tiktok'
                ? [1080, 720, 576]
                : platform === 'facebook'
                  ? [1080, 720, 480, 360]
                  : [1080, 720, 480],
          estimatedSizes,
        };

        videoInfoCache.set(trimmedUrl, {
          info: infoResult,
          expiresAt: Date.now() + VIDEO_INFO_CACHE_TTL_MS,
        });

        resolve(infoResult);
      } catch (err) {
        reject(new Error(`Lỗi đọc dữ liệu video: ${(err as Error).message}`));
      }
    });
  });
}

export class DownloadManager {
  private tasks: DownloadTask[] = [];
  private activeProcesses = new Map<string, ChildProcess>();
  private maxConcurrent = 2;
  private onUpdate: (tasks: DownloadTask[]) => void;

  constructor(onUpdate: (tasks: DownloadTask[]) => void) {
    this.onUpdate = onUpdate;
  }

  public getTasks(): DownloadTask[] {
    return this.tasks.map((t) => ({ ...t }));
  }

  public getMaxConcurrent(): number {
    return this.maxConcurrent;
  }

  public setMaxConcurrent(value: number): number {
    const clamped = Math.max(1, Math.min(6, Math.floor(value || 2)));
    this.maxConcurrent = clamped;
    this.processQueue();
    return this.maxConcurrent;
  }

  public enqueue(request: DownloadRequest): DownloadTask {
    const task: DownloadTask = {
      id: crypto.randomUUID(),
      url: request.url,
      platform: request.platform || detectPlatform(request.url),
      isVertical: Boolean(request.isVertical),
      title: request.title,
      customFileName: (request.customFileName || '').trim(),
      thumbnail: request.thumbnail,
      uploader: request.uploader,
      durationString: request.durationString,
      mode: request.mode,
      quality: request.quality,
      format: request.format,
      outputDir: request.outputDir,
      embedMetadata: request.embedMetadata ?? true,
      embedArtwork: request.embedArtwork ?? false,
      status: 'pending',
      stageText: '',
      progress: 0,
      speed: '',
      eta: '',
      fileSize: '',
      filePath: null,
      error: null,
      createdAt: Date.now(),
    };

    this.tasks.unshift(task);
    this.emitUpdate();
    return { ...task };
  }

  public renameTask(taskId: string, customFileName: string): void {
    const task = this.tasks.find((t) => t.id === taskId);
    if (!task) return;
    if (
      task.status !== 'pending' &&
      task.status !== 'queued' &&
      task.status !== 'error' &&
      task.status !== 'cancelled'
    ) {
      return;
    }

    const trimmed = (customFileName || '').trim();
    task.customFileName = trimmed;
    if (trimmed) {
      task.title = trimmed;
    }
    this.emitUpdate();
  }

  public startTasks(taskIds: string[]): void {
    const idSet = new Set(taskIds);
    let changed = false;

    for (const task of this.tasks) {
      if (!idSet.has(task.id)) continue;
      if (task.status === 'pending' || task.status === 'error' || task.status === 'cancelled') {
        task.status = 'queued';
        task.stageText = '';
        task.progress = 0;
        task.speed = '';
        task.eta = '';
        task.error = null;
        changed = true;
      }
    }

    if (changed) {
      this.emitUpdate();
      this.processQueue();
    }
  }

  public cancelTask(taskId: string): void {
    const task = this.tasks.find((t) => t.id === taskId);
    if (!task) return;

    const proc = this.activeProcesses.get(taskId);
    if (proc) {
      task.status = 'cancelled';
      task.speed = '';
      task.eta = '';
      this.activeProcesses.delete(taskId);
      killProcessTree(proc, false);
    } else if (task.status === 'queued') {
      task.status = 'cancelled';
    }

    this.emitUpdate();
    this.processQueue();
  }

  public retryTask(taskId: string): void {
    const task = this.tasks.find((t) => t.id === taskId);
    if (!task) return;
    if (task.status !== 'error' && task.status !== 'cancelled') return;

    task.status = 'queued';
    task.stageText = '';
    task.progress = 0;
    task.speed = '';
    task.eta = '';
    task.error = null;
    this.emitUpdate();
    this.processQueue();
  }

  public removeTask(taskId: string): void {
    this.cancelTask(taskId);
    this.tasks = this.tasks.filter((t) => t.id !== taskId);
    this.emitUpdate();
  }

  public clearFinished(): void {
    this.tasks = this.tasks.filter(
      (t) =>
        t.status === 'pending' ||
        t.status === 'queued' ||
        t.status === 'downloading' ||
        t.status === 'merging'
    );
    this.emitUpdate();
  }

  public cancelAll(sync = false): void {
    for (const [id, proc] of this.activeProcesses.entries()) {
      killProcessTree(proc, sync);
      this.activeProcesses.delete(id);
    }
  }

  private emitUpdate(): void {
    this.onUpdate(this.getTasks());
  }

  private processQueue(): void {
    while (this.activeProcesses.size < this.maxConcurrent) {
      // Pick oldest queued task (tasks are stored newest-first)
      const nextTask = [...this.tasks].reverse().find((t) => t.status === 'queued');
      if (!nextTask) break;
      this.startTask(nextTask);
    }
  }

  private startTask(task: DownloadTask): void {
    const { ytDlpPath, ffmpegPath } = checkDependenciesSync();
    if (!ytDlpPath) {
      task.status = 'error';
      task.error = 'Không tìm thấy yt-dlp. Hãy cài bằng: brew install yt-dlp';
      this.emitUpdate();
      this.processQueue();
      return;
    }

    if (!fs.existsSync(task.outputDir)) {
      try {
        fs.mkdirSync(task.outputDir, { recursive: true });
      } catch (err) {
        task.status = 'error';
        task.error = `Không thể tạo thư mục lưu: ${(err as Error).message}`;
        this.emitUpdate();
        this.processQueue();
        return;
      }
    }

    let outputTemplate = path.join(task.outputDir, '%(title).80s [%(id)s].%(ext)s');
    if (task.customFileName) {
      const cleaned = task.customFileName
        .replace(/\.(mp3|m4a|mp4|mkv|webm)$/i, '')
        .replace(/[\\/:*?"<>|]/g, '_')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);
      if (cleaned) {
        const escaped = cleaned.replace(/%/g, '%%');
        outputTemplate = path.join(task.outputDir, `${escaped}.%(ext)s`);
      }
    }
    const args: string[] = [
      '--newline',
      '--progress',
      '--no-playlist',
      '--no-colors',
      '--progress-template',
      'download:PROGRESS|%(progress.status)s|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s|%(progress._downloaded_bytes_str)s|%(progress._total_bytes_str)s|%(progress._total_bytes_estimate_str)s',
      '--progress-template',
      'postprocess:POSTPROCESS|%(progress.postprocessor)s|%(progress.status)s',
      '--print',
      'after_move:FINAL_PATH|%(filepath)s',
      '-o',
      outputTemplate,
    ];

    if (ffmpegPath) {
      args.push('--ffmpeg-location', path.dirname(ffmpegPath));
    }

    if (configuredProxy) {
      args.push('--proxy', configuredProxy);
    }

    if (task.mode === 'audio') {
      const audioFormat = task.format === 'm4a' ? 'm4a' : 'mp3';
      const bitrate = ['320', '192', '128'].includes(task.quality) ? `${task.quality}K` : '192K';
      args.push(
        '-f',
        'bestaudio/best',
        '-x',
        '--audio-format',
        audioFormat,
        '--audio-quality',
        bitrate
      );
    } else {
      const container = task.format === 'mkv' ? 'mkv' : 'mp4';
      const dim = task.isVertical ? 'width' : 'height';
      let formatSpec = 'bv*+ba/b';
      if (task.quality !== 'best' && /^\d+$/.test(task.quality)) {
        const h = task.quality;
        if (container === 'mp4') {
          formatSpec = `bv*[${dim}<=${h}][vcodec^=avc1]+ba[acodec^=mp4a]/bv*[${dim}<=${h}][ext=mp4]+ba[ext=m4a]/bv*[${dim}<=${h}]+ba[acodec^=mp4a]/bv*[${dim}<=${h}]+ba/b[${dim}<=${h}]/best`;
        } else {
          formatSpec = `(bv*[${dim}<=${h}])+ba/b[${dim}<=${h}]/best`;
        }
      } else if (container === 'mp4' && task.platform !== 'tiktok') {
        formatSpec =
          'bv*[vcodec^=avc1]+ba[acodec^=mp4a]/bv*[ext=mp4]+ba[ext=m4a]/bv*+ba[acodec^=mp4a]/bv*+ba/b';
      } else if (container === 'mp4' && task.platform === 'tiktok') {
        formatSpec = 'bv*[vcodec^=avc1]+ba[acodec^=mp4a]/b[vcodec^=avc1]/bv*+ba/b';
      }

      args.push('-f', formatSpec, '--merge-output-format', container);
    }

    if (task.embedMetadata) {
      args.push('--add-metadata');
      if (ffmpegPath) {
        args.push('--embed-chapters');
      }
    } else {
      args.push('--no-embed-metadata');
    }

    if (task.embedArtwork && ffmpegPath) {
      args.push('--embed-thumbnail');
      if (task.embedMetadata) {
        args.push('--postprocessor-args', 'EmbedThumbnail:-map_chapters 0');
      }
    }

    args.push(task.url);

    task.status = 'downloading';
    task.stageText = 'Đang kết nối...';
    task.progress = 0;
    task.error = null;
    this.emitUpdate();

    const proc = spawn(ytDlpPath, args, {
      env: buildEnhancedEnv(),
      windowsHide: true,
    });
    this.activeProcesses.set(task.id, proc);

    let stderrBuffer = '';
    let stdoutLineBuffer = '';
    let stderrLineBuffer = '';

    const formatPostprocessorStage = (ppName: string): string => {
      const lower = ppName.toLowerCase();
      if (lower.includes('extractaudio')) {
        return `Đang chuyển đổi sang ${task.format.toUpperCase()} (FFmpeg)...`;
      }
      if (lower.includes('merger')) {
        return 'Đang ghép hình & tiếng (FFmpeg)...';
      }
      if (lower.includes('metadata')) {
        return 'Đang nhúng Metadata & Chapters...';
      }
      if (lower.includes('thumbnail')) {
        return 'Đang nhúng ảnh bìa (Artwork)...';
      }
      return 'Đang hoàn thiện file (FFmpeg)...';
    };

    const formatActualBytes = (bytes: number): string => {
      if (!Number.isFinite(bytes) || bytes <= 0) return '';
      if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
      const mb = bytes / (1024 * 1024);
      if (mb < 1024) return `${mb.toFixed(1)} MB`;
      return `${(mb / 1024).toFixed(2)} GB`;
    };

    const handleLine = (rawLine: string, isStderr = false) => {
      const line = rawLine.trim();
      if (!line) return;

      if (line.startsWith('PROGRESS|')) {
        const parts = line.split('|');
        const dlStatus = (parts[1] || '').trim().toLowerCase();
        const percentRaw = (parts[2] || '').replace('%', '').trim();
        const speedRaw = (parts[3] || '').trim();
        const etaRaw = (parts[4] || '').trim();
        const downloadedRaw = (parts[5] || '').trim();
        const totalRaw = (parts[6] || '').trim();
        const estRaw = (parts[7] || '').trim();

        if (dlStatus === 'finished') {
          task.status = 'merging';
          task.stageText =
            task.mode === 'audio'
              ? `Đã tải xong luồng gốc, đang chuyển đổi sang ${task.format.toUpperCase()}...`
              : 'Đã tải xong luồng, đang xử lý FFmpeg...';
          task.progress = 99;
          task.speed = '';
          task.eta = '';
          this.emitUpdate();
          return;
        }

        const pct = Number.parseFloat(percentRaw);
        if (Number.isFinite(pct)) {
          task.progress = Math.min(99, Math.max(0, pct));
        }
        if (speedRaw && speedRaw !== 'N/A' && speedRaw !== 'NA') {
          task.speed = speedRaw;
        }
        if (etaRaw && etaRaw !== 'N/A' && etaRaw !== 'NA') {
          task.eta = etaRaw;
        }
        const totalCandidate =
          totalRaw && totalRaw !== 'N/A' && totalRaw !== 'NA' ? totalRaw : estRaw;
        const hasDownloaded =
          downloadedRaw && downloadedRaw !== 'N/A' && downloadedRaw !== 'NA';
        const hasTotal =
          totalCandidate && totalCandidate !== 'N/A' && totalCandidate !== 'NA';
        if (hasDownloaded && hasTotal) {
          task.fileSize = `${downloadedRaw} / ${totalCandidate}`;
        } else if (hasTotal) {
          task.fileSize = totalCandidate;
        } else if (hasDownloaded) {
          task.fileSize = downloadedRaw;
        }

        task.status = 'downloading';
        task.stageText = '';
        this.emitUpdate();
        return;
      }

      if (line.startsWith('POSTPROCESS|')) {
        const parts = line.split('|');
        const ppName = (parts[1] || '').trim();
        task.status = 'merging';
        task.stageText = formatPostprocessorStage(ppName);
        task.progress = 99;
        task.speed = '';
        task.eta = '';
        this.emitUpdate();
        return;
      }

      if (line.startsWith('FINAL_PATH|')) {
        const resolved = line.slice('FINAL_PATH|'.length).trim();
        if (resolved) {
          task.filePath = resolved;
        }
        return;
      }

      if (
        line.startsWith('[Merger]') ||
        line.startsWith('[ExtractAudio]') ||
        line.startsWith('[EmbedThumbnail]') ||
        line.startsWith('[Metadata]') ||
        line.startsWith('[Fixup')
      ) {
        task.status = 'merging';
        task.stageText = formatPostprocessorStage(line);
        task.progress = 99;
        task.speed = '';
        task.eta = '';
        this.emitUpdate();
        return;
      }

      if (isStderr) {
        stderrBuffer += `${line}\n`;
      }
    };

    proc.stdout.on('data', (chunk: Buffer) => {
      stdoutLineBuffer += chunk.toString();
      const lines = stdoutLineBuffer.split(/\r?\n/);
      stdoutLineBuffer = lines.pop() ?? '';
      for (const line of lines) {
        handleLine(line, false);
      }
    });

    proc.stderr.on('data', (chunk: Buffer) => {
      stderrLineBuffer += chunk.toString();
      const lines = stderrLineBuffer.split(/\r?\n/);
      stderrLineBuffer = lines.pop() ?? '';
      for (const line of lines) {
        handleLine(line, true);
      }
    });

    proc.on('error', (err) => {
      this.activeProcesses.delete(task.id);
      if (task.status !== 'cancelled') {
        task.status = 'error';
        task.error = err.message;
      }
      this.emitUpdate();
      this.processQueue();
    });

    proc.on('close', (code) => {
      if (stdoutLineBuffer.trim()) {
        handleLine(stdoutLineBuffer, false);
      }
      if (stderrLineBuffer.trim()) {
        handleLine(stderrLineBuffer, true);
      }
      this.activeProcesses.delete(task.id);

      if (task.status === 'cancelled') {
        this.emitUpdate();
        this.processQueue();
        return;
      }

      if (code === 0) {
        task.status = 'completed';
        task.stageText = '';
        task.progress = 100;
        task.speed = '';
        task.eta = '';
        if (task.filePath && fs.existsSync(task.filePath)) {
          try {
            const actualBytes = fs.statSync(task.filePath).size;
            task.fileSize = formatActualBytes(actualBytes);
          } catch {
            // keep existing size string if stat fails
          }
        }
      } else {
        task.status = 'error';
        task.stageText = '';
        task.error = formatYtDlpError(stderrBuffer, task.url);
        task.speed = '';
        task.eta = '';
      }

      this.emitUpdate();
      this.processQueue();
    });
  }
}
