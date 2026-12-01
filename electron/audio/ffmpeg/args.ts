import { EQ_FREQUENCIES, EQ_PRESET_GAINS } from '../eq';
import type { AudioEffectsOptions } from '../types';

export function buildSplitArgs(
  inputPath: string,
  outputPath: string,
  segment: { start: number; end: number },
  effects?: AudioEffectsOptions
): string[] {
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
    return [
      '-hide_banner',
      '-y',
      '-ss',
      String(segment.start),
      '-to',
      String(segment.end),
      '-i',
      inputPath,
      '-map',
      '0:a:0',
      '-c',
      'copy',
      outputPath,
    ];
  }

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
  const rawDuration = segment.end - segment.start;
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

  return [
    '-hide_banner',
    '-y',
    '-ss',
    String(segment.start),
    '-to',
    String(segment.end),
    '-i',
    inputPath,
    '-map',
    '0:a:0',
    '-af',
    filters.join(','),
    '-c:a',
    'libmp3lame',
    '-b:a',
    '192k',
    outputPath,
  ];
}

export function buildProbeArgs(inputPath: string): string[] {
  return ['-hide_banner', '-i', inputPath];
}

export function buildPcmArgs(inputPath: string, sampleRate: number): string[] {
  return [
    '-hide_banner',
    '-v',
    'error',
    '-i',
    inputPath,
    '-ac',
    '1',
    '-ar',
    String(sampleRate),
    '-f',
    's16le',
    '-',
  ];
}

export function buildMetadataArgs(inputPath: string): string[] {
  return ['-hide_banner', '-v', 'error', '-i', inputPath, '-f', 'ffmetadata', '-'];
}

export function buildSilenceDetectArgs(
  inputPath: string,
  noiseDb: number,
  minSilenceSec: number
): string[] {
  return [
    '-hide_banner',
    '-i',
    inputPath,
    '-af',
    `silencedetect=noise=${noiseDb}dB:d=${minSilenceSec}`,
    '-f',
    'null',
    '-',
  ];
}

export function buildConcatFileList(filePaths: string[]): string {
  return filePaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n');
}

export function buildJoinFastArgs(listFile: string, outputPath: string): string[] {
  return [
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
    outputPath,
  ];
}

export function buildJoinNormalizeArgs(
  filePaths: string[],
  gapSeconds: number,
  outputPath: string
): string[] {
  const gap = Math.max(0, Number(gapSeconds) || 0);
  const args: string[] = ['-hide_banner', '-y'];
  for (const p of filePaths) {
    args.push('-i', p);
  }

  const filterParts: string[] = [];
  const concatInputs: string[] = [];

  for (let i = 0; i < filePaths.length; i++) {
    filterParts.push(`[${i}:a]aformat=sample_rates=44100:channel_layouts=stereo[a${i}]`);
    concatInputs.push(`[a${i}]`);
    if (gap > 0 && i < filePaths.length - 1) {
      filterParts.push(`anullsrc=r=44100:cl=stereo,atrim=0:${gap}[g${i}]`);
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
    outputPath
  );
  return args;
}
