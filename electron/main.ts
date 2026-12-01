import { app, BrowserWindow, dialog, ipcMain, nativeTheme, protocol, shell } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  checkDependencies,
  checkDependenciesSync,
  configureBinaryPaths,
  DownloadManager,
  DownloadRequest,
  fetchVideoInfo,
  getProxy,
  setProxy,
  updateYtDlp,
} from './downloader';
import type { AudioRuntime } from '@vuonglb/audio-core';
import type { DetectSegmentsOptions, JoinMp3Request, SplitSegmentsRequest } from './audioTools';
import {
  checkExistingMp3Files,
  prepareJoinOutput,
  prepareSplitDir,
  readAudioBytes,
  splitOutputPath,
  writeAudioBytes,
} from './audioTools';
import { createNodeAudioRuntime } from './ffmpegNode';

function audioRuntime(): AudioRuntime {
  const { ffmpegPath } = checkDependenciesSync();
  if (!ffmpegPath) {
    throw new Error('Không tìm thấy FFmpeg để xử lý audio.');
  }
  return createNodeAudioRuntime(ffmpegPath);
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media-file',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
]);

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
let downloadManager: DownloadManager | null = null;

type ThemeMode = 'system' | 'light' | 'dark';

function getSafeAppPath(name: 'downloads' | 'music', fallbackFolder: string): string {
  try {
    const resolved = app.getPath(name);
    if (resolved) return resolved;
  } catch {
    // ignore missing shell folder on Windows (e.g. OneDrive / redirected folders)
  }
  return path.join(os.homedir(), fallbackFolder);
}

function getSettingsFilePath(): string {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadThemeMode(): ThemeMode {
  try {
    const file = getSettingsFilePath();
    if (!fs.existsSync(file)) return 'system';
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (raw.themeMode === 'light' || raw.themeMode === 'dark' || raw.themeMode === 'system') {
      return raw.themeMode;
    }
  } catch {
    // ignore
  }
  return 'system';
}

function saveThemeMode(mode: ThemeMode): ThemeMode {
  const valid: ThemeMode = mode === 'light' || mode === 'dark' ? mode : 'system';
  nativeTheme.themeSource = valid;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#0f1117' : '#f4f5f7');
  }
  try {
    const file = getSettingsFilePath();
    let current: Record<string, unknown> = {};
    if (fs.existsSync(file)) {
      current = JSON.parse(fs.readFileSync(file, 'utf8'));
    }
    current.themeMode = valid;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(current, null, 2), 'utf8');
  } catch {
    // ignore
  }
  return valid;
}

