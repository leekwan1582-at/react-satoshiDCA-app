import { Router } from 'express';
import * as aiService from '../services/aiService.js';
import { optionalJWT, authenticateWithJWT } from '../middleware/auth.js';

const router = Router();

router.get('/history', authenticateWithJWT, async (req, res, next) => {
  try {
    const messages = await aiService.getChatHistory(req.userId);
    res.json({ messages });
  } catch (err) {
    next(err);
  }
});

router.post('/', optionalJWT, async (req, res, next) => {
  try {
    const { message } = req.body || {};
    if (!message || !String(message).trim()) {
      return res.status(400).json({ error: 'message is required.' });
    }

    const payload = await aiService.handleChat({
      userId: req.userId,
      message: String(message).trim(),
    });
    return res.json(payload);
  } catch (err) {
    return next(err);
  }
});

router.post('/analyze', optionalJWT, async (req, res, next) => {
  try {
    const { result, rollingResults } = req.body || {};
    const data = await aiService.analyzeBacktest({ result, rollingResults });
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

export default router;
