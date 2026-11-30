import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkDependenciesSync } from './downloader';

export interface AudioFileInfo {
  filePath: string;
  fileName: string;
  duration: number;
  sizeBytes: number;
}

export interface SuggestedSegment {
  id: string;
  name: string;
  start: number;
  end: number;
  duration: number;
}

export type DetectMethod = 'auto' | 'chapters' | 'silence' | 'min-energy';
export type UsedDetectMethod = 'chapters' | 'silence' | 'min-energy';

export interface DetectSegmentsOptions {
  filePath: string;
  method?: DetectMethod;
  noiseDb?: number; // e.g. -35 (for silence method)
  minSilenceSec?: number; // e.g. 1.8 (for silence method)
  minEnergyRatio?: number; // e.g. 0.30 (for min-energy method)
  minTrackSec?: number; // e.g. 20
}

export interface DetectSegmentsResult {
  duration: number;
  segments: SuggestedSegment[];
  silenceCount: number;
  usedMethod: UsedDetectMethod;
}

export type EqPreset =
  | 'flat'
  | 'acoustic'
  | 'classical'
  | 'dance'
  | 'deep'
  | 'electronic'
  | 'hip-hop'
  | 'increase-bass'
  | 'increase-treble'
  | 'increase-vocals'
  | 'jazz'
  | 'latin'
  | 'loudness'
  | 'lounge'
  | 'piano'
  | 'pop'
  | 'r-and-b'
  | 'reduce-bass'
  | 'reduce-treble'
  | 'rock'
  | 'small-speakers'
  | 'spoken-word';

const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

const EQ_PRESET_GAINS: Record<EqPreset, number[]> = {
  flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  acoustic: [5, 5, 4, 1, 2, 2, 3, 4, 3, 2],
  classical: [5, 4, 3, 2, -2, -2, 0, 2, 3, 4],
  dance: [4, 7, 5, 0, 2, 4, 5, 4, 3, 0],
  deep: [5, 4, 2, 1, 3, 2, 1, -2, -3, -4],
  electronic: [4.5, 4, 1.5, 0, -2, 2, 1, 1.5, 4, 5],
  'hip-hop': [5, 4.5, 1.5, 3, -1, -1, 1.5, -1, 2, 3],
  'increase-bass': [6, 5, 4, 2, 1, 0, 0, 0, 0, 0],
  'increase-treble': [0, 0, 0, 0, 0, 1, 2, 4, 5, 6],
  'increase-vocals': [-2, -3, -3, 1, 4, 4, 3, 2, 0, -2],
  jazz: [4, 3, 1, 2, -2, -2, 0, 1, 3, 4],
  latin: [4.5, 3, 0, 0, -2, -2, -2, 0, 3, 4.5],
  loudness: [6, 4, 0, 0, -2, 0, -1, -5, 5, 1],
  lounge: [-3, -1.5, 0, 1.5, 4, 1.5, 0, -1.5, 2, 1],
  piano: [3, 2, 0, 3, 3, 1.5, 3.5, 4.5, 3, 3.5],
  pop: [-1.5, -1, 0, 2, 4, 4, 2, 0, -1, -1.5],
  'r-and-b': [3, 7, 5.5, 1.5, -2, -1.5, 2, 3, 3, 4],
  'reduce-bass': [-6, -5, -4, -2, -1, 0, 0, 0, 0, 0],
  'reduce-treble': [0, 0, 0, 0, 0, -1, -2, -4, -5, -6],
  rock: [5, 4, 3, 1.5, -0.5, -1, 0.5, 2.5, 3.5, 4.5],
  'small-speakers': [5.5, 4.5, 3.5, 2.5, 1, 0, -1, -2.5, -3.5, -4.5],
  'spoken-word': [-3.5, -0.5, 0, 1, 3.5, 4.5, 4.5, 4, 2, 0],
};
export type VolumeMode = 'normal' | 'boost-low' | 'boost-high' | 'soft' | 'normalize';
export type VoiceFilterMode = 'none' | 'denoise' | 'karaoke' | 'radio' | 'underwater';

export interface AudioEffectsOptions {
  eqPreset: EqPreset;
  fadeInSec: number;
  fadeOutSec: number;
  speed: number;
  volumeMode?: VolumeMode;
  voiceFilter?: VoiceFilterMode;
}

