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

// 6. Write Windows Portable launcher with safe exit-code-42 update swap & rollback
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

// 7. Write short German README for end users
const readmeTxt = [
  'Cryo Ops - EVE Online Fleet Loot & Market Dashboard (Windows Portable)',
  '======================================================================',
  '',
  '1. Erststart (keine Installation noetig):',
  '   - Diesen Ordner an einen beliebigen Ort auf deinem PC legen',
  '     (z. B. C:\\Games\\Cryo Ops\\).',
  '   - Doppelklick auf "Cryo-Ops-Start.bat".',
  '   - Der Browser oeffnet Cryo Ops automatisch unter http://127.0.0.1:3000.',
  '',
  '2. Updates direkt in der App:',
  '   - Sobald eine neue Version veroeffentlicht wird, erscheint oben rechts',
  '     in Cryo Ops der Button "Update v...".',
  '   - Ein Klick auf "Jetzt aktualisieren" laedt das Update automatisch und',
  '     startet Cryo Ops neu.',
  '',
  '3. Deine lokalen Daten bleiben immer erhalten:',
  '   - data\\           -> Lokale Preis- & Session-Datenbank (SQLite)',
  '   - imported-logs\\  -> Archivierte Fleet-Logs',
  '   - watch-inbox\\    -> Lokaler Eingangsordner (falls kein EVE-Ordner gesetzt)',
  '   Bei einem Update wird ausschliesslich der Ordner app\\ ersetzt.',
].join('\r\n');

fs.writeFileSync(path.join(outDir, 'Cryo-Ops-README.txt'), `${readmeTxt}\r\n`, 'utf8');

console.log(`[Cryo Ops] Fertig: ${outDir}`);
