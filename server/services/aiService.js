import { GoogleGenAI, Type } from '@google/genai';
import { loadEnv } from '../config/env.js';
import * as dcaService from './dcaService.js';
import * as backtestRepo from '../data/backtestRepo.js';

loadEnv();

const METRIC_DEFINITIONS = {
  squeeze:
    'Squeeze is the percentage-point spread between DCA Return and Lump-Sum Return (DCA% - LumpSum%). Positive Squeeze means Dollar-Cost Averaging outperformed investing everything on day one.',
  sharpe:
    'Annualized Sharpe Ratio measures risk-adjusted return using daily equity returns: sqrt(252) * mean(daily_return) / std(daily_return). Higher values indicate better return per unit of volatility.',
  dca:
    'Dollar-Cost Averaging (DCA) invests a fixed dollar amount on a recurring schedule (e.g., Monthly MS or Weekly W) regardless of asset price, reducing entry-timing risk.',
  risk:
    "DCA's real edge is risk management: buying through drawdowns lowers average cost basis during crashes (like Dec 2017 → 2018), cuts return volatility, and historically made 4-year weekly cycles finish in profit.",
};

export function getLlmConfig() {
  const provider = (process.env.LLM_PROVIDER || 'gemini').trim().toLowerCase();
  const tempRaw = Number.parseFloat(process.env.LLM_TEMPERATURE ?? '0.7');
  const temperature = Number.isFinite(tempRaw) ? Math.min(1, Math.max(0, tempRaw)) : 0.7;

  return {
    provider,
    temperature,
    geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
    geminiModel: process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
    llamaBaseUrl: (process.env.LLAMA_BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, ''),
    llamaHealthUrl: process.env.LLAMA_HEALTH_URL || 'http://127.0.0.1:8080/health',
    llamaModel: process.env.LLAMA_MODEL || 'granite-4.2-3b',
  };
}

const TOOL_SPECS = [
  {
    name: 'run_single_dca',
    description: 'Run a single-period Dollar-Cost Averaging (DCA) backtest on BTC/USDT daily prices.',
    parameters: {
      type: 'object',
      properties: {
        amount: { type: 'number', description: 'Contribution amount in USD per period (default 500).' },
        freq: { type: 'string', description: 'Frequency: D (daily), W (weekly), MS (monthly), QS (quarterly), YS (yearly).' },
        startDate: { type: 'string', description: 'Start date YYYY-MM-DD (optional).' },
        endDate: { type: 'string', description: 'End date YYYY-MM-DD (optional).' },
      },
      required: ['amount', 'freq'],
    },
  },
  {
    name: 'run_rolling_dca',
    description: 'Run rolling-window DCA backtests across historical periods (e.g., 3y windows stepped by 1y).',
    parameters: {
      type: 'object',
      properties: {
        amount: { type: 'number', description: 'Contribution amount in USD per period (default 500).' },
        freq: { type: 'string', description: 'Frequency: D, W, MS, QS, YS.' },
        rollingWindow: { type: 'string', description: 'Window size such as 3y, 2y, 1y, 6m.' },
        rollingStep: { type: 'string', description: 'Step size such as 1y, 6m, 3m.' },
      },
      required: ['rollingWindow', 'rollingStep'],
    },
  },
  {
    name: 'explain_metrics',
    description: 'Explain a quantitative DCA metric such as squeeze, sharpe, or dca.',
    parameters: {
      type: 'object',
      properties: {
        metricName: { type: 'string', description: 'Metric name: squeeze, sharpe, or dca.' },
      },
      required: ['metricName'],
    },
  },
];

/**
 * Deterministic natural-language fallback parser when an external LLM is unavailable.
 */