function createWindow(): void {
  const isMac = process.platform === 'darwin';
  mainWindow = new BrowserWindow({
    width: 980,
    height: 740,
    minWidth: 420,
    minHeight: 520,
    show: false,
    title: `YouTube Downloader v${app.getVersion()}`,
    ...(isMac
      ? {
          titleBarStyle: 'hiddenInset' as const,
          trafficLightPosition: { x: 16, y: 16 },
        }
      : {
          autoHideMenuBar: true,
        }),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0f1117' : '#f4f5f7',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const isDev = !app.isPackaged && Boolean(process.env.VITE_DEV_SERVER_URL);
  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    try {
      const logPath = path.join(app.getPath('userData'), 'crash.log');
      fs.mkdirSync(path.dirname(logPath), { recursive: true });
      fs.appendFileSync(
        logPath,
        `[${new Date().toISOString()}] render-process-gone reason=${details.reason} exitCode=${details.exitCode}\n`,
        'utf8'
      );
    } catch {
      // ignore log write failure
    }
    if (details.reason !== 'clean-exit' && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.reload();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  downloadManager = new DownloadManager((tasks) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('download:queue-updated', tasks);
    }
  });

  ipcMain.handle('app:get-default-dir', () => {
    return getSafeAppPath('downloads', 'Downloads');
  });

  ipcMain.handle('app:get-default-music-dir', () => {
    return getSafeAppPath('music', 'Music');
  });

  ipcMain.handle('app:get-version', () => {
    return app.getVersion();
  });

  ipcMain.handle('app:get-theme', () => {
    return loadThemeMode();
  });

  ipcMain.handle('app:set-theme', (_event, mode: ThemeMode) => {
    return saveThemeMode(mode);
  });

  ipcMain.handle('app:check-dependencies', async () => {
    return checkDependencies();
  });

  ipcMain.handle('app:update-yt-dlp', async () => {
    return updateYtDlp();
  });

  ipcMain.handle('app:get-proxy', () => {
    return getProxy();
  });

  ipcMain.handle('app:set-proxy', (_event, proxyUrl: string) => {
    return setProxy(proxyUrl);
  });

  ipcMain.handle('app:select-directory', async (_event, defaultPath?: string) => {
    if (!mainWindow) return null;
    const validDefault =
      defaultPath && fs.existsSync(defaultPath) ? path.resolve(defaultPath) : undefined;
    const result = await dialog.showOpenDialog(mainWindow, {
      defaultPath: validDefault,
      properties: ['openDirectory', 'createDirectory'],
      title: 'Chọn thư mục lưu file',
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return result.filePaths[0];
  });

  ipcMain.handle('video:get-info', async (_event, url: string) => {
    return fetchVideoInfo(url);
  });

  ipcMain.handle('download:enqueue', (_event, request: DownloadRequest) => {
    return downloadManager!.enqueue(request);
  });

  ipcMain.handle('download:start-selected', (_event, taskIds: string[]) => {
    downloadManager!.startTasks(taskIds);
  });

  ipcMain.handle('download:get-concurrency', () => {
    return downloadManager!.getMaxConcurrent();
  });

  ipcMain.handle('download:set-concurrency', (_event, value: number) => {
    return downloadManager!.setMaxConcurrent(value);
  });

  ipcMain.handle('download:get-tasks', () => {
    return downloadManager!.getTasks();
  });

  ipcMain.handle('download:cancel', (_event, taskId: string) => {
    downloadManager!.cancelTask(taskId);
  });

  ipcMain.handle('download:rename', (_event, taskId: string, customFileName: string) => {
    downloadManager!.renameTask(taskId, customFileName);
  });

  ipcMain.handle('download:retry', (_event, taskId: string) => {
    downloadManager!.retryTask(taskId);
  });

  ipcMain.handle('download:remove', (_event, taskId: string) => {
    downloadManager!.removeTask(taskId);
  });

  ipcMain.handle('download:clear-finished', () => {
    downloadManager!.clearFinished();
  });

  ipcMain.handle('shell:show-in-finder', (_event, filePath: string) => {
    if (filePath) {
      shell.showItemInFolder(path.resolve(filePath));
    }
  });

  ipcMain.handle('shell:open-path', async (_event, targetPath: string) => {
    if (targetPath) {
      await shell.openPath(path.resolve(targetPath));
    }
  });

  ipcMain.handle('audio:select-files', async (_event, multi: boolean, defaultPath?: string) => {
    if (!mainWindow) return [];
    const fallbackDownloads = getSafeAppPath('downloads', 'Downloads');
    const initialDir =
      defaultPath && fs.existsSync(defaultPath)
        ? path.resolve(defaultPath)
        : fallbackDownloads;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: multi ? 'Chọn các file MP3 để ghép' : 'Chọn file MP3 để cắt',
      defaultPath: initialDir,
      properties: multi ? ['openFile', 'multiSelections'] : ['openFile'],
      filters: [{ name: 'MP3 Audio', extensions: ['mp3'] }],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return [];
    }
    const runtime = audioRuntime();
    const infos = await Promise.all(
      result.filePaths.map(async (filePath) => {
        const stat = fs.statSync(filePath);
        const info = await runtime.probe(readAudioBytes(filePath));
        return {
          filePath,
          fileName: path.basename(filePath),
          duration: info.duration,
          sizeBytes: stat.size,
        };
      })
    );
    return infos;
  });

  ipcMain.handle('audio:probe', async (_event, filePath: string) => {
    const stat = fs.statSync(filePath);
    const info = await audioRuntime().probe(readAudioBytes(filePath));
    return {
      filePath,
      fileName: path.basename(filePath),
      duration: info.duration,
      sizeBytes: stat.size,
    };
  });

  ipcMain.handle('audio:histogram', async (_event, filePath: string, bars?: number) => {
    return audioRuntime().histogram(readAudioBytes(filePath), bars);
  });

  ipcMain.handle('audio:detect-segments', async (_event, options: DetectSegmentsOptions) => {
    const { filePath, ...detectOptions } = options;
    return audioRuntime().detectSegments(readAudioBytes(filePath), detectOptions);
  });

  ipcMain.handle('audio:check-existing', (_event, outputDir: string, names: string[]) => {
    return checkExistingMp3Files(outputDir, names);
  });

  ipcMain.handle('audio:split', async (_event, request: SplitSegmentsRequest) => {
    prepareSplitDir(request);
    const runtime = audioRuntime();
    const input = readAudioBytes(request.filePath);
    const outputPaths: string[] = [];
    for (let i = 0; i < request.segments.length; i++) {
      const segment = request.segments[i];
      if (!Number.isFinite(segment.start) || !Number.isFinite(segment.end) || segment.end <= segment.start) {
        throw new Error(`Mốc thời gian không hợp lệ ở mục "${segment.name || i + 1}".`);
      }
      const outPath = splitOutputPath(request, i);
      const [produced] = await runtime.split(input, {
        segments: [segment],
        effects: request.effects,
      });
      writeAudioBytes(outPath, produced.data);
      outputPaths.push(outPath);
    }
    return outputPaths;
  });

  ipcMain.handle('audio:join', async (_event, request: JoinMp3Request) => {
    const outPath = prepareJoinOutput(request);
    const inputs = request.filePaths.map((filePath) => readAudioBytes(filePath));
    const produced = await audioRuntime().join(inputs, {
      outputFileName: request.outputFileName,
      mode: request.mode,
      gapSeconds: request.gapSeconds,
    });
    writeAudioBytes(outPath, produced.data);
    return outPath;
  });
}

if (gotSingleInstanceLock) {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      if (!mainWindow.isVisible()) {
        mainWindow.show();
      }
      mainWindow.focus();
    } else if (app.isReady()) {
      createWindow();
    }
  });

  app.whenReady().then(() => {
    protocol.handle('media-file', (request) => {
      try {
        const parsed = new URL(request.url);
        const rawPath = parsed.searchParams.get('path');
        const filePath = rawPath ? path.resolve(rawPath) : null;
        if (!filePath || !fs.existsSync(filePath)) {
          return new Response('File not found', { status: 404 });
        }

        const stat = fs.statSync(filePath);
        const fileSize = stat.size;
        const ext = path.extname(filePath).toLowerCase();
        const contentType =
          ext === '.mp3'
            ? 'audio/mpeg'
            : ext === '.m4a'
              ? 'audio/mp4'
              : ext === '.wav'
                ? 'audio/wav'
                : ext === '.mp4'
                  ? 'video/mp4'
                  : ext === '.mkv'
                    ? 'video/x-matroska'
                    : ext === '.webm'
                      ? 'video/webm'
                      : 'application/octet-stream';

        const rangeHeader = request.headers.get('range');
        if (rangeHeader) {
          const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
          if (match) {
            const start = match[1] ? Number.parseInt(match[1], 10) : 0;
            const end = match[2]
              ? Math.min(Number.parseInt(match[2], 10), fileSize - 1)
              : fileSize - 1;
            if (start >= fileSize || start > end) {
              return new Response(null, {
                status: 416,
                headers: { 'Content-Range': `bytes */${fileSize}` },
              });
            }
            const chunkSize = end - start + 1;
            const stream = fs.createReadStream(filePath, { start, end });
            stream.on('error', () => {});
            return new Response(Readable.toWeb(stream) as ReadableStream, {
              status: 206,
              headers: {
                'Content-Type': contentType,
                'Content-Length': String(chunkSize),
                'Content-Range': `bytes ${start}-${end}/${fileSize}`,
                'Accept-Ranges': 'bytes',
                'Access-Control-Allow-Origin': '*',
              },
            });
          }
        }

        const stream = fs.createReadStream(filePath);
        stream.on('error', () => {});
        return new Response(Readable.toWeb(stream) as ReadableStream, {
          status: 200,
          headers: {
            'Content-Type': contentType,
            'Content-Length': String(fileSize),
            'Accept-Ranges': 'bytes',
            'Access-Control-Allow-Origin': '*',
          },
        });
      } catch {
        return new Response('Unable to stream media file', { status: 500 });
      }
    });

    const bundledBinDir = app.isPackaged
      ? path.join(process.resourcesPath, 'bin')
      : path.join(__dirname, '..', 'resources', 'bin');
    configureBinaryPaths(app.getPath('userData'), bundledBinDir);
    nativeTheme.themeSource = loadThemeMode();

    registerIpcHandlers();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });

  app.on('before-quit', () => {
    downloadManager?.cancelAll(true);
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
