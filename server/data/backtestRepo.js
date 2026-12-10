import pool from '../config/db.js';

/**
 * Persists a backtest run and optional user/assistant chat messages in one transaction.
 */
export async function saveBacktestWithMessages({ userId, run, messages = [] }) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    let runId = null;
    if (run) {
      const [res] = await conn.execute(
        `INSERT INTO backtest_runs
          (user_id, symbol, amount, freq, start_date, end_date, mode, total_invested, final_value, squeeze_pct, sharpe)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          run.symbol || 'BTC/USDT',
          run.amount,
          run.freq,
          run.startDate,
          run.endDate,
          run.mode || 'single',
          run.totalInvested,
          run.finalValue,
          run.squeezePct,
          run.sharpe,
        ]
      );
      runId = res.insertId;
    }

    for (const msg of messages) {
      await conn.execute(
        `INSERT INTO chat_messages (user_id, run_id, role, content)
         VALUES (?, ?, ?, ?)`,
        [userId, runId, msg.role, msg.content]
      );
    }

    await conn.commit();
    return runId;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function listBacktestHistory(userId, limit = 50) {
  const [rows] = await pool.query(
    `SELECT
       id,
       user_id AS userId,
       symbol,
       CAST(amount AS DOUBLE) AS amount,
       freq,
       start_date AS startDate,
       end_date AS endDate,
       mode,
       CAST(total_invested AS DOUBLE) AS totalInvested,
       CAST(final_value AS DOUBLE) AS finalValue,
       CAST(squeeze_pct AS DOUBLE) AS squeezePct,
       CAST(sharpe AS DOUBLE) AS sharpe,
       created_at AS createdAt
     FROM backtest_runs
     WHERE user_id = ?
     ORDER BY created_at DESC, id DESC
     LIMIT ?`,
    [userId, Number(limit)]
  );
  return rows;
}

export async function getBacktestById(userId, runId) {
  const [rows] = await pool.query(
    `SELECT
       id,
       user_id AS userId,
       symbol,
       CAST(amount AS DOUBLE) AS amount,
       freq,
       start_date AS startDate,
       end_date AS endDate,
       mode,
       CAST(total_invested AS DOUBLE) AS totalInvested,
       CAST(final_value AS DOUBLE) AS finalValue,
       CAST(squeeze_pct AS DOUBLE) AS squeezePct,
       CAST(sharpe AS DOUBLE) AS sharpe,
       created_at AS createdAt
     FROM backtest_runs
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
    [runId, userId]
  );
  return rows[0] || null;
}

export async function deleteBacktestById(userId, runId) {
  const [result] = await pool.execute(
    `DELETE FROM backtest_runs WHERE id = ? AND user_id = ?`,
    [runId, userId]
  );
  return result.affectedRows > 0;
}

export async function listChatMessages(userId, limit = 100) {
  const [rows] = await pool.query(
    `SELECT
       id,
       run_id AS runId,
       role,
       content,
       created_at AS createdAt
     FROM chat_messages
     WHERE user_id = ?
     ORDER BY created_at ASC, id ASC
     LIMIT ?`,
    [userId, Number(limit)]
  );
  return rows;
}
