import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import express from 'express';
import cors from 'cors';
import pinoHttp from 'pino-http';
import { loadEnv, getJwtSecret } from './config/env.js';
import logger from './config/logger.js';
import { getLlmConfig } from './services/aiService.js';
import authRoutes from './routes/auth.js';
import candleRoutes from './routes/candles.js';
import backtestRoutes from './routes/backtests.js';
import chatRoutes from './routes/chat.js';

loadEnv();

const app = express();
const PORT = Number(process.env.PORT || 5000);

app.use(cors());
app.use(
  pinoHttp({
    logger,
    genReqId: (req, res) => {
      const id = req.headers['x-request-id'] || randomUUID();
      res.setHeader('x-request-id', id);
      return id;
    },
    customLogLevel: (req, res, err) => {
      if (err || res.statusCode >= 500) return 'error';
      if (res.statusCode >= 400) return 'warn';
      return 'info';
    },
    customSuccessMessage: (req, res) => `${req.method} ${req.url} ${res.statusCode}`,
  })
);
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  const llm = getLlmConfig();
  res.json({
    status: 'ok',
    service: 'satoshidca-server',
    llmProvider: llm.provider,
    llmTemperature: llm.temperature,
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/candles', candleRoutes);
app.use('/api/backtests', backtestRoutes);
app.use('/api/chat', chatRoutes);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((err, req, res, _next) => {
  if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && 'body' in err)) {
    // Malformed JSON is a client error; never echo the parser internals.
    return res.status(400).json({ error: 'Malformed JSON body.' });
  }

  const status = Number(err.status) || 500;
  if (status >= 500) {
    // Log full details server-side (with request id), never leak internals.
    (req.log || logger).error({ err }, 'unhandled request error');
    return res.status(status).json({ error: 'Internal server error' });
  }
  // Expected client errors (validation/auth) are safe to echo back.
  return res.status(status).json({ error: err.message || 'Request failed' });
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Fail fast on an unsafe secret instead of only when the first auth request runs.
  getJwtSecret();
  const server = app.listen(PORT, () => {
    const llm = getLlmConfig();
    logger.info(
      `SatoshiDCA server listening on http://localhost:${PORT} (LLM_PROVIDER=${llm.provider}, LLM_TEMPERATURE=${llm.temperature})`
    );
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      logger.error(`Port ${PORT} is already in use. Stop the other process or set PORT to a free port.`);
    } else {
      logger.error({ err }, 'HTTP server error');
    }
    process.exit(1);
  });
}

export default app;
