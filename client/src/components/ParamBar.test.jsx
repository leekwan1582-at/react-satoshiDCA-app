// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ParamBar from './ParamBar.jsx';

afterEach(cleanup);

describe('ParamBar', () => {
  it('submits the default single-run payload (strategy is not user-selectable)', () => {
    const onRun = vi.fn();
    render(<ParamBar loading={false} onRunBacktest={onRun} />);

    fireEvent.click(screen.getByRole('button', { name: /Run Backtest/i }));

    expect(onRun).toHaveBeenCalledTimes(1);
    expect(onRun.mock.calls[0][0]).toMatchObject({
      mode: 'single',
      strategy: 'fixed',
      amount: 500,
      initialCash: 0,
      freq: 'MS',
      startDate: '2020-01-01',
      endDate: '2024-12-31',
      rollingWindow: '3y',
      rollingStep: '1y',
    });
  });

  it('submits rolling mode without a fixed date range', () => {
    const onRun = vi.fn();
    render(<ParamBar loading={false} onRunBacktest={onRun} />);

    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'rolling' } });
    fireEvent.click(screen.getByRole('button', { name: /Run Backtest/i }));

    expect(onRun.mock.calls[0][0]).toMatchObject({
      mode: 'rolling',
      startDate: null,
      endDate: null,
    });
  });
});
