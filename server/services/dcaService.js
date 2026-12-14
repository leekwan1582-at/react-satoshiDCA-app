import * as candleRepo from '../data/candleRepo.js';
import * as backtestRepo from '../data/backtestRepo.js';
import logger from '../config/logger.js';

/**
 * Convert '3y' -> 36 (months), '6m' -> 6 (months).
 * Exact JS port of _parse_offset in 92_dca_backtest.py.
 */
export function parseOffset(s) {
  if (typeof s !== 'string' || !s.trim()) {
    throw new Error(`Invalid offset: ${s}. Use e.g. 1y, 6m, 3m.`);
  }
  const clean = s.trim().toLowerCase();
  if (clean.endsWith('y')) {
    const n = Number.parseInt(clean.slice(0, -1), 10);
    if (!Number.isFinite(n) || n <= 0) throw new Error(`Invalid offset: ${s}`);
    return n * 12;
  }
  if (clean.endsWith('m')) {
    const n = Number.parseInt(clean.slice(0, -1), 10);
    if (!Number.isFinite(n) || n <= 0) throw new Error(`Invalid offset: ${s}`);
    return n;
  }
  throw new Error(`Invalid offset: ${s}. Use e.g. 1y, 6m, 3m.`);
}

function getBucketKey(dateStr, freq) {
  const f = (freq || 'MS').toUpperCase();
  if (f === 'D') return dateStr;
  if (f === 'MS' || f === 'M') return dateStr.slice(0, 7);
  if (f === 'YS' || f === 'Y') return dateStr.slice(0, 4);
  if (f === 'QS' || f === 'Q') {
    const year = dateStr.slice(0, 4);
    const month = Number.parseInt(dateStr.slice(5, 7), 10);
    const quarter = Math.floor((month - 1) / 3) + 1;
    return `${year}-Q${quarter}`;
  }
  if (f === 'W') {
    // ISO week bucket starting Monday
    const d = new Date(`${dateStr}T00:00:00Z`);
    const day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() - day + 1);
    return d.toISOString().slice(0, 10);
  }
  throw new Error(`Unsupported frequency: ${freq}. Use D, W, MS, QS, or YS.`);
}

function addMonthsIso(dateStr, monthsToAdd) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + monthsToAdd, d));
  return dt.toISOString().slice(0, 10);
}

/**
 * Core daily DCA ledger simulation.
 */
export function dcaBacktest(
  candles,
  { amount = 500, freq = 'MS', initialCash = 0, strategy = 'fixed' } = {}
) {
  if (!Array.isArray(candles) || candles.length === 0) {
    return [];
  }
  const safeAmount = Number(amount);
  const safeInitial = Number(initialCash || 0);
  if (!Number.isFinite(safeAmount) || safeAmount < 0) {
    throw new Error('Contribution amount must be a non-negative number.');
  }
  if (!Number.isFinite(safeInitial) || safeInitial < 0) {
    throw new Error('Initial seed cash must be a non-negative number.');
  }

  const sorted = [...candles].sort((a, b) => a.candleDate.localeCompare(b.candleDate));
  const seenBuckets = new Set();

  let cumUnits = 0;
  let cumInvested = 0;
  let runningAth = 0;

  return sorted.map((bar, idx) => {
    const closePrice = Number(bar.closePrice);
    if (closePrice > runningAth) runningAth = closePrice;

    const bucket = getBucketKey(bar.candleDate, freq);
    let contribution = idx === 0 ? safeInitial : 0;

    if (!seenBuckets.has(bucket)) {
      seenBuckets.add(bucket);
      let multiplier = 1;
      if (strategy === 'dip' && runningAth > 0) {
        const drawdown = (runningAth - closePrice) / runningAth;
        if (drawdown >= 0.4) multiplier = 2.0;
        else if (drawdown >= 0.2) multiplier = 1.5;
      }
      contribution += safeAmount * multiplier;
    }

    const unitsBought = closePrice > 0 ? contribution / closePrice : 0;
    cumUnits += unitsBought;
    cumInvested += contribution;
    const equity = cumUnits * closePrice;
    const pnl = equity - cumInvested;
    const returnPct = cumInvested > 0 ? (equity / cumInvested - 1) * 100 : 0;

    return {
      date: bar.candleDate,
      closePrice,
      contribution,
      cumUnits,
      cumInvested,
      equity,
      pnl,
      returnPct,
    };
  });
}

