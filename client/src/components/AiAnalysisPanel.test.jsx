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

  it('supports rolling mode prompts and button label', () => {
    const { rerender } = render(
      <AiAnalysisPanel
        mode="rolling"
        result={RESULT}
        rollingResults={null}
        analysisData={null}
        loading={false}
        error=""
        onRunAnalysis={() => {}}
      />
    );
    expect(screen.getByText(/Run a rolling backtest first/)).toBeTruthy();

    const onRun = vi.fn();
    rerender(
      <AiAnalysisPanel
        mode="rolling"
        result={RESULT}
        rollingResults={{
          rollingWindow: '3y',
          rollingStep: '1y',
          windows: [{ windowIndex: 1, period: '2020-01-01 → 2023-01-01' }],
        }}
        analysisData={null}
        loading={false}
        error=""
        onRunAnalysis={onRun}
      />
    );

    expect(screen.getByText('Rolling Analysis')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Analyze Rolling Windows/i }));
    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it('renders the Summary / Conclusion verdict callout for working and not-working verdicts', () => {
    const { rerender } = render(
      <AiAnalysisPanel
        mode="rolling"
        result={RESULT}
        rollingResults={{
          rollingWindow: '3y',
          rollingStep: '1y',
          windows: [{ windowIndex: 1, period: '2020-01-01 → 2023-01-01' }],
        }}
        analysisData={{
          provider: 'gemini',
          model: 'gemini-3.1-flash-lite',
          temperature: 0.7,
          verdict: {
            status: 'working',
            label: 'DCA Strategy Working',
            symbol: 'BTC/USDT',
            summary: 'DCA was profitable across 100% of windows.',
          },
          analysis: '### 4. Summary & Conclusion\n- Working',
        }}
        loading={false}
        error=""
        onRunAnalysis={() => {}}
      />
    );

    expect(screen.getByText('Summary / Conclusion')).toBeTruthy();
    expect(screen.getByText('BTC/USDT')).toBeTruthy();
    expect(screen.getByText('DCA Strategy Working')).toBeTruthy();
    expect(screen.getByText('DCA was profitable across 100% of windows.')).toBeTruthy();

    rerender(
      <AiAnalysisPanel
        mode="rolling"
        result={RESULT}
        rollingResults={{
          rollingWindow: '3y',
          rollingStep: '1y',
          windows: [{ windowIndex: 1, period: '2020-01-01 → 2023-01-01' }],
        }}
        analysisData={{
          provider: 'gemini',
          model: 'gemini-3.1-flash-lite',
          temperature: 0.7,
          verdict: {
            status: 'not_working',
            label: 'DCA Strategy Not Working',
            symbol: 'ALT/USDT',
            summary: 'DCA lost money across tested windows.',
          },
          analysis: '### 4. Summary & Conclusion\n- Not working',
        }}
        loading={false}
        error=""
        onRunAnalysis={() => {}}
      />
    );

    expect(screen.getByText('ALT/USDT')).toBeTruthy();
    expect(screen.getByText('DCA Strategy Not Working')).toBeTruthy();
    expect(screen.getByText('DCA lost money across tested windows.')).toBeTruthy();
  });
});
