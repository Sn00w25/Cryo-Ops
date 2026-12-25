import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseEveLootLog } from '../server/parser.ts';

describe('parseEveLootLog', () => {
  it('parses standard 5-column EVE TSV with German thousands separators and UTF-8 BOM', () => {
    const raw =
      '\uFEFFTime\tCharacter\tItem Type\tQuantity\tItem Group\r\n' +
      '2026.03.10 20:15:00\tPilot Alpha\tVeldspar\t1.182.732\tVeldspar\r\n' +
      '2026.03.10 20:16:00\tPilot Beta\tScordite\t45.000\tScordite\r\n';

    const entries = parseEveLootLog(raw);
    assert.equal(entries.length, 2);
    assert.equal(entries[0].characterName, 'Pilot Alpha');
    assert.equal(entries[0].itemName, 'Veldspar');
    assert.equal(entries[0].quantity, 1_182_732);
    assert.equal(entries[0].itemGroup, 'Veldspar');
    assert.equal(entries[1].quantity, 45_000);
  });

  it('parses English thousands separators and decimals', () => {
    const raw =
      'Time\tCharacter\tItem Type\tQuantity\tItem Group\n' +
      '2026.03.10 21:00:00\tMiner One\tPlagioclase\t1,234,567.5\tPlagioclase\n';

    const entries = parseEveLootLog(raw);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].quantity, 1_234_567.5);
  });

  it('auto-detects headerless 4-column clipboard format (Time | Item | Qty | Member)', () => {
    const raw =
      '2026.03.10 22:10\tDense Veldspar\t25.000\tPilot Gamma\n' +
      '2026.03.10 22:11\tConcentrated Veldspar\t12.500\tPilot Delta\n';

    const entries = parseEveLootLog(raw);
    assert.equal(entries.length, 2);
    assert.equal(entries[0].characterName, 'Pilot Gamma');
    assert.equal(entries[0].itemName, 'Dense Veldspar');
    assert.equal(entries[0].quantity, 25_000);
    assert.equal(entries[1].characterName, 'Pilot Delta');
  });

  it('parses semicolon-delimited German headers and ignores invalid/zero rows', () => {
    const raw =
      'Zeit;Spieler;Erz;Menge;Gruppe\n' +
      '2026.03.10 23:00;Pilot Eins;Kernite;1.500;Kernite\n' +
      '2026.03.10 23:01;Pilot Eins;Kernite;0;Kernite\n' +
      '2026.03.10 23:02;Pilot Eins;Kernite;-50;Kernite\n' +
      'malformed line\n';

    const entries = parseEveLootLog(raw);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].characterName, 'Pilot Eins');
    assert.equal(entries[0].itemName, 'Kernite');
    assert.equal(entries[0].quantity, 1_500);
  });

  it('returns empty array for empty or whitespace input', () => {
    assert.deepEqual(parseEveLootLog(''), []);
    assert.deepEqual(parseEveLootLog('   \n\t\r\n  '), []);
  });
});
