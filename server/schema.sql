CREATE DATABASE IF NOT EXISTS satoshidca
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE satoshidca;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS market_candles (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  symbol VARCHAR(32) NOT NULL DEFAULT 'BTC/USDT',
  timeframe VARCHAR(16) NOT NULL DEFAULT '1d',
  candle_date DATE NOT NULL,
  open_price DECIMAL(18, 8) NULL,
  high_price DECIMAL(18, 8) NULL,
  low_price DECIMAL(18, 8) NULL,
  close_price DECIMAL(18, 8) NOT NULL,
  volume DECIMAL(24, 8) NULL,
  UNIQUE KEY uq_candle (symbol, timeframe, candle_date),
  INDEX idx_candle_lookup (symbol, timeframe, candle_date)
);

CREATE TABLE IF NOT EXISTS backtest_runs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  symbol VARCHAR(32) NOT NULL DEFAULT 'BTC/USDT',
  amount DECIMAL(18, 2) NOT NULL,
  freq VARCHAR(16) NOT NULL DEFAULT 'MS',
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  mode ENUM('single', 'rolling') NOT NULL DEFAULT 'single',
  total_invested DECIMAL(18, 2) NOT NULL,
  final_value DECIMAL(18, 2) NOT NULL,
  squeeze_pct DECIMAL(10, 4) NOT NULL,
  sharpe DECIMAL(10, 4) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_backtest_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_backtest_user_created (user_id, created_at DESC)
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  run_id INT NULL,
  role ENUM('user', 'assistant') NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_chat_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_chat_run FOREIGN KEY (run_id) REFERENCES backtest_runs(id) ON DELETE SET NULL,
  INDEX idx_chat_user_created (user_id, created_at ASC)
);
