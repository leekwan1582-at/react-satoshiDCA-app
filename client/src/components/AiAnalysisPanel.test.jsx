// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import AiAnalysisPanel from './AiAnalysisPanel.jsx';

afterEach(cleanup);

const RESULT = {
  symbol: 'BTC/USDT',
  startDate: '2020-01-01',
  endDate: '2024-12-31',
  strategy: 'fixed',
  freq: 'MS',
  amount: 500,
};

describe('AiAnalysisPanel', () => {
  it('asks the user to run a backtest first when there is no result', () => {
    render(
      <AiAnalysisPanel result={null} analysisData={null} loading={false} error="" onRunAnalysis={() => {}} />
    );
    expect(screen.getByText(/Run a backtest first/)).toBeTruthy();
  });

  it('triggers analysis from the button', () => {
    const onRun = vi.fn();
    render(
      <AiAnalysisPanel result={RESULT} analysisData={null} loading={false} error="" onRunAnalysis={onRun} />
    );
    fireEvent.click(screen.getByRole('button', { name: /Analyze Backtest/i }));
    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it('renders the markdown analysis and provider badge', () => {
    const analysisData = {
      provider: 'gemini',
      model: 'gemini-3.1-flash-lite',
      temperature: 0.7,
      fallbackUsed: false,
      analysis: '### 1. Performance & Squeeze Verdict\n\n- **Squeeze:** +20%',
    };
    render(
      <AiAnalysisPanel
        result={RESULT}
        analysisData={analysisData}
        loading={false}
        error=""
        onRunAnalysis={() => {}}
      />
    );
    expect(screen.getByText(/Performance & Squeeze Verdict/)).toBeTruthy();
    expect(screen.getByText(/gemini-3\.1-flash-lite/)).toBeTruthy();
  });
});
