import { describe, expect, it } from 'vitest';
import { createNodeAudioRuntime } from '../../electron/ffmpegNode';

const silentBytes = new Uint8Array([0, 0, 0, 0]);

describe('node audio runtime', () => {
  it('returns duration 0 when the ffmpeg process cannot start', async () => {
    const runtime = createNodeAudioRuntime('/nonexistent/ffmpeg');
    const info = await runtime.probe({ name: 'tone.mp3', data: silentBytes });
    expect(info.duration).toBe(0);
  });

  it('returns an empty histogram when the ffmpeg process cannot start', async () => {
    const runtime = createNodeAudioRuntime('/nonexistent/ffmpeg');
    const peaks = await runtime.histogram({ name: 'tone.mp3', data: silentBytes }, 8);
    expect(peaks).toEqual([]);
  });
});
