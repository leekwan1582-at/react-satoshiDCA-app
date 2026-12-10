export function buildCsvContent(result) {
  if (!result || !Array.isArray(result.equityCurve)) return '';
  const header = 'Date,ClosePrice,CumInvested,Equity';
  const rows = result.equityCurve.map(
    (p) => `${p.date},${p.closePrice},${p.cumInvested},${p.equity}`
  );
  return [header, ...rows].join('\n');
}

export function buildHtmlReport(result) {
  if (!result) return '';
  const yrRows = (result.yearBreakdown || [])
    .map(
      (y) =>
        `<tr><td>${y.year}</td><td>$${y.invested.toLocaleString()}</td><td>$${y.value.toLocaleString()}</td><td>$${y.pnl.toLocaleString()}</td><td>${y.returnPct.toFixed(2)}%</td><td>${y.contributions}x</td></tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>SatoshiDCA Audit Report (${result.startDate} to ${result.endDate})</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; margin: 24px; color: #1e293b; }
    table { border-collapse: collapse; width: 100%; max-width: 780px; margin-top: 12px; }
    th, td { border-bottom: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
    th { background: #0f172a; color: #fff; }
  </style>
</head>
<body>
  <h1>SatoshiDCA Backtest Report — ${result.symbol || 'BTC/USDT'}</h1>
  <p><strong>Period:</strong> ${result.startDate} → ${result.endDate} | <strong>Freq:</strong> ${result.freq} | <strong>Amount:</strong> $${result.amount}</p>
  <p><strong>Invested:</strong> $${result.totalInvested.toLocaleString()} → <strong>Final Value:</strong> $${result.finalValue.toLocaleString()} (${result.totalReturnPct.toFixed(2)}%)</p>
  <p><strong>Lump-Sum:</strong> ${result.lumpSumReturnPct.toFixed(2)}% | <strong>Squeeze:</strong> ${result.squeezePct.toFixed(2)}% | <strong>Sharpe:</strong> ${Number(result.sharpe).toFixed(3)}</p>
  <h2>Year Breakdown</h2>
  <table>
    <thead><tr><th>Year</th><th>Invested</th><th>Value</th><th>P&amp;L</th><th>Return</th><th>Contribs</th></tr></thead>
    <tbody>${yrRows}</tbody>
  </table>
</body>
</html>`;
}

export function downloadTextFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
