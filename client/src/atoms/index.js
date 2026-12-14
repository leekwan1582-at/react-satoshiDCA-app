import { atom } from 'jotai';

function readStorage(key, fallback) {
  try {
    const val = localStorage.getItem(key);
    return val ?? fallback;
  } catch {
    return fallback;
  }
}

function readJsonStorage(key, fallback) {
  try {
    const val = localStorage.getItem(key);
    return val ? JSON.parse(val) : fallback;
  } catch {
    return fallback;
  }
}

export const tokenAtom = atom(readStorage('satoshi_jwt', null));
export const userAtom = atom(readJsonStorage('satoshi_user', null));
export const themeModeAtom = atom(readStorage('satoshi_theme', 'system'));
export const activeModeAtom = atom('single');
export const activeResultAtom = atom(null);
export const rollingResultsAtom = atom(null);
export const WELCOME_MESSAGE = {
  id: 'welcome',
  role: 'assistant',
  content:
    'Welcome to SatoshiDCA. Ask me to backtest a Bitcoin DCA strategy (e.g. "Run $500 monthly from 2020-01-01 to 2024-01-01"), run rolling windows, or explain Squeeze & Sharpe.',
};

export const chatHistoryAtom = atom([WELCOME_MESSAGE]);
export const datasetMetaAtom = atom({ symbol: 'BTC/USDT', count: 0, startDate: null, endDate: null });
