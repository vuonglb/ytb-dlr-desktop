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
