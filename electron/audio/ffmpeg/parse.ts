import type { DetectSegmentsResult, SuggestedSegment } from '../types';

export function parseDurationFromFfmpegStderr(stderr: string): number {
  const match = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!match) return 0;
  const hrs = Number.parseInt(match[1], 10);
  const mins = Number.parseInt(match[2], 10);
  const secs = Number.parseFloat(match[3]);
  return hrs * 3600 + mins * 60 + secs;
}

export function parseTimestampToSeconds(ts: string): number | null {
  const parts = ts.split(':').map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

export function extractTracklistFromMetadataText(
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

export function detectChaptersFromMetadata(
  ffmetadata: string,
  totalDuration: number,
  baseName: string
): DetectSegmentsResult {
  const blocks = ffmetadata.split('[CHAPTER]').slice(1);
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
  if (segments.length < 2 && ffmetadata) {
    const fromDescription = extractTracklistFromMetadataText(ffmetadata, totalDuration, baseName);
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

export function detectSilenceFromStderr(
  stderr: string,
  options: { minSilenceSec: number; minTrackSec: number },
  baseName: string
): DetectSegmentsResult {
  const minSilenceSec = options.minSilenceSec;
  const minTrackSec = options.minTrackSec;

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
