// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import RollingTable from './RollingTable.jsx';

afterEach(cleanup);

const ROLLING = {
  rollingWindow: '3y',
  rollingStep: '1y',
  summary: { totalWindows: 1, dcaBeatLumpSum: 1, profitableWindows: 1, winRatePct: 100 },
  windows: [
    {
      windowIndex: 1,
      period: '2018-01-01 → 2021-01-01',
      totalReturnPct: 50,
      lumpSumReturnPct: 40,
      squeezePct: 10,
      dcaMaxDrawdownPct: -32.5,
      sharpe: 1.2,
    },
  ],
};

describe('RollingTable', () => {
  it('shows a prompt when there are no rolling results', () => {
    render(<RollingTable rollingResults={null} />);
    expect(screen.getByText(/Run Backtest/)).toBeTruthy();
  });

  it('renders each window with Max DD and summary without clickable inspection rows', () => {
    render(<RollingTable rollingResults={ROLLING} />);

    expect(screen.getByText('2018-01-01 → 2021-01-01')).toBeTruthy();
    expect(screen.getByText('-32.50%')).toBeTruthy();
    expect(screen.getByText(/Profitable: 1\/1 \(100%\)/)).toBeTruthy();
    expect(screen.queryByTitle('Click to inspect this window')).toBeNull();
  });
});
