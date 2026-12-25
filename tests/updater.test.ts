import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  compareSemver,
  extractZipSafely,
  isValidGithubRepo,
  normalizeGithubRepo,
} from '../server/updater.ts';

interface ZipEntrySpec {
  name: string;
  content: Buffer;
  method?: 0 | 8;
  externalAttr?: number;
  overrideUncompressedSize?: number;
}

/** Builds a valid minimal ZIP archive buffer for unit testing extractZipSafely. */
function buildTestZip(entries: ZipEntrySpec[]): Buffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const method = e.method ?? 0;
    const dataBuf = method === 8 ? zlib.deflateRawSync(e.content) : e.content;
    const declaredUncompressed = e.overrideUncompressedSize ?? e.content.length;

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(dataBuf.length, 18);
    local.writeUInt32LE(declaredUncompressed, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt32LE(dataBuf.length, 20);
    cd.writeUInt32LE(declaredUncompressed, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt32LE(e.externalAttr ?? 0, 38);
    cd.writeUInt32LE(offset, 42);
    nameBuf.copy(cd, 46);

    localParts.push(local, dataBuf);
    cdParts.push(cd);
    offset += local.length + dataBuf.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

describe('server/updater helpers & ZIP safety', () => {
  it('compares semver strings accurately', () => {
    assert.equal(compareSemver('1.2.0', '1.1.9'), 1);
    assert.equal(compareSemver('v2.0.0', '2.0.0'), 0);
    assert.equal(compareSemver('1.0.0', '1.0.1'), -1);
    assert.equal(compareSemver('1.10.0', '1.2.0'), 1);
  });

  it('normalizes and validates GitHub repo inputs', () => {
    assert.equal(normalizeGithubRepo('https://github.com/owner/cryo-ops.git'), 'owner/cryo-ops');
    assert.equal(normalizeGithubRepo('  owner/cryo-ops/  '), 'owner/cryo-ops');
    assert.equal(isValidGithubRepo('owner/cryo-ops'), true);
    assert.equal(isValidGithubRepo('../evil/repo'), false);
    assert.equal(isValidGithubRepo('owner/repo/extra'), false);
  });

  it('extracts valid Store and Deflate entries safely', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cryo-zip-ok-'));
    try {
      const zip = buildTestZip([
        { name: 'version.json', content: Buffer.from('{"version":"1.2.0"}'), method: 0 },
        { name: 'dist/index.html', content: Buffer.from('<h1>Cryo Ops</h1>'), method: 8 },
      ]);
      const count = extractZipSafely(zip, tmp);
      assert.equal(count, 2);
      assert.equal(fs.readFileSync(path.join(tmp, 'version.json'), 'utf8'), '{"version":"1.2.0"}');
      assert.equal(fs.readFileSync(path.join(tmp, 'dist', 'index.html'), 'utf8'), '<h1>Cryo Ops</h1>');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('rejects ZipSlip path traversal entries', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cryo-zip-slip-'));
    try {
      const zip = buildTestZip([
        { name: '../../outside.txt', content: Buffer.from('pwned'), method: 0 },
      ]);
      assert.throws(() => extractZipSafely(zip, tmp), /Unsicherer Pfad/);
      assert.equal(fs.existsSync(path.resolve(tmp, '../../outside.txt')), false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('rejects Unix symlink entries inside ZIP archives', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cryo-zip-link-'));
    try {
      const zip = buildTestZip([
        {
          name: 'evil-link',
          content: Buffer.from('/etc/passwd'),
          method: 0,
          externalAttr: (0o120777 << 16) >>> 0,
        },
      ]);
      assert.throws(() => extractZipSafely(zip, tmp), /Symlink/);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('rejects oversized decompression bombs before inflating', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cryo-zip-bomb-'));
    try {
      // Craft a tiny deflate stream whose declared uncompressed size exceeds the 50 MB per-entry limit
      const zip = buildTestZip([
        {
          name: 'bomb.bin',
          content: Buffer.alloc(1024, 0),
          method: 8,
          overrideUncompressedSize: 80 * 1024 * 1024,
        },
      ]);
      assert.throws(() => extractZipSafely(zip, tmp), /Größenlimit/);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
