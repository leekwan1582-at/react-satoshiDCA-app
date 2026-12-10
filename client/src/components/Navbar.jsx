import { useEffect } from 'react';
import { Link, useLocation } from 'wouter';
import { useAtom } from 'jotai';
import {
  chatHistoryAtom,
  datasetMetaAtom,
  themeModeAtom,
  tokenAtom,
  userAtom,
  WELCOME_MESSAGE,
} from '../atoms/index.js';

const THEME_CYCLE = ['system', 'dark', 'light'];

export default function Navbar() {
  const [location, setLocation] = useLocation();
  const [themeMode, setThemeMode] = useAtom(themeModeAtom);
  const [token, setToken] = useAtom(tokenAtom);
  const [user, setUser] = useAtom(userAtom);
  const [, setChatHistory] = useAtom(chatHistoryAtom);
  const [meta] = useAtom(datasetMetaAtom);

  useEffect(() => {
    const applyTheme = () => {
      const resolved =
        themeMode === 'system'
          ? window.matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light'
          : themeMode;
      document.documentElement.setAttribute('data-bs-theme', resolved);
    };

    applyTheme();
    try {
      localStorage.setItem('satoshi_theme', themeMode);
    } catch {
      // Ignore storage errors
    }

    if (themeMode !== 'system') return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', applyTheme);
    return () => mq.removeEventListener('change', applyTheme);
  }, [themeMode]);

  const cycleTheme = () => {
    const next = THEME_CYCLE[(THEME_CYCLE.indexOf(themeMode) + 1) % THEME_CYCLE.length];
    setThemeMode(next);
  };

  const handleLogout = () => {
    try {
      localStorage.removeItem('satoshi_jwt');
      localStorage.removeItem('satoshi_user');
    } catch {
      // Ignore storage errors
    }
    setToken(null);
    setUser(null);
    setChatHistory([WELCOME_MESSAGE]);
    setLocation('/login');
  };

  const themeIcon =
    themeMode === 'dark' ? 'bi-moon-stars-fill' : themeMode === 'light' ? 'bi-sun-fill' : 'bi-circle-half';

  return (
    <nav className="navbar navbar-expand-lg border-bottom bg-body-tertiary px-3 sticky-top">
      <div className="container-fluid px-0">
        <Link className="navbar-brand fw-bold d-flex align-items-center gap-2" href="/">
          <i className="bi bi-currency-bitcoin text-warning fs-4"></i>
          <span>SatoshiDCA</span>
        </Link>

        <div className="d-none d-md-flex align-items-center gap-2 ms-2">
          <span className="badge text-bg-secondary font-monospace">
            <i className="bi bi-database me-1"></i>
            {meta.symbol} {meta.count > 0 ? `• ${meta.count.toLocaleString()}d` : ''}
          </span>
        </div>

        <div className="ms-auto d-flex align-items-center gap-2">
          <Link
            className={`btn btn-sm ${location === '/' ? 'btn-primary' : 'btn-outline-secondary'}`}
            href="/"
          >
            <i className="bi bi-terminal me-1"></i>Dashboard
          </Link>
          <Link
            className={`btn btn-sm ${location === '/history' ? 'btn-primary' : 'btn-outline-secondary'}`}
            href="/history"
          >
            <i className="bi bi-clock-history me-1"></i>History
          </Link>

          <button
            type="button"
            className="btn btn-sm btn-outline-secondary text-capitalize"
            onClick={cycleTheme}
            title="Cycle System / Dark / Light theme"
          >
            <i className={`bi ${themeIcon} me-1`}></i>
            <span className="d-none d-sm-inline">{themeMode}</span>
          </button>

          {token ? (
            <div className="d-flex align-items-center gap-2">
              <span className="small text-body-secondary d-none d-md-inline">{user?.email}</span>
              <button type="button" className="btn btn-sm btn-outline-danger" onClick={handleLogout}>
                <i className="bi bi-box-arrow-right me-1"></i>Logout
              </button>
            </div>
          ) : (
            <Link className="btn btn-sm btn-success" href="/login">
              <i className="bi bi-person-circle me-1"></i>Login
            </Link>
          )}
        </div>
      </div>
    </nav>
  );
}
