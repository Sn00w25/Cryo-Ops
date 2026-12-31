import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { build as esbuild } from 'esbuild';

const rootDir = process.cwd();
const outDir = path.join(rootDir, 'portable-build');
const appOutDir = path.join(outDir, 'app');
const distSrcDir = path.join(rootDir, 'dist');
const distOutDir = path.join(appOutDir, 'dist');

function readRootManifest() {
  const manifestPath = path.join(rootDir, 'version.json');
  if (fs.existsSync(manifestPath)) {
    return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  }
  return { name: 'Cryo Ops', version: '1.0.0', defaultRepo: '' };
}

const rootManifest = readRootManifest();
const version = (process.env.RELEASE_VERSION || rootManifest.version || '1.0.0')
  .trim()
  .replace(/^v/i, '');
const defaultRepo = (process.env.GITHUB_REPOSITORY || rootManifest.defaultRepo || '').trim();

console.log(`[Cryo Ops] Baue Portable-Paket v${version} (Repo: ${defaultRepo || 'manuell'})…`);

// 1. Build frontend via Vite
execFileSync(process.execPath, [path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], {
  cwd: rootDir,
  stdio: 'inherit',
});

// 2. Prepare clean staging directory
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(appOutDir, { recursive: true });

// 3. Bundle Express + SQLite backend into a single standalone CJS file (zero node_modules required)
await esbuild({
  entryPoints: [path.join(rootDir, 'server.ts')],
  outfile: path.join(appOutDir, 'server.cjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  minify: false,
  sourcemap: false,
  external: ['vite', 'node:sqlite'],
  define: {
    'process.env.NODE_ENV': '"production"',
  },
});

// 4. Copy built frontend into portable-build/app/dist (excluding unused uploaded media)
fs.cpSync(distSrcDir, distOutDir, { recursive: true });
fs.rmSync(path.join(distOutDir, 'src'), { recursive: true, force: true });
fs.rmSync(path.join(distOutDir, 'assets', 'aistudio'), { recursive: true, force: true });

// 4b. Copy all bundled EVE SDE seed files (marketplace, stargates, industry/PI) into portable app/sde-data
const requiredSdeFiles = [
  'market-sde-seed.json.gz',
  'stargate-graph.json.gz',
  'industry-sde.json.gz',
];
const sdeDataSrcDir = path.join(rootDir, 'server', 'sde-data');
const appSdeDir = path.join(appOutDir, 'sde-data');
fs.mkdirSync(appSdeDir, { recursive: true });
for (const file of requiredSdeFiles) {
  const srcPath = path.join(sdeDataSrcDir, file);
  if (!fs.existsSync(srcPath)) {
    throw new Error(`[Cryo Ops] Pflicht-SDE-Datei fehlt: ${srcPath}`);
  }
  fs.copyFileSync(srcPath, path.join(appSdeDir, file));
}

// 5. Write version manifest inside app/
const appManifest = {
  name: 'Cryo Ops',
  version,
  defaultRepo,
};
fs.writeFileSync(
  path.join(appOutDir, 'version.json'),
  `${JSON.stringify(appManifest, null, 2)}\n`,
  'utf8',
);

// 6. Generate crisp multi-size Windows ICO (16x16, 32x32, 48x48) for Cryo Ops.exe
function createCryoOpsIconBuffer() {
  const sizes = [16, 32, 48];

  const renderRgba = (size) => {
    const pixels = new Uint8Array(size * size * 4);
    const setPx = (x, y, r, g, b, a) => {
      if (x < 0 || y < 0 || x >= size || y >= size) return;
      const idx = (y * size + x) * 4;
      const alpha = a / 255;
      const inv = 1 - alpha;
      pixels[idx] = Math.round(r * alpha + pixels[idx] * inv);
      pixels[idx + 1] = Math.round(g * alpha + pixels[idx + 1] * inv);
      pixels[idx + 2] = Math.round(b * alpha + pixels[idx + 2] * inv);
      pixels[idx + 3] = Math.min(255, Math.round(a + pixels[idx + 3] * inv));
    };

    const half = (size - 1) / 2;
    const radius = size * 0.22;
    const pad = size * 0.04;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        // Signed distance to rounded square background
        const dx = Math.abs(x - half) - (half - pad - radius);
        const dy = Math.abs(y - half) - (half - pad - radius);
        const dist = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - radius;

        if (dist <= 0.6) {
          const edgeAlpha = dist < -0.5 ? 255 : Math.max(0, Math.min(255, Math.round((0.6 - dist) * 230)));
          const grad = y / size;
          // Deep obsidian gradient with subtle ice-blue border
          const isBorder = dist > -Math.max(1.2, size * 0.055);
          if (isBorder) {
            setPx(x, y, 147, 197, 253, Math.round(edgeAlpha * 0.55));
          } else {
            const bgR = Math.round(13 + grad * 9);
            const bgG = Math.round(17 + grad * 11);
            const bgB = Math.round(25 + grad * 15);
            setPx(x, y, bgR, bgG, bgB, edgeAlpha);
          }
        }

        // Geometric Cryo Ops crystal diamond + inner violet/ice core
        const nx = (x - half) / (size * 0.34);
        const ny = (y - half) / (size * 0.34);
        const diamond = Math.abs(nx) + Math.abs(ny);
        if (diamond <= 1.04) {
          const alpha = diamond < 0.9 ? 255 : Math.max(0, Math.min(255, Math.round((1.04 - diamond) * 1800)));
          if (diamond < 0.42) {
            // Luminous cryo core
            setPx(x, y, 224, 242, 254, alpha);
          } else if (nx < 0) {
            // Left ice-blue facet
            setPx(x, y, 147, 197, 253, alpha);
          } else {
            // Right soft-violet facet
            setPx(x, y, 196, 181, 253, alpha);
          }
        }
      }
    }
    return pixels;
  };

  const makeDibEntry = (size) => {
    const rgba = renderRgba(size);
    const headerSize = 40;
    const xorSize = size * size * 4;
    const maskRowBytes = Math.ceil(size / 32) * 4;
    const andSize = maskRowBytes * size;
    const buf = Buffer.alloc(headerSize + xorSize + andSize);

    buf.writeUInt32LE(headerSize, 0);
    buf.writeInt32LE(size, 4);
    buf.writeInt32LE(size * 2, 8); // ICO DIB height includes XOR + AND mask
    buf.writeUInt16LE(1, 12); // planes
    buf.writeUInt16LE(32, 14); // 32bpp BGRA
    buf.writeUInt32LE(0, 16); // BI_RGB
    buf.writeUInt32LE(xorSize + andSize, 20);

    // Bottom-up BGRA pixels
    let offset = headerSize;
    for (let y = size - 1; y >= 0; y--) {
      for (let x = 0; x < size; x++) {
        const src = (y * size + x) * 4;
        buf[offset++] = rgba[src + 2]; // B
        buf[offset++] = rgba[src + 1]; // G
        buf[offset++] = rgba[src];     // R
        buf[offset++] = rgba[src + 3]; // A
      }
    }

    // AND mask (1 bit per pixel, 1 = transparent when alpha == 0)
    const andBase = headerSize + xorSize;
    for (let y = size - 1; y >= 0; y--) {
      const rowOffset = andBase + (size - 1 - y) * maskRowBytes;
      for (let x = 0; x < size; x++) {
        const a = rgba[(y * size + x) * 4 + 3];
        if (a < 16) {
          buf[rowOffset + (x >> 3)] |= 0x80 >> (x & 7);
        }
      }
    }

    return buf;
  };

  const images = sizes.map((size) => ({ size, data: makeDibEntry(size) }));
  const dirHeader = Buffer.alloc(6 + images.length * 16);
  dirHeader.writeUInt16LE(0, 0);
  dirHeader.writeUInt16LE(1, 2); // Type 1 = ICO
  dirHeader.writeUInt16LE(images.length, 4);

  let dataOffset = dirHeader.length;
  images.forEach((img, idx) => {
    const pos = 6 + idx * 16;
    dirHeader[pos] = img.size >= 256 ? 0 : img.size;
    dirHeader[pos + 1] = img.size >= 256 ? 0 : img.size;
    dirHeader[pos + 2] = 0;
    dirHeader[pos + 3] = 0;
    dirHeader.writeUInt16LE(1, pos + 4);
    dirHeader.writeUInt16LE(32, pos + 6);
    dirHeader.writeUInt32LE(img.data.length, pos + 8);
    dirHeader.writeUInt32LE(dataOffset, pos + 12);
    dataOffset += img.data.length;
  });

  return Buffer.concat([dirHeader, ...images.map((img) => img.data)]);
}

