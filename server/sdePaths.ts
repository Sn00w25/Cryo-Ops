import fs from 'node:fs';
import path from 'node:path';

/**
 * Resolves a bundled SDE data file (e.g., `market-sde-seed.json.gz`) across
 * dev (`server/data/`), portable (`CRYO_OPS_APP_DIR/data/`), and test environments.
 */
export function resolveSdeDataFile(fileName: string, rootDir?: string): string | null {
  const safeName = path.basename(fileName);
  const candidates = [
    process.env.CRYO_OPS_APP_DIR
      ? path.join(path.resolve(process.env.CRYO_OPS_APP_DIR), 'data', safeName)
      : null,
    path.join(process.cwd(), 'server', 'data', safeName),
    rootDir ? path.join(rootDir, 'server', 'data', safeName) : null,
    rootDir ? path.join(rootDir, 'app', 'data', safeName) : null,
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}
