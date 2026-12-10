import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseOffset,
  dcaBacktest,
  runDca,
  runDcaWithComparison,
  runRolling,
  computeRiskEdgeInsights,
} from '../services/dcaService.js';
import { generateDeterministicMockCandles } from '../scripts/seed.js';

const MOCK_CANDLES = generateDeterministicMockCandles();

test('parseOffset converts year and month strings', () => {
  assert.equal(parseOffset('3y'), 36);
  assert.equal(parseOffset('1Y'), 12);
  assert.equal(parseOffset('6m'), 6);
  assert.throws(() => parseOffset('2w'));
  assert.throws(() => parseOffset('0m'));
});

test('dcaBacktest handles zero-contribution edge case safely', () => {
  const sample = MOCK_CANDLES.slice(0, 60);
  const ledger = dcaBacktest(sample, { amount: 0, freq: 'MS' });
  assert.equal(ledger.length, 60);
  assert.equal(ledger[ledger.length - 1].cumInvested, 0);
  assert.equal(ledger[ledger.length - 1].equity, 0);
  assert.equal(ledger[ledger.length - 1].returnPct, 0);
});

test('dcaBacktest rejects negative contribution amounts', () => {
  assert.throws(() => dcaBacktest(MOCK_CANDLES.slice(0, 10), { amount: -100, freq: 'MS' }));
});

test('runDca computes Squeeze, Sharpe, avgPrice, and yearBreakdown', () => {
  const result = runDca(MOCK_CANDLES, {
    amount: 500,
    freq: 'MS',
    startDate: '2018-01-01',
    endDate: '2020-12-31',
  });

  assert.ok(result);
  assert.equal(result.numContributions, 36);
  assert.equal(result.totalInvested, 18000);
  assert.equal(
    result.squeezePct,
    Number((result.totalReturnPct - result.lumpSumReturnPct).toFixed(2))
  );
  assert.ok(Number.isFinite(result.sharpe));
  assert.ok(result.avgPrice > 0);
  assert.equal(result.yearBreakdown.length, 3);
  assert.equal(result.yearBreakdown[0].year, 2018);
  assert.equal(result.yearBreakdown[2].year, 2020);
});

test('runRolling generates expected 3y windows stepped by 1y', () => {
  const rolling = runRolling(MOCK_CANDLES, {
    amount: 500,
    freq: 'MS',
    rollingWindow: '3y',
    rollingStep: '1y',
  });

  assert.ok(rolling.windows.length >= 8);
  assert.equal(rolling.summary.totalWindows, rolling.windows.length);
  assert.ok(rolling.summary.dcaBeatLumpSum <= rolling.summary.totalWindows);
});

test('runDca and computeRiskEdgeInsights return volatility, drawdown, and 4-year rule stats', () => {
  const result = runDca(MOCK_CANDLES, {
    amount: 100,
    freq: 'W',
    startDate: '2018-01-01',
    endDate: '2022-12-31',
  });
  assert.ok(result.dcaVolPct > 0);
  assert.ok(result.lumpVolPct > 0);
  assert.ok(result.dcaMaxDrawdownPct <= 0);
  assert.ok(result.lumpMaxDrawdownPct <= 0);

  const insights = computeRiskEdgeInsights(MOCK_CANDLES);
  assert.ok(insights.peakProtection);
  assert.ok(insights.volatility);
  assert.ok(insights.fourYearRule.totalPlans > 0);
});

test('runDca supports Smart Dip strategy, initialCash, and Lump-Sum benchmark series', () => {
  const dipResult = runDca(MOCK_CANDLES, {
    amount: 500,
    freq: 'MS',
    startDate: '2018-01-01',
    endDate: '2020-12-31',
    initialCash: 2000,
    strategy: 'dip',
  });

  assert.equal(dipResult.strategy, 'dip');
  assert.equal(dipResult.initialCash, 2000);
  assert.ok(dipResult.totalInvested >= 20000);
  assert.ok(Number.isFinite(dipResult.dollarSqueeze));
  assert.ok(Number.isFinite(dipResult.sharpeSpread));
  assert.ok(dipResult.equityCurve[0].lumpSumEquity > 0);
  assert.ok(dipResult.equityCurve.some((p) => p.dcaDrawdownPct <= 0 && p.lumpDrawdownPct <= 0));
  assert.ok(dipResult.dcaTimeUnderWaterPct >= 0);
});

test('runDcaWithComparison returns Fixed, Smart Dip, and Lump-Sum series together', () => {
  const res = runDcaWithComparison(MOCK_CANDLES, {
    amount: 500,
    freq: 'MS',
    startDate: '2018-01-01',
    endDate: '2020-12-31',
    strategy: 'fixed',
  });

  assert.ok(res.comparison.fixed);
  assert.ok(res.comparison.dip);
  assert.ok(res.equityCurve[0].fixedEquity > 0);
  assert.ok(res.equityCurve[0].dipEquity > 0);
  assert.ok(res.equityCurve[0].lumpSumEquity > 0);
});