fs.writeFileSync(path.join(outDir, 'cryo-ops.ico'), createCryoOpsIconBuffer());

// 7. Write fallback batch launcher (kept for diagnostics if needed)
const startBat = [
  '@echo off',
  'chcp 65001 >nul',
  'title Cryo Ops',
  'setlocal EnableDelayedExpansion',
  '',
  'set "CRYO_OPS_HOME=%~dp0"',
  'if "%CRYO_OPS_HOME:~-1%"=="\\" set "CRYO_OPS_HOME=%CRYO_OPS_HOME:~0,-1%"',
  'set "CRYO_OPS_PORTABLE=1"',
  'set "CRYO_OPS_APP_DIR=%CRYO_OPS_HOME%\\app"',
  'set "NODE_ENV=production"',
  'set "PORT=3000"',
  'set "FIRST_START=1"',
  '',
  'if not exist "%CRYO_OPS_HOME%\\runtime\\node.exe" (',
  '  echo [Cryo Ops] Fehler: runtime\\node.exe wurde nicht gefunden.',
  '  echo Bitte das komplette Cryo-Ops-Windows-Portable.zip entpacken.',
  '  pause',
  '  exit /b 1',
  ')',
  '',
  ':run_loop',
  'if exist "%CRYO_OPS_HOME%\\app-next\\server.cjs" (',
  '  echo [Cryo Ops] Installiere heruntergeladenes Update...',
  '  if exist "%CRYO_OPS_HOME%\\app-prev" rmdir /s /q "%CRYO_OPS_HOME%\\app-prev"',
  '  if exist "%CRYO_OPS_HOME%\\app" move /y "%CRYO_OPS_HOME%\\app" "%CRYO_OPS_HOME%\\app-prev" >nul',
  '  move /y "%CRYO_OPS_HOME%\\app-next" "%CRYO_OPS_HOME%\\app" >nul',
  '  if errorlevel 1 (',
  '    echo [Cryo Ops] Update konnte nicht verschoben werden - stelle vorherige Version wieder her...',
  '    if exist "%CRYO_OPS_HOME%\\app-prev" move /y "%CRYO_OPS_HOME%\\app-prev" "%CRYO_OPS_HOME%\\app" >nul',
  '  ) else (',
  '    echo [Cryo Ops] Update erfolgreich uebernommen.',
  '  )',
  ')',
  '',
  'if "%FIRST_START%"=="1" (',
  '  set "FIRST_START=0"',
  '  echo [Cryo Ops] Starte lokalen Server auf http://127.0.0.1:%PORT% ...',
  '  start "" cmd /c "timeout /t 2 /nobreak >nul & start "" "http://127.0.0.1:%PORT%""',
  ')',
  '',
  '"%CRYO_OPS_HOME%\\runtime\\node.exe" --no-warnings "%CRYO_OPS_HOME%\\app\\server.cjs"',
  'set "EXIT_CODE=!ERRORLEVEL!"',
  '',
  'if "!EXIT_CODE!"=="42" (',
  '  echo [Cryo Ops] Starte nach Update neu...',
  '  timeout /t 2 /nobreak >nul',
  '  goto run_loop',
  ')',
  '',
  'if not "!EXIT_CODE!"=="0" (',
  '  echo.',
  '  echo [Cryo Ops] Server wurde mit Fehlercode !EXIT_CODE! beendet.',
  '  pause',
  ')',
  'endlocal',
].join('\r\n');

