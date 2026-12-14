// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import KpiGrid from './KpiGrid.jsx';

afterEach(cleanup);

const RESULT = {
  totalInvested: 6000,
  numContributions: 12,
  amount: 500,
  finalValue: 12000,
  totalPnl: 6000,
  totalReturnPct: 100,
  lumpSumReturnPct: 80,
  squeezePct: 20,
  dollarSqueeze: 1200,
  sharpe: 1.5,
  sharpeSpread: 0.2,
  dcaMaxDrawdownPct: -30,
};

describe('KpiGrid', () => {
  it('renders nothing when there is no result', () => {
    const { container } = render(<KpiGrid result={null} />);
    expect(container.innerHTML).toBe('');
  });

  it('renders the headline KPI cards', () => {
    render(<KpiGrid result={RESULT} />);
    expect(screen.getByText('Invested')).toBeTruthy();
    expect(screen.getByText('$6,000')).toBeTruthy();
    expect(screen.getByText('$12,000')).toBeTruthy();
    expect(screen.getByText(/Squeeze \(DCA - Lump\)/)).toBeTruthy();
    expect(screen.getByText(/\+20\.00%/)).toBeTruthy();
  });

  it('renders rolling summary KPIs and hides single KPIs when mode is rolling', () => {
    const rollingResults = {
      rollingWindow: '3y',
      rollingStep: '1y',
      summary: {
        totalWindows: 7,
        profitableWindows: 7,
        winRatePct: 100,
        dcaBeatLumpSum: 1,
        dcaBeatLumpSumPct: 14.3,
        worstReturnPct: 3.24,
        bestReturnPct: 416.33,
        medianReturnPct: 81.92,
        medianLumpReturnPct: 142.39,
        bestSqueezePct: 50.03,
        avgSharpe: 0.74,
      },
      windows: [{ windowIndex: 1, totalReturnPct: 81.92, lumpSumReturnPct: 186.6, squeezePct: -104.68, sharpe: 0.7 }],
    };

    render(<KpiGrid mode="rolling" result={RESULT} rollingResults={rollingResults} />);
    expect(screen.getByText('Windows Tested')).toBeTruthy();
    expect(screen.getByText('7')).toBeTruthy();
    expect(screen.getByText('7/7 (100%)')).toBeTruthy();
    expect(screen.getByText('+81.92%')).toBeTruthy();
    expect(screen.getByText('1/7 (14.3%)')).toBeTruthy();
    expect(screen.queryByText('Invested')).toBeNull();
  });

  it('renders nothing in rolling mode when rollingResults is missing', () => {
    const { container } = render(<KpiGrid mode="rolling" result={RESULT} rollingResults={null} />);
    expect(container.innerHTML).toBe('');
  });
});
