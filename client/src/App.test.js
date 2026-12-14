import { describe, it, expect } from 'vitest';
import {
  buildCsvContent,
  buildHtmlReport,
  buildRollingCsvContent,
  buildRollingHtmlReport,
  buildAnalysisMarkdown,
  buildAnalysisDoc,
} from './utils/exportReport.js';

const SAMPLE_RESULT = {
  symbol: 'BTC/USDT',
  startDate: '2020-01-01',
  endDate: '2020-12-31',
  freq: 'MS',
  amount: 500,
  totalInvested: 6000,
  finalValue: 12000,
  totalReturnPct: 100,
  lumpSumReturnPct: 80,
  squeezePct: 20,
  sharpe: 1.5,
  equityCurve: [
    { date: '2020-01-01', closePrice: 7200, cumInvested: 500, equity: 500 },
    { date: '2020-12-31', closePrice: 29000, cumInvested: 6000, equity: 12000 },
  ],
  yearBreakdown: [
    { year: 2020, invested: 6000, value: 12000, pnl: 6000, returnPct: 100, contributions: 12 },
  ],
};

describe('SatoshiDCA export helpers', () => {
  it('builds CSV content with header and data rows', () => {
    const csv = buildCsvContent(SAMPLE_RESULT);
    expect(csv).toContain('Date,ClosePrice,CumInvested,Equity');
    expect(csv).toContain('2020-12-31,29000,6000,12000');
  });

  it('builds standalone HTML report', () => {
    const html = buildHtmlReport(SAMPLE_RESULT);
    expect(html).toContain('SatoshiDCA Backtest Report');
    expect(html).toContain('2020-01-01');
    expect(html).toContain('$12,000');
  });

  it('builds Markdown and Docs exports for AI Model Analysis', () => {
    const analysisData = {
      provider: 'gemini',
      model: 'gemini-3.1-flash-lite',
      temperature: 0.7,
      analysis: '### 1. Performance & Squeeze Verdict\n- **Squeeze:** +20%',
    };
    const md = buildAnalysisMarkdown(SAMPLE_RESULT, analysisData);
    expect(md).toContain('# SatoshiDCA Model Analysis');
    expect(md).toContain('### 1. Performance & Squeeze Verdict');

    const doc = buildAnalysisDoc(SAMPLE_RESULT, analysisData);
    expect(doc).toContain('xmlns:w="urn:schemas-microsoft-com:office:word"');
    expect(doc).toContain('<h3>1. Performance &amp; Squeeze Verdict</h3>');
  });

  it('builds rolling CSV, HTML, and rolling AI analysis exports', () => {
    const rolling = {
      symbol: 'BTC/USDT',
      rollingWindow: '3y',
      rollingStep: '1y',
      freq: 'MS',
      amount: 500,
      summary: {
        totalWindows: 2,
        profitableWindows: 2,
        winRatePct: 100,
        dcaBeatLumpSum: 1,
        medianReturnPct: 82.53,
        worstReturnPct: 81.92,
        bestReturnPct: 83.13,
        bestSqueezePct: 50.03,
      },
      windows: [
        {
          windowIndex: 1,
          period: '2017-08-17 → 2020-08-17',
          totalReturnPct: 81.92,
          lumpSumReturnPct: 186.6,
          squeezePct: -104.68,
          dcaMaxDrawdownPct: -42,
          lumpMaxDrawdownPct: -80,
          sharpe: 0.7,
        },
        {
          windowIndex: 2,
          period: '2021-08-17 → 2024-08-17',
          totalReturnPct: 83.13,
          lumpSumReturnPct: 33.1,
          squeezePct: 50.03,
          dcaMaxDrawdownPct: -35,
          lumpMaxDrawdownPct: -72,
          sharpe: 0.38,
        },
      ],
    };

    const csv = buildRollingCsvContent(rolling);
    expect(csv).toContain('Window,Period,StartDate,EndDate,DCAReturnPct');
    expect(csv).toContain('2021-08-17,2024-08-17,83.13,33.1,50.03');

    const html = buildRollingHtmlReport(rolling);
    expect(html).toContain('SatoshiDCA Rolling Windows Report');
    expect(html).toContain('2017-08-17 → 2020-08-17');

    const analysisData = {
      provider: 'gemini',
      model: 'gemini-3.1-flash-lite',
      temperature: 0.7,
      verdict: {
        status: 'working',
        label: 'DCA Strategy Working',
        symbol: 'BTC/USDT',
        summary: '100% of windows finished profitable.',
      },
      analysis: '### 1. Consistency & Entry-Timing Resilience\n- **Win Rate:** 100%',
    };
    const md = buildAnalysisMarkdown(rolling, analysisData);
    expect(md).toContain('# SatoshiDCA Rolling Model Analysis');
    expect(md).toContain('**Rolling Window:** 3y');
    expect(md).toContain('**Verdict:** DCA Strategy Working');

    const doc = buildAnalysisDoc(rolling, analysisData);
    expect(doc).toContain('SatoshiDCA Rolling Model Analysis');
    expect(doc).toContain('Window:</strong> 3y (1y step, 2 windows)');
    expect(doc).toContain('<strong>Verdict:</strong> DCA Strategy Working');
  });
});
