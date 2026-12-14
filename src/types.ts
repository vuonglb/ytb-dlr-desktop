import type {
  AudioFileInfo,
  ConflictMode,
  DetectMethod,
  DetectSegmentsOptions as CoreDetectSegmentsOptions,
  DetectSegmentsResult,
  EqPreset,
  JoinMp3Request as CoreJoinMp3Request,
  SplitSegmentsRequest as CoreSplitSegmentsRequest,
  SuggestedSegment,
  UsedDetectMethod,
  VoiceFilterMode,
  VolumeMode,
} from '@vuonglb/audio-core';

export type Platform = 'youtube' | 'tiktok' | 'facebook' | 'other';
export type ThemeMode = 'system' | 'light' | 'dark';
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
  quality: string;
  format: VideoFormat | AudioFormat;
  outputDir: string;
  embedMetadata?: boolean;
  embedArtwork?: boolean;
}

export interface DownloadTask {
  id: string;
  url: string;
  platform: Platform;
  isVertical?: boolean;
  title: string;
  customFileName?: string;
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
  stageText?: string;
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

export type {
  AudioFileInfo,
  ConflictMode,
  DetectMethod,
  DetectSegmentsResult,
  EqPreset,
  SuggestedSegment,
  UsedDetectMethod,
  VoiceFilterMode,
  VolumeMode,
};

export interface DetectSegmentsOptions extends CoreDetectSegmentsOptions {
  filePath: string;
}

export interface SplitSegmentsRequest extends CoreSplitSegmentsRequest {
  filePath: string;
  outputDir: string;
  conflictMode?: ConflictMode;
}

export interface JoinMp3Request extends CoreJoinMp3Request {
  filePaths: string[];
  outputDir: string;
}

export interface YtDownloaderAPI {
  platform: string;
  getAppVersion: () => Promise<string>;
  getTheme: () => Promise<ThemeMode>;
  setTheme: (mode: ThemeMode) => Promise<ThemeMode>;
  getDefaultDir: () => Promise<string>;
  getDefaultMusicDir: () => Promise<string>;
  checkDependencies: () => Promise<DependencyStatus>;
  updateYtDlp: () => Promise<YtDlpUpdateResult>;
  getProxy: () => Promise<string>;
  setProxy: (proxyUrl: string) => Promise<string>;
  selectDirectory: (defaultPath?: string) => Promise<string | null>;
  getVideoInfo: (url: string) => Promise<VideoInfo>;
  enqueueDownload: (request: DownloadRequest) => Promise<DownloadTask>;
  startDownloads: (taskIds: string[]) => Promise<void>;
  getConcurrency: () => Promise<number>;
  setConcurrency: (value: number) => Promise<number>;
  getTasks: () => Promise<DownloadTask[]>;
  cancelDownload: (taskId: string) => Promise<void>;
  renameDownload: (taskId: string, customFileName: string) => Promise<void>;
  retryDownload: (taskId: string) => Promise<void>;
  removeDownload: (taskId: string) => Promise<void>;
  clearFinished: () => Promise<void>;
  showInFinder: (filePath: string) => Promise<void>;
  openPath: (targetPath: string) => Promise<void>;
  selectAudioFiles: (multi: boolean, defaultPath?: string) => Promise<AudioFileInfo[]>;
  probeAudioFile: (filePath: string) => Promise<AudioFileInfo>;
  getAudioHistogram: (filePath: string, bars?: number) => Promise<number[]>;
  detectMp3Segments: (options: DetectSegmentsOptions) => Promise<DetectSegmentsResult>;
  checkExistingMp3Files: (outputDir: string, names: string[]) => Promise<string[]>;
  splitMp3Segments: (request: SplitSegmentsRequest) => Promise<string[]>;
  joinMp3Files: (request: JoinMp3Request) => Promise<string>;
  onQueueUpdated: (callback: (tasks: DownloadTask[]) => void) => () => void;
}

declare global {
  interface Window {
    ytDownloader: YtDownloaderAPI;
  }
}
