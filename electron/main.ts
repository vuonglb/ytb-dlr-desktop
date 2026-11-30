import { app, BrowserWindow, dialog, ipcMain, nativeTheme, protocol, shell } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  checkDependencies,
  configureBinaryPaths,
  DownloadManager,
  DownloadRequest,
  fetchVideoInfo,
  getProxy,
  setProxy,
  updateYtDlp,
} from './downloader';
import {
  checkExistingMp3Files,
  detectMp3Segments,
  DetectSegmentsOptions,
  getAudioHistogram,
  joinMp3Files,
  JoinMp3Request,
  probeAudioFile,
  splitMp3Segments,
  SplitSegmentsRequest,
} from './audioTools';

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
    return app.getPath('downloads') || path.join(os.homedir(), 'Downloads');
  });

  ipcMain.handle('app:get-default-music-dir', () => {
    return app.getPath('music') || path.join(os.homedir(), 'Music');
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
    const result = await dialog.showOpenDialog(mainWindow, {
      defaultPath: defaultPath || undefined,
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
      shell.showItemInFolder(filePath);
    }
  });

  ipcMain.handle('shell:open-path', async (_event, targetPath: string) => {
    if (targetPath) {
      await shell.openPath(targetPath);
    }
  });

  ipcMain.handle('audio:select-files', async (_event, multi: boolean, defaultPath?: string) => {
    if (!mainWindow) return [];
    const fallbackDownloads = app.getPath('downloads') || path.join(os.homedir(), 'Downloads');
    const result = await dialog.showOpenDialog(mainWindow, {
      title: multi ? 'Chọn các file MP3 để ghép' : 'Chọn file MP3 để cắt',
      defaultPath: defaultPath || fallbackDownloads,
      properties: multi ? ['openFile', 'multiSelections'] : ['openFile'],
      filters: [{ name: 'MP3 Audio', extensions: ['mp3'] }],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return [];
    }
    const infos = await Promise.all(result.filePaths.map((p) => probeAudioFile(p)));
    return infos;
  });

  ipcMain.handle('audio:probe', async (_event, filePath: string) => {
    return probeAudioFile(filePath);
  });

  ipcMain.handle('audio:histogram', async (_event, filePath: string, bars?: number) => {
    return getAudioHistogram(filePath, bars);
  });

  ipcMain.handle('audio:detect-segments', async (_event, options: DetectSegmentsOptions) => {
    return detectMp3Segments(options);
  });

  ipcMain.handle('audio:check-existing', (_event, outputDir: string, names: string[]) => {
    return checkExistingMp3Files(outputDir, names);
  });

  ipcMain.handle('audio:split', async (_event, request: SplitSegmentsRequest) => {
    return splitMp3Segments(request);
  });

  ipcMain.handle('audio:join', async (_event, request: JoinMp3Request) => {
    return joinMp3Files(request);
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
      const parsed = new URL(request.url);
      const filePath = parsed.searchParams.get('path');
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
              : 'application/octet-stream';

      const rangeHeader = request.headers.get('range');
      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
        if (match) {
          const start = match[1] ? Number.parseInt(match[1], 10) : 0;
          const end = match[2] ? Math.min(Number.parseInt(match[2], 10), fileSize - 1) : fileSize - 1;
          if (start >= fileSize || start > end) {
            return new Response(null, {
              status: 416,
              headers: { 'Content-Range': `bytes */${fileSize}` },
            });
          }
          const chunkSize = end - start + 1;
          const stream = fs.createReadStream(filePath, { start, end });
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
      return new Response(Readable.toWeb(stream) as ReadableStream, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(fileSize),
          'Accept-Ranges': 'bytes',
          'Access-Control-Allow-Origin': '*',
        },
      });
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
