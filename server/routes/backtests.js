import { Router } from 'express';
import * as dcaService from '../services/dcaService.js';
import { authenticateWithJWT, optionalJWT } from '../middleware/auth.js';

const router = Router();

const ALLOWED_FREQ = new Set(['D', 'W', 'MS', 'QS', 'YS']);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const OFFSET = /^\d+[ym]$/i;

function badRequest(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

function parseNonNegativeNumber(value, field) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    throw badRequest(`${field} must be a non-negative number.`);
  }
  return num;
}

export function parseBacktestId(raw) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw badRequest('A positive integer backtest id is required.');
  }
  return id;
}

export function validateRunParams(body = {}) {
  const {
    amount = 500,
    freq = 'MS',
    startDate = null,
    endDate = null,
    mode = 'single',
    rollingWindow = '3y',
    rollingStep = '1y',
    strategy = 'fixed',
    initialCash = 0,
  } = body;

  const normalizedMode = String(mode).toLowerCase();
  if (normalizedMode !== 'single' && normalizedMode !== 'rolling') {
    throw badRequest("mode must be 'single' or 'rolling'.");
  }

  const normalizedFreq = String(freq).toUpperCase();
  if (!ALLOWED_FREQ.has(normalizedFreq)) {
    throw badRequest('freq must be one of D, W, MS, QS, YS.');
  }

  const normalizedAmount = parseNonNegativeNumber(amount, 'amount');
  const normalizedInitialCash = parseNonNegativeNumber(initialCash ?? 0, 'initialCash');

  if (startDate !== null && !ISO_DATE.test(String(startDate))) {
    throw badRequest('startDate must be in YYYY-MM-DD format.');
  }
  if (endDate !== null && !ISO_DATE.test(String(endDate))) {
    throw badRequest('endDate must be in YYYY-MM-DD format.');
  }

  if (normalizedMode === 'rolling') {
    if (!OFFSET.test(String(rollingWindow))) {
      throw badRequest('rollingWindow must look like 3y or 6m.');
    }
    if (!OFFSET.test(String(rollingStep))) {
      throw badRequest('rollingStep must look like 1y or 3m.');
    }
  }

  return {
    mode: normalizedMode,
    amount: normalizedAmount,
    freq: normalizedFreq,
    startDate,
    endDate,
    rollingWindow,
    rollingStep,
    strategy,
    initialCash: normalizedInitialCash,
  };
}

router.post('/run', optionalJWT, async (req, res, next) => {
  try {
    const params = validateRunParams(req.body || {});

    if (params.mode === 'rolling') {
      const rolling = await dcaService.executeRollingBacktest({
        userId: req.userId,
        amount: params.amount,
        freq: params.freq,
        rollingWindow: params.rollingWindow,
        rollingStep: params.rollingStep,
        strategy: params.strategy,
        initialCash: params.initialCash,
      });
      return res.json({
        mode: 'rolling',
        result: rolling.windows[rolling.windows.length - 1] || null,
        rollingResults: rolling,
      });
    }

    const result = await dcaService.executeSingleBacktest({
      userId: req.userId,
      amount: params.amount,
      freq: params.freq,
      startDate: params.startDate,
      endDate: params.endDate,
      strategy: params.strategy,
      initialCash: params.initialCash,
    });
    return res.json({ mode: 'single', result, rollingResults: null });
  } catch (err) {
    return next(err);
  }
});


router.get('/risk-edge', async (_req, res, next) => {
  try {
    const insights = await dcaService.getRiskEdgeInsights();
    res.json({ insights });
  } catch (err) {
    next(err);
  }
});

router.get('/history', authenticateWithJWT, async (req, res, next) => {
  try {
    const runs = await dcaService.getUserHistory(req.userId);
    res.json({ runs });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', authenticateWithJWT, async (req, res, next) => {
  try {
    const run = await dcaService.getUserRunDetail(req.userId, parseBacktestId(req.params.id));
    res.json({ run });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', authenticateWithJWT, async (req, res, next) => {
  try {
    const outcome = await dcaService.removeUserRun(req.userId, parseBacktestId(req.params.id));
    res.json(outcome);
  } catch (err) {
    next(err);
  }
});

export default router;
