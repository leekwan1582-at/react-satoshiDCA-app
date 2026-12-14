import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { getLlmConfig, parsePromptFallback, analyzeBacktest, fetchWithTimeout, normalizeBacktestToolArgs } from '../services/aiService.js';

test('getLlmConfig reads LLM_PROVIDER and clamps LLM_TEMPERATURE', () => {
  const prevProvider = process.env.LLM_PROVIDER;
  const prevTemp = process.env.LLM_TEMPERATURE;
  const prevTimeout = process.env.LLM_TIMEOUT_MS;

  process.env.LLM_PROVIDER = 'llama';
  process.env.LLM_TEMPERATURE = '0.35';
  const cfg = getLlmConfig();
  assert.equal(cfg.provider, 'llama');
  assert.equal(cfg.temperature, 0.35);
  assert.equal(cfg.timeoutMs, 15000);

  process.env.LLM_TEMPERATURE = '2.5';
  assert.equal(getLlmConfig().temperature, 1);

  process.env.LLM_TIMEOUT_MS = '5000';
  assert.equal(getLlmConfig().timeoutMs, 5000);
  process.env.LLM_TIMEOUT_MS = 'not-a-number';
  assert.equal(getLlmConfig().timeoutMs, 15000);

  if (prevProvider === undefined) delete process.env.LLM_PROVIDER;
  else process.env.LLM_PROVIDER = prevProvider;
  if (prevTemp === undefined) delete process.env.LLM_TEMPERATURE;
  else process.env.LLM_TEMPERATURE = prevTemp;
  if (prevTimeout === undefined) delete process.env.LLM_TIMEOUT_MS;
  else process.env.LLM_TIMEOUT_MS = prevTimeout;
});

