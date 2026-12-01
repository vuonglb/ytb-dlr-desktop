import type {
  AudioEffectsOptions,
  AudioFileInfo,
  DetectSegmentsOptions,
  DetectSegmentsResult,
  JoinMp3Request,
  SplitSegmentInput,
  SplitSegmentsRequest,
} from './types';

export interface AudioBytes {
  name: string;
  data: Uint8Array;
}

export type RuntimeDetectOptions = Omit<DetectSegmentsOptions, 'filePath'>;

export type RuntimeSplitRequest = Omit<SplitSegmentsRequest, 'filePath' | 'outputDir' | 'conflictMode'>;

export type RuntimeJoinRequest = Omit<JoinMp3Request, 'filePaths' | 'outputDir'>;

export interface AudioRuntime {
  probe(input: AudioBytes): Promise<AudioFileInfo>;
  histogram(input: AudioBytes, bars?: number): Promise<number[]>;
  detectSegments(input: AudioBytes, options: RuntimeDetectOptions): Promise<DetectSegmentsResult>;
  split(input: AudioBytes, request: RuntimeSplitRequest): Promise<AudioBytes[]>;
  join(inputs: AudioBytes[], request: RuntimeJoinRequest): Promise<AudioBytes>;
}

export type { AudioEffectsOptions, SplitSegmentInput };
