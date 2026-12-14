export default function RollingTable({ rollingResults }) {
  if (!rollingResults || !Array.isArray(rollingResults.windows) || rollingResults.windows.length === 0) {
    return (
      <div className="text-body-secondary small py-3">
        Click <strong>Run Backtest</strong> above or ask the assistant to run rolling windows.
      </div>
    );
  }

  const { windows, summary = {}, rollingWindow, rollingStep } = rollingResults;
  const totalWindows = summary.totalWindows ?? windows.length;
  const profitableWindows =
    summary.profitableWindows ?? windows.filter((w) => Number(w.totalReturnPct || 0) > 0).length;
  const winRatePct =
    summary.winRatePct ?? (totalWindows > 0 ? Number(((profitableWindows / totalWindows) * 100).toFixed(1)) : 0);
  const dcaBeatLumpSum =
    summary.dcaBeatLumpSum ??
    windows.filter((w) => Number(w.totalReturnPct || 0) >= Number(w.lumpSumReturnPct || 0)).length;

  return (
    <div>
      <div className="alert alert-secondary py-2 px-3 small d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <span>
          <strong>{totalWindows}</strong> windows ({rollingWindow} window, {rollingStep} step)
        </span>
        <span className="fw-semibold">
          Profitable: {profitableWindows}/{totalWindows} ({winRatePct}%) • DCA beat Lump-Sum: {dcaBeatLumpSum}/{totalWindows}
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
              <th className="text-end">Max DD</th>
              <th className="text-end">Sharpe</th>
            </tr>
          </thead>
          <tbody>
            {windows.map((w) => (
              <tr key={w.windowIndex}>
                <td>{w.windowIndex}</td>
                <td>{w.period}</td>
                <td className={`text-end ${Number(w.totalReturnPct || 0) >= 0 ? 'text-success' : 'text-danger'}`}>
                  {Number(w.totalReturnPct || 0) >= 0 ? '+' : ''}
                  {Number(w.totalReturnPct || 0).toFixed(2)}%
                </td>
                <td className="text-end">
                  {Number(w.lumpSumReturnPct || 0) >= 0 ? '+' : ''}
                  {Number(w.lumpSumReturnPct || 0).toFixed(2)}%
                </td>
                <td className={`text-end fw-semibold ${Number(w.squeezePct || 0) >= 0 ? 'text-success' : 'text-warning'}`}>
                  {Number(w.squeezePct || 0) >= 0 ? '+' : ''}
                  {Number(w.squeezePct || 0).toFixed(2)}%
                </td>
                <td className="text-end">{Number(w.dcaMaxDrawdownPct || 0).toFixed(2)}%</td>
                <td className="text-end">{Number(w.sharpe || 0).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
