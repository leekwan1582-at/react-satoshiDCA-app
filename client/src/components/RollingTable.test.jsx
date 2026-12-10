// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import RollingTable from './RollingTable.jsx';

afterEach(cleanup);

const ROLLING = {
  rollingWindow: '3y',
  rollingStep: '1y',
  summary: { totalWindows: 1, dcaBeatLumpSum: 1 },
  windows: [
    {
      windowIndex: 1,
      period: '2018-01-01 → 2021-01-01',
      totalReturnPct: 50,
      lumpSumReturnPct: 40,
      squeezePct: 10,
      sharpe: 1.2,
    },
  ],
};

describe('RollingTable', () => {
  it('shows a prompt when there are no rolling results', () => {
    render(<RollingTable rollingResults={null} onSelectRollingWindow={() => {}} />);
    expect(screen.getByText(/Switch mode to/)).toBeTruthy();
  });

  it('renders each window and notifies on click', () => {
    const onSelect = vi.fn();
    render(<RollingTable rollingResults={ROLLING} onSelectRollingWindow={onSelect} />);

    const cell = screen.getByText('2018-01-01 → 2021-01-01');
    expect(cell).toBeTruthy();

    fireEvent.click(cell);
    expect(onSelect).toHaveBeenCalledWith(ROLLING.windows[0]);
  });
});
