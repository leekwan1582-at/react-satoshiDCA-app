export default function YearBreakdownTable({ rows }) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return <div className="text-body-secondary small py-3">No yearly breakdown available.</div>;
  }

  return (
    <div className="table-responsive">
      <table className="table table-sm table-hover align-middle mb-0 font-monospace small">
        <thead>
          <tr>
            <th>Year</th>
            <th className="text-end">Invested</th>
            <th className="text-end">Value</th>
            <th className="text-end">P&amp;L</th>
            <th className="text-end">Return</th>
            <th className="text-end">Contribs</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const pos = r.pnl >= 0;
            return (
              <tr key={r.year}>
                <td className="fw-semibold">{r.year}</td>
                <td className="text-end">${r.invested.toLocaleString()}</td>
                <td className={`text-end fw-semibold ${pos ? 'text-success' : 'text-danger'}`}>
                  ${r.value.toLocaleString()}
                </td>
                <td className={`text-end ${pos ? 'text-success' : 'text-danger'}`}>
                  {pos ? '+' : ''}${r.pnl.toLocaleString()}
                </td>
                <td className={`text-end ${pos ? 'text-success' : 'text-danger'}`}>
                  {r.returnPct >= 0 ? '+' : ''}
                  {r.returnPct.toFixed(2)}%
                </td>
                <td className="text-end">{r.contributions}x</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
