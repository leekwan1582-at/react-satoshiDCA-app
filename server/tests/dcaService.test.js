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

test('runRolling generates expected 3y windows stepped by 1y with enriched summary', () => {
  const rolling = runRolling(MOCK_CANDLES, {
    amount: 500,
    freq: 'MS',
    rollingWindow: '3y',
    rollingStep: '1y',
  });

  assert.equal(rolling.symbol, 'BTC/USDT');
  assert.equal(rolling.amount, 500);
  assert.equal(rolling.freq, 'MS');
  assert.equal(rolling.rollingWindow, '3y');
  assert.equal(rolling.rollingStep, '1y');
  assert.ok(rolling.windows.length >= 8);
  assert.equal(rolling.summary.totalWindows, rolling.windows.length);
  assert.ok(rolling.summary.dcaBeatLumpSum <= rolling.summary.totalWindows);
  assert.ok(Number.isFinite(rolling.summary.medianReturnPct));
  assert.ok(Number.isFinite(rolling.summary.bestReturnPct));
  assert.ok(Number.isFinite(rolling.summary.worstReturnPct));
  assert.ok(rolling.summary.bestReturnPct >= rolling.summary.worstReturnPct);
  assert.ok(Number.isFinite(rolling.summary.avgSharpe));
  assert.ok(rolling.summary.bestWindow?.period);
  assert.ok(rolling.summary.worstWindow?.period);
  assert.ok(rolling.summary.bestSqueezeWindow?.period);
  assert.equal('equityCurve' in rolling.windows[0], false);
  assert.equal('yearBreakdown' in rolling.windows[0], false);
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

test('runDca supports all schedule frequencies (D, W, MS, QS, YS)', () => {
  const startDate = '2020-01-01';
  const endDate = '2020-12-31';

  const daily = runDca(MOCK_CANDLES, { amount: 10, freq: 'D', startDate, endDate });
  const weekly = runDca(MOCK_CANDLES, { amount: 100, freq: 'W', startDate, endDate });
  const monthly = runDca(MOCK_CANDLES, { amount: 500, freq: 'MS', startDate, endDate });
  const quarterly = runDca(MOCK_CANDLES, { amount: 1000, freq: 'QS', startDate, endDate });
  const yearly = runDca(MOCK_CANDLES, { amount: 5000, freq: 'YS', startDate, endDate });

  assert.ok(daily.numContributions >= 365);
  assert.equal(daily.totalInvested, daily.numContributions * 10);

  assert.ok(weekly.numContributions >= 52 && weekly.numContributions <= 53);
  assert.equal(weekly.totalInvested, weekly.numContributions * 100);

  assert.equal(monthly.numContributions, 12);
  assert.equal(monthly.totalInvested, 6000);

  assert.equal(quarterly.numContributions, 4);
  assert.equal(quarterly.totalInvested, 4000);

  assert.equal(yearly.numContributions, 1);
  assert.equal(yearly.totalInvested, 5000);
});

test('dcaBacktest applies 1.5x and 2.0x Smart Dip multipliers at 20% and 40% drawdowns', () => {
  const synthetic = [
    { candleDate: '2024-01-01', closePrice: 100 },
    { candleDate: '2024-02-01', closePrice: 80 }, // -20% -> 1.5x
    { candleDate: '2024-03-01', closePrice: 60 }, // -40% -> 2.0x
  ];

  const ledger = dcaBacktest(synthetic, { amount: 100, freq: 'MS', strategy: 'dip' });
  assert.equal(ledger[0].cumInvested, 100);
  assert.equal(ledger[1].cumInvested, 250);
  assert.equal(ledger[2].cumInvested, 450);
});

test('runDca returns null for empty candles or out-of-range dates', () => {
  assert.equal(runDca([], { amount: 500, freq: 'MS' }), null);
  assert.equal(
    runDca(MOCK_CANDLES, {
      amount: 500,
      freq: 'MS',
      startDate: '2099-01-01',
      endDate: '2099-12-31',
    }),
    null
  );
});

test('runRolling handles empty candles, insufficient history, and finer step sizes', () => {
  const empty = runRolling([], { amount: 500, freq: 'MS', rollingWindow: '3y', rollingStep: '1y' });
  assert.equal(empty.windows.length, 0);
  assert.equal(empty.summary.totalWindows, 0);

  const shortHistory = MOCK_CANDLES.slice(0, 365);
  const insufficient = runRolling(shortHistory, {
    amount: 500,
    freq: 'MS',
    rollingWindow: '3y',
    rollingStep: '1y',
  });
  assert.equal(insufficient.windows.length, 0);
  assert.equal(insufficient.summary.totalWindows, 0);

  const step1y = runRolling(MOCK_CANDLES, { rollingWindow: '4y', rollingStep: '1y' });
  const step6m = runRolling(MOCK_CANDLES, { rollingWindow: '4y', rollingStep: '6m' });
  assert.ok(step6m.windows.length > step1y.windows.length);
  assert.equal(step6m.summary.totalWindows, step6m.windows.length);
});
