export function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 120) || 'audio_part';
}

export function buildMp3FileName(name: string, fallbackIndex: number): string {
  const safeName = sanitizeFilename(name || `part_${fallbackIndex}`);
  return safeName.toLowerCase().endsWith('.mp3') ? safeName : `${safeName}.mp3`;
}
