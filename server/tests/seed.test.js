import test from 'node:test';
import assert from 'node:assert/strict';
import { generateDeterministicMockCandles } from '../scripts/seed.js';

test('generateDeterministicMockCandles produces deterministic 2015-2026 series', () => {
  const firstRun = generateDeterministicMockCandles();
  const secondRun = generateDeterministicMockCandles();

  assert.ok(firstRun.length > 4000, 'Expected >4000 daily candles');
  assert.equal(firstRun[0].candleDate, '2015-01-01');
  assert.equal(firstRun[firstRun.length - 1].candleDate, '2026-12-01');
  assert.deepEqual(firstRun[100], secondRun[100]);
});
