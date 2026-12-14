import { GoogleGenAI, Type } from '@google/genai';
import { loadEnv } from '../config/env.js';
import logger from '../config/logger.js';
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
  const timeoutRaw = Number.parseInt(process.env.LLM_TIMEOUT_MS ?? '15000', 10);
  const timeoutMs = Number.isFinite(timeoutRaw) && timeoutRaw > 0 ? timeoutRaw : 15000;

  return {
    provider,
    temperature,
    timeoutMs,
    geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
    geminiModel: process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
    llamaBaseUrl: (process.env.LLAMA_BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, ''),
    llamaHealthUrl: process.env.LLAMA_HEALTH_URL || 'http://127.0.0.1:8080/health',
    llamaModel: process.env.LLAMA_MODEL || 'granite-4.2-3b',
  };
}

/**
 * fetch() with an AbortController timeout so a hung LLM server cannot stall a request.
 */
export async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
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
    description: 'Explain a quantitative DCA metric such as squeeze, sharpe, dca, or risk.',
    parameters: {
      type: 'object',
      properties: {
        metricName: { type: 'string', description: 'Metric name: squeeze, sharpe, dca, or risk.' },
      },
      required: ['metricName'],
    },
  },
  {
    name: 'analyze_backtest',
    description: 'Generate a quantitative model analysis of a backtest result (Squeeze, Drawdown, Sharpe, and next steps).',
    parameters: {
      type: 'object',
      properties: {
        amount: { type: 'number', description: 'Contribution amount in USD.' },
        freq: { type: 'string', description: 'Frequency: D, W, MS, QS, YS.' },
        startDate: { type: 'string', description: 'Start date YYYY-MM-DD (optional).' },
        endDate: { type: 'string', description: 'End date YYYY-MM-DD (optional).' },
      },
      required: [],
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

  // Parse the contribution amount while avoiding false positives from ISO dates
  // (e.g. 2020-01-01) and rolling-window tokens (e.g. 3y, 12m). Prefer explicit
  // currency formats, then bare numbers.
  const amountSource = text.replace(/\b20\d{2}-\d{2}-\d{2}\b/g, ' ');
  const AMOUNT_PATTERNS = [
    /\$\s*(\d[\d,]*(?:\.\d+)?)/,
    /(\d[\d,]*(?:\.\d+)?)\s*(?:usd|dollars?)\b/i,
    /(?<![\d-])(\d[\d,]*(?:\.\d+)?)(?![\w-])/,
  ];
  let amount = 500;
  for (const pattern of AMOUNT_PATTERNS) {
    const match = amountSource.match(pattern);
    if (match) {
      const parsed = Number(match[1].replace(/,/g, ''));
      if (Number.isFinite(parsed) && parsed > 0) {
        amount = parsed;
        break;
      }
    }
  }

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

const ALLOWED_FREQ = new Set(['D', 'W', 'MS', 'QS', 'YS']);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ROLLING_OFFSET = /^\d+[ym]$/i;

/**
 * Coerces/validates LLM tool arguments before they reach the backtest engine,
 * so malformed model output fails with a clear message instead of a raw engine error.
 */
export function normalizeBacktestToolArgs(name, args = {}) {
  const amount = Number(args.amount ?? 500);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error('Tool argument "amount" must be a non-negative number.');
  }
  const freq = String(args.freq ?? 'MS').toUpperCase();
  if (!ALLOWED_FREQ.has(freq)) {
    throw new Error(`Tool argument "freq" must be one of D, W, MS, QS, YS (got "${args.freq}").`);
  }

  if (name === 'run_rolling_dca') {
    const rollingWindow = String(args.rollingWindow ?? '3y');
    const rollingStep = String(args.rollingStep ?? '1y');
    if (!ROLLING_OFFSET.test(rollingWindow)) {
      throw new Error('Tool argument "rollingWindow" must look like 3y or 6m.');
    }
    if (!ROLLING_OFFSET.test(rollingStep)) {
      throw new Error('Tool argument "rollingStep" must look like 1y or 3m.');
    }
    return { amount, freq, rollingWindow, rollingStep };
  }

  const startDate = args.startDate || null;
  const endDate = args.endDate || null;
  if (startDate !== null && !ISO_DATE.test(String(startDate))) {
    throw new Error('Tool argument "startDate" must be YYYY-MM-DD.');
  }
  if (endDate !== null && !ISO_DATE.test(String(endDate))) {
    throw new Error('Tool argument "endDate" must be YYYY-MM-DD.');
  }
  return { amount, freq, startDate, endDate };
}

async function executeToolCall(name, args, userId) {
  if (name === 'run_single_dca') {
    const params = normalizeBacktestToolArgs(name, args);
    const result = await dcaService.executeSingleBacktest({
      userId: null, // persisted together with chat messages below
      ...params,
    });
    return { result, rollingResults: null, toolOutput: result };
  }

  if (name === 'run_rolling_dca') {
    const params = normalizeBacktestToolArgs(name, args);
    const rolling = await dcaService.executeRollingBacktest({
      userId: null,
      ...params,
    });
    return { result: null, rollingResults: rolling, toolOutput: rolling.summary };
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

  // The tool already ran and produced a result. If the summarization leg fails,
  // keep that result and fall back to a deterministic reply instead of throwing
  // (which would re-run the engine via handleChat's fallback).
  let reply = null;
  try {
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
    reply = summaryResp.text;
  } catch {
    reply = null;
  }

  return {
    reply: reply || formatDeterministicReply(call.name, execution),
    result: execution.result,
    rollingResults: execution.rollingResults,
  };
}

async function runLlamaProvider(message, cfg, userId) {
  const endpoint = `${cfg.llamaBaseUrl}/v1/chat/completions`;
  const tools = TOOL_SPECS.map((t) => ({ type: 'function', function: t }));

  const firstRes = await fetchWithTimeout(endpoint, {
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
  }, cfg.timeoutMs);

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

  // The tool already ran. If the follow-up summarization call fails, keep the
  // computed result and fall back deterministically instead of re-running it.
  let reply = formatDeterministicReply(fnName, execution);
  try {
    const secondRes = await fetchWithTimeout(endpoint, {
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
    }, cfg.timeoutMs);

    if (secondRes.ok) {
      const secondJson = await secondRes.json();
      reply = secondJson.choices?.[0]?.message?.content || reply;
    }
  } catch {
    // keep deterministic reply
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
    const persistedWin = outcome.rollingResults?.windows?.at(-1) || outcome.result;
    const runToSave = persistedWin
      ? {
          ...persistedWin,
          mode: outcome.rollingResults ? 'rolling' : 'single',
        }
      : null;

    try {
      await backtestRepo.saveBacktestWithMessages({
        userId,
        run: runToSave,
        messages: [
          { role: 'user', content: String(message) },
          { role: 'assistant', content: outcome.reply },
        ],
      });
    } catch (err) {
      // A failed write must not discard an otherwise successful reply/backtest.
      logger.error({ err }, 'Failed to persist chat backtest run');
    }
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

export async function getChatHistory(userId) {
  return backtestRepo.listChatMessages(userId);
}

function computeSingleVerdict(result) {
  const symbol = result.symbol || 'BTC/USDT';
  const totalReturnPct = Number(result.totalReturnPct || 0);
  const squeezePct = Number(result.squeezePct || 0);
  const sharpe = Number(result.sharpe || 0);
  const ddCushion = Number(
    (Math.abs(result.lumpMaxDrawdownPct || 0) - Math.abs(result.dcaMaxDrawdownPct || 0)).toFixed(2)
  );

  let status = 'not_working';
  let label = 'DCA Strategy Not Working';
  if (totalReturnPct > 0 && (squeezePct >= 0 || ddCushion > 0 || sharpe >= 0.5)) {
    status = 'working';
    label = 'DCA Strategy Working';
  } else if (totalReturnPct > 0 || squeezePct > 0 || ddCushion > 0) {
    status = 'mixed';
    label = 'DCA Strategy Mixed / Conditional';
  }

  const returnStr = `${totalReturnPct >= 0 ? '+' : ''}${totalReturnPct.toFixed(2)}%`;
  const squeezeStr = `${squeezePct >= 0 ? '+' : ''}${squeezePct.toFixed(2)}%`;
  const cushionStr = `${ddCushion >= 0 ? `+${ddCushion}` : ddCushion} pts`;
  const periodStr = `${result.startDate || 'start'} → ${result.endDate || 'end'}`;

  let summary;
  if (status === 'working') {
    summary = `On ${symbol} (${periodStr}), DCA delivered ${returnStr} with ${squeezeStr} Squeeze vs. Lump-Sum and a ${cushionStr} max-drawdown cushion, confirming the strategy worked for this window.`;
  } else if (status === 'mixed') {
    summary = `On ${symbol} (${periodStr}), DCA produced ${returnStr} (${squeezeStr} Squeeze, ${cushionStr} drawdown cushion), showing partial/conditional effectiveness depending on entry timing.`;
  } else {
    summary = `On ${symbol} (${periodStr}), DCA finished at ${returnStr} (${squeezeStr} Squeeze, ${cushionStr} drawdown cushion), indicating the strategy did not work over this window.`;
  }

  return { status, label, symbol, summary };
}

function buildDeterministicAnalysis(result) {
  const sqPos = Number(result.squeezePct) >= 0;
  const ddCushion = Number(
    (Math.abs(result.lumpMaxDrawdownPct || 0) - Math.abs(result.dcaMaxDrawdownPct || 0)).toFixed(2)
  );
  const sharpeWinner = Number(result.sharpeSpread || 0) >= 0 ? 'DCA' : 'Lump-Sum';
  const verdict = computeSingleVerdict(result);

  const cmp = result.comparison;
  const compareTable =
    cmp?.fixed && cmp?.dip
      ? [
          `| Strategy | Invested | Final Value | Return % | Squeeze | Max DD | Sharpe |`,
          `| --- | ---: | ---: | ---: | ---: | ---: | ---: |`,
          `| Fixed DCA | $${Number(cmp.fixed.totalInvested).toLocaleString()} | $${Number(cmp.fixed.finalValue).toLocaleString()} | ${cmp.fixed.totalReturnPct.toFixed(2)}% | ${cmp.fixed.squeezePct >= 0 ? '+' : ''}${cmp.fixed.squeezePct.toFixed(2)}% | ${cmp.fixed.dcaMaxDrawdownPct}% | ${Number(cmp.fixed.sharpe).toFixed(2)} |`,
          `| Smart Dip (1.5x/2x) | $${Number(cmp.dip.totalInvested).toLocaleString()} | $${Number(cmp.dip.finalValue).toLocaleString()} | ${cmp.dip.totalReturnPct.toFixed(2)}% | ${cmp.dip.squeezePct >= 0 ? '+' : ''}${cmp.dip.squeezePct.toFixed(2)}% | ${cmp.dip.dcaMaxDrawdownPct}% | ${Number(cmp.dip.sharpe).toFixed(2)} |`,
          `| Lump-Sum (Baseline) | $${Number(result.totalInvested).toLocaleString()} | $${Number(result.lumpSumFinalValue || 0).toLocaleString()} | ${Number(result.lumpSumReturnPct).toFixed(2)}% | 0.00% | ${result.lumpMaxDrawdownPct}% | ${Number(result.lumpSharpe || 0).toFixed(2)} |`,
          ``,
        ]
      : [];

  return [
    ...compareTable,
    `### 1. Performance & Squeeze Verdict`,
    `- **Strategy (${result.strategy || 'fixed'}, ${result.freq}, $${result.amount}${result.initialCash ? ` + $${result.initialCash} seed` : ''})** deployed **$${Number(result.totalInvested).toLocaleString()}** from \`${result.startDate}\` to \`${result.endDate}\`, ending at **$${Number(result.finalValue).toLocaleString()}** (**${result.totalReturnPct >= 0 ? '+' : ''}${result.totalReturnPct}%**).`,
    `- **Squeeze vs. Lump-Sum:** **${result.squeezePct >= 0 ? '+' : ''}${result.squeezePct}%** (${result.dollarSqueeze >= 0 ? '+' : ''}$${Number(result.dollarSqueeze || 0).toLocaleString()}): ${sqPos ? 'DCA outperformed day-1 Lump-Sum by buying through volatility.' : 'Lump-Sum led in raw return due to early upward drift.'}`,
    ``,
    `### 2. Risk & Drawdown Assessment`,
    `- **Max Drawdown:** DCA **${result.dcaMaxDrawdownPct}%** vs. Lump-Sum **${result.lumpMaxDrawdownPct}%** (**${ddCushion >= 0 ? `+${ddCushion} pts` : `${ddCushion} pts`}** drawdown cushion).`,
    `- **Annualized Volatility:** **${result.dcaVolPct}%** (DCA) vs. **${result.lumpVolPct}%** (Lump-Sum); Time Under Water: **${result.dcaTimeUnderWaterPct ?? 0}%** vs. **${result.lumpTimeUnderWaterPct ?? 0}%**.`,
    `- **Risk-Adjusted Return:** Sharpe **${Number(result.sharpe).toFixed(2)}** (Δ **${result.sharpeSpread >= 0 ? '+' : ''}${Number(result.sharpeSpread || 0).toFixed(2)}** — ${sharpeWinner} had the higher Sharpe).`,
    ``,
    `### 3. Actionable Next Tweaks`,
    result.strategy === 'dip'
      ? `- **Smart Dip (1.5x/2x)** is active. Compare against **Fixed DCA** or add a **10–25% Initial Seed ($)** to see if early exposure improves Squeeze.`
      : `- Try adding an **Initial Seed ($)** in the parameter bar to deploy capital on day 1 and lower your average cost basis (**$${Number(result.avgPrice).toLocaleString()}**) during pullbacks. **Smart Dip (1.5x/2x)** is always shown for comparison in the Strategy table.`,
    ``,
    `### 4. Summary & Conclusion`,
    `- **Verdict (${verdict.symbol}):** **${verdict.label}**`,
    `- ${verdict.summary}`,
  ].join('\n');
}

function round2(n) {
  return Number(Number(n || 0).toFixed(2));
}

function computeMedian(nums) {
  if (!nums.length) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function compactWindow(w) {
  if (!w) return null;
  return {
    windowIndex: w.windowIndex,
    period: w.period,
    totalReturnPct: round2(w.totalReturnPct),
    lumpSumReturnPct: round2(w.lumpSumReturnPct),
    squeezePct: round2(w.squeezePct),
    sharpe: round2(w.sharpe),
    dcaMaxDrawdownPct: round2(w.dcaMaxDrawdownPct),
  };
}

function computeRollingStats(rollingResults) {
  const windows = Array.isArray(rollingResults?.windows) ? rollingResults.windows : [];
  const provided = rollingResults?.summary || {};
  const totalWindows = windows.length;

  const returns = windows.map((w) => Number(w.totalReturnPct || 0));
  const lumpReturns = windows.map((w) => Number(w.lumpSumReturnPct || 0));
  const squeezes = windows.map((w) => Number(w.squeezePct || 0));
  const sharpes = windows.map((w) => Number(w.sharpe || 0));
  const dcaDrawdowns = windows.map((w) => Number(w.dcaMaxDrawdownPct || 0));
  const lumpDrawdowns = windows.map((w) => Number(w.lumpMaxDrawdownPct || 0));
  const mean = (arr) => (arr.length ? arr.reduce((acc, v) => acc + v, 0) / arr.length : 0);

  let worstWindow = null;
  let bestWindow = null;
  let bestSqueezeWindow = null;
  for (const w of windows) {
    if (!worstWindow || Number(w.totalReturnPct || 0) < Number(worstWindow.totalReturnPct || 0)) worstWindow = w;
    if (!bestWindow || Number(w.totalReturnPct || 0) > Number(bestWindow.totalReturnPct || 0)) bestWindow = w;
    if (!bestSqueezeWindow || Number(w.squeezePct || 0) > Number(bestSqueezeWindow.squeezePct || 0)) bestSqueezeWindow = w;
  }

  const dcaBeatLumpSum =
    provided.dcaBeatLumpSum ?? windows.filter((w) => Number(w.totalReturnPct || 0) >= Number(w.lumpSumReturnPct || 0)).length;
  const profitableWindows =
    provided.profitableWindows ?? windows.filter((w) => Number(w.totalReturnPct || 0) > 0).length;

  return {
    totalWindows: provided.totalWindows ?? totalWindows,
    dcaBeatLumpSum,
    dcaBeatLumpSumPct:
      provided.dcaBeatLumpSumPct ?? (totalWindows > 0 ? Number(((dcaBeatLumpSum / totalWindows) * 100).toFixed(1)) : 0),
    profitableWindows,
    winRatePct:
      provided.winRatePct ?? (totalWindows > 0 ? Number(((profitableWindows / totalWindows) * 100).toFixed(1)) : 0),
    worstReturnPct: provided.worstReturnPct ?? (totalWindows > 0 ? round2(Math.min(...returns)) : 0),
    bestReturnPct: provided.bestReturnPct ?? (totalWindows > 0 ? round2(Math.max(...returns)) : 0),
    medianReturnPct: provided.medianReturnPct ?? round2(computeMedian(returns)),
    avgReturnPct: provided.avgReturnPct ?? round2(mean(returns)),
    medianLumpReturnPct: provided.medianLumpReturnPct ?? round2(computeMedian(lumpReturns)),
    bestSqueezePct: provided.bestSqueezePct ?? (totalWindows > 0 ? round2(Math.max(...squeezes)) : 0),
    worstSqueezePct: provided.worstSqueezePct ?? (totalWindows > 0 ? round2(Math.min(...squeezes)) : 0),
    avgSharpe: provided.avgSharpe ?? round2(mean(sharpes)),
    minSharpe: provided.minSharpe ?? (totalWindows > 0 ? round2(Math.min(...sharpes)) : 0),
    maxSharpe: provided.maxSharpe ?? (totalWindows > 0 ? round2(Math.max(...sharpes)) : 0),
    avgDcaMaxDrawdownPct: provided.avgDcaMaxDrawdownPct ?? round2(mean(dcaDrawdowns)),
    avgLumpMaxDrawdownPct: provided.avgLumpMaxDrawdownPct ?? round2(mean(lumpDrawdowns)),
    worstMaxDrawdownPct: provided.worstMaxDrawdownPct ?? (totalWindows > 0 ? round2(Math.min(...dcaDrawdowns)) : 0),
    worstWindow: provided.worstWindow ?? compactWindow(worstWindow),
    bestWindow: provided.bestWindow ?? compactWindow(bestWindow),
    bestSqueezeWindow: provided.bestSqueezeWindow ?? compactWindow(bestSqueezeWindow),
  };
}

function sampleRollingWindowsForPrompt(windows, stats) {
  if (windows.length <= 40) return windows.map(compactWindow);
  const keepIndices = new Set([0, windows.length - 1]);
  for (const w of [stats.bestWindow, stats.worstWindow, stats.bestSqueezeWindow]) {
    if (w?.windowIndex) keepIndices.add(w.windowIndex - 1);
  }
  const stride = Math.ceil(windows.length / 32);
  for (let i = 0; i < windows.length; i += stride) {
    keepIndices.add(i);
  }
  return [...keepIndices]
    .filter((i) => i >= 0 && i < windows.length)
    .sort((a, b) => a - b)
    .map((i) => compactWindow(windows[i]));
}

function fmtSignedPct(val) {
  const n = round2(val);
  return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
}

function computeRollingVerdict(rollingResults, stats = computeRollingStats(rollingResults)) {
  const symbol = rollingResults?.symbol || 'BTC/USDT';
  const rollingWindow = rollingResults?.rollingWindow || '3y';
  const ddCushion = round2(Math.abs(stats.avgLumpMaxDrawdownPct) - Math.abs(stats.avgDcaMaxDrawdownPct));

  let status = 'not_working';
  let label = 'DCA Strategy Not Working';
  if (stats.winRatePct >= 75 && stats.medianReturnPct > 0) {
    status = 'working';
    label = 'DCA Strategy Working';
  } else if (stats.winRatePct >= 50 || stats.medianReturnPct > 0 || ddCushion > 0) {
    status = 'mixed';
    label = 'DCA Strategy Mixed / Conditional';
  }

  const cushionStr = `${ddCushion >= 0 ? `+${ddCushion}` : ddCushion} pts`;
  let summary;
  if (status === 'working') {
    summary = `Across ${stats.totalWindows} rolling ${rollingWindow} windows on ${symbol}, DCA was profitable in ${stats.profitableWindows}/${stats.totalWindows} (${stats.winRatePct}%) windows with a ${fmtSignedPct(stats.medianReturnPct)} median return and ${cushionStr} average drawdown cushion vs. Lump-Sum, confirming DCA works consistently across market cycles.`;
  } else if (status === 'mixed') {
    summary = `Across ${stats.totalWindows} rolling ${rollingWindow} windows on ${symbol}, DCA was profitable in ${stats.profitableWindows}/${stats.totalWindows} (${stats.winRatePct}%) windows (median ${fmtSignedPct(stats.medianReturnPct)}, ${cushionStr} average drawdown cushion), showing conditional effectiveness depending on cycle timing.`;
  } else {
    summary = `Across ${stats.totalWindows} rolling ${rollingWindow} windows on ${symbol}, only ${stats.profitableWindows}/${stats.totalWindows} (${stats.winRatePct}%) windows finished positive (median ${fmtSignedPct(stats.medianReturnPct)}), showing this DCA configuration did not work reliably on ${symbol}.`;
  }

  return { status, label, symbol, summary };
}

function buildDeterministicRollingAnalysis(rollingResults) {
  const stats = computeRollingStats(rollingResults);
  const rollingWindow = rollingResults.rollingWindow || '3y';
  const rollingStep = rollingResults.rollingStep || '1y';
  const freq = rollingResults.freq || 'MS';
  const amount = rollingResults.amount ?? 500;
  const ddCushion = round2(Math.abs(stats.avgLumpMaxDrawdownPct) - Math.abs(stats.avgDcaMaxDrawdownPct));
  const verdict = computeRollingVerdict(rollingResults, stats);

  const formatHighlightRow = (label, win) =>
    win
      ? `| ${label} | ${win.period} | ${fmtSignedPct(win.totalReturnPct)} | ${fmtSignedPct(win.lumpSumReturnPct)} | ${fmtSignedPct(win.squeezePct)} | ${round2(win.dcaMaxDrawdownPct)}% | ${round2(win.sharpe).toFixed(2)} |`
      : null;

  const tableRows = [
    `| Highlight | Period | DCA % | Lump-Sum % | Squeeze | Max DD | Sharpe |`,
    `| --- | --- | ---: | ---: | ---: | ---: | ---: |`,
    formatHighlightRow('Best DCA Window', stats.bestWindow),
    formatHighlightRow('Worst DCA Window', stats.worstWindow),
    formatHighlightRow('Best Squeeze Window', stats.bestSqueezeWindow),
    `| All Windows (Median/Avg) | ${stats.totalWindows} × ${rollingWindow} | ${fmtSignedPct(stats.medianReturnPct)} (med) | ${fmtSignedPct(stats.medianLumpReturnPct)} (med) | ${fmtSignedPct(stats.bestSqueezePct)} (best) | ${stats.avgDcaMaxDrawdownPct}% (avg) | ${stats.avgSharpe.toFixed(2)} (avg) |`,
  ].filter(Boolean);

  const regimeText =
    stats.dcaBeatLumpSum > 0 && stats.bestSqueezeWindow
      ? `DCA outperformed Lump-Sum in **${stats.dcaBeatLumpSum}/${stats.totalWindows}** (${stats.dcaBeatLumpSumPct}%) windows, peaking in **${stats.bestSqueezeWindow.period}** (**${fmtSignedPct(stats.bestSqueezeWindow.squeezePct)}** Squeeze) where starting near a peak or drawdown favored staged entries.`
      : `DCA trailed day-1 Lump-Sum across **${stats.totalWindows}/${stats.totalWindows}** windows (best Squeeze **${fmtSignedPct(stats.bestSqueezePct)}**) because upward trend drift rewarded immediate full exposure.`;

  return [
    ...tableRows,
    ``,
    `### 1. Consistency & Entry-Timing Resilience`,
    `- **Profitable Win Rate (${rollingWindow} window, ${rollingStep} step, $${amount} ${freq}):** **${stats.profitableWindows}/${stats.totalWindows}** windows (**${stats.winRatePct}%**) finished in profit, removing single-date entry luck.`,
    `- **Return Dispersion:** DCA returns spanned from **${fmtSignedPct(stats.worstReturnPct)}** (${stats.worstWindow?.period || 'weakest window'}) to **${fmtSignedPct(stats.bestReturnPct)}** (${stats.bestWindow?.period || 'strongest window'}).`,
    `- **Median Benchmark:** Median DCA return was **${fmtSignedPct(stats.medianReturnPct)}** vs. median Lump-Sum return of **${fmtSignedPct(stats.medianLumpReturnPct)}**.`,
    ``,
    `### 2. DCA vs. Lump-Sum Across Market Regimes`,
    `- **Regime Split:** ${regimeText}`,
    `- **Cross-Cycle Drawdown Cushion:** Average DCA max drawdown was **${stats.avgDcaMaxDrawdownPct}%** (worst **${stats.worstMaxDrawdownPct}%**) vs. Lump-Sum average **${stats.avgLumpMaxDrawdownPct}%** (**${ddCushion >= 0 ? `+${ddCushion} pts` : `${ddCushion} pts`}** average cushion).`,
    `- **Risk-Adjusted Stability:** Sharpe ranged from **${stats.minSharpe.toFixed(2)}** to **${stats.maxSharpe.toFixed(2)}** (average **${stats.avgSharpe.toFixed(2)}**).`,
    ``,
    `### 3. Actionable Rolling Experiments`,
    `- **Test Horizon & Resolution:** Compare a **4y** halving-cycle window or switch the **Step** to **1m / 3m** to verify whether win rate holds across finer entry dates.`,
    `- **Tune Cadence & Day-1 Exposure:** Test **Weekly (W)** vs. **Monthly (MS)** frequency, or add an **Initial Seed ($)** to capture early upward drift while preserving staged-entry protection.`,
    ``,
    `### 4. Summary & Conclusion`,
    `- **Verdict (${verdict.symbol}):** **${verdict.label}**`,
    `- ${verdict.summary}`,
  ].join('\n');
}

/**
 * Generates an AI quantitative analysis for an active backtest result (single or rolling)
 * using the configured LLM_PROVIDER (gemini | llama) and LLM_TEMPERATURE, with deterministic fallback.
 */
export async function analyzeBacktest({ result, rollingResults } = {}) {
  const isRolling = Boolean(
    rollingResults && Array.isArray(rollingResults.windows) && rollingResults.windows.length > 0
  );

  if (!isRolling && !result) {
    const err = new Error('Backtest result or rollingResults is required for analysis.');
    err.status = 400;
    throw err;
  }

  const cfg = getLlmConfig();
  const model = cfg.provider === 'llama' ? cfg.llamaModel : cfg.geminiModel;

  let systemInstruction;
  let prompt;
  let verdict;

  if (isRolling) {
    const stats = computeRollingStats(rollingResults);
    verdict = computeRollingVerdict(rollingResults, stats);
    const rollingPayload = {
      mode: 'rolling',
      symbol: rollingResults.symbol || 'BTC/USDT',
      strategy: rollingResults.strategy || 'fixed',
      initialCash: rollingResults.initialCash || 0,
      amount: rollingResults.amount ?? rollingResults.windows[0]?.amount ?? 500,
      freq: rollingResults.freq || rollingResults.windows[0]?.freq || 'MS',
      rollingWindow: rollingResults.rollingWindow || '3y',
      rollingStep: rollingResults.rollingStep || '1y',
      summary: stats,
      windows: sampleRollingWindowsForPrompt(rollingResults.windows, stats),
    };

    systemInstruction = [
      'You are SatoshiDCA, a quantitative Bitcoin DCA portfolio analyst evaluating a rolling-window backtest. Be concise, accurate, and strictly grounded in the provided JSON metrics.',
      'Rules:',
      '1. Rolling mode measures strategy robustness and entry-timing luck across overlapping historical windows—focus on win rate, return dispersion (worst vs. best window), regime behavior (when DCA beats Lump-Sum vs. when Lump-Sum leads), and cross-cycle drawdown/Sharpe.',
      '2. Only cite numbers, periods, and window stats present in the payload. Never invent trade dates or unprovided indicators.',
      '3. Only recommend controls that exist in SatoshiDCA: rolling Window (6m, 1y, 2y, 3y, 4y), rolling Step (1m, 3m, 6m, 1y), Frequency (D, W, MS, QS, YS), or Initial Seed ($). Do NOT suggest switching to Smart Dip, TWAP, RSI triggers, or holding idle cash.',
      '4. End with section "### 4. Summary & Conclusion" explicitly concluding whether the DCA strategy is Working, Mixed / Conditional, or Not Working for the investigated instrument (symbol), citing profitability/win rate, drawdown protection vs. Lump-Sum, and key trade-offs.',
    ].join(' ');

    prompt = `Analyze this rolling-window Bitcoin DCA backtest in Markdown. Start with a compact GFM Markdown highlight table (Best DCA Window | Worst DCA Window | Best Squeeze Window | All Windows (Median/Avg) with columns: Highlight, Period, DCA %, Lump-Sum %, Squeeze, Max DD, Sharpe), followed by 4 concise sections (### 1. Consistency & Entry-Timing Resilience, ### 2. DCA vs. Lump-Sum Across Market Regimes, ### 3. Actionable Rolling Experiments, ### 4. Summary & Conclusion) with bullet points and bolded key numbers:\n${JSON.stringify(rollingPayload)}`;
  } else {
    verdict = computeSingleVerdict(result);
    const summaryPayload = {
      symbol: result.symbol,
      strategy: result.strategy || 'fixed',
      initialCash: result.initialCash || 0,
      amount: result.amount,
      freq: result.freq,
      startDate: result.startDate,
      endDate: result.endDate,
      totalInvested: result.totalInvested,
      finalValue: result.finalValue,
      totalPnl: result.totalPnl,
      totalReturnPct: result.totalReturnPct,
      lumpSumReturnPct: result.lumpSumReturnPct,
      lumpSumFinalValue: result.lumpSumFinalValue,
      squeezePct: result.squeezePct,
      dollarSqueeze: result.dollarSqueeze,
      sharpe: result.sharpe,
      lumpSharpe: result.lumpSharpe,
      sharpeSpread: result.sharpeSpread,
      dcaVolPct: result.dcaVolPct,
      lumpVolPct: result.lumpVolPct,
      dcaMaxDrawdownPct: result.dcaMaxDrawdownPct,
      lumpMaxDrawdownPct: result.lumpMaxDrawdownPct,
      dcaTimeUnderWaterPct: result.dcaTimeUnderWaterPct,
      lumpTimeUnderWaterPct: result.lumpTimeUnderWaterPct,
      avgPrice: result.avgPrice,
      finalPrice: result.finalPrice,
      yearBreakdown: (result.yearBreakdown || []).map((y) => ({
        year: y.year,
        returnPct: y.returnPct,
        pnl: y.pnl,
      })),
      comparison: result.comparison || null,
    };

    systemInstruction = [
      'You are SatoshiDCA, a quantitative Bitcoin DCA portfolio analyst. Be concise, accurate, and strictly grounded in the provided JSON metrics.',
      'Rules:',
      '1. Only cite numbers present in the payload. Never invent specific trade dates, missed entries, or unprovided indicators.',
      '2. Cite Dollar P&L, Avg Cost Basis vs. Final Price, Fixed vs. Smart Dip comparison, and notable years from yearBreakdown.',
      '3. Note that sharpeSpread = sharpe - lumpSharpe: positive sharpeSpread means DCA beat Lump-Sum on risk-adjusted return.',
      '4. Only recommend controls that exist in SatoshiDCA: "Initial Seed ($)" deployed on day 1, Frequency (D, W, MS, QS, YS), or Rolling Windows. Smart Dip (1.5x at >=20% drawdown, 2.0x at >=40% drawdown) is always run automatically and shown side-by-side in the comparison table—do NOT suggest switching to it manually.',
      '5. Do NOT suggest TWAP, RSI triggers, or holding idle cash to fix a negative Squeeze. A negative Squeeze means day-1 Lump-Sum outperformed due to upward drift; closing it requires earlier deployment (higher Initial Seed) or evaluating DCA’s Drawdown/Volatility cushion.',
      '6. End with section "### 4. Summary & Conclusion" explicitly concluding whether the DCA strategy is Working, Mixed / Conditional, or Not Working for the investigated instrument (symbol), citing profitability, drawdown protection vs. Lump-Sum, and trade-offs.',
    ].join(' ');

    prompt = `Analyze this Bitcoin DCA backtest in Markdown. Start with a compact 3-row GFM Markdown comparison table (Fixed DCA | Smart Dip (1.5x/2x) | Lump-Sum (Baseline) with columns: Strategy, Invested, Final Value, Return %, Squeeze, Max DD, Sharpe), followed by 4 concise sections (### 1. Performance & Squeeze Verdict, ### 2. Risk & Drawdown Assessment, ### 3. Actionable Next Tweaks, ### 4. Summary & Conclusion) with bullet points and bolded key numbers:\n${JSON.stringify(summaryPayload)}`;
  }

  let analysis;
  let fallbackUsed = false;
  let fallbackReason = null;

  try {
    if (cfg.provider === 'llama') {
      const res = await fetchWithTimeout(`${cfg.llamaBaseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: cfg.llamaModel,
          temperature: cfg.temperature,
          messages: [
            {
              role: 'system',
              content: systemInstruction,
            },
            { role: 'user', content: prompt },
          ],
        }),
      }, cfg.timeoutMs);
      if (!res.ok) throw new Error(`Llama server HTTP ${res.status}`);
      const json = await res.json();
      analysis = json.choices?.[0]?.message?.content;
      if (!analysis) throw new Error('Empty Llama analysis response');
    } else {
      if (!cfg.geminiApiKey || cfg.geminiApiKey === 'xxxx') {
        throw new Error('GEMINI_API_KEY is not configured.');
      }
      const ai = new GoogleGenAI({ apiKey: cfg.geminiApiKey });
      const resp = await ai.models.generateContent({
        model: cfg.geminiModel,
        contents: prompt,
        config: {
          temperature: cfg.temperature,
          systemInstruction,
        },
      });
      analysis = resp.text;
      if (!analysis) throw new Error('Empty Gemini analysis response');
    }
  } catch (err) {
    fallbackUsed = true;
    fallbackReason = err.message;
    logger.warn({ err }, 'AI analysis fell back to deterministic output');
    analysis = isRolling
      ? buildDeterministicRollingAnalysis(rollingResults)
      : buildDeterministicAnalysis(result);
  }

  return {
    analysis,
    verdict,
    provider: cfg.provider,
    model,
    temperature: cfg.temperature,
    fallbackUsed,
    fallbackReason,
  };
}
