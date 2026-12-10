import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ccxt from 'ccxt';
import pool from '../config/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SYMBOL = 'BTC/USDT';
const TIMEFRAME = '1d';
const START_ISO = '2017-01-01T00:00:00Z';

/**
 * Generates deterministic synthetic daily BTC/USDT candles from 2015-01-01 to 2026-12-01
 * as an offline fallback fixture when CCXT exchange APIs are unreachable (LO4).
 */
export function generateDeterministicMockCandles() {
  const candles = [];
  const start = new Date('2015-01-01T00:00:00Z');
  const end = new Date('2026-12-01T00:00:00Z');
  let price = 315.0;
  let dayIdx = 0;

  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    // Deterministic multi-cycle trend + cyclical volatility
    const cycle = Math.sin(dayIdx / 210) * 0.012 + Math.cos(dayIdx / 47) * 0.008;
    const drift = 0.00145;
    price = Math.max(180, price * (1 + drift + cycle));
    const close = Number(price.toFixed(2));
    const open = Number((close * (1 - cycle * 0.5)).toFixed(2));
    const high = Number((Math.max(open, close) * 1.018).toFixed(2));
    const low = Number((Math.min(open, close) * 0.982).toFixed(2));
    const candleDate = d.toISOString().slice(0, 10);

    candles.push({
      symbol: SYMBOL,
      timeframe: TIMEFRAME,
      candleDate,
      openPrice: open,
      highPrice: high,
      lowPrice: low,
      closePrice: close,
      volume: Number((12000 + (dayIdx % 900) * 15).toFixed(4)),
    });
    dayIdx += 1;
  }
  return candles;
}

async function fetchCcxtCandles() {
  const exchange = new ccxt.binance({ enableRateLimit: true });
  let since = Date.parse(START_ISO);
  const now = Date.now();
  const rows = [];

  while (since < now) {
    const batch = await exchange.fetchOHLCV(SYMBOL, TIMEFRAME, since, 1000);
    if (!batch || batch.length === 0) break;

    for (const [ts, open, high, low, close, volume] of batch) {
      rows.push({
        symbol: SYMBOL,
        timeframe: TIMEFRAME,
        candleDate: new Date(ts).toISOString().slice(0, 10),
        openPrice: open,
        highPrice: high,
        lowPrice: low,
        closePrice: close,
        volume,
      });
    }

    const lastTs = batch[batch.length - 1][0];
    if (lastTs <= since) break;
    since = lastTs + 86_400_000;
  }
  return rows;
}

async function upsertCandles(candles) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const sql = `
      INSERT INTO market_candles
        (symbol, timeframe, candle_date, open_price, high_price, low_price, close_price, volume)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        open_price = VALUES(open_price),
        high_price = VALUES(high_price),
        low_price = VALUES(low_price),
        close_price = VALUES(close_price),
        volume = VALUES(volume)
    `;

    for (const c of candles) {
      await conn.execute(sql, [
        c.symbol,
        c.timeframe,
        c.candleDate,
        c.openPrice,
        c.highPrice,
        c.lowPrice,
        c.closePrice,
        c.volume,
      ]);
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function main() {
  const fixturePath = path.join(__dirname, 'mock_btc_2015_2026.json');
  let candles;

  try {
    console.log('Fetching BTC/USDT 1d OHLCV via CCXT...');
    candles = await fetchCcxtCandles();
    console.log(`Fetched ${candles.length} live candles from CCXT.`);
  } catch (err) {
    console.warn(`CCXT fetch failed (${err.message}); using deterministic fallback fixture.`);
    try {
      const raw = await fs.readFile(fixturePath, 'utf8');
      candles = JSON.parse(raw);
    } catch {
      candles = generateDeterministicMockCandles();
      await fs.writeFile(fixturePath, JSON.stringify(candles, null, 2));
    }
  }

  await upsertCandles(candles);
  console.log(`Seeded ${candles.length} candles into market_candles.`);
  await pool.end();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}
