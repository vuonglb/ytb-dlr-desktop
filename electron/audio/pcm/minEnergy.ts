import type { DetectSegmentsResult, SuggestedSegment } from '../types';

export function segmentsFromMinEnergyPcm(
  raw: Buffer,
  options: {
    minTrackSec: number;
    minEnergyRatio: number;
    totalDuration: number;
    baseName: string;
  }
): DetectSegmentsResult {
  const minTrackSec = options.minTrackSec;
  const minEnergyRatio = options.minEnergyRatio;
  const sampleRate = 1000;
  const windowSec = 0.5;
  const windowSamples = Math.round(sampleRate * windowSec);
  const totalDuration = options.totalDuration;
  const baseName = options.baseName;

  const totalSamples = Math.floor(raw.length / 2);
  const effectiveDuration = totalDuration > 0 ? totalDuration : totalSamples / sampleRate;
  const numWindows = Math.floor(totalSamples / windowSamples);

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
