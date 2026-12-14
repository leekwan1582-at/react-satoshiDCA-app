// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { Provider } from 'jotai';

const mockGet = vi.fn();
const mockPost = vi.fn();

vi.mock('../services/api.js', () => ({
  default: {
    get: (...args) => mockGet(...args),
    post: (...args) => mockPost(...args),
  },
}));

vi.mock('../components/EquityChart.jsx', () => ({
  default: () => <div data-testid="equity-chart">Equity Chart Mock</div>,
}));

vi.mock('../components/DrawdownChart.jsx', () => ({
  default: () => <div data-testid="drawdown-chart">Drawdown Chart Mock</div>,
}));

import TerminalPage from './TerminalPage.jsx';

const SINGLE_RESULT = {
  symbol: 'BTC/USDT',
  mode: 'single',
  strategy: 'fixed',
  amount: 500,
  freq: 'MS',
  startDate: '2020-01-01',
  endDate: '2024-12-31',
  totalInvested: 30000,
  numContributions: 60,
  finalValue: 60000,
  totalPnl: 30000,
  totalReturnPct: 100,
  lumpSumReturnPct: 120,
  squeezePct: -20,
  dollarSqueeze: -6000,
  sharpe: 1.2,
  sharpeSpread: -0.1,
  dcaMaxDrawdownPct: -40,
  yearBreakdown: [],
  equityCurve: [],
};

const ROLLING_RESULTS = {
  symbol: 'BTC/USDT',
  amount: 500,
  freq: 'MS',
  rollingWindow: '3y',
  rollingStep: '1y',
  summary: {
    totalWindows: 2,
    profitableWindows: 2,
    winRatePct: 100,
    dcaBeatLumpSum: 1,
    dcaBeatLumpSumPct: 50,
    worstReturnPct: 45,
    bestReturnPct: 83.13,
    medianReturnPct: 64.07,
    medianLumpReturnPct: 80.7,
    bestSqueezePct: 50.03,
    avgSharpe: 0.51,
  },
  windows: [
    {
      windowIndex: 1,
      period: '2019-08-17 → 2022-08-17',
      totalReturnPct: 45,
      lumpSumReturnPct: 128.3,
      squeezePct: -83.3,
      dcaMaxDrawdownPct: -48,
      sharpe: 0.63,
      equityCurve: [{ date: '2019-08-17', equity: 500 }],
      yearBreakdown: [{ year: 2019, returnPct: 10 }],
    },
    {
      windowIndex: 2,
      period: '2021-08-17 → 2024-08-17',
      totalReturnPct: 83.13,
      lumpSumReturnPct: 33.1,
      squeezePct: 50.03,
      dcaMaxDrawdownPct: -35,
      sharpe: 0.38,
    },
  ],
};

beforeEach(() => {
  mockGet.mockReset();
  mockPost.mockReset();

  mockGet.mockImplementation((url) => {
    if (url === '/candles/meta') return Promise.resolve({ data: { count: 1000 } });
    if (url === '/backtests/risk-edge') return Promise.resolve({ data: { insights: null } });
    return Promise.resolve({ data: {} });
  });

  mockPost.mockImplementation((url, body) => {
    if (url === '/backtests/run' && body?.mode === 'rolling') {
      return Promise.resolve({
        data: { mode: 'rolling', result: null, rollingResults: ROLLING_RESULTS },
      });
    }
    if (url === '/backtests/run') {
      return Promise.resolve({
        data: { mode: 'single', result: SINGLE_RESULT, rollingResults: null },
      });
    }
    if (url === '/chat/analyze') {
      return Promise.resolve({
        data: {
          provider: 'gemini',
          model: 'gemini-3.1-flash-lite',
          temperature: 0.7,
          fallbackUsed: true,
          analysis: '### 1. Consistency & Entry-Timing Resilience\n- **Win Rate:** 100%',
        },
      });
    }
    return Promise.resolve({ data: {} });
  });
});

afterEach(cleanup);

describe('TerminalPage strict mode separation', () => {
  it('hides Rolling Windows in Single mode and hides single-run tabs in Rolling mode', async () => {
    render(
      <Provider>
        <TerminalPage />
      </Provider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('equity-chart')).toBeTruthy();
    });

    // Single mode shows single-run tabs and hides Rolling Windows
    expect(screen.getByRole('button', { name: /Equity Curve/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Year Breakdown/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Drawdown/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /AI Analysis/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Rolling Windows/i })).toBeNull();

    // Switch to Rolling mode and run backtest
    const modeSelect = screen.getAllByRole('combobox')[0];
    fireEvent.change(modeSelect, { target: { value: 'rolling' } });
    fireEvent.click(screen.getByRole('button', { name: /Run Backtest/i }));

    await waitFor(() => {
      expect(screen.getByText('2021-08-17 → 2024-08-17')).toBeTruthy();
    });

    // Rolling mode shows Rolling Windows + AI Analysis only, plus Rolling KPIs
    expect(screen.getByRole('button', { name: /Rolling Windows/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /AI Analysis/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Equity Curve/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Year Breakdown/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Drawdown/i })).toBeNull();
    expect(screen.getByText('Windows Tested')).toBeTruthy();
    expect(screen.queryByText('Invested')).toBeNull();

    // Switching to AI Analysis in Rolling mode posts rollingResults (not result)
    fireEvent.click(screen.getByRole('button', { name: /AI Analysis/i }));
    fireEvent.click(screen.getByRole('button', { name: /Analyze Rolling Windows/i }));

    await waitFor(() => {
      expect(screen.getByText(/Consistency & Entry-Timing Resilience/)).toBeTruthy();
    });

    const analyzeCall = mockPost.mock.calls.find(([url]) => url === '/chat/analyze');
    expect(analyzeCall).toBeTruthy();
    expect(analyzeCall[1].rollingResults.windows).toHaveLength(2);
    expect(analyzeCall[1].rollingResults.windows[0]).not.toHaveProperty('equityCurve');
    expect(analyzeCall[1].rollingResults.windows[0]).not.toHaveProperty('yearBreakdown');
  });
});