fs.writeFileSync(path.join(outDir, 'Cryo-Ops-Start.bat'), `${startBat}\r\n`, 'utf8');

// 8. Write short German README for end users
const readmeTxt = [
  'Cryo Ops - EVE Online Fleet Loot & Market Dashboard (Windows Portable)',
  '======================================================================',
  '',
  '1. Erststart (keine Installation noetig):',
  '   - Diesen Ordner an einen beliebigen Ort auf deinem PC legen',
  '     (z. B. C:\\Games\\Cryo Ops\\).',
  '   - Doppelklick auf "Cryo Ops.exe".',
  '   - Der Browser oeffnet Cryo Ops automatisch unter http://127.0.0.1:3000.',
  '   - Hinweis bei Windows SmartScreen (einmalig beim allerersten Start):',
  '     Auf "Weitere Informationen" -> "Trotzdem ausfuehren" klicken.',
  '',
  '2. Cryo Ops beenden:',
  '   - Entweder direkt im Browser oben rechts auf "Beenden" klicken,',
  '   - ODER unten rechts in der Windows-Taskleiste (neben der Uhr) per',
  '     Rechtsklick auf das Cryo-Ops-Symbol -> "Cryo Ops beenden".',
  '',
  '3. Updates direkt in der App:',
  '   - Sobald eine neue Version veroeffentlicht wird, erscheint oben rechts',
  '     in Cryo Ops der Button "Update v...".',
  '   - Ein Klick auf "Jetzt aktualisieren" laedt das Update automatisch und',
  '     startet Cryo Ops im Hintergrund neu.',
  '',
  '4. Deine lokalen Daten bleiben immer erhalten:',
  '   - data\\           -> Lokale Preis- & Session-Datenbank (SQLite)',
  '   - imported-logs\\  -> Archivierte Fleet-Logs',
  '   - watch-inbox\\    -> Lokaler Eingangsordner (falls kein EVE-Ordner gesetzt)',
  '   Bei einem Update wird ausschliesslich der Ordner app\\ ersetzt.',
].join('\r\n');

fs.writeFileSync(path.join(outDir, 'Cryo-Ops-README.txt'), `${readmeTxt}\r\n`, 'utf8');

console.log(`[Cryo Ops] Fertig: ${outDir}`);
