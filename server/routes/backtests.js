import { Router } from 'express';
import * as dcaService from '../services/dcaService.js';
import { authenticateWithJWT, optionalJWT } from '../middleware/auth.js';

const router = Router();

router.post('/run', optionalJWT, async (req, res, next) => {
  try {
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
    } = req.body || {};

    if (mode === 'rolling') {
      const rolling = await dcaService.executeRollingBacktest({
        userId: req.userId,
        amount: Number(amount),
        freq,
        rollingWindow,
        rollingStep,
        strategy,
        initialCash: Number(initialCash || 0),
      });
      return res.json({
        mode: 'rolling',
        result: rolling.windows[rolling.windows.length - 1] || null,
        rollingResults: rolling,
      });
    }

    const result = await dcaService.executeSingleBacktest({
      userId: req.userId,
      amount: Number(amount),
      freq,
      startDate,
      endDate,
      strategy,
      initialCash: Number(initialCash || 0),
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
    const run = await dcaService.getUserRunDetail(req.userId, Number(req.params.id));
    res.json({ run });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', authenticateWithJWT, async (req, res, next) => {
  try {
    const outcome = await dcaService.removeUserRun(req.userId, Number(req.params.id));
    res.json(outcome);
  } catch (err) {
    next(err);
  }
});

export default router;
