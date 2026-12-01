import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildConcatFileList,
  buildJoinFastArgs,
  buildJoinNormalizeArgs,
  buildMetadataArgs,
  buildMp3FileName,
  buildPcmArgs,
  buildProbeArgs,
  buildSilenceDetectArgs,
  buildSplitArgs,
  detectChaptersFromMetadata,
  detectSilenceFromStderr,
  histogramFromPcm,
  parseDurationFromFfmpegStderr,
  sanitizeFilename,
  segmentsFromMinEnergyPcm,
  type AudioBytes,
  type AudioFileInfo,
  type AudioRuntime,
  type DetectSegmentsOptions,
  type DetectSegmentsResult,
  type JoinMp3Request,
  type SplitSegmentsRequest,
} from '@vuonglb/audio-core';

const PCM_SAMPLE_RATE = 1000;

interface SpawnResult {
  code: number | null;
  stdout: Buffer;
  stderr: string;
  error?: Error;
}

export interface NodeFileAudioEngine {
  probeFile(filePath: string, overrideName?: string, overrideSize?: number): Promise<AudioFileInfo>;
  histogramFile(filePath: string, bars?: number): Promise<number[]>;
  detectSegmentsFile(
    filePath: string,
    options: DetectSegmentsOptions,
    overrideName?: string,
    overrideSize?: number
  ): Promise<DetectSegmentsResult>;
  splitFile(
    filePath: string,
    outputPaths: string[],
    request: SplitSegmentsRequest
  ): Promise<string[]>;
  joinFiles(filePaths: string[], outPath: string, request: JoinMp3Request): Promise<string>;
}

