export default function RiskEdgeCallout({ insights, onRunPreset }) {
  if (!insights) return null;

  const { peakProtection, volatility, fourYearRule } = insights;

  return (
    <div className="card shadow-sm mt-3 border-warning-subtle">
      <div className="card-header bg-warning-subtle d-flex flex-wrap align-items-center justify-content-between gap-2 py-2">
        <span className="fw-semibold small">
          <i className="bi bi-lightbulb-fill text-warning me-2"></i>
          Key Nuance: DCA&apos;s Real Edge is Risk Management
        </span>
        <div className="d-flex gap-1">
          {peakProtection && (
            <button
              type="button"
              className="btn btn-xs btn-outline-dark py-0 px-2"
              style={{ fontSize: '0.75rem' }}
              onClick={() =>
                onRunPreset({
                  mode: 'single',
                  amount: 200,
                  freq: 'W',
                  startDate: peakProtection.startDate,
                  endDate: peakProtection.endDate,
                })
              }
            >
              <i className="bi bi-shield-check me-1"></i>Test Peak Crash
            </button>
          )}
          <button
            type="button"
            className="btn btn-xs btn-outline-dark py-0 px-2"
            style={{ fontSize: '0.75rem' }}
            onClick={() =>
              onRunPreset({
                mode: 'rolling',
                amount: 100,
                freq: 'W',
                rollingWindow: '4y',
                rollingStep: '1m',
              })
            }
          >
            <i className="bi bi-layers me-1"></i>Run 4y Weekly Rolling
          </button>
        </div>
      </div>

      <div className="card-body py-2 px-3 small">
        <div className="row g-2">
          {peakProtection && (
            <div className="col-md-4">
              <div className="p-2 rounded bg-body-tertiary border h-100">
                <div className="fw-semibold mb-1">
                  <i className="bi bi-graph-down-arrow text-danger me-1"></i>Protection at the Top
                </div>
                <p className="mb-0 text-body-secondary">
                  Starting at the {peakProtection.startDate} peak ($
                  {peakProtection.peakPrice.toLocaleString()}), a $
                  {peakProtection.capital.toLocaleString()} lump sum fell to{' '}
                  <strong>${peakProtection.lumpEndValue.toLocaleString()}</strong> after 1 year,
                  while weekly DCA held{' '}
                  <strong className="text-success">
                    ${peakProtection.dcaEndValue.toLocaleString()}
                  </strong>{' '}
                  ({peakProtection.dcaAdvantagePct >= 0 ? '+' : ''}
                  {peakProtection.dcaAdvantagePct}% advantage).
                </p>
              </div>
            </div>
          )}

          {volatility && (
            <div className="col-md-4">
              <div className="p-2 rounded bg-body-tertiary border h-100">
                <div className="fw-semibold mb-1">
                  <i className="bi bi-activity text-primary me-1"></i>Lower Volatility &amp; Drawdown
                </div>
                <p className="mb-0 text-body-secondary">
                  Weekly DCA cut annualized volatility to{' '}
                  <strong>{volatility.dcaVolPct}%</strong> vs{' '}
                  <strong>{volatility.lumpVolPct}%</strong> for lump-sum, with max drawdown of{' '}
                  <strong>{volatility.dcaMaxDrawdownPct}%</strong> vs{' '}
                  <strong>{volatility.lumpMaxDrawdownPct}%</strong>.
                </p>
              </div>
            </div>
          )}

          {fourYearRule && (
            <div className="col-md-4">
              <div className="p-2 rounded bg-body-tertiary border h-100">
                <div className="fw-semibold mb-1">
                  <i className="bi bi-calendar-check text-success me-1"></i>The &ldquo;Four-Year&rdquo; Rule
                </div>
                <p className="mb-0 text-body-secondary">
                  <strong>
                    {fourYearRule.profitablePlans}/{fourYearRule.totalPlans}
                  </strong>{' '}
                  ({fourYearRule.profitRatePct}%) four-year weekly DCA plans finished in profit,
                  with the weakest returning{' '}
                  <strong className={fourYearRule.weakestReturnPct >= 0 ? 'text-success' : 'text-warning'}>
                    {fourYearRule.weakestReturnPct >= 0 ? '+' : ''}
                    {fourYearRule.weakestReturnPct}%
                  </strong>
                  .
                </p>
              </div>
            </div>
          )}
        </div>

        <p className="text-body-secondary mb-0 mt-2" style={{ fontSize: '0.78rem' }}>
          <strong>Takeaway:</strong> Buy &amp; Hold maximizes theoretical upside if you tolerate deep
          drawdowns; weekly DCA is built for disciplined income-based accumulation with lower
          drawdown risk across full market cycles.
        </p>
      </div>
    </div>
  );
}