export interface SplitSegmentInput {
  name: string;
  start: number;
  end: number;
  effects?: AudioEffectsOptions;
}

export type ConflictMode = 'error' | 'overwrite' | 'rename';

export interface SplitSegmentsRequest {
  filePath: string;
  outputDir: string;
  segments: SplitSegmentInput[];
  effects?: AudioEffectsOptions;
  conflictMode?: ConflictMode;
}

export interface JoinMp3Request {
  filePaths: string[];
  outputDir: string;
  outputFileName: string;
  mode: 'fast' | 'normalize';
  gapSeconds: number;
}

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

function parseDurationFromFfmpegStderr(stderr: string): number {
  const match = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!match) return 0;
  const hrs = Number.parseInt(match[1], 10);
  const mins = Number.parseInt(match[2], 10);
  const secs = Number.parseFloat(match[3]);
  return hrs * 3600 + mins * 60 + secs;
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

      const raw = Buffer.concat(chunks);
      const totalSamples = Math.floor(raw.length / 2);
      if (totalSamples < bars) {
        resolve([]);
        return;
      }

      const samplesPerBar = totalSamples / bars;
      const peaks: number[] = new Array(bars).fill(0);
      let maxPeak = 0;

      for (let i = 0; i < bars; i++) {
        const start = Math.floor(i * samplesPerBar);
        const end = Math.min(totalSamples, Math.floor((i + 1) * samplesPerBar));
        let sumSq = 0;
        let count = 0;
        // Sample stride for speed on very long files
        const stride = Math.max(1, Math.floor((end - start) / 400));
        for (let s = start; s < end; s += stride) {
          const val = raw.readInt16LE(s * 2) / 32768;
          sumSq += val * val;
          count++;
        }
        const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
        peaks[i] = rms;
        if (rms > maxPeak) maxPeak = rms;
      }

      if (maxPeak <= 0) {
        resolve(new Array(bars).fill(0.1));
        return;
      }

      resolve(peaks.map((p) => Number(Math.max(0.05, Math.min(1, p / maxPeak)).toFixed(3))));
    });
  });
}

