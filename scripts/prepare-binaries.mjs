import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const isWin = process.platform === 'win32';
const binDir = path.resolve('resources/bin');

fs.mkdirSync(binDir, { recursive: true });

// 1. Download standalone yt-dlp for the current OS
if (isWin) {
  const ytDlpWinZipUrl =
    'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_win.zip';
  const zipPath = path.join(binDir, 'yt-dlp_win.zip');
  const ytDlpDir = path.join(binDir, 'yt-dlp-dir');
  console.log('Downloading standalone yt-dlp_win.zip...');
  const res = await fetch(ytDlpWinZipUrl, { redirect: 'follow' });
  if (!res.ok) {
    throw new Error(`Failed to download yt-dlp_win.zip: HTTP ${res.status}`);
  }
  fs.writeFileSync(zipPath, Buffer.from(await res.arrayBuffer()));
  fs.rmSync(ytDlpDir, { recursive: true, force: true });
  fs.mkdirSync(ytDlpDir, { recursive: true });
  try {
    execFileSync('tar.exe', ['-xf', zipPath, '-C', ytDlpDir], { windowsHide: true });
  } catch {
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Expand-Archive -LiteralPath $env:YT_ZIP_SRC -DestinationPath $env:YT_ZIP_DST -Force',
      ],
      {
        windowsHide: true,
        env: { ...process.env, YT_ZIP_SRC: zipPath, YT_ZIP_DST: ytDlpDir },
      }
    );
  }
  fs.rmSync(zipPath, { force: true });
  fs.rmSync(path.join(binDir, 'yt-dlp.exe'), { force: true });
  const ytDlpTarget = path.join(ytDlpDir, 'yt-dlp.exe');
  if (!fs.existsSync(ytDlpTarget)) {
    throw new Error(`yt-dlp.exe not found in extracted archive: ${ytDlpTarget}`);
  }
  console.log('Extracted:', ytDlpDir);
} else {
  const ytDlpZipUrl =
    'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos.zip';
  const zipPath = path.join(binDir, 'yt-dlp_macos.zip');
  const ytDlpDir = path.join(binDir, 'yt-dlp-dir');
  console.log('Downloading standalone yt-dlp_macos.zip...');
  const res = await fetch(ytDlpZipUrl, { redirect: 'follow' });
  if (!res.ok) {
    throw new Error(`Failed to download yt-dlp_macos.zip: HTTP ${res.status}`);
  }
  fs.writeFileSync(zipPath, Buffer.from(await res.arrayBuffer()));
  fs.rmSync(ytDlpDir, { recursive: true, force: true });
  fs.mkdirSync(ytDlpDir, { recursive: true });
  execFileSync('/usr/bin/unzip', ['-q', '-o', zipPath, '-d', ytDlpDir]);
  fs.rmSync(zipPath, { force: true });
  fs.chmodSync(path.join(ytDlpDir, 'yt-dlp_macos'), 0o755);
  console.log('Extracted:', ytDlpDir);
}

// 2. Copy static ffmpeg from ffmpeg-static
const ffmpegStaticPath = require('ffmpeg-static');
if (!ffmpegStaticPath || !fs.existsSync(ffmpegStaticPath)) {
  throw new Error(
    'ffmpeg-static binary not found. Run: node node_modules/ffmpeg-static/install.js'
  );
}
const ffmpegTarget = path.join(binDir, isWin ? 'ffmpeg.exe' : 'ffmpeg');
fs.copyFileSync(ffmpegStaticPath, ffmpegTarget);
if (!isWin) {
  fs.chmodSync(ffmpegTarget, 0o755);
}
console.log('Saved:', ffmpegTarget);
