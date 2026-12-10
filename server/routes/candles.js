import { Router } from 'express';
import * as dcaService from '../services/dcaService.js';

const router = Router();

router.get('/meta', async (_req, res, next) => {
  try {
    const meta = await dcaService.getDatasetMetadata();
    res.json(meta);
  } catch (err) {
    next(err);
  }
});

export default router;
