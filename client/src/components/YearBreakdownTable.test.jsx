// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import YearBreakdownTable from './YearBreakdownTable.jsx';

afterEach(cleanup);

describe('YearBreakdownTable', () => {
  it('shows an empty message when there are no rows', () => {
    render(<YearBreakdownTable rows={[]} />);
    expect(screen.getByText(/No yearly breakdown available/)).toBeTruthy();
  });

  it('renders one row per year', () => {
    render(
      <YearBreakdownTable
        rows={[
          {
            year: 2020,
            invested: 6000,
            value: 12000,
            pnl: 6000,
            returnPct: 100,
            contributions: 12,
          },
        ]}
      />
    );
    expect(screen.getByText('2020')).toBeTruthy();
    expect(screen.getByText('$6,000')).toBeTruthy();
    expect(screen.getByText('+$6,000')).toBeTruthy();
  });
});
