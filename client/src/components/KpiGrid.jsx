function fmtUsd(val) {
  return `$${Number(val || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

function fmtPct(val) {
  const n = Number(val || 0);
  return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
}

function computeMedian(nums) {
  if (!nums.length) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function deriveRollingSummary(rollingResults) {
  const windows = rollingResults?.windows || [];
  const s = rollingResults?.summary || {};
  const totalWindows = s.totalWindows ?? windows.length;
  const profitableWindows =
    s.profitableWindows ?? windows.filter((w) => Number(w.totalReturnPct || 0) > 0).length;
  const winRatePct =
    s.winRatePct ?? (totalWindows > 0 ? Number(((profitableWindows / totalWindows) * 100).toFixed(1)) : 0);
  const dcaBeatLumpSum =
    s.dcaBeatLumpSum ??
    windows.filter((w) => Number(w.totalReturnPct || 0) >= Number(w.lumpSumReturnPct || 0)).length;
  const dcaBeatLumpSumPct =
    s.dcaBeatLumpSumPct ??
    (totalWindows > 0 ? Number(((dcaBeatLumpSum / totalWindows) * 100).toFixed(1)) : 0);

  const returns = windows.map((w) => Number(w.totalReturnPct || 0));
  const lumpReturns = windows.map((w) => Number(w.lumpSumReturnPct || 0));
  const squeezes = windows.map((w) => Number(w.squeezePct || 0));
  const sharpes = windows.map((w) => Number(w.sharpe || 0));

  return {
    totalWindows,
    profitableWindows,
    winRatePct,
    dcaBeatLumpSum,
    dcaBeatLumpSumPct,
    worstReturnPct: s.worstReturnPct ?? (returns.length ? Math.min(...returns) : 0),
    bestReturnPct: s.bestReturnPct ?? (returns.length ? Math.max(...returns) : 0),
    medianReturnPct: s.medianReturnPct ?? computeMedian(returns),
    medianLumpReturnPct: s.medianLumpReturnPct ?? computeMedian(lumpReturns),
    bestSqueezePct: s.bestSqueezePct ?? (squeezes.length ? Math.max(...squeezes) : 0),
    avgSharpe:
      s.avgSharpe ??
      (sharpes.length ? sharpes.reduce((acc, v) => acc + v, 0) / sharpes.length : 0),
  };
}

export default function KpiGrid({ mode = 'single', result, rollingResults }) {
  let cards;

  if (mode === 'rolling') {
    if (!rollingResults || !Array.isArray(rollingResults.windows) || rollingResults.windows.length === 0) {
      return null;
    }
    const stats = deriveRollingSummary(rollingResults);
    const rollingWindow = rollingResults.rollingWindow || '3y';
    const rollingStep = rollingResults.rollingStep || '1y';

    cards = [
      {
        label: 'Windows Tested',
        value: String(stats.totalWindows),
        sub: `${rollingWindow} window • ${rollingStep} step`,
        cls: 'text-body',
      },
      {
        label: 'Profitable Windows',
        value: `${stats.profitableWindows}/${stats.totalWindows} (${stats.winRatePct}%)`,
        sub: `Worst ${fmtPct(stats.worstReturnPct)} • Best ${fmtPct(stats.bestReturnPct)}`,
        cls: stats.winRatePct >= 50 ? 'text-success' : 'text-warning',
      },
      {
        label: 'Median DCA Return',
        value: fmtPct(stats.medianReturnPct),
        sub: `Median Lump-Sum ${fmtPct(stats.medianLumpReturnPct)}`,
        cls: stats.medianReturnPct >= 0 ? 'text-success' : 'text-danger',
      },
      {
        label: 'DCA Beat Lump-Sum',
        value: `${stats.dcaBeatLumpSum}/${stats.totalWindows} (${stats.dcaBeatLumpSumPct}%)`,
        sub: `Best Squeeze ${fmtPct(stats.bestSqueezePct)} • Avg Sharpe ${Number(stats.avgSharpe || 0).toFixed(2)}`,
        cls: stats.dcaBeatLumpSum > 0 ? 'text-success' : 'text-warning',
      },
    ];
  } else {
    if (!result) return null;

    cards = [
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
  }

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
