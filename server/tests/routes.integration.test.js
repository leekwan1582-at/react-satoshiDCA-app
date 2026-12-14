import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import app from '../server.js';
import { getJwtSecret } from '../config/env.js';

let server;
let baseUrl;

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

async function request(method, path, { body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

function tokenFor(userId = 1) {
  return jwt.sign({ userId }, getJwtSecret(), { expiresIn: '1h' });
}

test('GET /api/health returns service status', async () => {
  const { status, data } = await request('GET', '/api/health');
  assert.equal(status, 200);
  assert.equal(data.status, 'ok');
  assert.equal(data.service, 'satoshidca-server');
});

test('POST /api/backtests/run rejects invalid amounts with 400', async () => {
  const negative = await request('POST', '/api/backtests/run', { body: { amount: -100 } });
  assert.equal(negative.status, 400);
  assert.match(negative.data.error, /amount/i);

  const nonNumeric = await request('POST', '/api/backtests/run', { body: { amount: 'abc' } });
  assert.equal(nonNumeric.status, 400);
});

test('POST /api/backtests/run rejects invalid freq/mode/date/rolling with 400', async () => {
  const badFreq = await request('POST', '/api/backtests/run', { body: { freq: 'H' } });
  assert.equal(badFreq.status, 400);
  assert.match(badFreq.data.error, /freq/i);

  const badMode = await request('POST', '/api/backtests/run', { body: { mode: 'lump' } });
  assert.equal(badMode.status, 400);
  assert.match(badMode.data.error, /mode/i);

  const badDate = await request('POST', '/api/backtests/run', {
    body: { startDate: '2020/01/01' },
  });
  assert.equal(badDate.status, 400);

  const badRolling = await request('POST', '/api/backtests/run', {
    body: { mode: 'rolling', rollingWindow: '3w' },
  });
  assert.equal(badRolling.status, 400);
});

test('protected backtest routes reject anonymous requests with 401', async () => {
  const history = await request('GET', '/api/backtests/history');
  assert.equal(history.status, 401);

  const detail = await request('GET', '/api/backtests/1');
  assert.equal(detail.status, 401);

  const remove = await request('DELETE', '/api/backtests/1');
  assert.equal(remove.status, 401);
});

test('GET/DELETE /api/backtests/:id rejects non-integer ids with 400', async () => {
  const token = tokenFor();
  const detail = await request('GET', '/api/backtests/abc', { token });
  assert.equal(detail.status, 400);

  const remove = await request('DELETE', '/api/backtests/0', { token });
  assert.equal(remove.status, 400);
});

test('POST /api/chat rejects an empty message with 400', async () => {
  const { status, data } = await request('POST', '/api/chat', { body: { message: '  ' } });
  assert.equal(status, 400);
  assert.match(data.error, /message/i);
});

test('POST /api/chat/analyze rejects a missing result with 400', async () => {
  const { status, data } = await request('POST', '/api/chat/analyze', { body: {} });
  assert.equal(status, 400);
  assert.match(data.error, /result/i);

  const emptyRolling = await request('POST', '/api/chat/analyze', {
    body: { rollingResults: { windows: [] } },
  });
  assert.equal(emptyRolling.status, 400);
  assert.match(emptyRolling.data.error, /result/i);
});

test('POST /api/chat/analyze analyzes rollingResults payloads', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const prevProvider = process.env.LLM_PROVIDER;
  process.env.LLM_PROVIDER = 'gemini';
  process.env.GEMINI_API_KEY = 'xxxx';

  try {
    const { status, data } = await request('POST', '/api/chat/analyze', {
      body: {
        rollingResults: {
          rollingWindow: '3y',
          rollingStep: '1y',
          windows: [
            {
              windowIndex: 1,
              period: '2020-01-01 → 2023-01-01',
              totalReturnPct: 25,
              lumpSumReturnPct: 10,
              squeezePct: 15,
              sharpe: 0.8,
              dcaMaxDrawdownPct: -40,
              lumpMaxDrawdownPct: -75,
            },
          ],
        },
      },
    });
    assert.equal(status, 200);
    assert.ok(data.analysis.includes('Consistency & Entry-Timing Resilience'));
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
    if (prevProvider === undefined) delete process.env.LLM_PROVIDER;
    else process.env.LLM_PROVIDER = prevProvider;
  }
});

test('GET /api/chat/history requires authentication', async () => {
  const { status } = await request('GET', '/api/chat/history');
  assert.equal(status, 401);
});

test('optionalJWT rejects a presented invalid token with 401', async () => {
  const { status, data } = await request('POST', '/api/backtests/run', {
    body: { amount: 100 },
    token: 'invalid.jwt.token',
  });
  assert.equal(status, 401);
  assert.match(data.error, /token/i);
});

test('unknown API routes return a JSON 404', async () => {
  const { status, data } = await request('GET', '/api/does-not-exist');
  assert.equal(status, 404);
  assert.equal(data.error, 'Not found');
});

test('malformed JSON body returns a generic 400 without parser internals', async () => {
  const res = await fetch(`${baseUrl}/api/backtests/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{bad json',
  });
  const data = await res.json();
  assert.equal(res.status, 400);
  assert.equal(data.error, 'Malformed JSON body.');
});
