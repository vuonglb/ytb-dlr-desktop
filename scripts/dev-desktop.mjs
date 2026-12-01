import { execFileSync, spawn } from 'node:child_process';
import path from 'node:path';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';
const viteBin = path.resolve('node_modules', '.bin', isWin ? 'vite.cmd' : 'vite');
const electronBin = path.resolve('node_modules', '.bin', isWin ? 'electron.cmd' : 'electron');
const devUrl = 'http://localhost:5173';

execFileSync(npmCmd, ['run', 'build:electron'], { stdio: 'inherit', shell: isWin });

const viteProc = spawn(viteBin, [], {
  stdio: 'inherit',
  shell: isWin,
});

function cleanup() {
  if (!viteProc.killed) {
    viteProc.kill();
  }
}

process.on('SIGINT', () => {
  cleanup();
  process.exit(0);
});
process.on('SIGTERM', () => {
  cleanup();
  process.exit(0);
});

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry until Vite is listening
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Vite dev server did not start within ${timeoutMs}ms`);
}

try {
  await waitForServer(devUrl);
} catch (err) {
  cleanup();
  console.error((err).message);
  process.exit(1);
}

const electronProc = spawn(electronBin, ['.'], {
  stdio: 'inherit',
  shell: isWin,
  env: {
    ...process.env,
    VITE_DEV_SERVER_URL: devUrl,
  },
});

electronProc.on('close', (code) => {
  cleanup();
  process.exit(code ?? 0);
});
