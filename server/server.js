import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { loadEnv } from './config/env.js';
import { getLlmConfig } from './services/aiService.js';
import authRoutes from './routes/auth.js';
import candleRoutes from './routes/candles.js';
import backtestRoutes from './routes/backtests.js';
import chatRoutes from './routes/chat.js';

loadEnv();

const app = express();
const PORT = Number(process.env.PORT || 5000);

app.use(cors());
app.use(express.json());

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

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  app.listen(PORT, () => {
    const llm = getLlmConfig();
    console.log(
      `SatoshiDCA server listening on http://localhost:${PORT} (LLM_PROVIDER=${llm.provider}, LLM_TEMPERATURE=${llm.temperature})`
    );
  });
}

export default app;
