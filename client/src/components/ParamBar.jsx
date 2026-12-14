import { useState } from 'react';

export default function ParamBar({ loading, onRunBacktest, mode: controlledMode, onModeChange }) {
  const [uncontrolledMode, setUncontrolledMode] = useState('single');
  const mode = controlledMode ?? uncontrolledMode;
  const [amount, setAmount] = useState(500);
  const [initialCash, setInitialCash] = useState(0);
  const [freq, setFreq] = useState('MS');
  const [startDate, setStartDate] = useState('2020-01-01');
  const [endDate, setEndDate] = useState('2024-12-31');
  const [rollingWindow, setRollingWindow] = useState('3y');
  const [rollingStep, setRollingStep] = useState('1y');

  const handleModeChange = (nextMode) => {
    if (controlledMode === undefined) {
      setUncontrolledMode(nextMode);
    }
    onModeChange?.(nextMode);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onRunBacktest({
      mode,
      strategy: 'fixed',
      amount: Number(amount),
      initialCash: Number(initialCash || 0),
      freq,
      startDate: mode === 'single' ? startDate : null,
      endDate: mode === 'single' ? endDate : null,
      rollingWindow,
      rollingStep,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="card shadow-sm mb-3">
      <div className="card-body py-2 px-3">
        <div className="row g-2 align-items-end">
          <div className="col-6 col-md-3">
            <label className="form-label small mb-1 text-body-secondary">Mode</label>
            <select
              className="form-select form-select-sm"
              value={mode}
              onChange={(e) => handleModeChange(e.target.value)}
            >
              <option value="single">Single Run (Compare)</option>
              <option value="rolling">Rolling</option>
            </select>
          </div>

          <div className="col-6 col-md-3">
            <label className="form-label small mb-1 text-body-secondary">Amount ($)</label>
            <input
              type="number"
              min="0"
              step="10"
              className="form-control form-control-sm"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>

          <div className="col-6 col-md-3">
            <label className="form-label small mb-1 text-body-secondary">Seed ($)</label>
            <input
              type="number"
              min="0"
              step="100"
              className="form-control form-control-sm"
              value={initialCash}
              onChange={(e) => setInitialCash(e.target.value)}
              title="Optional initial lump-sum seed deployed on day 1"
            />
          </div>

          <div className="col-6 col-md-3">
            <label className="form-label small mb-1 text-body-secondary">Frequency</label>
            <select
              className="form-select form-select-sm"
              value={freq}
              onChange={(e) => setFreq(e.target.value)}
            >
              <option value="MS">Monthly (MS)</option>
              <option value="W">Weekly (W)</option>
              <option value="D">Daily (D)</option>
              <option value="QS">Quarterly (QS)</option>
              <option value="YS">Yearly (YS)</option>
            </select>
          </div>

          {mode === 'single' ? (
            <>
              <div className="col-6 col-md-4">
                <label className="form-label small mb-1 text-body-secondary">Start Date</label>
                <input
                  type="date"
                  className="form-control form-control-sm"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="col-6 col-md-4">
                <label className="form-label small mb-1 text-body-secondary">End Date</label>
                <input
                  type="date"
                  className="form-control form-control-sm"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </>
          ) : (
            <>
              <div className="col-6 col-md-4">
                <label className="form-label small mb-1 text-body-secondary">Window</label>
                <select
                  className="form-select form-select-sm"
                  value={rollingWindow}
                  onChange={(e) => setRollingWindow(e.target.value)}
                >
                  <option value="3y">3 Years</option>
                  <option value="4y">4 Years</option>
                  <option value="2y">2 Years</option>
                  <option value="1y">1 Year</option>
                  <option value="6m">6 Months</option>
                </select>
              </div>
              <div className="col-6 col-md-4">
                <label className="form-label small mb-1 text-body-secondary">Step</label>
                <select
                  className="form-select form-select-sm"
                  value={rollingStep}
                  onChange={(e) => setRollingStep(e.target.value)}
                >
                  <option value="1y">1 Year</option>
                  <option value="6m">6 Months</option>
                  <option value="3m">3 Months</option>
                  <option value="1m">1 Month</option>
                </select>
              </div>
            </>
          )}

          <div className="col-12 col-md-4 d-grid">
            <button type="submit" className="btn btn-sm btn-primary" disabled={loading}>
              {loading ? (
                <span className="spinner-border spinner-border-sm"></span>
              ) : (
                <>
                  <i className="bi bi-play-fill me-1"></i>Run Backtest
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
