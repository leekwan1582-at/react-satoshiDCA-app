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
    const runToSave = outcome.result
      ? {
          ...outcome.result,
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

function buildDeterministicAnalysis(result) {
  const sqPos = Number(result.squeezePct) >= 0;
  const ddCushion = Number(
    (Math.abs(result.lumpMaxDrawdownPct || 0) - Math.abs(result.dcaMaxDrawdownPct || 0)).toFixed(2)
  );
  const sharpeWinner = Number(result.sharpeSpread || 0) >= 0 ? 'DCA' : 'Lump-Sum';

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
  ].join('\n');
}

/**
 * Generates an AI quantitative analysis for an active backtest result using
 * the configured LLM_PROVIDER (gemini | llama) and LLM_TEMPERATURE, with deterministic fallback.
 */
export async function analyzeBacktest({ result }) {
  if (!result) {
    const err = new Error('Backtest result is required for analysis.');
    err.status = 400;
    throw err;
  }

  const cfg = getLlmConfig();
  const model = cfg.provider === 'llama' ? cfg.llamaModel : cfg.geminiModel;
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

  const ANALYSIS_SYSTEM_INSTRUCTION = [
    'You are SatoshiDCA, a quantitative Bitcoin DCA portfolio analyst. Be concise, accurate, and strictly grounded in the provided JSON metrics.',
    'Rules:',
    '1. Only cite numbers present in the payload. Never invent specific trade dates, missed entries, or unprovided indicators.',
    '2. Cite Dollar P&L, Avg Cost Basis vs. Final Price, Fixed vs. Smart Dip comparison, and notable years from yearBreakdown.',
    '3. Note that sharpeSpread = sharpe - lumpSharpe: positive sharpeSpread means DCA beat Lump-Sum on risk-adjusted return.',
    '4. Only recommend controls that exist in SatoshiDCA: "Initial Seed ($)" deployed on day 1, Frequency (D, W, MS, QS, YS), or Rolling Windows. Smart Dip (1.5x at >=20% drawdown, 2.0x at >=40% drawdown) is always run automatically and shown side-by-side in the comparison table—do NOT suggest switching to it manually.',
    '5. Do NOT suggest TWAP, RSI triggers, or holding idle cash to fix a negative Squeeze. A negative Squeeze means day-1 Lump-Sum outperformed due to upward drift; closing it requires earlier deployment (higher Initial Seed) or evaluating DCA’s Drawdown/Volatility cushion.',
  ].join(' ');

  const prompt = `Analyze this Bitcoin DCA backtest in Markdown. Start with a compact 3-row GFM Markdown comparison table (Fixed DCA | Smart Dip (1.5x/2x) | Lump-Sum (Baseline) with columns: Strategy, Invested, Final Value, Return %, Squeeze, Max DD, Sharpe), followed by 3 concise sections (### 1. Performance & Squeeze Verdict, ### 2. Risk & Drawdown Assessment, ### 3. Actionable Next Tweaks) with bullet points and bolded key numbers:\n${JSON.stringify(summaryPayload)}`;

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
              content: ANALYSIS_SYSTEM_INSTRUCTION,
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
          systemInstruction: ANALYSIS_SYSTEM_INSTRUCTION,
        },
      });
      analysis = resp.text;
      if (!analysis) throw new Error('Empty Gemini analysis response');
    }
  } catch (err) {
    fallbackUsed = true;
    fallbackReason = err.message;
    logger.warn({ err }, 'AI analysis fell back to deterministic output');
    analysis = buildDeterministicAnalysis(result);
  }

  return {
    analysis,
    provider: cfg.provider,
    model,
    temperature: cfg.temperature,
    fallbackUsed,
    fallbackReason,
  };
}