function spawnFfmpeg(ffmpegPath: string, args: string[]): Promise<SpawnResult> {
  return new Promise((resolve) => {
    let settled = false;
    const proc = spawn(ffmpegPath, args, { windowsHide: true });
    const stdoutChunks: Buffer[] = [];
    let stderr = '';

    proc.stdout.on('data', (chunk: Buffer) => {
      stdoutChunks.push(chunk);
    });
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    const finish = (result: SpawnResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    proc.on('error', (error) => {
      finish({ code: null, stdout: Buffer.concat(stdoutChunks), stderr, error });
    });
    proc.on('close', (code) => {
      finish({ code, stdout: Buffer.concat(stdoutChunks), stderr });
    });
  });
}

function ffmpegFailure(result: SpawnResult): Error {
  if (result.error) {
    return new Error(`Không thể chạy FFmpeg: ${result.error.message}`);
  }
  const lastErr = result.stderr
    .trim()
    .split('\n')
    .filter((line) => line.trim())
    .pop();
  return new Error(lastErr || `FFmpeg lỗi (mã ${result.code})`);
}

async function runFfmpeg(ffmpegPath: string, args: string[]): Promise<SpawnResult> {
  const result = await spawnFfmpeg(ffmpegPath, args);
  if (result.error || result.code !== 0) {
    throw ffmpegFailure(result);
  }
  return result;
}

async function withTempDir<T>(work: (dir: string) => Promise<T>): Promise<T> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'audio-runtime-'));
  try {
    return await work(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function writeBytes(filePath: string, data: Uint8Array): void {
  fs.writeFileSync(filePath, data);
}

function inputBaseName(name: string): string {
  return path.basename(name, path.extname(name));
}

function safeFileSize(filePath: string, overrideSize?: number): number {
  if (typeof overrideSize === 'number') return overrideSize;
  try {
    return fs.statSync(filePath).size;
  } catch {
    return 0;
  }
}

/**
 * Creates an FFmpeg engine that reads and writes directly on disk paths without copying whole files into RAM.
 */
export function createNodeFileAudioEngine(ffmpegPath: string): NodeFileAudioEngine {
  async function probeFile(
    filePath: string,
    overrideName?: string,
    overrideSize?: number
  ): Promise<AudioFileInfo> {
    const fileName = overrideName ?? path.basename(filePath);
    const sizeBytes = safeFileSize(filePath, overrideSize);
    const result = await spawnFfmpeg(ffmpegPath, buildProbeArgs(filePath));
    if (result.error) {
      return { filePath, fileName, duration: 0, sizeBytes };
    }
    return {
      filePath,
      fileName,
      duration: parseDurationFromFfmpegStderr(result.stderr),
      sizeBytes,
    };
  }

  async function readPcm(filePath: string): Promise<Buffer> {
    const result = await spawnFfmpeg(ffmpegPath, buildPcmArgs(filePath, PCM_SAMPLE_RATE));
    if (result.error) {
      throw new Error(`Không thể chạy FFmpeg: ${result.error.message}`);
    }
    if (result.code !== 0) {
      throw new Error(`FFmpeg lỗi khi quét ngưỡng min âm thanh (mã ${result.code})`);
    }
    return result.stdout;
  }

  async function histogramFile(filePath: string, bars = 140): Promise<number[]> {
    const result = await spawnFfmpeg(ffmpegPath, buildPcmArgs(filePath, PCM_SAMPLE_RATE));
    if (result.error || result.code !== 0 || result.stdout.length === 0) {
      return [];
    }
    return histogramFromPcm(result.stdout, bars);
  }

  async function detectSegmentsFile(
    filePath: string,
    options: DetectSegmentsOptions,
    overrideName?: string,
    overrideSize?: number
  ): Promise<DetectSegmentsResult> {
    const fileName = overrideName ?? path.basename(filePath);
    const baseName = inputBaseName(fileName);
    const probed = await probeFile(filePath, fileName, overrideSize);
    const totalDuration = probed.duration;
    const method = options.method ?? 'auto';

    const chapters = async (): Promise<DetectSegmentsResult> => {
      try {
        const result = await runFfmpeg(ffmpegPath, buildMetadataArgs(filePath));
        return detectChaptersFromMetadata(result.stdout.toString('utf8'), totalDuration, baseName);
      } catch {
        return { duration: totalDuration, segments: [], silenceCount: 0, usedMethod: 'chapters' };
      }
    };

    const silence = async (): Promise<DetectSegmentsResult> => {
      const noiseDb = options.noiseDb ?? -35;
      const minSilenceSec = options.minSilenceSec ?? 1.8;
      const minTrackSec = options.minTrackSec ?? 15;
      const result = await runFfmpeg(
        ffmpegPath,
        buildSilenceDetectArgs(filePath, noiseDb, minSilenceSec)
      );
      return detectSilenceFromStderr(
        result.stderr,
        { minSilenceSec, minTrackSec },
        baseName
      );
    };

    const minEnergy = async (): Promise<DetectSegmentsResult> => {
      const raw = await readPcm(filePath);
      return segmentsFromMinEnergyPcm(raw, {
        minTrackSec: options.minTrackSec ?? 20,
        minEnergyRatio: options.minEnergyRatio ?? 0.3,
        totalDuration,
        baseName,
      });
    };

    if (method === 'chapters') return chapters();
    if (method === 'silence') return silence();
    if (method === 'min-energy') return minEnergy();

    const chapterResult = await chapters();
    if (chapterResult.segments.length >= 2) return chapterResult;
    const silenceResult = await silence();
    if (silenceResult.segments.length >= 2) return silenceResult;
    return minEnergy();
  }

  async function splitFile(
    filePath: string,
    outputPaths: string[],
    request: SplitSegmentsRequest
  ): Promise<string[]> {
    if (!request.segments || request.segments.length === 0) {
      throw new Error('Chưa có đoạn nào được chọn để cắt.');
    }

    for (let i = 0; i < request.segments.length; i++) {
      const seg = request.segments[i];
      if (!Number.isFinite(seg.start) || !Number.isFinite(seg.end) || seg.end <= seg.start) {
        throw new Error(`Mốc thời gian không hợp lệ ở mục "${seg.name || i + 1}".`);
      }
      const outPath = outputPaths[i];
      const effects = seg.effects ?? request.effects;
      await runFfmpeg(ffmpegPath, buildSplitArgs(filePath, outPath, seg, effects));
    }

    return outputPaths;
  }

  async function joinFiles(
    filePaths: string[],
    outPath: string,
    request: JoinMp3Request
  ): Promise<string> {
    if (!filePaths || filePaths.length < 2) {
      throw new Error('Cần chọn ít nhất 2 file MP3 để ghép.');
    }

    const gap = Math.max(0, Number(request.gapSeconds) || 0);
    if (request.mode === 'fast' && gap === 0) {
      await withTempDir(async (dir) => {
        const listFile = path.join(dir, 'concat.txt');
        fs.writeFileSync(listFile, buildConcatFileList(filePaths), 'utf8');
        await runFfmpeg(ffmpegPath, buildJoinFastArgs(listFile, outPath));
      });
    } else {
      await runFfmpeg(ffmpegPath, buildJoinNormalizeArgs(filePaths, gap, outPath));
    }

    return outPath;
  }

  return {
    probeFile,
    histogramFile,
    detectSegmentsFile,
    splitFile,
    joinFiles,
  };
}

export function createNodeAudioRuntime(ffmpegPath: string): AudioRuntime {
  const fileEngine = createNodeFileAudioEngine(ffmpegPath);

  return {
    async probe(input: AudioBytes): Promise<AudioFileInfo> {
      return withTempDir(async (dir) => {
        const filePath = path.join(dir, 'input');
        writeBytes(filePath, input.data);
        const info = await fileEngine.probeFile(filePath, input.name, input.data.byteLength);
        return { ...info, filePath: '' };
      });
    },

    async histogram(input: AudioBytes, bars = 140): Promise<number[]> {
      return withTempDir(async (dir) => {
        const filePath = path.join(dir, 'input');
        writeBytes(filePath, input.data);
        return fileEngine.histogramFile(filePath, bars);
      });
    },

    async detectSegments(input: AudioBytes, options: DetectSegmentsOptions): Promise<DetectSegmentsResult> {
      return withTempDir(async (dir) => {
        const filePath = path.join(dir, 'input');
        writeBytes(filePath, input.data);
        return fileEngine.detectSegmentsFile(filePath, options, input.name, input.data.byteLength);
      });
    },

    async split(input: AudioBytes, request: SplitSegmentsRequest): Promise<AudioBytes[]> {
      if (!request.segments || request.segments.length === 0) {
        throw new Error('Chưa có đoạn nào được chọn để cắt.');
      }

      return withTempDir(async (dir) => {
        const inputPath = path.join(dir, 'input');
        writeBytes(inputPath, input.data);
        const tempOutputs = request.segments.map((_, i) => path.join(dir, `part-${i}.mp3`));
        await fileEngine.splitFile(inputPath, tempOutputs, request);
        return request.segments.map((seg, i) => ({
          name: buildMp3FileName(seg.name, i + 1),
          data: fs.readFileSync(tempOutputs[i]),
        }));
      });
    },

    async join(inputs: AudioBytes[], request: JoinMp3Request): Promise<AudioBytes> {
      if (!inputs || inputs.length < 2) {
        throw new Error('Cần chọn ít nhất 2 file MP3 để ghép.');
      }

      return withTempDir(async (dir) => {
        const filePaths = inputs.map((input, index) => {
          const filePath = path.join(dir, `in-${index}.mp3`);
          writeBytes(filePath, input.data);
          return filePath;
        });
        const safeBase = sanitizeFilename(request.outputFileName || 'merged_audio');
        const fileName = safeBase.toLowerCase().endsWith('.mp3') ? safeBase : `${safeBase}.mp3`;
        const outputPath = path.join(dir, 'joined.mp3');
        await fileEngine.joinFiles(filePaths, outputPath, request);
        return { name: fileName, data: fs.readFileSync(outputPath) };
      });
    },
  };
}