function computeSharpe(ledger) {
  const returns = [];
  for (let i = 1; i < ledger.length; i += 1) {
    const prev = ledger[i - 1].equity;
    const curr = ledger[i].equity - ledger[i].contribution;
    if (prev > 0) {
      returns.push((curr - prev) / prev);
    }
  }
  if (returns.length < 2) return 0;

  const mean = returns.reduce((acc, r) => acc + r, 0) / returns.length;
  const variance =
    returns.reduce((acc, r) => acc + (r - mean) ** 2, 0) / (returns.length - 1);
  const std = Math.sqrt(variance);
  if (std <= 0) return 0;
  return Number((Math.sqrt(252) * (mean / std)).toFixed(4));
}

function computeRiskMetrics(ledger) {
  const dcaReturns = [];
  const lumpReturns = [];
  const totalBudget = ledger[ledger.length - 1]?.cumInvested || 0;
  let dcaPeak = totalBudget > 0 ? totalBudget : 1;
  let dcaMaxDd = 0;
  let dcaWorstDate = ledger[0]?.date || null;
  let dcaUnderwaterDays = 0;

  let lumpPeak = ledger[0]?.closePrice || 0;
  let lumpMaxDd = 0;
  let lumpWorstDate = ledger[0]?.date || null;
  let lumpUnderwaterDays = 0;

  const getTotalValue = (row) =>
    totalBudget > 0 ? row.equity + (totalBudget - row.cumInvested) : 0;

  for (let i = 0; i < ledger.length; i += 1) {
    const row = ledger[i];
    const totalVal = getTotalValue(row);
    if (totalVal > dcaPeak) dcaPeak = totalVal;
    const dd = dcaPeak > 0 ? (totalVal / dcaPeak - 1) * 100 : 0;
    row.dcaDrawdownPct = Number(dd.toFixed(2));
    if (dd < 0) dcaUnderwaterDays += 1;
    if (dd < dcaMaxDd) {
      dcaMaxDd = dd;
      dcaWorstDate = row.date;
    }

    if (row.closePrice > lumpPeak) lumpPeak = row.closePrice;
    const ldd = lumpPeak > 0 ? (row.closePrice / lumpPeak - 1) * 100 : 0;
    row.lumpDrawdownPct = Number(ldd.toFixed(2));
    if (ldd < 0) lumpUnderwaterDays += 1;
    if (ldd < lumpMaxDd) {
      lumpMaxDd = ldd;
      lumpWorstDate = row.date;
    }

    if (i > 0) {
      const prev = ledger[i - 1];
      const prevTotalVal = getTotalValue(prev);
      if (prevTotalVal > 0) {
        dcaReturns.push((totalVal - prevTotalVal) / prevTotalVal);
      }
      if (prev.closePrice > 0) lumpReturns.push((row.closePrice - prev.closePrice) / prev.closePrice);
    }
  }

  const calcVol = (arr) => {
    if (arr.length < 2) return 0;
    const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
    const variance = arr.reduce((a, b) => a + (b - mean) ** 2, 0) / (arr.length - 1);
    return Number((Math.sqrt(252) * Math.sqrt(variance) * 100).toFixed(2));
  };

  const calcSharpe = (arr) => {
    if (arr.length < 2) return 0;
    const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
    const variance = arr.reduce((a, b) => a + (b - mean) ** 2, 0) / (arr.length - 1);
    const std = Math.sqrt(variance);
    if (std <= 0) return 0;
    return Number((Math.sqrt(252) * (mean / std)).toFixed(4));
  };

  return {
    dcaVolPct: calcVol(dcaReturns),
    lumpVolPct: calcVol(lumpReturns),
    lumpSharpe: calcSharpe(lumpReturns),
    dcaMaxDrawdownPct: Number(dcaMaxDd.toFixed(2)),
    lumpMaxDrawdownPct: Number(lumpMaxDd.toFixed(2)),
    dcaWorstDrawdownDate: dcaWorstDate,
    lumpWorstDrawdownDate: lumpWorstDate,
    dcaTimeUnderWaterPct:
      ledger.length > 0 ? Number(((dcaUnderwaterDays / ledger.length) * 100).toFixed(1)) : 0,
    lumpTimeUnderWaterPct:
      ledger.length > 0 ? Number(((lumpUnderwaterDays / ledger.length) * 100).toFixed(1)) : 0,
  };
}

