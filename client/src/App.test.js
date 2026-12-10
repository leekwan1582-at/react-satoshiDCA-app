import { describe, it, expect } from 'vitest';
import {
  buildCsvContent,
  buildHtmlReport,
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
});
