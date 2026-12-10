import test from 'node:test';
import assert from 'node:assert/strict';
import { getLlmConfig, parsePromptFallback } from '../services/aiService.js';

test('getLlmConfig reads LLM_PROVIDER and clamps LLM_TEMPERATURE', () => {
  const prevProvider = process.env.LLM_PROVIDER;
  const prevTemp = process.env.LLM_TEMPERATURE;

  process.env.LLM_PROVIDER = 'llama';
  process.env.LLM_TEMPERATURE = '0.35';
  const cfg = getLlmConfig();
  assert.equal(cfg.provider, 'llama');
  assert.equal(cfg.temperature, 0.35);

  process.env.LLM_TEMPERATURE = '2.5';
  assert.equal(getLlmConfig().temperature, 1);

  if (prevProvider === undefined) delete process.env.LLM_PROVIDER;
  else process.env.LLM_PROVIDER = prevProvider;
  if (prevTemp === undefined) delete process.env.LLM_TEMPERATURE;
  else process.env.LLM_TEMPERATURE = prevTemp;
});

test('parsePromptFallback routes single DCA, rolling DCA, and metric explanations', () => {
  assert.deepEqual(parsePromptFallback('Run $250 weekly from 2020-01-01 to 2023-01-01'), {
    tool: 'run_single_dca',
    args: { amount: 250, freq: 'W', startDate: '2020-01-01', endDate: '2023-01-01' },
  });

  assert.deepEqual(parsePromptFallback('Run rolling 3y window with $500 monthly'), {
    tool: 'run_rolling_dca',
    args: { amount: 500, freq: 'MS', rollingWindow: '3y', rollingStep: '1y' },
  });

  assert.deepEqual(parsePromptFallback('What does Squeeze mean?'), {
    tool: 'explain_metrics',
    args: { metricName: 'squeeze' },
  });
});