function parseTimestampToSeconds(ts: string): number | null {
  const parts = ts.split(':').map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function extractTracklistFromMetadataText(
  ffmetadata: string,
  totalDuration: number,
  baseName: string
): SuggestedSegment[] {
  // Unescape ffmetadata multiline continuations (trailing backslash)
  const unescaped = ffmetadata
    .replace(/\\\r?\n/g, '\n')
    .replace(/\\([=;#\\])/g, '$1');

  const entries: Array<{ start: number; title: string }> = [];
  const seenStarts = new Set<number>();

  for (const rawLine of unescaped.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    // Match lines containing a timestamp like "1. 00:00 Song Name", "03:15 - Song Name", "[1:02:15] Song Name"
    const match = line.match(
      /^(?:\d+[.)\-\s]+)?[\[({]?\b(\d{1,2}:\d{2}(?::\d{2})?)\b[\])}]?\s*[-–—|:.]*\s*(.+)$/
    );
    if (!match) continue;
    const startSec = parseTimestampToSeconds(match[1]);
    if (startSec === null || (totalDuration > 0 && startSec >= totalDuration - 1)) continue;
    if (seenStarts.has(startSec)) continue;

    const cleanTitle = match[2].replace(/^[-–—|:\s]+/, '').trim();
    if (!cleanTitle || cleanTitle.length < 2) continue;

    seenStarts.add(startSec);
    entries.push({ start: startSec, title: cleanTitle });
  }

  if (entries.length < 2) return [];
  entries.sort((a, b) => a.start - b.start);

  const segments: SuggestedSegment[] = [];
  for (let i = 0; i < entries.length; i++) {
    const start = entries[i].start;
    const end =
      i < entries.length - 1
        ? entries[i + 1].start
        : totalDuration > start
          ? Number(totalDuration.toFixed(2))
          : start + 180;
    if (end - start <= 0.5) continue;
    segments.push({
      id: `seg-desc-${i + 1}-${Date.now()}`,
      name: entries[i].title || `${baseName} - Bài ${String(i + 1).padStart(2, '0')}`,
      start,
      end,
      duration: Number((end - start).toFixed(2)),
    });
  }
  return segments;
}

async function detectChaptersSegments(
  filePath: string
): Promise<DetectSegmentsResult> {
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
  const blocks = stdout.split('[CHAPTER]').slice(1);
  const segments: SuggestedSegment[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    let timebaseNum = 1;
    let timebaseDen = 1000;
    let rawStart: number | null = null;
    let rawEnd: number | null = null;
    let title = '';

    for (const line of block.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed.startsWith('TIMEBASE=')) {
        const tb = trimmed.slice('TIMEBASE='.length).split('/');
        if (tb.length === 2) {
          const n = Number.parseFloat(tb[0]);
          const d = Number.parseFloat(tb[1]);
          if (Number.isFinite(n) && Number.isFinite(d) && d > 0) {
            timebaseNum = n;
            timebaseDen = d;
          }
        }
      } else if (trimmed.startsWith('START=')) {
        const v = Number.parseFloat(trimmed.slice('START='.length));
        if (Number.isFinite(v)) rawStart = v;
      } else if (trimmed.startsWith('END=')) {
        const v = Number.parseFloat(trimmed.slice('END='.length));
        if (Number.isFinite(v)) rawEnd = v;
      } else if (trimmed.startsWith('title=')) {
        title = trimmed.slice('title='.length).replace(/\\([=;#\\\n])/g, '$1').trim();
      }
    }

    if (rawStart !== null && rawEnd !== null) {
      const start = Number(((rawStart * timebaseNum) / timebaseDen).toFixed(2));
      const end = Number(((rawEnd * timebaseNum) / timebaseDen).toFixed(2));
      if (end - start > 0.5) {
        segments.push({
          id: `seg-ch-${i + 1}-${Date.now()}`,
          name: title || `${baseName} - Chapter ${String(segments.length + 1).padStart(2, '0')}`,
          start,
          end,
          duration: Number((end - start).toFixed(2)),
        });
      }
    }
  }

  // Fallback: parse embedded Tracklist timestamps from description/comment metadata
  if (segments.length < 2 && stdout) {
    const fromDescription = extractTracklistFromMetadataText(stdout, totalDuration, baseName);
    if (fromDescription.length >= 2) {
      return {
        duration: totalDuration,
        segments: fromDescription,
        silenceCount: Math.max(0, fromDescription.length - 1),
        usedMethod: 'chapters',
      };
    }
  }

  return {
    duration: totalDuration,
    segments,
    silenceCount: Math.max(0, segments.length - 1),
    usedMethod: 'chapters',
  };
}

async function detectMinEnergySegments(
  options: DetectSegmentsOptions
): Promise<DetectSegmentsResult> {
  const ffmpegPath = getFfmpegOrThrow();
  const minTrackSec = options.minTrackSec ?? 20;
  const minEnergyRatio = options.minEnergyRatio ?? 0.3;
  const sampleRate = 1000;
  const windowSec = 0.5;
  const windowSamples = Math.round(sampleRate * windowSec);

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

  const totalSamples = Math.floor(raw.length / 2);
  const effectiveDuration = totalDuration > 0 ? totalDuration : totalSamples / sampleRate;
  const numWindows = Math.floor(totalSamples / windowSamples);
  const baseName = path.basename(options.filePath, path.extname(options.filePath));

  if (numWindows < 10) {
    return {
      duration: effectiveDuration,
      segments:
        effectiveDuration > 0
          ? [
              {
                id: `seg-1-${Date.now()}`,
                name: `${baseName} - Bài 01`,
                start: 0,
                end: Number(effectiveDuration.toFixed(2)),
                duration: Number(effectiveDuration.toFixed(2)),
              },
            ]
          : [],
      silenceCount: 0,
      usedMethod: 'min-energy',
    };
  }

  const rms: number[] = new Array(numWindows).fill(0);
  let rmsSum = 0;
  for (let w = 0; w < numWindows; w++) {
    const base = w * windowSamples;
    let sumSq = 0;
    for (let s = 0; s < windowSamples; s++) {
      const val = raw.readInt16LE((base + s) * 2) / 32768;
      sumSq += val * val;
    }
    const valRms = Math.sqrt(sumSq / windowSamples);
    rms[w] = valRms;
    rmsSum += valRms;
  }

  // Smooth over 3 windows (1.5s) to ignore brief rhythmic dips
  const smoothed: number[] = new Array(numWindows).fill(0);
  for (let w = 0; w < numWindows; w++) {
    const prev = w > 0 ? rms[w - 1] : rms[w];
    const next = w < numWindows - 1 ? rms[w + 1] : rms[w];
    smoothed[w] = (prev + rms[w] + next) / 3;
  }

  const avgRms = rmsSum / numWindows;
  const threshold = avgRms * minEnergyRatio;

  // Exclude start and end edges of the audio file
  const edgeSkipSec = Math.max(8, Math.min(20, effectiveDuration * 0.06));
  const startIdx = Math.max(2, Math.floor(edgeSkipSec / windowSec));
  const endIdx = Math.min(numWindows - 3, Math.ceil((effectiveDuration - edgeSkipSec) / windowSec));

  const candidates: Array<{ time: number; energy: number }> = [];
  for (let w = startIdx; w <= endIdx; w++) {
    if (
      smoothed[w] <= threshold &&
      smoothed[w] <= smoothed[w - 1] &&
      smoothed[w] <= smoothed[w + 1]
    ) {
      candidates.push({
        time: Number(((w + 0.5) * windowSec).toFixed(2)),
        energy: smoothed[w],
      });
    }
  }

  // Greedily select deepest valleys separated by at least minTrackSec
  candidates.sort((a, b) => a.energy - b.energy);
  const chosenSplits: number[] = [];
  for (const cand of candidates) {
    if (cand.time < minTrackSec || effectiveDuration - cand.time < minTrackSec) {
      continue;
    }
    const tooClose = chosenSplits.some((t) => Math.abs(t - cand.time) < minTrackSec);
    if (!tooClose) {
      chosenSplits.push(cand.time);
    }
  }

  chosenSplits.sort((a, b) => a - b);
  const splitPoints = [0, ...chosenSplits, Number(effectiveDuration.toFixed(2))];

  const trimPadSec = 0.2;
  const segments: SuggestedSegment[] = [];
  for (let i = 0; i < splitPoints.length - 1; i++) {
    const rawStart = splitPoints[i];
    const rawEnd = splitPoints[i + 1];
    if (rawEnd - rawStart <= 0.5) continue;

    // Trim leading & trailing low-energy (min histogram) zones of each segment
    let wStart = Math.max(0, Math.floor(rawStart / windowSec));
    let wEnd = Math.min(numWindows - 1, Math.ceil(rawEnd / windowSec) - 1);

    while (wStart < wEnd && smoothed[wStart] <= threshold) {
      wStart++;
    }
    while (wEnd > wStart && smoothed[wEnd] <= threshold) {
      wEnd--;
    }

    const trimmedStart = Number(
      Math.max(rawStart, wStart * windowSec - trimPadSec).toFixed(2)
    );
    const trimmedEnd = Number(
      Math.min(rawEnd, (wEnd + 1) * windowSec + trimPadSec).toFixed(2)
    );

    const finalStart = trimmedEnd - trimmedStart > 1 ? trimmedStart : rawStart;
    const finalEnd = trimmedEnd - trimmedStart > 1 ? trimmedEnd : rawEnd;

    segments.push({
      id: `seg-min-${i + 1}-${Date.now()}`,
      name: `${baseName} - Bài ${String(segments.length + 1).padStart(2, '0')}`,
      start: finalStart,
      end: finalEnd,
      duration: Number((finalEnd - finalStart).toFixed(2)),
    });
  }

  return {
    duration: effectiveDuration,
    segments,
    silenceCount: chosenSplits.length,
    usedMethod: 'min-energy',
  };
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

  const totalDuration = parseDurationFromFfmpegStderr(stderr);
  const silences: Array<{ start: number; end: number }> = [];

  let pendingStart: number | null = null;
  for (const line of stderr.split(/\r?\n/)) {
    const startMatch = line.match(/silence_start:\s*([0-9.]+)/);
    if (startMatch) {
      pendingStart = Number.parseFloat(startMatch[1]);
      continue;
    }
    const endMatch = line.match(/silence_end:\s*([0-9.]+)/);
    if (endMatch) {
      const endVal = Number.parseFloat(endMatch[1]);
      const startVal = pendingStart !== null ? pendingStart : Math.max(0, endVal - minSilenceSec);
      silences.push({ start: startVal, end: endVal });
      pendingStart = null;
    }
  }

  // Build active audio spans by actively stripping leading, internal, and trailing silences
  const padSec = 0.15;
  let audioStart = 0;
  let audioEnd = totalDuration;
  const internalSilences: Array<{ start: number; end: number }> = [];

  for (const s of silences) {
    if (s.start <= 1.0) {
      audioStart = Math.max(audioStart, Math.max(0, s.end - padSec));
      continue;
    }
    if (totalDuration > 0 && s.end >= totalDuration - 1.5) {
      audioEnd = Math.min(audioEnd, Math.min(totalDuration, s.start + padSec));
      continue;
    }
    internalSilences.push(s);
  }

  const rawSpans: Array<{ start: number; end: number }> = [];
  let cursor = audioStart;

  for (const s of internalSilences) {
    const segEnd = Math.min(audioEnd, s.start + padSec);
    if (segEnd - cursor >= minTrackSec) {
      rawSpans.push({
        start: Number(cursor.toFixed(2)),
        end: Number(segEnd.toFixed(2)),
      });
      cursor = Math.max(cursor, s.end - padSec);
    }
  }

  if (totalDuration > 0 && audioEnd - cursor > 0.5) {
    if (audioEnd - cursor < minTrackSec && rawSpans.length > 0) {
      rawSpans[rawSpans.length - 1].end = Number(audioEnd.toFixed(2));
    } else {
      rawSpans.push({
        start: Number(cursor.toFixed(2)),
        end: Number(audioEnd.toFixed(2)),
      });
    }
  }

  const baseName = path.basename(options.filePath, path.extname(options.filePath));
  const segments: SuggestedSegment[] = rawSpans
    .filter((sp) => sp.end - sp.start > 0.5)
    .map((sp, idx) => ({
      id: `seg-${idx + 1}-${Date.now()}`,
      name: `${baseName} - Bài ${String(idx + 1).padStart(2, '0')}`,
      start: sp.start,
      end: sp.end,
      duration: Number((sp.end - sp.start).toFixed(2)),
    }));

  // If no internal silences detected, return 1 trimmed segment
  if (segments.length === 0 && totalDuration > 0) {
    const s = Number(audioStart.toFixed(2));
    const e = Number(Math.max(audioStart + 0.5, audioEnd).toFixed(2));
    segments.push({
      id: `seg-1-${Date.now()}`,
      name: `${baseName} - Bài 01`,
      start: s,
      end: e,
      duration: Number((e - s).toFixed(2)),
    });
  }

  return {
    duration: totalDuration,
    segments,
    silenceCount: silences.length,
    usedMethod: 'silence',
  };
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

function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 120) || 'audio_part';
}

function buildMp3FileName(name: string, fallbackIndex: number): string {
  const safeName = sanitizeFilename(name || `part_${fallbackIndex}`);
  return safeName.toLowerCase().endsWith('.mp3') ? safeName : `${safeName}.mp3`;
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

    const effects = seg.effects ?? request.effects;
    const eqPreset = effects?.eqPreset ?? 'flat';
    const fadeIn = Math.max(0, Number(effects?.fadeInSec) || 0);
    const fadeOut = Math.max(0, Number(effects?.fadeOutSec) || 0);
    const speed = Number(effects?.speed) || 1;
    const volumeMode = effects?.volumeMode ?? 'normal';
    const voiceFilter = effects?.voiceFilter ?? 'none';
    const hasEffects =
      eqPreset !== 'flat' ||
      fadeIn > 0 ||
      fadeOut > 0 ||
      Math.abs(speed - 1) > 0.01 ||
      volumeMode !== 'normal' ||
      voiceFilter !== 'none';

    if (!hasEffects) {
      await runFfmpeg([
        '-hide_banner',
        '-y',
        '-ss',
        String(seg.start),
        '-to',
        String(seg.end),
        '-i',
        request.filePath,
        '-map',
        '0:a:0',
        '-c',
        'copy',
        outPath,
      ]);
    } else {
      const filters: string[] = [];

      // 1. Voice & Noise filters
      if (voiceFilter === 'denoise') {
        filters.push('afftdn=nf=-25');
      } else if (voiceFilter === 'karaoke') {
        filters.push('stereotools=mlev=0.05');
      } else if (voiceFilter === 'radio') {
        filters.push('highpass=f=300', 'lowpass=f=3000');
      } else if (voiceFilter === 'underwater') {
        filters.push('lowpass=f=500');
      }

      // 2. 10-Band EQ Presets (Apple Music / iTunes standard curves)
      const eqGains = EQ_PRESET_GAINS[eqPreset];
      if (eqGains) {
        for (let b = 0; b < EQ_FREQUENCIES.length; b++) {
          const g = eqGains[b];
          if (g !== 0) {
            filters.push(`equalizer=f=${EQ_FREQUENCIES[b]}:t=q:w=1.4:g=${g}`);
          }
        }
      }

      // 3. Volume & Normalization
      if (volumeMode === 'boost-low') {
        filters.push('volume=3dB');
      } else if (volumeMode === 'boost-high') {
        filters.push('volume=6dB');
      } else if (volumeMode === 'soft') {
        filters.push('volume=-3dB');
      } else if (volumeMode === 'normalize') {
        filters.push('loudnorm=I=-14:TP=-1.5:LRA=11');
      }

      // 4. Speed
      if (Math.abs(speed - 1) > 0.01) {
        const clampedSpeed = Math.max(0.5, Math.min(2.0, speed));
        filters.push(`atempo=${clampedSpeed}`);
      }

      // 5. Fade In / Fade Out
      const rawDuration = seg.end - seg.start;
      const outDuration = Math.abs(speed - 1) > 0.01 ? rawDuration / speed : rawDuration;

      if (fadeIn > 0) {
        const d = Math.min(fadeIn, outDuration / 2);
        filters.push(`afade=t=in:st=0:d=${d.toFixed(2)}`);
      }
      if (fadeOut > 0) {
        const d = Math.min(fadeOut, outDuration / 2);
        const startFadeOut = Math.max(0, outDuration - d);
        filters.push(`afade=t=out:st=${startFadeOut.toFixed(2)}:d=${d.toFixed(2)}`);
      }

      await runFfmpeg([
        '-hide_banner',
        '-y',
        '-ss',
        String(seg.start),
        '-to',
        String(seg.end),
        '-i',
        request.filePath,
        '-map',
        '0:a:0',
        '-af',
        filters.join(','),
        '-c:a',
        'libmp3lame',
        '-b:a',
        '192k',
        outPath,
      ]);
    }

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
      const lines = request.filePaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`);
      fs.writeFileSync(listFile, lines.join('\n'), 'utf8');

      await runFfmpeg([
        '-hide_banner',
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        listFile,
        '-c',
        'copy',
        outPath,
      ]);
      return outPath;
    } finally {
      fs.rmSync(listFile, { force: true });
    }
  }

  // Normalize mode (safe across mixed sample rates/bitrates, supports silence gap)
  const args: string[] = ['-hide_banner', '-y'];
  for (const p of request.filePaths) {
    args.push('-i', p);
  }

  const filterParts: string[] = [];
  const concatInputs: string[] = [];

  for (let i = 0; i < request.filePaths.length; i++) {
    filterParts.push(`[${i}:a]aformat=sample_rates=44100:channel_layouts=stereo[a${i}]`);
    concatInputs.push(`[a${i}]`);
    if (gap > 0 && i < request.filePaths.length - 1) {
      filterParts.push(
        `anullsrc=r=44100:cl=stereo,atrim=0:${gap}[g${i}]`
      );
      concatInputs.push(`[g${i}]`);
    }
  }

  const totalStreams = concatInputs.length;
  filterParts.push(`${concatInputs.join('')}concat=n=${totalStreams}:v=0:a=1[outa]`);

  args.push(
    '-filter_complex',
    filterParts.join(';'),
    '-map',
    '[outa]',
    '-c:a',
    'libmp3lame',
    '-b:a',
    '192k',
    outPath
  );

  await runFfmpeg(args);
  return outPath;
}
