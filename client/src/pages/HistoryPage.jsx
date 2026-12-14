import { useEffect, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useAtom } from 'jotai';
import api from '../services/api.js';
import { getErrorMessage } from '../services/errorMessage.js';
import { activeModeAtom, activeResultAtom, tokenAtom } from '../atoms/index.js';

export default function HistoryPage() {
  const [token] = useAtom(tokenAtom);
  const [, setActiveMode] = useAtom(activeModeAtom);
  const [, setActiveResult] = useAtom(activeResultAtom);
  const [, setLocation] = useLocation();

  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return;
    let ignore = false;
    async function load() {
      setLoading(true);
      try {
        const { data } = await api.get('/backtests/history');
        if (!ignore) setRuns(data.runs || []);
      } catch (err) {
        if (!ignore) setError(getErrorMessage(err, 'Failed to load history.'));
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, [token]);

  const handleLoadRun = async (run) => {
    try {
      const { data } = await api.post('/backtests/run', {
        mode: 'single',
        amount: run.amount,
        freq: run.freq,
        startDate: run.startDate,
        endDate: run.endDate,
      });
      if (data.result) {
        setActiveMode('single');
        setActiveResult(data.result);
        setLocation('/');
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Could not re-run selected backtest.'));
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/backtests/${id}`);
      setRuns((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to delete run.'));
    }
  };

  if (!token) {
    return (
      <div className="card shadow-sm mx-auto" style={{ maxWidth: '520px' }}>
        <div className="card-body text-center py-4">
          <i className="bi bi-lock fs-2 text-body-secondary"></i>
          <h5 className="mt-2">Sign in to view saved history</h5>
          <p className="text-body-secondary small">
            Backtest runs and chat logs are persisted per account using stateless JWT auth.
          </p>
          <Link className="btn btn-primary btn-sm" href="/login">
            Go to Login
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="card shadow-sm">
      <div className="card-header d-flex align-items-center justify-content-between">
        <span className="fw-semibold">
          <i className="bi bi-clock-history me-2"></i>Saved Backtest Runs
        </span>
        <span className="badge text-bg-secondary">{runs.length}</span>
      </div>
      <div className="card-body">
        {error && <div className="alert alert-danger py-2 small">{error}</div>}
        {loading ? (
          <div className="text-center py-4">
            <span className="spinner-border spinner-border-sm me-2"></span>Loading history...
          </div>
        ) : runs.length === 0 ? (
          <div className="text-body-secondary small">No saved runs yet. Run a backtest in the Terminal!</div>
        ) : (
          <div className="table-responsive">
            <table className="table table-sm table-hover align-middle mb-0 font-monospace small">
              <thead>
                <tr>
                  <th>Date Range</th>
                  <th>Mode</th>
                  <th>Amount / Freq</th>
                  <th className="text-end">Invested</th>
                  <th className="text-end">Final Value</th>
                  <th className="text-end">Squeeze</th>
                  <th className="text-end">Sharpe</th>
                  <th className="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id}>
                    <td>
                      {r.startDate} → {r.endDate}
                    </td>
                    <td>
                      <span className="badge text-bg-light border text-body">{r.mode}</span>
                    </td>
                    <td>
                      ${r.amount} / {r.freq}
                    </td>
                    <td className="text-end">${Number(r.totalInvested).toLocaleString()}</td>
                    <td className="text-end fw-semibold">${Number(r.finalValue).toLocaleString()}</td>
                    <td className={`text-end ${r.squeezePct >= 0 ? 'text-success' : 'text-warning'}`}>
                      {r.squeezePct >= 0 ? '+' : ''}
                      {Number(r.squeezePct).toFixed(2)}%
                    </td>
                    <td className="text-end">{Number(r.sharpe).toFixed(2)}</td>
                    <td className="text-end">
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-primary py-0 px-2 me-1"
                        onClick={() => handleLoadRun(r)}
                        title="Open in Terminal"
                      >
                        <i className="bi bi-box-arrow-up-right"></i>
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-danger py-0 px-2"
                        onClick={() => handleDelete(r.id)}
                        title="Delete run"
                      >
                        <i className="bi bi-trash"></i>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
