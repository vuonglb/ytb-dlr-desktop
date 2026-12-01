import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkDependenciesSync } from './downloader';
import {
  buildConcatFileList,
  buildJoinFastArgs,
  buildJoinNormalizeArgs,
  buildSplitArgs,
} from './audio/ffmpeg/args';
import {
  detectChaptersFromMetadata,
  detectSilenceFromStderr,
  parseDurationFromFfmpegStderr,
} from './audio/ffmpeg/parse';
import { buildMp3FileName, sanitizeFilename } from './audio/filenames';
import { histogramFromPcm } from './audio/pcm/histogram';
import { segmentsFromMinEnergyPcm } from './audio/pcm/minEnergy';

export type {
  AudioEffectsOptions,
  AudioFileInfo,
  ConflictMode,
  DetectMethod,
  DetectSegmentsOptions,
  DetectSegmentsResult,
  EqPreset,
  JoinMp3Request,
  SplitSegmentInput,
  SplitSegmentsRequest,
  SuggestedSegment,
  UsedDetectMethod,
  VoiceFilterMode,
  VolumeMode,
} from './audio/types';

import type {
  AudioEffectsOptions,
  AudioFileInfo,
  DetectSegmentsOptions,
  DetectSegmentsResult,
  JoinMp3Request,
  SplitSegmentsRequest,
} from './audio/types';

function getFfmpegOrThrow(): string {
  const { ffmpegPath } = checkDependenciesSync();
  if (!ffmpegPath) {
    throw new Error('Không tìm thấy FFmpeg để xử lý audio.');
  }
  return ffmpegPath;
}

function runFfmpeg(args: string[]): Promise<{ stdout: string; stderr: string }> {
  const ffmpegPath = getFfmpegOrThrow();
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    proc.on('error', (err) => {
      reject(new Error(`Không thể chạy FFmpeg: ${err.message}`));
    });

    proc.on('close', (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        const lastErr = stderr
          .trim()
          .split('\n')
          .filter((l) => l.trim())
          .pop();
        reject(new Error(lastErr || `FFmpeg lỗi (mã ${code})`));
      }
    });
  });
}

export async function probeAudioFile(filePath: string): Promise<AudioFileInfo> {
  const ffmpegPath = getFfmpegOrThrow();
  const stat = fs.statSync(filePath);

  const duration = await new Promise<number>((resolve) => {
    const proc = spawn(ffmpegPath, ['-hide_banner', '-i', filePath], {
      windowsHide: true,
    });
    let stderr = '';
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    proc.on('error', () => resolve(0));
    proc.on('close', () => {
      resolve(parseDurationFromFfmpegStderr(stderr));
    });
  });

  return {
    filePath,
    fileName: path.basename(filePath),
    duration,
    sizeBytes: stat.size,
  };
}

export async function getAudioHistogram(filePath: string, bars = 140): Promise<number[]> {
  const ffmpegPath = getFfmpegOrThrow();
  const sampleRate = 1000;

  return new Promise((resolve) => {
    const proc = spawn(
      ffmpegPath,
      [
        '-hide_banner',
        '-v',
        'error',
        '-i',
        filePath,
        '-ac',
        '1',
        '-ar',
        String(sampleRate),
        '-f',
        's16le',
        '-',
      ],
      { windowsHide: true }
    );

    const chunks: Buffer[] = [];
    proc.stdout.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });

    proc.on('error', () => resolve([]));
    proc.on('close', (code) => {
      if (code !== 0 || chunks.length === 0) {
        resolve([]);
        return;
      }

      resolve(histogramFromPcm(Buffer.concat(chunks), bars));
    });
  });
}

async function detectChaptersSegments(filePath: string): Promise<DetectSegmentsResult> {
  const info = await probeAudioFile(filePath);
  const totalDuration = info.duration;

  let stdout = '';
  try {
    const res = await runFfmpeg([
      '-hide_banner',
      '-v',
      'error',
      '-i',
      filePath,
      '-f',
      'ffmetadata',
      '-',
    ]);
    stdout = res.stdout;
  } catch {
    return { duration: totalDuration, segments: [], silenceCount: 0, usedMethod: 'chapters' };
  }

  const baseName = path.basename(filePath, path.extname(filePath));
  return detectChaptersFromMetadata(stdout, totalDuration, baseName);
}

async function detectMinEnergySegments(
  options: DetectSegmentsOptions
): Promise<DetectSegmentsResult> {
  const ffmpegPath = getFfmpegOrThrow();
  const minTrackSec = options.minTrackSec ?? 20;
  const minEnergyRatio = options.minEnergyRatio ?? 0.3;
  const sampleRate = 1000;

  const info = await probeAudioFile(options.filePath);
  const totalDuration = info.duration;

  const raw = await new Promise<Buffer>((resolve, reject) => {
    const proc = spawn(
      ffmpegPath,
      [
        '-hide_banner',
        '-v',
        'error',
        '-i',
        options.filePath,
        '-ac',
        '1',
        '-ar',
        String(sampleRate),
        '-f',
        's16le',
        '-',
      ],
      { windowsHide: true }
    );
    const chunks: Buffer[] = [];
    proc.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    proc.on('error', (err) => reject(new Error(`Không thể chạy FFmpeg: ${err.message}`)));
    proc.on('close', (code) => {
      if (code === 0) resolve(Buffer.concat(chunks));
      else reject(new Error(`FFmpeg lỗi khi quét ngưỡng min âm thanh (mã ${code})`));
    });
  });

  const baseName = path.basename(options.filePath, path.extname(options.filePath));
  return segmentsFromMinEnergyPcm(raw, {
    minTrackSec,
    minEnergyRatio,
    totalDuration,
    baseName,
  });
}

