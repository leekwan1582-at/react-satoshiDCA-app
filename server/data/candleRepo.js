import pool from '../config/db.js';

/**
 * Fetches daily close prices ordered ascending by candle_date.
 */
export async function getCandles({ symbol = 'BTC/USDT', timeframe = '1d', startDate = null, endDate = null } = {}) {
  const params = [symbol, timeframe];
  let sql = `
    SELECT
      candle_date AS candleDate,
      CAST(close_price AS DOUBLE) AS closePrice
    FROM market_candles
    WHERE symbol = ? AND timeframe = ?
  `;

  if (startDate) {
    sql += ' AND candle_date >= ?';
    params.push(startDate);
  }
  if (endDate) {
    sql += ' AND candle_date <= ?';
    params.push(endDate);
  }

  sql += ' ORDER BY candle_date ASC';
  const [rows] = await pool.query(sql, params);
  return rows;
}

/**
 * Returns dataset coverage metadata (count, earliest & latest date, latest close).
 */
export async function getDatasetMeta(symbol = 'BTC/USDT', timeframe = '1d') {
  const [rows] = await pool.query(
    `
      SELECT
        COUNT(*) AS count,
        MIN(candle_date) AS startDate,
        MAX(candle_date) AS endDate
      FROM market_candles
      WHERE symbol = ? AND timeframe = ?
    `,
    [symbol, timeframe]
  );

  const meta = rows[0] || { count: 0, startDate: null, endDate: null };
  return {
    symbol,
    timeframe,
    count: Number(meta.count || 0),
    startDate: meta.startDate || null,
    endDate: meta.endDate || null,
  };
}