function computeYearBreakdown(ledger) {
  const byYear = new Map();
  for (const row of ledger) {
    const year = row.date.slice(0, 4);
    if (!byYear.has(year)) {
      byYear.set(year, { year, invested: 0, value: 0, contributions: 0 });
    }
    const entry = byYear.get(year);
    entry.invested = row.cumInvested;
    entry.value = row.equity;
    if (row.contribution > 0) {
      entry.contributions += 1;
    }
  }

  return Array.from(byYear.values()).map((y) => {
    const pnl = y.value - y.invested;
    const returnPct = y.invested > 0 ? (y.value / y.invested - 1) * 100 : 0;
    return {
      year: Number(y.year),
      invested: Number(y.invested.toFixed(2)),
      value: Number(y.value.toFixed(2)),
      pnl: Number(pnl.toFixed(2)),
      returnPct: Number(returnPct.toFixed(2)),
      contributions: y.contributions,
    };
  });
}

/**
 * Runs a single DCA backtest over [startDate, endDate].
 */
export function runDca(
  candles,
  { amount = 500, freq = 'MS', startDate = null, endDate = null, initialCash = 0, strategy = 'fixed' } = {}
) {
  const period = candles.filter((c) => {
    if (startDate && c.candleDate < startDate) return false;
    if (endDate && c.candleDate > endDate) return false;
    return true;
  });

  if (period.length === 0) return null;

  const ledger = dcaBacktest(period, { amount, freq, initialCash, strategy });
  const firstBar = ledger[0];
  const lastBar = ledger[ledger.length - 1];

  const totalInvested = Number(lastBar.cumInvested.toFixed(2));
  const finalValue = Number(lastBar.equity.toFixed(2));
  const totalPnl = Number((finalValue - totalInvested).toFixed(2));
  const totalReturnPct = totalInvested > 0 ? Number(((finalValue / totalInvested - 1) * 100).toFixed(2)) : 0;

  const firstPrice = firstBar.closePrice;
  const finalPrice = lastBar.closePrice;
  const lumpSumReturnPct = firstPrice > 0 ? Number(((finalPrice / firstPrice - 1) * 100).toFixed(2)) : 0;
  const lumpSumFinalValue =
    firstPrice > 0 ? Number(((totalInvested / firstPrice) * finalPrice).toFixed(2)) : 0;
  const squeezePct = Number((totalReturnPct - lumpSumReturnPct).toFixed(2));
  const dollarSqueeze = Number((finalValue - lumpSumFinalValue).toFixed(2));
  const sharpe = computeSharpe(ledger);
  const risk = computeRiskMetrics(ledger);
  const sharpeSpread = Number((sharpe - (risk.lumpSharpe || 0)).toFixed(4));
  const numContributions = ledger.filter((r) => r.contribution > 0).length;
  const avgPrice = lastBar.cumUnits > 0 ? Number((totalInvested / lastBar.cumUnits).toFixed(2)) : 0;

  const step = Math.max(1, Math.floor(ledger.length / 100));
  const equityCurve = ledger
    .filter((_, idx) => idx % step === 0 || idx === ledger.length - 1)
    .map((r) => ({
      date: r.date,
      equity: Number(r.equity.toFixed(2)),
      cumInvested: Number(r.cumInvested.toFixed(2)),
      lumpSumEquity:
        firstPrice > 0 ? Number(((totalInvested / firstPrice) * r.closePrice).toFixed(2)) : 0,
      dcaDrawdownPct: r.dcaDrawdownPct ?? 0,
      lumpDrawdownPct: r.lumpDrawdownPct ?? 0,
      closePrice: r.closePrice,
    }));

  return {
    symbol: 'BTC/USDT',
    mode: 'single',
    strategy,
    initialCash: Number(initialCash || 0),
    amount: Number(amount),
    freq,
    startDate: firstBar.date,
    endDate: lastBar.date,
    totalInvested,
    finalValue,
    lumpSumFinalValue,
    totalPnl,
    totalReturnPct,
    lumpSumReturnPct,
    squeezePct,
    dollarSqueeze,
    sharpe,
    sharpeSpread,
    ...risk,
    numContributions,
    avgPrice,
    finalPrice: Number(finalPrice.toFixed(2)),
    yearBreakdown: computeYearBreakdown(ledger),
    equityCurve,
  };
}