test('fetchWithTimeout aborts a stalled request', async () => {
  const server = http.createServer((_req, res) => {
    setTimeout(() => res.end('late'), 500);
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  try {
    await assert.rejects(
      fetchWithTimeout(`http://127.0.0.1:${port}`, {}, 50),
      /abort/i
    );
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('parsePromptFallback routes single DCA, rolling DCA, and metric explanations', () => {
  assert.deepEqual(parsePromptFallback('Run $250 weekly from 2020-01-01 to 2023-01-01'), {
    tool: 'run_single_dca',
    args: { amount: 250, freq: 'W', startDate: '2020-01-01', endDate: '2023-01-01' },
  });

  assert.deepEqual(parsePromptFallback('Run rolling 3y window with $500 monthly'), {
    tool: 'run_rolling_dca',
    args: { amount: 500, freq: 'MS', rollingWindow: '3y', rollingStep: '1y' },
  });

  assert.deepEqual(parsePromptFallback('What does Squeeze mean?'), {
    tool: 'explain_metrics',
    args: { metricName: 'squeeze' },
  });
});

test('parsePromptFallback ignores date digits when no explicit amount is given', () => {
  assert.deepEqual(parsePromptFallback('Run monthly DCA from 2020-01-01 to 2024-01-01'), {
    tool: 'run_single_dca',
    args: { amount: 500, freq: 'MS', startDate: '2020-01-01', endDate: '2024-01-01' },
  });
});

test('parsePromptFallback reads the amount that follows a leading date', () => {
  assert.deepEqual(parsePromptFallback('Backtest from 2017-01-01 with 250 monthly'), {
    tool: 'run_single_dca',
    args: { amount: 250, freq: 'MS', startDate: '2017-01-01', endDate: null },
  });
});

test('parsePromptFallback handles currency formatting and ignores rolling-window tokens', () => {
  assert.equal(parsePromptFallback('Run $1,000 monthly from 2020-01-01').args.amount, 1000);
  assert.equal(parsePromptFallback('Invest 750 usd weekly').args.amount, 750);
  assert.equal(parsePromptFallback('Run rolling 12m window with 300 monthly').args.amount, 300);
});

test('normalizeBacktestToolArgs validates and coerces LLM tool arguments', () => {
  assert.deepEqual(normalizeBacktestToolArgs('run_single_dca', { amount: '250', freq: 'w' }), {
    amount: 250,
    freq: 'W',
    startDate: null,
    endDate: null,
  });
  assert.deepEqual(
    normalizeBacktestToolArgs('run_rolling_dca', {
      amount: 100,
      freq: 'W',
      rollingWindow: '4y',
      rollingStep: '1m',
    }),
    { amount: 100, freq: 'W', rollingWindow: '4y', rollingStep: '1m' }
  );

  assert.throws(() => normalizeBacktestToolArgs('run_single_dca', { amount: -1 }), /amount/);
  assert.throws(() => normalizeBacktestToolArgs('run_single_dca', { freq: 'monthly' }), /freq/);
  assert.throws(() => normalizeBacktestToolArgs('run_single_dca', { startDate: '2020/01/01' }), /startDate/);
  assert.throws(() => normalizeBacktestToolArgs('run_rolling_dca', { rollingWindow: '3w' }), /rollingWindow/);
  assert.throws(() => normalizeBacktestToolArgs('run_rolling_dca', { rollingStep: 'soon' }), /rollingStep/);
});

test('analyzeBacktest falls back deterministically when external LLM is unavailable', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const prevProvider = process.env.LLM_PROVIDER;
  process.env.LLM_PROVIDER = 'gemini';
  process.env.GEMINI_API_KEY = 'xxxx';

  const res = await analyzeBacktest({
    result: {
      symbol: 'BTC/USDT',
      strategy: 'fixed',
      amount: 500,
      freq: 'MS',
      startDate: '2020-01-01',
      endDate: '2024-01-01',
      totalInvested: 24000,
      finalValue: 48000,
      totalReturnPct: 100,
      lumpSumReturnPct: 120,
      squeezePct: -20,
      dollarSqueeze: -4800,
      sharpe: 1.2,
      sharpeSpread: -0.1,
      dcaVolPct: 42,
      lumpVolPct: 68,
      dcaMaxDrawdownPct: -45,
      lumpMaxDrawdownPct: -75,
      dcaTimeUnderWaterPct: 60,
      lumpTimeUnderWaterPct: 80,
      avgPrice: 30000,
      finalPrice: 45000,
    },
  });

  assert.equal(res.fallbackUsed, true);
  assert.equal(res.provider, 'gemini');
  assert.match(res.fallbackReason, /GEMINI_API_KEY is not configured/);
  assert.ok(res.analysis.includes('Performance & Squeeze Verdict'));
  assert.ok(res.analysis.includes('Risk & Drawdown Assessment'));
  assert.ok(res.analysis.includes('Summary & Conclusion'));
  assert.equal(res.verdict.status, 'working');
  assert.equal(res.verdict.label, 'DCA Strategy Working');
  assert.equal(res.verdict.symbol, 'BTC/USDT');

  if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = prevKey;
  if (prevProvider === undefined) delete process.env.LLM_PROVIDER;
  else process.env.LLM_PROVIDER = prevProvider;
});

test('analyzeBacktest supports rollingResults with rolling-specific deterministic fallback', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const prevProvider = process.env.LLM_PROVIDER;
  process.env.LLM_PROVIDER = 'gemini';
  process.env.GEMINI_API_KEY = 'xxxx';

  const res = await analyzeBacktest({
    rollingResults: {
      symbol: 'BTC/USDT',
      amount: 500,
      freq: 'MS',
      rollingWindow: '3y',
      rollingStep: '1y',
      windows: [
        {
          windowIndex: 1,
          period: '2017-08-17 → 2020-08-17',
          totalReturnPct: 81.92,
          lumpSumReturnPct: 186.6,
          squeezePct: -104.68,
          sharpe: 0.7,
          dcaMaxDrawdownPct: -42,
          lumpMaxDrawdownPct: -80,
        },
        {
          windowIndex: 2,
          period: '2021-08-17 → 2024-08-17',
          totalReturnPct: 83.13,
          lumpSumReturnPct: 33.1,
          squeezePct: 50.03,
          sharpe: 0.38,
          dcaMaxDrawdownPct: -35,
          lumpMaxDrawdownPct: -72,
        },
      ],
    },
  });

  assert.equal(res.fallbackUsed, true);
  assert.ok(res.analysis.includes('Consistency & Entry-Timing Resilience'));
  assert.ok(res.analysis.includes('DCA vs. Lump-Sum Across Market Regimes'));
  assert.ok(res.analysis.includes('Actionable Rolling Experiments'));
  assert.ok(res.analysis.includes('Summary & Conclusion'));
  assert.ok(res.analysis.includes('2021-08-17 → 2024-08-17'));
  assert.equal(res.verdict.status, 'working');
  assert.equal(res.verdict.label, 'DCA Strategy Working');
  assert.equal(res.verdict.symbol, 'BTC/USDT');

  const failingRes = await analyzeBacktest({
    rollingResults: {
      symbol: 'ALT/USDT',
      amount: 500,
      freq: 'MS',
      rollingWindow: '3y',
      rollingStep: '1y',
      windows: [
        {
          windowIndex: 1,
          period: '2021-01-01 → 2024-01-01',
          totalReturnPct: -25,
          lumpSumReturnPct: -15,
          squeezePct: -10,
          sharpe: -0.3,
          dcaMaxDrawdownPct: -85,
          lumpMaxDrawdownPct: -75,
        },
      ],
    },
  });

  assert.equal(failingRes.verdict.status, 'not_working');
  assert.equal(failingRes.verdict.label, 'DCA Strategy Not Working');
  assert.equal(failingRes.verdict.symbol, 'ALT/USDT');
  assert.ok(failingRes.analysis.includes('DCA Strategy Not Working'));

  if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = prevKey;
  if (prevProvider === undefined) delete process.env.LLM_PROVIDER;
  else process.env.LLM_PROVIDER = prevProvider;
});
