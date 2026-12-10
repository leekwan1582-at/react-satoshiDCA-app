export default function RollingTable({ rollingResults, onSelectRollingWindow }) {
  if (!rollingResults || !Array.isArray(rollingResults.windows) || rollingResults.windows.length === 0) {
    return (
      <div className="text-body-secondary small py-3">
        Switch mode to <strong>Rolling</strong> or ask the assistant to run rolling windows.
      </div>
    );
  }

  const { windows, summary, rollingWindow, rollingStep } = rollingResults;

  return (
    <div>
      <div className="alert alert-secondary py-2 px-3 small d-flex justify-content-between align-items-center mb-2">
        <span>
          <strong>{summary.totalWindows}</strong> windows ({rollingWindow} window, {rollingStep} step)
        </span>
        <span className="fw-semibold">
          DCA beat Lump-Sum: {summary.dcaBeatLumpSum}/{summary.totalWindows}
        </span>
      </div>

      <div className="table-responsive" style={{ maxHeight: '260px' }}>
        <table className="table table-sm table-hover align-middle mb-0 font-monospace small">
          <thead>
            <tr>
              <th>#</th>
              <th>Period</th>
              <th className="text-end">DCA%</th>
              <th className="text-end">Lump%</th>
              <th className="text-end">Squeeze</th>
              <th className="text-end">Sharpe</th>
            </tr>
          </thead>
          <tbody>
            {windows.map((w) => (
              <tr
                key={w.windowIndex}
                style={{ cursor: 'pointer' }}
                onClick={() => onSelectRollingWindow(w)}
                title="Click to inspect this window"
              >
                <td>{w.windowIndex}</td>
                <td>{w.period}</td>
                <td className={`text-end ${w.totalReturnPct >= 0 ? 'text-success' : 'text-danger'}`}>
                  {w.totalReturnPct >= 0 ? '+' : ''}
                  {w.totalReturnPct.toFixed(2)}%
                </td>
                <td className="text-end">
                  {w.lumpSumReturnPct >= 0 ? '+' : ''}
                  {w.lumpSumReturnPct.toFixed(2)}%
                </td>
                <td className={`text-end fw-semibold ${w.squeezePct >= 0 ? 'text-success' : 'text-warning'}`}>
                  {w.squeezePct >= 0 ? '+' : ''}
                  {w.squeezePct.toFixed(2)}%
                </td>
                <td className="text-end">{Number(w.sharpe || 0).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