export function parsePromptFallback(message) {
  const text = String(message || '').trim();
  const lower = text.toLowerCase();

  if (lower.includes('squeeze') && (lower.includes('what') || lower.includes('explain') || lower.includes('mean'))) {
    return { tool: 'explain_metrics', args: { metricName: 'squeeze' } };
  }
  if (lower.includes('sharpe') && (lower.includes('what') || lower.includes('explain') || lower.includes('mean'))) {
    return { tool: 'explain_metrics', args: { metricName: 'sharpe' } };
  }
  if (lower.includes('risk') || lower.includes('drawdown') || lower.includes('four-year') || lower.includes('4-year')) {
    return { tool: 'explain_metrics', args: { metricName: 'risk' } };
  }

  const amountMatch = text.match(/\$?\s*(\d{2,6}(?:\.\d+)?)/);
  const amount = amountMatch ? Number(amountMatch[1]) : 500;

  let freq = 'MS';
  if (/\bweekly\b|\bweek\b|\b1w\b/i.test(text)) freq = 'W';
  else if (/\bdaily\b|\bday\b/i.test(text)) freq = 'D';
  else if (/\bquarter|\bqs\b/i.test(text)) freq = 'QS';
  else if (/\byearly\b|\bannual\b|\bys\b/i.test(text)) freq = 'YS';

  if (/\brolling\b/i.test(text)) {
    const winMatch = text.match(/\b(\d+\s*[ym])\b/i);
    const rollingWindow = winMatch ? winMatch[1].replace(/\s+/g, '').toLowerCase() : '3y';
    return {
      tool: 'run_rolling_dca',
      args: { amount, freq, rollingWindow, rollingStep: '1y' },
    };
  }

  const dates = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/g) || [];
  return {
    tool: 'run_single_dca',
    args: {
      amount,
      freq,
      startDate: dates[0] || null,
      endDate: dates[1] || null,
    },
  };
}

async function executeToolCall(name, args, userId) {
  if (name === 'run_single_dca') {
    const result = await dcaService.executeSingleBacktest({
      userId: null, // persisted together with chat messages below
      amount: args.amount ?? 500,
      freq: args.freq || 'MS',
      startDate: args.startDate || null,
      endDate: args.endDate || null,
    });
    return { result, rollingResults: null, toolOutput: result };
  }

  if (name === 'run_rolling_dca') {
    const rolling = await dcaService.executeRollingBacktest({
      userId: null,
      amount: args.amount ?? 500,
      freq: args.freq || 'MS',
      rollingWindow: args.rollingWindow || '3y',
      rollingStep: args.rollingStep || '1y',
    });
    const lastWin = rolling.windows[rolling.windows.length - 1] || null;
    return { result: lastWin, rollingResults: rolling, toolOutput: rolling.summary };
  }

  if (name === 'explain_metrics') {
    const key = String(args.metricName || 'squeeze').toLowerCase();
    const explanation = METRIC_DEFINITIONS[key] || METRIC_DEFINITIONS.squeeze;
    return { result: null, rollingResults: null, toolOutput: { metric: key, explanation } };
  }

  // Fallback if unknown tool
  return { result: null, rollingResults: null, toolOutput: { userId } };
}

function formatDeterministicReply(toolName, execution) {
  if (toolName === 'explain_metrics') {
    return execution.toolOutput.explanation;
  }
  if (toolName === 'run_rolling_dca' && execution.rollingResults) {
    const { windows, summary, rollingWindow, rollingStep } = execution.rollingResults;
    return `Completed ${summary.totalWindows} rolling ${rollingWindow} windows (step ${rollingStep}). DCA outperformed Lump-Sum in ${summary.dcaBeatLumpSum}/${summary.totalWindows} windows.`;
  }
  if (execution.result) {
    const r = execution.result;
    return `Backtest (${r.startDate} → ${r.endDate}, ${r.freq}, $${r.amount}): Invested $${r.totalInvested.toLocaleString()} → Final Value $${r.finalValue.toLocaleString()} (${r.totalReturnPct >= 0 ? '+' : ''}${r.totalReturnPct}%), Squeeze ${r.squeezePct >= 0 ? '+' : ''}${r.squeezePct}%, Sharpe ${r.sharpe}.`;
  }
  return 'Backtest complete.';
}

