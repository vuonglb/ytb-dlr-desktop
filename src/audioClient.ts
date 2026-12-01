import type {
  AudioFileInfo,
  DetectSegmentsOptions,
  DetectSegmentsResult,
  JoinMp3Request,
  SplitSegmentsRequest,
} from './types';

export interface AudioClient {
  probe(file: File | string): Promise<AudioFileInfo>;
  histogram(file: File | string, bars?: number): Promise<number[]>;
  detectSegments(
    file: File | string,
    options: Omit<DetectSegmentsOptions, 'filePath'>
  ): Promise<DetectSegmentsResult>;
  checkExisting(outputDir: string, names: string[]): Promise<string[]>;
  split(file: File | string, request: Omit<SplitSegmentsRequest, 'filePath'>): Promise<string[]>;
  join(files: Array<File | string>, request: Omit<JoinMp3Request, 'filePaths'>): Promise<string>;
}

export interface PlatformHost {
  platform: string;
  getDefaultMusicDir(): Promise<string>;
  pickAudioFiles(multi: boolean, defaultPath?: string): Promise<Array<File | string>>;
  pickOutputDir(defaultPath?: string): Promise<string | null>;
  reveal(target: string): Promise<void>;
  openPath(target: string): Promise<void>;
}

function asPath(file: File | string): string {
  if (typeof file === 'string') return file;
  throw new Error('Bản desktop cần đường dẫn file.');
}

export function createDesktopAudioClient(): AudioClient {
  return {
    probe(file) {
      return window.ytDownloader.probeAudioFile(asPath(file));
    },
    histogram(file, bars) {
      return window.ytDownloader.getAudioHistogram(asPath(file), bars);
    },
    detectSegments(file, options) {
      return window.ytDownloader.detectMp3Segments({ ...options, filePath: asPath(file) });
    },
    checkExisting(outputDir, names) {
      return window.ytDownloader.checkExistingMp3Files(outputDir, names);
    },
    split(file, request) {
      return window.ytDownloader.splitMp3Segments({ ...request, filePath: asPath(file) });
    },
    join(files, request) {
      return window.ytDownloader.joinMp3Files({
        ...request,
        filePaths: files.map(asPath),
      });
    },
  };
}

export function createDesktopPlatformHost(): PlatformHost {
  return {
    platform: window.ytDownloader?.platform ?? 'darwin',
    async getDefaultMusicDir() {
      return window.ytDownloader.getDefaultMusicDir();
    },
    async pickAudioFiles(multi, defaultPath) {
      const files = await window.ytDownloader.selectAudioFiles(multi, defaultPath);
      return files.map((file) => file.filePath);
    },
    pickOutputDir(defaultPath) {
      return window.ytDownloader.selectDirectory(defaultPath);
    },
    reveal(target) {
      return window.ytDownloader.showInFinder(target);
    },
    openPath(target) {
      return window.ytDownloader.openPath(target);
    },
  };
}
