function fmtUsd(val) {
  return `$${Number(val || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

function fmtPct(val) {
  const n = Number(val || 0);
  return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
}

export default function KpiGrid({ result }) {
  if (!result) return null;

  const cards = [
    {
      label: 'Invested',
      value: fmtUsd(result.totalInvested),
      sub: `${result.numContributions}x @ $${result.amount}`,
      cls: 'text-body',
    },
    {
      label: 'Final Value',
      value: fmtUsd(result.finalValue),
      sub: `P&L ${result.totalPnl >= 0 ? '+' : ''}${fmtUsd(result.totalPnl)}`,
      cls: result.totalPnl >= 0 ? 'text-success' : 'text-danger',
    },
    {
      label: 'DCA Return',
      value: fmtPct(result.totalReturnPct),
      sub: `Lump-Sum ${fmtPct(result.lumpSumReturnPct)}`,
      cls: result.totalReturnPct >= 0 ? 'text-success' : 'text-danger',
    },
    {
      label: 'Squeeze (DCA - Lump)',
      value: `${fmtPct(result.squeezePct)} (${result.dollarSqueeze >= 0 ? '+' : ''}${fmtUsd(result.dollarSqueeze)})`,
      sub: `Sharpe ${Number(result.sharpe || 0).toFixed(2)} (Δ ${result.sharpeSpread >= 0 ? '+' : ''}${Number(result.sharpeSpread || 0).toFixed(2)}) • DD ${result.dcaMaxDrawdownPct ?? 0}%`,
      cls: result.squeezePct >= 0 ? 'text-success' : 'text-warning',
    },
  ];

  return (
    <div className="row g-2 mb-3">
      {cards.map((c) => (
        <div key={c.label} className="col-6 col-xl-3">
          <div className="card h-100 shadow-sm">
            <div className="card-body py-2 px-3">
              <div className="small text-body-secondary">{c.label}</div>
              <div className={`fs-5 fw-bold font-monospace ${c.cls}`}>{c.value}</div>
              <div className="text-body-secondary" style={{ fontSize: '0.75rem' }}>
                {c.sub}
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
