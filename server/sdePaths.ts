import fs from 'node:fs';
import path from 'node:path';

/**
 * Resolves a bundled SDE data file (e.g., `industry-sde.json.gz`) across
 * dev (`server/sde-data/`), portable (`CRYO_OPS_APP_DIR/sde-data/` or adjacent to `server.cjs`),
 * and legacy (`data/`) layouts.
 */
export function resolveSdeDataFile(fileName: string, rootDir?: string): string | null {
  const safeName = path.basename(fileName);
  const cjsDir = typeof __dirname !== 'undefined' ? __dirname : null;
  const appDir = process.env.CRYO_OPS_APP_DIR ? path.resolve(process.env.CRYO_OPS_APP_DIR) : null;
  const cwd = process.cwd();

  const candidates = [
    appDir ? path.join(appDir, 'sde-data', safeName) : null,
    appDir ? path.join(appDir, 'data', safeName) : null,
    cjsDir ? path.join(cjsDir, 'sde-data', safeName) : null,
    cjsDir ? path.join(cjsDir, 'data', safeName) : null,
    path.join(cwd, 'server', 'sde-data', safeName),
    path.join(cwd, 'server', 'data', safeName),
    path.join(cwd, 'app', 'sde-data', safeName),
    path.join(cwd, 'app', 'data', safeName),
    rootDir ? path.join(rootDir, 'server', 'sde-data', safeName) : null,
    rootDir ? path.join(rootDir, 'server', 'data', safeName) : null,
    rootDir ? path.join(rootDir, 'app', 'sde-data', safeName) : null,
    rootDir ? path.join(rootDir, 'app', 'data', safeName) : null,
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}
