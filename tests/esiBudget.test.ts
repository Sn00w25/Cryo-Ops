import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  EsiTicketBudget,
  MANUAL_MIN_SINGLE_ITEM_OPS,
  MANUAL_RESERVED_PER_MIN,
  SCANNER_CAP_PER_MIN,
  SCANNER_ERROR_LIMIT_FLOOR,
  SCANNER_HISTORY_CAP_PER_MIN,
  TICKET_WINDOW_MS,
} from '../server/esi.ts';

describe('EsiTicketBudget', () => {
  it('strictly reserves >= 20 manual tickets/min (>= 10 single-item refreshes) under full scanner saturation', () => {
    const budget = new EsiTicketBudget();
    const t0 = 1_700_000_000_000;

    // Saturate the scanner lane completely
    let scannerGranted = 0;
    for (let i = 0; i < 200; i++) {
      const res = budget.tryAcquire('scanner', 'general', 100, 60, t0);
      if (res.granted) scannerGranted++;
    }
    assert.equal(scannerGranted, SCANNER_CAP_PER_MIN);

    // Even with scanner lane at 100%, manual lane MUST still allow at least 20 tickets (>= 10 Orders+History refreshes)
    const statusBeforeManual = budget.getStatus(100, 60, t0);
    assert.equal(statusBeforeManual.scannerAvailableNow, 0);
    assert.ok(statusBeforeManual.manualAvailableNow >= MANUAL_RESERVED_PER_MIN);
    assert.equal(statusBeforeManual.manualMinSingleItemOps, MANUAL_MIN_SINGLE_ITEM_OPS);

    let manualGranted = 0;
    for (let i = 0; i < MANUAL_RESERVED_PER_MIN; i++) {
      const kind = i % 2 === 0 ? 'general' : 'history';
      const res = budget.tryAcquire('manual', kind, 100, 60, t0);
      if (res.granted) manualGranted++;
    }
    assert.equal(manualGranted, MANUAL_RESERVED_PER_MIN);
  });

  it('caps scanner history requests to preserve manual history headroom', () => {
    const budget = new EsiTicketBudget();
    const t0 = 1_700_000_000_000;

    let scannerHistoryGranted = 0;
    for (let i = 0; i < 120; i++) {
      const res = budget.tryAcquire('scanner', 'history', 100, 60, t0);
      if (res.granted) scannerHistoryGranted++;
    }
    assert.equal(scannerHistoryGranted, SCANNER_HISTORY_CAP_PER_MIN);

    // Manual history requests must still succeed immediately
    for (let i = 0; i < 12; i++) {
      const res = budget.tryAcquire('manual', 'history', 100, 60, t0);
      assert.equal(res.granted, true);
    }
  });

  it('pauses scanner lane when ESI error limit drops below safety floor while allowing manual requests', () => {
    const budget = new EsiTicketBudget();
    const t0 = 1_700_000_000_000;

    const scannerAttempt = budget.tryAcquire('scanner', 'general', SCANNER_ERROR_LIMIT_FLOOR - 1, 12, t0);
    assert.equal(scannerAttempt.granted, false);
    assert.equal(budget.getStatus(SCANNER_ERROR_LIMIT_FLOOR - 1, 12, t0).scannerPausedByErrorLimit, true);

    const manualAttempt = budget.tryAcquire('manual', 'general', SCANNER_ERROR_LIMIT_FLOOR - 1, 12, t0);
    assert.equal(manualAttempt.granted, true);
  });

  it('prunes expired tickets cleanly after the 60-second sliding window', () => {
    const budget = new EsiTicketBudget();
    const t0 = 1_700_000_000_000;

    for (let i = 0; i < SCANNER_CAP_PER_MIN; i++) {
      budget.tryAcquire('scanner', 'general', 100, 60, t0);
    }
    assert.equal(budget.tryAcquire('scanner', 'general', 100, 60, t0).granted, false);

    // Advance past sliding window
    const tAfter = t0 + TICKET_WINDOW_MS + 1;
    assert.equal(budget.tryAcquire('scanner', 'general', 100, 60, tAfter).granted, true);
    assert.equal(budget.getStatus(100, 60, tAfter).scannerUsedLastMin, 1);
  });
});
