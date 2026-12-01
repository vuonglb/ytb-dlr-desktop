import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildJoinFastArgs,
  buildJoinNormalizeArgs,
  buildMetadataArgs,
  buildPcmArgs,
  buildProbeArgs,
  buildSilenceDetectArgs,
  buildSplitArgs,
  buildConcatFileList,
} from './audio/ffmpeg/args';
import {
  detectChaptersFromMetadata,
  detectSilenceFromStderr,
  parseDurationFromFfmpegStderr,
} from './audio/ffmpeg/parse';
import { buildMp3FileName, sanitizeFilename } from './audio/filenames';
import { histogramFromPcm } from './audio/pcm/histogram';
import { segmentsFromMinEnergyPcm } from './audio/pcm/minEnergy';
import type { AudioBytes, AudioRuntime, RuntimeDetectOptions, RuntimeJoinRequest, RuntimeSplitRequest } from './audio/runtime';
import type { AudioFileInfo, DetectSegmentsResult } from './audio/types';

const PCM_SAMPLE_RATE = 1000;

interface SpawnResult {
  code: number | null;
  stdout: Buffer;
  stderr: string;
  error?: Error;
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

export function createNodeAudioRuntime(ffmpegPath: string): AudioRuntime {
  async function probePath(filePath: string, name: string, sizeBytes: number): Promise<AudioFileInfo> {
    const result = await spawnFfmpeg(ffmpegPath, buildProbeArgs(filePath));
    if (result.error) {
      return { filePath: '', fileName: name, duration: 0, sizeBytes };
    }
    return {
      filePath: '',
      fileName: name,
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

  return {
    async probe(input: AudioBytes): Promise<AudioFileInfo> {
      return withTempDir(async (dir) => {
        const filePath = path.join(dir, 'input');
        writeBytes(filePath, input.data);
        return probePath(filePath, input.name, input.data.byteLength);
      });
    },

    async histogram(input: AudioBytes, bars = 140): Promise<number[]> {
      return withTempDir(async (dir) => {
        const filePath = path.join(dir, 'input');
        writeBytes(filePath, input.data);
        const result = await spawnFfmpeg(ffmpegPath, buildPcmArgs(filePath, PCM_SAMPLE_RATE));
        if (result.error || result.code !== 0 || result.stdout.length === 0) {
          return [];
        }
        return histogramFromPcm(result.stdout, bars);
      });
    },

    async detectSegments(input: AudioBytes, options: RuntimeDetectOptions): Promise<DetectSegmentsResult> {
      return withTempDir(async (dir) => {
        const filePath = path.join(dir, 'input');
        writeBytes(filePath, input.data);
        const baseName = inputBaseName(input.name);
        const probed = await probePath(filePath, input.name, input.data.byteLength);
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
      });
    },

    async split(input: AudioBytes, request: RuntimeSplitRequest): Promise<AudioBytes[]> {
      if (!request.segments || request.segments.length === 0) {
        throw new Error('Chưa có đoạn nào được chọn để cắt.');
      }

      return withTempDir(async (dir) => {
        const inputPath = path.join(dir, 'input');
        writeBytes(inputPath, input.data);
        const outputs: AudioBytes[] = [];

        for (let i = 0; i < request.segments.length; i++) {
          const seg = request.segments[i];
          if (!Number.isFinite(seg.start) || !Number.isFinite(seg.end) || seg.end <= seg.start) {
            throw new Error(`Mốc thời gian không hợp lệ ở mục "${seg.name || i + 1}".`);
          }
          const fileName = buildMp3FileName(seg.name, i + 1);
          const outputPath = path.join(dir, `part-${i}.mp3`);
          const effects = seg.effects ?? request.effects;
          await runFfmpeg(ffmpegPath, buildSplitArgs(inputPath, outputPath, seg, effects));
          outputs.push({ name: fileName, data: fs.readFileSync(outputPath) });
        }

        return outputs;
      });
    },

    async join(inputs: AudioBytes[], request: RuntimeJoinRequest): Promise<AudioBytes> {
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
        const gap = Math.max(0, Number(request.gapSeconds) || 0);

        if (request.mode === 'fast' && gap === 0) {
          const listFile = path.join(dir, 'concat.txt');
          fs.writeFileSync(listFile, buildConcatFileList(filePaths), 'utf8');
          await runFfmpeg(ffmpegPath, buildJoinFastArgs(listFile, outputPath));
        } else {
          await runFfmpeg(ffmpegPath, buildJoinNormalizeArgs(filePaths, gap, outputPath));
        }

        return { name: fileName, data: fs.readFileSync(outputPath) };
      });
    },
  };
}
