import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const outDir = path.resolve('dist-electron');
fs.rmSync(outDir, { recursive: true, force: true });

await build({
  entryPoints: ['electron/main.ts', 'electron/preload.ts'],
  outdir: outDir,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['electron'],
  sourcemap: false,
  logLevel: 'info',
});
