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
});