function round2(n) {
  return Number(Number(n || 0).toFixed(2));
}

function computeMedian(nums) {
  if (!nums.length) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function summarizeRollingWindow(win) {
  if (!win) return null;
  return {
    windowIndex: win.windowIndex,
    period: win.period,
    totalReturnPct: round2(win.totalReturnPct),
    lumpSumReturnPct: round2(win.lumpSumReturnPct),
    squeezePct: round2(win.squeezePct),
    sharpe: round2(win.sharpe),
    dcaMaxDrawdownPct: round2(win.dcaMaxDrawdownPct),
  };
}

/**
 * Runs rolling-window DCA backtests across the dataset.
 */
export function runRolling(
  candles,
  {
    amount = 500,
    freq = 'MS',
    rollingWindow = '3y',
    rollingStep = '1y',
    initialCash = 0,
    strategy = 'fixed',
  } = {}
) {
  const meta = {
    symbol: 'BTC/USDT',
    amount: Number(amount),
    freq,
    initialCash: Number(initialCash || 0),
    strategy,
    rollingWindow,
    rollingStep,
  };

  if (!Array.isArray(candles) || candles.length === 0) {
    return {
      ...meta,
      windows: [],
      summary: {
        totalWindows: 0,
        dcaBeatLumpSum: 0,
        dcaBeatLumpSumPct: 0,
        profitableWindows: 0,
        winRatePct: 0,
        worstReturnPct: 0,
        bestReturnPct: 0,
        medianReturnPct: 0,
        avgReturnPct: 0,
        medianLumpReturnPct: 0,
        bestSqueezePct: 0,
        worstSqueezePct: 0,
        avgSharpe: 0,
        minSharpe: 0,
        maxSharpe: 0,
        avgDcaMaxDrawdownPct: 0,
        avgLumpMaxDrawdownPct: 0,
        worstMaxDrawdownPct: 0,
        worstWindow: null,
        bestWindow: null,
        bestSqueezeWindow: null,
      },
    };
  }

  const sorted = [...candles].sort((a, b) => a.candleDate.localeCompare(b.candleDate));
  const winMonths = parseOffset(rollingWindow);
  const stepMonths = parseOffset(rollingStep);
  const firstDate = sorted[0].candleDate;
  const lastDate = sorted[sorted.length - 1].candleDate;

  const windows = [];
  let idx = 0;

  while (true) {
    const ws = addMonthsIso(firstDate, idx * stepMonths);
    const we = addMonthsIso(ws, winMonths);
    if (we > lastDate) break;

    idx += 1;
    const result = runDca(sorted, { amount, freq, startDate: ws, endDate: we, initialCash, strategy });
    if (result) {
      const { equityCurve: _ec, yearBreakdown: _yb, ...metrics } = result;
      windows.push({
        windowIndex: idx,
        period: `${ws} → ${we}`,
        ...metrics,
      });
    }
  }

  const totalWindows = windows.length;
  const dcaBeatLumpSum = windows.filter((w) => w.totalReturnPct >= w.lumpSumReturnPct).length;
  const profitableWindows = windows.filter((w) => w.totalReturnPct > 0).length;

  let worstWindow = null;
  let bestWindow = null;
  let bestSqueezeWindow = null;

  for (const w of windows) {
    if (!worstWindow || w.totalReturnPct < worstWindow.totalReturnPct) worstWindow = w;
    if (!bestWindow || w.totalReturnPct > bestWindow.totalReturnPct) bestWindow = w;
    if (!bestSqueezeWindow || w.squeezePct > bestSqueezeWindow.squeezePct) bestSqueezeWindow = w;
  }

  const returns = windows.map((w) => Number(w.totalReturnPct || 0));
  const lumpReturns = windows.map((w) => Number(w.lumpSumReturnPct || 0));
  const squeezes = windows.map((w) => Number(w.squeezePct || 0));
  const sharpes = windows.map((w) => Number(w.sharpe || 0));
  const dcaDrawdowns = windows.map((w) => Number(w.dcaMaxDrawdownPct || 0));
  const lumpDrawdowns = windows.map((w) => Number(w.lumpMaxDrawdownPct || 0));

  const mean = (arr) => (arr.length ? arr.reduce((acc, v) => acc + v, 0) / arr.length : 0);

  return {
    ...meta,
    windows,
    summary: {
      totalWindows,
      dcaBeatLumpSum,
      dcaBeatLumpSumPct: totalWindows > 0 ? Number(((dcaBeatLumpSum / totalWindows) * 100).toFixed(1)) : 0,
      profitableWindows,
      winRatePct: totalWindows > 0 ? Number(((profitableWindows / totalWindows) * 100).toFixed(1)) : 0,
      worstReturnPct: totalWindows > 0 ? round2(Math.min(...returns)) : 0,
      bestReturnPct: totalWindows > 0 ? round2(Math.max(...returns)) : 0,
      medianReturnPct: round2(computeMedian(returns)),
      avgReturnPct: round2(mean(returns)),
      medianLumpReturnPct: round2(computeMedian(lumpReturns)),
      bestSqueezePct: totalWindows > 0 ? round2(Math.max(...squeezes)) : 0,
      worstSqueezePct: totalWindows > 0 ? round2(Math.min(...squeezes)) : 0,
      avgSharpe: round2(mean(sharpes)),
      minSharpe: totalWindows > 0 ? round2(Math.min(...sharpes)) : 0,
      maxSharpe: totalWindows > 0 ? round2(Math.max(...sharpes)) : 0,
      avgDcaMaxDrawdownPct: round2(mean(dcaDrawdowns)),
      avgLumpMaxDrawdownPct: round2(mean(lumpDrawdowns)),
      worstMaxDrawdownPct: totalWindows > 0 ? round2(Math.min(...dcaDrawdowns)) : 0,
      worstWindow: summarizeRollingWindow(worstWindow),
      bestWindow: summarizeRollingWindow(bestWindow),
      bestSqueezeWindow: summarizeRollingWindow(bestSqueezeWindow),
    },
  };
}

/**
 * Computes live risk-management evidence ("DCA's Real Edge"):
 * 1) Dec 2017 peak + 1Y crash protection (normalized to $10,000)
 * 2) Full-history weekly DCA vs Lump-Sum annualized volatility
 * 3) Four-year weekly rolling reliability
 */
export function computeRiskEdgeInsights(candles) {
  if (!Array.isArray(candles) || candles.length === 0) return null;

  const sorted = [...candles].sort((a, b) => a.candleDate.localeCompare(b.candleDate));

  // 1. Dec 2017 peak protection
  const dec2017 = sorted.filter((c) => c.candleDate >= '2017-12-01' && c.candleDate <= '2017-12-31');
  const peakPool = dec2017.length > 0 ? dec2017 : sorted;
  const peakBar = peakPool.reduce((best, cur) =>
    Number(cur.closePrice) > Number(best.closePrice) ? cur : best
  );
  const peakStart = peakBar.candleDate;
  const peakEnd = addMonthsIso(peakStart, 12);
  const peakDca = runDca(sorted, { amount: 100, freq: 'W', startDate: peakStart, endDate: peakEnd });

  let peakProtection = null;
  if (peakDca && peakDca.totalInvested > 0) {
    const scale = 10000 / peakDca.totalInvested;
    const lumpEndValue = Number((10000 * (1 + peakDca.lumpSumReturnPct / 100)).toFixed(0));
    const dcaEndValue = Number((peakDca.finalValue * scale).toFixed(0));
    const dcaAdvantagePct =
      lumpEndValue > 0 ? Number((((dcaEndValue - lumpEndValue) / lumpEndValue) * 100).toFixed(1)) : 0;

    peakProtection = {
      startDate: peakDca.startDate,
      endDate: peakDca.endDate,
      peakPrice: Number(Number(peakBar.closePrice).toFixed(0)),
      capital: 10000,
      lumpEndValue,
      dcaEndValue,
      dcaAdvantagePct,
    };
  }

  // 2. Weekly DCA vs Lump-Sum volatility
  const fullWeekly = runDca(sorted, { amount: 100, freq: 'W' });

  // 3. Four-year weekly rule (2017-2022 starts where available)
  const cycleCandles = sorted.filter((c) => c.candleDate >= '2017-01-01');
  const rollingSource = cycleCandles.length > 1500 ? cycleCandles : sorted;
  const fourYearRolling = runRolling(rollingSource, {
    amount: 100,
    freq: 'W',
    rollingWindow: '4y',
    rollingStep: '1m',
  });

  const cycleStarts = fourYearRolling.windows.filter((w) => w.startDate <= '2022-12-31');
  const ruleWindows = cycleStarts.length > 0 ? cycleStarts : fourYearRolling.windows;
  const profitable = ruleWindows.filter((w) => w.totalReturnPct > 0).length;
  const weakestReturnPct =
    ruleWindows.length > 0 ? Math.min(...ruleWindows.map((w) => w.totalReturnPct)) : 0;

  return {
    peakProtection,
    volatility: fullWeekly
      ? {
          dcaVolPct: fullWeekly.dcaVolPct,
          lumpVolPct: fullWeekly.lumpVolPct,
          dcaMaxDrawdownPct: fullWeekly.dcaMaxDrawdownPct,
          lumpMaxDrawdownPct: fullWeekly.lumpMaxDrawdownPct,
        }
      : null,
    fourYearRule: {
      totalPlans: ruleWindows.length,
      profitablePlans: profitable,
      profitRatePct:
        ruleWindows.length > 0 ? Number(((profitable / ruleWindows.length) * 100).toFixed(1)) : 0,
      weakestReturnPct: Number(weakestReturnPct.toFixed(1)),
    },
  };
}

export async function getRiskEdgeInsights() {
  const candles = await candleRepo.getCandles({ symbol: 'BTC/USDT', timeframe: '1d' });
  return computeRiskEdgeInsights(candles);
}

export async function getDatasetMetadata() {
  return candleRepo.getDatasetMeta('BTC/USDT', '1d');
}

function summarizeForCompare(res) {
  if (!res) return null;
  return {
    strategy: res.strategy,
    totalInvested: res.totalInvested,
    finalValue: res.finalValue,
    totalReturnPct: res.totalReturnPct,
    squeezePct: res.squeezePct,
    dollarSqueeze: res.dollarSqueeze,
    sharpe: res.sharpe,
    dcaMaxDrawdownPct: res.dcaMaxDrawdownPct,
    dcaVolPct: res.dcaVolPct,
    avgPrice: res.avgPrice,
  };
}

/**
 * Runs the requested single DCA strategy alongside both Fixed DCA and Smart Dip (1.5x/2x)
 * so the UI and AI Analysis can compare Fixed vs. Smart Dip vs. Lump-Sum in one run.
 */
export function runDcaWithComparison(candles, params = {}) {
  const strategy = params.strategy === 'dip' ? 'dip' : 'fixed';
  const primary = runDca(candles, { ...params, strategy });
  if (!primary) return null;

  const fixedRes =
    strategy === 'fixed' ? primary : runDca(candles, { ...params, strategy: 'fixed' });
  const dipRes =
    strategy === 'dip' ? primary : runDca(candles, { ...params, strategy: 'dip' });

  primary.equityCurve = primary.equityCurve.map((pt, idx) => ({
    ...pt,
    fixedEquity: fixedRes?.equityCurve?.[idx]?.equity ?? pt.equity,
    fixedDrawdownPct: fixedRes?.equityCurve?.[idx]?.dcaDrawdownPct ?? pt.dcaDrawdownPct,
    dipEquity: dipRes?.equityCurve?.[idx]?.equity ?? pt.equity,
    dipDrawdownPct: dipRes?.equityCurve?.[idx]?.dcaDrawdownPct ?? pt.dcaDrawdownPct,
  }));

  primary.comparison = {
    fixed: summarizeForCompare(fixedRes),
    dip: summarizeForCompare(dipRes),
  };

  return primary;
}

export async function executeSingleBacktest({
  userId = null,
  amount = 500,
  freq = 'MS',
  startDate = null,
  endDate = null,
  initialCash = 0,
  strategy = 'fixed',
}) {
  const candles = await candleRepo.getCandles({ symbol: 'BTC/USDT', timeframe: '1d', startDate, endDate });
  const result = runDcaWithComparison(candles, {
    amount,
    freq,
    startDate,
    endDate,
    initialCash,
    strategy,
  });
  if (!result) {
    const err = new Error('No market candle data found for the selected date range.');
    err.status = 404;
    throw err;
  }

  if (userId) {
    try {
      result.id = await backtestRepo.saveBacktestWithMessages({ userId, run: result });
    } catch (err) {
      // Persisting history is best-effort; never discard a computed result.
      logger.error({ err }, 'Failed to persist backtest run');
    }
  }
  return result;
}

export async function executeRollingBacktest({
  userId = null,
  amount = 500,
  freq = 'MS',
  rollingWindow = '3y',
  rollingStep = '1y',
  initialCash = 0,
  strategy = 'fixed',
}) {
  const candles = await candleRepo.getCandles({ symbol: 'BTC/USDT', timeframe: '1d' });
  const rolling = runRolling(candles, {
    amount,
    freq,
    rollingWindow,
    rollingStep,
    initialCash,
    strategy,
  });

  if (rolling.windows.length === 0) {
    const err = new Error('Insufficient candle history for the requested rolling window.');
    err.status = 400;
    throw err;
  }

  if (userId && rolling.windows.length > 0) {
    const latest = rolling.windows[rolling.windows.length - 1];
    try {
      await backtestRepo.saveBacktestWithMessages({
        userId,
        run: { ...latest, mode: 'rolling' },
      });
    } catch (err) {
      // Persisting history is best-effort; never discard computed windows.
      logger.error({ err }, 'Failed to persist rolling backtest run');
    }
  }
  return rolling;
}

export async function getUserHistory(userId) {
  return backtestRepo.listBacktestHistory(userId);
}

export async function getUserRunDetail(userId, runId) {
  const run = await backtestRepo.getBacktestById(userId, runId);
  if (!run) {
    const err = new Error('Backtest run not found.');
    err.status = 404;
    throw err;
  }
  return run;
}

export async function removeUserRun(userId, runId) {
  const deleted = await backtestRepo.deleteBacktestById(userId, runId);
  if (!deleted) {
    const err = new Error('Backtest run not found.');
    err.status = 404;
    throw err;
  }
  return { deleted: true };
}