async function runGeminiProvider(message, cfg, userId) {
  if (!cfg.geminiApiKey || cfg.geminiApiKey === 'xxxx') {
    throw new Error('GEMINI_API_KEY is not configured.');
  }

  const ai = new GoogleGenAI({ apiKey: cfg.geminiApiKey });
  const geminiTools = [
    {
      functionDeclarations: TOOL_SPECS.map((t) => ({
        name: t.name,
        description: t.description,
        parameters: {
          type: Type.OBJECT,
          properties: Object.fromEntries(
            Object.entries(t.parameters.properties).map(([k, v]) => [
              k,
              { type: v.type === 'number' ? Type.NUMBER : Type.STRING, description: v.description },
            ])
          ),
          required: t.parameters.required,
        },
      })),
    },
  ];

  const first = await ai.models.generateContent({
    model: cfg.geminiModel,
    contents: message,
    config: {
      temperature: cfg.temperature,
      tools: geminiTools,
      systemInstruction:
        'You are SatoshiDCA, a quantitative Bitcoin DCA assistant. Always use the provided tools for backtests or metric explanations.',
    },
  });

  const call = first.functionCalls?.[0];
  if (!call) {
    return {
      reply: first.text || 'Ask me to run a DCA backtest or explain Squeeze/Sharpe.',
      result: null,
      rollingResults: null,
    };
  }

  const execution = await executeToolCall(call.name, call.args || {}, userId);
  const summaryResp = await ai.models.generateContent({
    model: cfg.geminiModel,
    contents: [
      { role: 'user', parts: [{ text: message }] },
      { role: 'model', parts: [{ functionCall: { name: call.name, args: call.args } }] },
      {
        role: 'user',
        parts: [
          {
            functionResponse: {
              name: call.name,
              response: { output: execution.toolOutput },
            },
          },
        ],
      },
    ],
    config: { temperature: cfg.temperature },
  });

  return {
    reply: summaryResp.text || formatDeterministicReply(call.name, execution),
    result: execution.result,
    rollingResults: execution.rollingResults,
  };
}

async function runLlamaProvider(message, cfg, userId) {
  const endpoint = `${cfg.llamaBaseUrl}/v1/chat/completions`;
  const tools = TOOL_SPECS.map((t) => ({ type: 'function', function: t }));

  const firstRes = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: cfg.llamaModel,
      temperature: cfg.temperature,
      messages: [
        {
          role: 'system',
          content:
            'You are SatoshiDCA, a quantitative Bitcoin DCA assistant. Use the provided tools to run backtests or explain metrics.',
        },
        { role: 'user', content: message },
      ],
      tools,
      tool_choice: 'auto',
    }),
  });

  if (!firstRes.ok) {
    throw new Error(`Llama server HTTP ${firstRes.status}`);
  }

  const firstJson = await firstRes.json();
  const choiceMsg = firstJson.choices?.[0]?.message;
  const toolCall = choiceMsg?.tool_calls?.[0];

  if (!toolCall) {
    return {
      reply: choiceMsg?.content || 'Ask me to run a DCA backtest or explain Squeeze/Sharpe.',
      result: null,
      rollingResults: null,
    };
  }

  const fnName = toolCall.function?.name;
  const fnArgs = JSON.parse(toolCall.function?.arguments || '{}');
  const execution = await executeToolCall(fnName, fnArgs, userId);

  const secondRes = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: cfg.llamaModel,
      temperature: cfg.temperature,
      messages: [
        { role: 'user', content: message },
        choiceMsg,
        {
          role: 'tool',
          tool_call_id: toolCall.id || 'call_1',
          content: JSON.stringify(execution.toolOutput),
        },
      ],
    }),
  });

  let reply = formatDeterministicReply(fnName, execution);
  if (secondRes.ok) {
    const secondJson = await secondRes.json();
    reply = secondJson.choices?.[0]?.message?.content || reply;
  }

  return {
    reply,
    result: execution.result,
    rollingResults: execution.rollingResults,
  };
}

/**
 * Orchestrates chat request across configured LLM_PROVIDER (gemini | llama)
 * with automatic deterministic fallback, then persists run & messages in a transaction.
 */
export async function handleChat({ userId = null, message }) {
  const cfg = getLlmConfig();
  let outcome;
  let fallbackUsed = false;

  try {
    if (cfg.provider === 'llama') {
      outcome = await runLlamaProvider(message, cfg, userId);
    } else {
      outcome = await runGeminiProvider(message, cfg, userId);
    }
  } catch (err) {
    fallbackUsed = true;
    const parsed = parsePromptFallback(message);
    const execution = await executeToolCall(parsed.tool, parsed.args, userId);
    outcome = {
      reply: formatDeterministicReply(parsed.tool, execution),
      result: execution.result,
      rollingResults: execution.rollingResults,
      fallbackReason: err.message,
    };
  }

  if (userId) {
    const runToSave = outcome.result
      ? {
          ...outcome.result,
          mode: outcome.rollingResults ? 'rolling' : 'single',
        }
      : null;

    await backtestRepo.saveBacktestWithMessages({
      userId,
      run: runToSave,
      messages: [
        { role: 'user', content: String(message) },
        { role: 'assistant', content: outcome.reply },
      ],
    });
  }

  return {
    reply: outcome.reply,
    result: outcome.result,
    rollingResults: outcome.rollingResults,
    provider: cfg.provider,
    temperature: cfg.temperature,
    fallbackUsed,
  };
}