async function detectSilenceSegments(
  options: DetectSegmentsOptions
): Promise<DetectSegmentsResult> {
  const noiseDb = options.noiseDb ?? -35;
  const minSilenceSec = options.minSilenceSec ?? 1.8;
  const minTrackSec = options.minTrackSec ?? 15;

  const { stderr } = await runFfmpeg([
    '-hide_banner',
    '-i',
    options.filePath,
    '-af',
    `silencedetect=noise=${noiseDb}dB:d=${minSilenceSec}`,
    '-f',
    'null',
    '-',
  ]);

  const baseName = path.basename(options.filePath, path.extname(options.filePath));
  return detectSilenceFromStderr(stderr, { minSilenceSec, minTrackSec }, baseName);
}

export async function detectMp3Segments(
  options: DetectSegmentsOptions
): Promise<DetectSegmentsResult> {
  const method = options.method ?? 'auto';

  if (method === 'chapters') {
    return detectChaptersSegments(options.filePath);
  }
  if (method === 'silence') {
    return detectSilenceSegments(options);
  }
  if (method === 'min-energy') {
    return detectMinEnergySegments(options);
  }

  // Cascade order: 1. Chapters -> 2. Silence (noiseDb) -> 3. Min-energy histogram
  const chapterResult = await detectChaptersSegments(options.filePath);
  if (chapterResult.segments.length >= 2) {
    return chapterResult;
  }

  const silenceResult = await detectSilenceSegments(options);
  if (silenceResult.segments.length >= 2) {
    return silenceResult;
  }

  return detectMinEnergySegments(options);
}

export function checkExistingMp3Files(outputDir: string, names: string[]): string[] {
  if (!outputDir || !Array.isArray(names)) return [];
  const existing: string[] = [];
  for (let i = 0; i < names.length; i++) {
    const fileName = buildMp3FileName(names[i], i + 1);
    const fullPath = path.join(outputDir, fileName);
    if (fs.existsSync(fullPath)) {
      existing.push(fileName);
    }
  }
  return Array.from(new Set(existing));
}

export async function splitMp3Segments(request: SplitSegmentsRequest): Promise<string[]> {
  if (!request.segments || request.segments.length === 0) {
    throw new Error('Chưa có đoạn nào được chọn để cắt.');
  }

  fs.mkdirSync(request.outputDir, { recursive: true });
  const conflictMode = request.conflictMode ?? 'error';

  if (conflictMode === 'error') {
    const duplicates = checkExistingMp3Files(
      request.outputDir,
      request.segments.map((s) => s.name)
    );
    if (duplicates.length > 0) {
      throw new Error(`File đã tồn tại trong thư mục lưu: ${duplicates.join(', ')}`);
    }
  }

  const outputPaths: string[] = [];

  for (let i = 0; i < request.segments.length; i++) {
    const seg = request.segments[i];
    if (!Number.isFinite(seg.start) || !Number.isFinite(seg.end) || seg.end <= seg.start) {
      throw new Error(`Mốc thời gian không hợp lệ ở mục "${seg.name || i + 1}".`);
    }

    const fileName = buildMp3FileName(seg.name, i + 1);
    let outPath = path.join(request.outputDir, fileName);

    if (conflictMode === 'rename') {
      let counter = 1;
      while (fs.existsSync(outPath)) {
        const stem = fileName.replace(/\.mp3$/i, '');
        outPath = path.join(request.outputDir, `${stem} (${counter}).mp3`);
        counter++;
      }
    }

    const effects: AudioEffectsOptions | undefined = seg.effects ?? request.effects;
    await runFfmpeg(buildSplitArgs(request.filePath, outPath, seg, effects));
    outputPaths.push(outPath);
  }

  return outputPaths;
}

export async function joinMp3Files(request: JoinMp3Request): Promise<string> {
  if (!request.filePaths || request.filePaths.length < 2) {
    throw new Error('Cần chọn ít nhất 2 file MP3 để ghép.');
  }

  fs.mkdirSync(request.outputDir, { recursive: true });
  const safeBase = sanitizeFilename(request.outputFileName || 'merged_audio');
  const fileName = safeBase.toLowerCase().endsWith('.mp3') ? safeBase : `${safeBase}.mp3`;
  let outPath = path.join(request.outputDir, fileName);

  let counter = 1;
  while (fs.existsSync(outPath)) {
    const stem = fileName.replace(/\.mp3$/i, '');
    outPath = path.join(request.outputDir, `${stem} (${counter}).mp3`);
    counter++;
  }

  const gap = Math.max(0, Number(request.gapSeconds) || 0);

  if (request.mode === 'fast' && gap === 0) {
    const listFile = path.join(os.tmpdir(), `mp3-concat-${Date.now()}.txt`);
    try {
      fs.writeFileSync(listFile, buildConcatFileList(request.filePaths), 'utf8');
      await runFfmpeg(buildJoinFastArgs(listFile, outPath));
      return outPath;
    } finally {
      fs.rmSync(listFile, { force: true });
    }
  }

  await runFfmpeg(buildJoinNormalizeArgs(request.filePaths, gap, outPath));
  return outPath;
}
