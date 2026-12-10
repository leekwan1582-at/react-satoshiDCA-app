import { Router } from 'express';
import * as authService from '../services/authService.js';
import { authenticateWithJWT } from '../middleware/auth.js';

const router = Router();

router.post('/register', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    const data = await authService.register({ email, password });
    res.status(201).json(data);
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    const data = await authService.login({ email, password });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/me', authenticateWithJWT, async (req, res, next) => {
  try {
    const user = await authService.getCurrentUser(req.userId);
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

export default router;
