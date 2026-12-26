import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const outDir = path.join(rootDir, 'dist-electron');
const buildAssetsDir = path.join(rootDir, 'build');
const sourceIconsDir = path.join(rootDir, 'electron', 'assets');

fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(buildAssetsDir, { recursive: true });

for (const iconFile of ['icon.ico', 'icon.png']) {
  const srcPath = path.join(sourceIconsDir, iconFile);
  const destPath = path.join(buildAssetsDir, iconFile);
  if (fs.existsSync(srcPath)) {
    fs.copyFileSync(srcPath, destPath);
  }
}

console.log('[build:electron] Bundling Electron main process, preload bridge, and production server...');

await Promise.all([
  // 1. Electron Main Process (CJS for Electron main compatibility)
  build({
    entryPoints: [path.join(rootDir, 'electron', 'main.ts')],
    outfile: path.join(outDir, 'main.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    sourcemap: false,
    external: ['electron', 'electron-updater'],
  }),

  // 2. Electron Preload Bridge (CJS required for sandboxed preload)
  build({
    entryPoints: [path.join(rootDir, 'electron', 'preload.ts')],
    outfile: path.join(outDir, 'preload.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    sourcemap: false,
    external: ['electron'],
  }),

  // 3. Embedded RiparaDesk Express/WebSocket/SQLite Server (ESM, Node 22 built-in node:sqlite)
  build({
    entryPoints: [path.join(rootDir, 'server.ts')],
    outfile: path.join(outDir, 'server.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    sourcemap: false,
    banner: {
      js: [
        "import { createRequire as __createRequire } from 'node:module';",
        "import { fileURLToPath as __fileURLToPath } from 'node:url';",
        "import { dirname as __pathDirname } from 'node:path';",
        "const require = __createRequire(import.meta.url);",
        "const __filename = __fileURLToPath(import.meta.url);",
        "const __dirname = __pathDirname(__filename);",
      ].join(' '),
    },
    external: ['vite', 'electron', 'electron-updater'],
  }),
]);

console.log('[build:electron] Build completed in dist-electron/.');
