export function histogramFromPcm(raw: Buffer, bars = 140): number[] {
  const totalSamples = Math.floor(raw.length / 2);
  if (totalSamples < bars) {
    return [];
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
    return new Array(bars).fill(0.1);
  }

  return peaks.map((p) => Number(Math.max(0.05, Math.min(1, p / maxPeak)).toFixed(3)));
}
