import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildJoinFastArgs,
  buildJoinNormalizeArgs,
  buildSplitArgs,
} from '../../electron/audio/ffmpeg/args';
import {
  detectChaptersFromMetadata,
  detectSilenceFromStderr,
} from '../../electron/audio/ffmpeg/parse';
import { histogramFromPcm } from '../../electron/audio/pcm/histogram';

const fixtures = path.join(process.cwd(), 'test/fixtures');

describe('split and join argv', () => {
  it('copies audio when the segment has no effects', () => {
    expect(
      buildSplitArgs('song.mp3', 'out.mp3', { start: 12.5, end: 40 })
    ).toMatchInlineSnapshot(`
      [
        "-hide_banner",
        "-y",
        "-ss",
        "12.5",
        "-to",
        "40",
        "-i",
        "song.mp3",
        "-map",
        "0:a:0",
        "-c",
        "copy",
        "out.mp3",
      ]
    `);
  });

  it('re-encodes at 192k when the segment has EQ and fade', () => {
    const args = buildSplitArgs(
      'song.mp3',
      'out.mp3',
      { start: 10, end: 30 },
      {
        eqPreset: 'pop',
        fadeInSec: 1,
        fadeOutSec: 2,
        speed: 1,
        volumeMode: 'normal',
        voiceFilter: 'none',
      }
    );
    expect(args).toContain('-c:a');
    expect(args).toContain('libmp3lame');
    expect(args).toContain('192k');
    expect(args).toMatchInlineSnapshot(`
      [
        "-hide_banner",
        "-y",
        "-ss",
        "10",
        "-to",
        "30",
        "-i",
        "song.mp3",
        "-map",
        "0:a:0",
        "-af",
        "equalizer=f=32:t=q:w=1.4:g=-1.5,equalizer=f=64:t=q:w=1.4:g=-1,equalizer=f=250:t=q:w=1.4:g=2,equalizer=f=500:t=q:w=1.4:g=4,equalizer=f=1000:t=q:w=1.4:g=4,equalizer=f=2000:t=q:w=1.4:g=2,equalizer=f=8000:t=q:w=1.4:g=-1,equalizer=f=16000:t=q:w=1.4:g=-1.5,afade=t=in:st=0:d=1.00,afade=t=out:st=18.00:d=2.00",
        "-c:a",
        "libmp3lame",
        "-b:a",
        "192k",
        "out.mp3",
      ]
    `);
  });

  it('joins with the concat demuxer when the join is fast and has no gap', () => {
    expect(buildJoinFastArgs('list.txt', 'merged.mp3')).toMatchInlineSnapshot(`
      [
        "-hide_banner",
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        "list.txt",
        "-c",
        "copy",
        "merged.mp3",
      ]
    `);
  });

  it('joins with filter_complex when there is a gap', () => {
    expect(buildJoinNormalizeArgs(['a.mp3', 'b.mp3'], 1, 'merged.mp3')).toMatchInlineSnapshot(`
      [
        "-hide_banner",
        "-y",
        "-i",
        "a.mp3",
        "-i",
        "b.mp3",
        "-filter_complex",
        "[0:a]aformat=sample_rates=44100:channel_layouts=stereo[a0];anullsrc=r=44100:cl=stereo,atrim=0:1[g0];[1:a]aformat=sample_rates=44100:channel_layouts=stereo[a1];[a0][g0][a1]concat=n=3:v=0:a=1[outa]",
        "-map",
        "[outa]",
        "-c:a",
        "libmp3lame",
        "-b:a",
        "192k",
        "merged.mp3",
      ]
    `);
  });
});

describe('parsers', () => {
  it('reads chapter start, end, and name from ffmetadata', () => {
    const text = readFileSync(path.join(fixtures, 'chapters.ffmeta'), 'utf8');
    const result = detectChaptersFromMetadata(text, 60, 'Liveshow');
    expect(result.segments.map((segment) => ({
      name: segment.name,
      start: segment.start,
      end: segment.end,
    }))).toEqual([
      { name: 'Mo dau', start: 0, end: 10 },
      { name: 'Dem mua', start: 10, end: 25 },
    ]);
  });

  it('counts silence spans from a saved stderr fixture', () => {
    const stderr = readFileSync(path.join(fixtures, 'silence.stderr.txt'), 'utf8');
    const result = detectSilenceFromStderr(
      stderr,
      { minSilenceSec: 1.8, minTrackSec: 15 },
      'tone'
    );
    expect(result.segments).toHaveLength(2);
  });
});

describe('histogram', () => {
  it('returns one bar per requested slot, each between 0.05 and 1', () => {
    const bars = 8;
    const samplesPerBar = 100;
    const raw = Buffer.alloc(bars * samplesPerBar * 2);
    for (let i = 0; i < bars * samplesPerBar; i++) {
      raw.writeInt16LE(16384, i * 2);
    }
    const peaks = histogramFromPcm(raw, bars);
    expect(peaks).toHaveLength(bars);
    expect(peaks.every((value) => value >= 0.05 && value <= 1)).toBe(true);
    expect(peaks.every((value) => value === 1)).toBe(true);
  });
});
