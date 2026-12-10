import pino from 'pino';
import { loadEnv } from './env.js';

loadEnv();

const isTest = Boolean(process.env.NODE_TEST_CONTEXT) || process.env.NODE_ENV === 'test';
const level = process.env.LOG_LEVEL || (isTest ? 'silent' : 'info');
const pretty = process.env.LOG_PRETTY === 'true' && !isTest;
const logFile = isTest ? '' : (process.env.LOG_FILE || '').trim();

const base = { service: 'satoshidca-server' };
const useTransport = pretty || Boolean(logFile);

// Never write credentials/cookies to logs (stdout OR file). pino-http logs
// request/response headers by default, so these paths must be redacted.
const redact = {
  paths: [
    'req.headers.authorization',
    'req.headers.cookie',
    'req.headers["x-api-key"]',
    'req.headers["x-auth-token"]',
    'res.headers["set-cookie"]',
  ],
  censor: '[redacted]',
};

let loggerOptions = { level, base, redact };

if (useTransport) {
  const targets = [
    pretty
      ? { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:standard' }, level }
      : { target: 'pino/file', options: { destination: 1 }, level }, // stdout
  ];
  if (logFile) {
    targets.push({ target: 'pino/file', options: { destination: logFile, mkdir: true }, level });
  }
  loggerOptions = { ...loggerOptions, transport: { targets } };
}

const logger = pino(loggerOptions);

export default logger;
