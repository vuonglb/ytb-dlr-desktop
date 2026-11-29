import { contextBridge, ipcRenderer } from 'electron';
import type {
  DependencyStatus,
  DownloadRequest,
  DownloadTask,
  VideoInfo,
  YtDlpUpdateResult,
} from './downloader';
import type {
  AudioFileInfo,
  DetectSegmentsOptions,
  DetectSegmentsResult,
  JoinMp3Request,
  SplitSegmentsRequest,
} from './audioTools';

const api = {
  platform: process.platform,
  getAppVersion: (): Promise<string> => ipcRenderer.invoke('app:get-version'),
  getTheme: (): Promise<'system' | 'light' | 'dark'> => ipcRenderer.invoke('app:get-theme'),
  setTheme: (mode: 'system' | 'light' | 'dark'): Promise<'system' | 'light' | 'dark'> =>
    ipcRenderer.invoke('app:set-theme', mode),
  getDefaultDir: (): Promise<string> => ipcRenderer.invoke('app:get-default-dir'),
  getDefaultMusicDir: (): Promise<string> => ipcRenderer.invoke('app:get-default-music-dir'),
  checkDependencies: (): Promise<DependencyStatus> => ipcRenderer.invoke('app:check-dependencies'),
  updateYtDlp: (): Promise<YtDlpUpdateResult> => ipcRenderer.invoke('app:update-yt-dlp'),
  getProxy: (): Promise<string> => ipcRenderer.invoke('app:get-proxy'),
  setProxy: (proxyUrl: string): Promise<string> => ipcRenderer.invoke('app:set-proxy', proxyUrl),
  selectDirectory: (defaultPath?: string): Promise<string | null> =>
    ipcRenderer.invoke('app:select-directory', defaultPath),
  getVideoInfo: (url: string): Promise<VideoInfo> => ipcRenderer.invoke('video:get-info', url),
  enqueueDownload: (request: DownloadRequest): Promise<DownloadTask> =>
    ipcRenderer.invoke('download:enqueue', request),
  startDownloads: (taskIds: string[]): Promise<void> =>
    ipcRenderer.invoke('download:start-selected', taskIds),
  getConcurrency: (): Promise<number> => ipcRenderer.invoke('download:get-concurrency'),
  setConcurrency: (value: number): Promise<number> =>
    ipcRenderer.invoke('download:set-concurrency', value),
  getTasks: (): Promise<DownloadTask[]> => ipcRenderer.invoke('download:get-tasks'),
  cancelDownload: (taskId: string): Promise<void> => ipcRenderer.invoke('download:cancel', taskId),
  renameDownload: (taskId: string, customFileName: string): Promise<void> =>
    ipcRenderer.invoke('download:rename', taskId, customFileName),
  retryDownload: (taskId: string): Promise<void> => ipcRenderer.invoke('download:retry', taskId),
  removeDownload: (taskId: string): Promise<void> => ipcRenderer.invoke('download:remove', taskId),
  clearFinished: (): Promise<void> => ipcRenderer.invoke('download:clear-finished'),
  showInFinder: (filePath: string): Promise<void> =>
    ipcRenderer.invoke('shell:show-in-finder', filePath),
  openPath: (targetPath: string): Promise<void> => ipcRenderer.invoke('shell:open-path', targetPath),
  selectAudioFiles: (multi: boolean, defaultPath?: string): Promise<AudioFileInfo[]> =>
    ipcRenderer.invoke('audio:select-files', multi, defaultPath),
  probeAudioFile: (filePath: string): Promise<AudioFileInfo> =>
    ipcRenderer.invoke('audio:probe', filePath),
  getAudioHistogram: (filePath: string, bars?: number): Promise<number[]> =>
    ipcRenderer.invoke('audio:histogram', filePath, bars),
  detectMp3Segments: (options: DetectSegmentsOptions): Promise<DetectSegmentsResult> =>
    ipcRenderer.invoke('audio:detect-segments', options),
  checkExistingMp3Files: (outputDir: string, names: string[]): Promise<string[]> =>
    ipcRenderer.invoke('audio:check-existing', outputDir, names),
  splitMp3Segments: (request: SplitSegmentsRequest): Promise<string[]> =>
    ipcRenderer.invoke('audio:split', request),
  joinMp3Files: (request: JoinMp3Request): Promise<string> =>
    ipcRenderer.invoke('audio:join', request),
  onQueueUpdated: (callback: (tasks: DownloadTask[]) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, tasks: DownloadTask[]) => {
      callback(tasks);
    };
    ipcRenderer.on('download:queue-updated', listener);
    return () => {
      ipcRenderer.removeListener('download:queue-updated', listener);
    };
  },
};

contextBridge.exposeInMainWorld('ytDownloader', api);
