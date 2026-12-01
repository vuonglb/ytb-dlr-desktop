import fs from 'node:fs';
import path from 'node:path';
import {
  buildMp3FileName,
  sanitizeFilename,
  type AudioBytes,
  type AudioEffectsOptions,
  type AudioFileInfo,
  type ConflictMode,
  type DetectMethod,
  type DetectSegmentsOptions as CoreDetectSegmentsOptions,
  type DetectSegmentsResult,
  type EqPreset,
  type JoinMp3Request as CoreJoinMp3Request,
  type SplitSegmentInput,
  type SplitSegmentsRequest as CoreSplitSegmentsRequest,
  type SuggestedSegment,
  type UsedDetectMethod,
  type VoiceFilterMode,
  type VolumeMode,
} from '@vuonglb/audio-core';

export type {
  AudioEffectsOptions,
  AudioFileInfo,
  ConflictMode,
  DetectMethod,
  DetectSegmentsResult,
  EqPreset,
  SplitSegmentInput,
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

export function readAudioBytes(filePath: string): AudioBytes {
  return {
    name: path.basename(filePath),
    data: fs.readFileSync(filePath),
  };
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

export function prepareSplitDir(request: SplitSegmentsRequest): void {
  if (!request.segments || request.segments.length === 0) {
    throw new Error('Chưa có đoạn nào được chọn để cắt.');
  }
  fs.mkdirSync(request.outputDir, { recursive: true });
  const conflictMode = request.conflictMode ?? 'error';
  if (conflictMode === 'error') {
    const duplicates = checkExistingMp3Files(
      request.outputDir,
      request.segments.map((segment) => segment.name)
    );
    if (duplicates.length > 0) {
      throw new Error(`File đã tồn tại trong thư mục lưu: ${duplicates.join(', ')}`);
    }
  }
}

export function splitOutputPath(request: SplitSegmentsRequest, index: number): string {
  const seg = request.segments[index];
  const fileName = buildMp3FileName(seg.name, index + 1);
  let outPath = path.join(request.outputDir, fileName);
  if ((request.conflictMode ?? 'error') === 'rename') {
    let counter = 1;
    while (fs.existsSync(outPath)) {
      const stem = fileName.replace(/\.mp3$/i, '');
      outPath = path.join(request.outputDir, `${stem} (${counter}).mp3`);
      counter++;
    }
  }
  return outPath;
}

export function prepareJoinOutput(request: JoinMp3Request): string {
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
  return outPath;
}

export function writeAudioBytes(filePath: string, data: Uint8Array): void {
  fs.writeFileSync(filePath, data);
}
