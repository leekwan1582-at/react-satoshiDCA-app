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

export function buildRollingCsvContent(rollingResults) {
  if (!rollingResults || !Array.isArray(rollingResults.windows) || rollingResults.windows.length === 0) {
    return '';
  }
  const header =
    'Window,Period,StartDate,EndDate,DCAReturnPct,LumpSumReturnPct,SqueezePct,DCAMaxDrawdownPct,LumpMaxDrawdownPct,Sharpe';
  const rows = rollingResults.windows.map((w) => {
    const parts = String(w.period || '').split('→').map((s) => s.trim());
    const startDate = w.startDate || parts[0] || '';
    const endDate = w.endDate || parts[1] || '';
    return [
      w.windowIndex,
      w.period,
      startDate,
      endDate,
      Number(w.totalReturnPct || 0),
      Number(w.lumpSumReturnPct || 0),
      Number(w.squeezePct || 0),
      Number(w.dcaMaxDrawdownPct || 0),
      Number(w.lumpMaxDrawdownPct || 0),
      Number(w.sharpe || 0),
    ].join(',');
  });
  return [header, ...rows].join('\n');
}

export function buildRollingHtmlReport(rollingResults) {
  if (!rollingResults || !Array.isArray(rollingResults.windows) || rollingResults.windows.length === 0) {
    return '';
  }
  const { windows, summary = {}, rollingWindow = '3y', rollingStep = '1y' } = rollingResults;
  const totalWindows = summary.totalWindows ?? windows.length;
  const profitableWindows =
    summary.profitableWindows ?? windows.filter((w) => Number(w.totalReturnPct || 0) > 0).length;
  const winRatePct =
    summary.winRatePct ?? (totalWindows > 0 ? Number(((profitableWindows / totalWindows) * 100).toFixed(1)) : 0);
  const dcaBeatLumpSum =
    summary.dcaBeatLumpSum ??
    windows.filter((w) => Number(w.totalReturnPct || 0) >= Number(w.lumpSumReturnPct || 0)).length;
  const returns = windows.map((w) => Number(w.totalReturnPct || 0));
  const sortedReturns = [...returns].sort((a, b) => a - b);
  const mid = Math.floor(sortedReturns.length / 2);
  const fallbackMedian = sortedReturns.length
    ? sortedReturns.length % 2 === 1
      ? sortedReturns[mid]
      : (sortedReturns[mid - 1] + sortedReturns[mid]) / 2
    : 0;
  const medianReturnPct = summary.medianReturnPct ?? Number(fallbackMedian.toFixed(2));
  const worstReturnPct = summary.worstReturnPct ?? (returns.length ? Math.min(...returns) : 0);
  const bestReturnPct = summary.bestReturnPct ?? (returns.length ? Math.max(...returns) : 0);
  const bestSqueezePct =
    summary.bestSqueezePct ?? (windows.length ? Math.max(...windows.map((w) => Number(w.squeezePct || 0))) : 0);

  const windowRows = windows
    .map(
      (w) =>
        `<tr><td>${w.windowIndex}</td><td>${w.period}</td><td>${Number(w.totalReturnPct || 0).toFixed(2)}%</td><td>${Number(w.lumpSumReturnPct || 0).toFixed(2)}%</td><td>${Number(w.squeezePct || 0).toFixed(2)}%</td><td>${Number(w.dcaMaxDrawdownPct || 0).toFixed(2)}%</td><td>${Number(w.sharpe || 0).toFixed(2)}</td></tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>SatoshiDCA Rolling Report (${rollingWindow} window, ${rollingStep} step)</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; margin: 24px; color: #1e293b; }
    table { border-collapse: collapse; width: 100%; max-width: 860px; margin-top: 12px; }
    th, td { border-bottom: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
    th { background: #0f172a; color: #fff; }
  </style>
</head>
<body>
  <h1>SatoshiDCA Rolling Windows Report — ${rollingResults.symbol || 'BTC/USDT'}</h1>
  <p><strong>Window:</strong> ${rollingWindow} | <strong>Step:</strong> ${rollingStep} | <strong>Freq:</strong> ${rollingResults.freq || windows[0]?.freq || 'MS'} | <strong>Amount:</strong> $${rollingResults.amount ?? windows[0]?.amount ?? 0}</p>
  <p><strong>Windows:</strong> ${totalWindows} | <strong>Profitable:</strong> ${profitableWindows}/${totalWindows} (${winRatePct}%) | <strong>DCA Beat Lump-Sum:</strong> ${dcaBeatLumpSum}/${totalWindows}</p>
  <p><strong>Median DCA Return:</strong> ${medianReturnPct.toFixed(2)}% | <strong>Worst / Best:</strong> ${worstReturnPct.toFixed(2)}% / ${bestReturnPct.toFixed(2)}% | <strong>Best Squeeze:</strong> ${bestSqueezePct.toFixed(2)}%</p>
  <h2>Rolling Windows</h2>
  <table>
    <thead><tr><th>#</th><th>Period</th><th>DCA %</th><th>Lump-Sum %</th><th>Squeeze</th><th>Max DD</th><th>Sharpe</th></tr></thead>
    <tbody>${windowRows}</tbody>
  </table>
</body>
</html>`;
}

export function buildAnalysisMarkdown(target, analysisData) {
  if (!analysisData?.analysis) return '';
  const isRolling = Array.isArray(target?.windows);
  const metaLines = isRolling
    ? [
        `- **Rolling Window:** ${target.rollingWindow || '3y'} | **Step:** ${target.rollingStep || '1y'} | **Windows:** ${target.summary?.totalWindows ?? target.windows.length}`,
        `- **Strategy:** ${target.strategy || 'fixed'} | **Freq:** ${target.freq || target.windows[0]?.freq || 'MS'} | **Amount:** $${target.amount ?? target.windows[0]?.amount ?? 0}`,
      ]
    : [
        `- **Period:** ${target?.startDate || '—'} → ${target?.endDate || '—'}`,
        `- **Strategy:** ${target?.strategy || 'fixed'} | **Freq:** ${target?.freq || 'MS'} | **Amount:** $${target?.amount || 0}`,
      ];

  const verdictLine = analysisData.verdict?.label
    ? [`- **Verdict:** ${analysisData.verdict.label}${analysisData.verdict.summary ? ` — ${analysisData.verdict.summary}` : ''}`]
    : [];

  return [
    `# SatoshiDCA ${isRolling ? 'Rolling ' : ''}Model Analysis — ${target?.symbol || 'BTC/USDT'}`,
    ``,
    ...metaLines,
    ...verdictLine,
    `- **Model:** ${analysisData.provider} / ${analysisData.model} (T=${analysisData.temperature})`,
    ``,
    analysisData.analysis,
    ``,
  ].join('\n');
}

export function buildAnalysisDoc(target, analysisData) {
  if (!analysisData?.analysis) return '';
  const isRolling = Array.isArray(target?.windows);
  const escaped = analysisData.analysis
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/^###\s+(.+)$/gm, '<h3>$1</h3>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/^- (.+)$/gm, '<li>$1</li>')
    .replace(/\n\n/g, '<br/>');

  const metaHtml = isRolling
    ? `<strong>Window:</strong> ${target.rollingWindow || '3y'} (${target.rollingStep || '1y'} step, ${target.summary?.totalWindows ?? target.windows.length} windows)`
    : `<strong>Period:</strong> ${target?.startDate || '—'} → ${target?.endDate || '—'}`;

  const verdictHtml = analysisData.verdict?.label
    ? `<p><strong>Verdict:</strong> ${analysisData.verdict.label}${analysisData.verdict.summary ? ` — ${analysisData.verdict.summary}` : ''}</p>`
    : '';

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head>
  <meta charset="UTF-8" />
  <title>SatoshiDCA ${isRolling ? 'Rolling ' : ''}Model Analysis</title>
  <style>
    body { font-family: Arial, sans-serif; line-height: 1.5; color: #1e293b; margin: 24px; }
    h1 { font-size: 18pt; color: #0f172a; }
    h3 { font-size: 13pt; margin-top: 14px; color: #0f172a; }
    code { background: #f1f5f9; padding: 1px 4px; }
  </style>
</head>
<body>
  <h1>SatoshiDCA ${isRolling ? 'Rolling ' : ''}Model Analysis — ${target?.symbol || 'BTC/USDT'}</h1>
  <p>${metaHtml} | <strong>Model:</strong> ${analysisData.provider} / ${analysisData.model}</p>
  ${verdictHtml}
  <div>${escaped}</div>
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
