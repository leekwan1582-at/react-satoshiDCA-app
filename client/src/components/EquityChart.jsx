import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Line } from 'react-chartjs-2';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend, Filler);

export default function EquityChart({ result, equityCurve }) {
  const curve = result?.equityCurve || equityCurve;
  if (!Array.isArray(curve) || curve.length === 0) {
    return (
      <div className="text-center text-body-secondary py-5">
        Run a backtest to visualize the equity curve.
      </div>
    );
  }

  const hasCompare = curve[0]?.dipEquity !== undefined && curve[0]?.fixedEquity !== undefined;
  const cmp = result?.comparison;

  const datasets = hasCompare
    ? [
        {
          label: 'Fixed DCA ($)',
          data: curve.map((p) => p.fixedEquity),
          borderColor: '#10b981',
          backgroundColor: 'rgba(16, 185, 129, 0.10)',
          fill: true,
          tension: 0.15,
          pointRadius: 0,
        },
        {
          label: 'Smart Dip 1.5x/2x ($)',
          data: curve.map((p) => p.dipEquity),
          borderColor: '#3b82f6',
          backgroundColor: 'rgba(59, 130, 246, 0.08)',
          fill: false,
          tension: 0.15,
          pointRadius: 0,
        },
        {
          label: 'Lump-Sum Benchmark ($)',
          data: curve.map((p) => p.lumpSumEquity),
          borderColor: '#f59e0b',
          borderDash: [4, 4],
          fill: false,
          tension: 0.15,
          pointRadius: 0,
        },
        {
          label: 'Cumulative Invested ($)',
          data: curve.map((p) => p.cumInvested),
          borderColor: '#64748b',
          borderDash: [5, 5],
          fill: false,
          tension: 0.1,
          pointRadius: 0,
        },
      ]
    : [
        {
          label: 'Portfolio Equity ($)',
          data: curve.map((p) => p.equity),
          borderColor: '#10b981',
          backgroundColor: 'rgba(16, 185, 129, 0.12)',
          fill: true,
          tension: 0.15,
          pointRadius: 0,
        },
        {
          label: 'Lump-Sum Benchmark ($)',
          data: curve.map((p) => p.lumpSumEquity),
          borderColor: '#f59e0b',
          borderDash: [3, 3],
          fill: false,
          tension: 0.15,
          pointRadius: 0,
        },
        {
          label: 'Cumulative Invested ($)',
          data: curve.map((p) => p.cumInvested),
          borderColor: '#64748b',
          borderDash: [5, 5],
          fill: false,
          tension: 0.1,
          pointRadius: 0,
        },
      ];

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    scales: {
      x: { ticks: { maxTicksLimit: 8 } },
      y: {
        ticks: {
          callback: (v) => `$${Number(v).toLocaleString()}`,
        },
      },
    },
  };

  return (
    <div>
      {cmp?.fixed && cmp?.dip && (
        <div className="table-responsive mb-2">
          <table className="table table-sm table-bordered mb-0 font-monospace" style={{ fontSize: '0.76rem' }}>
            <thead className="table-light">
              <tr>
                <th>Strategy</th>
                <th className="text-end">Invested</th>
                <th className="text-end">Final Value</th>
                <th className="text-end">Return %</th>
                <th className="text-end">Squeeze</th>
                <th className="text-end">Sharpe</th>
                <th className="text-end">Max DD</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="fw-semibold text-success">Fixed DCA</td>
                <td className="text-end">${cmp.fixed.totalInvested.toLocaleString()}</td>
                <td className="text-end fw-semibold">${cmp.fixed.finalValue.toLocaleString()}</td>
                <td className="text-end">{cmp.fixed.totalReturnPct.toFixed(2)}%</td>
                <td className="text-end">{cmp.fixed.squeezePct >= 0 ? '+' : ''}{cmp.fixed.squeezePct.toFixed(2)}%</td>
                <td className="text-end">{Number(cmp.fixed.sharpe).toFixed(2)}</td>
                <td className="text-end">{cmp.fixed.dcaMaxDrawdownPct}%</td>
              </tr>
              <tr>
                <td className="fw-semibold text-primary">Smart Dip (1.5x/2x)</td>
                <td className="text-end">${cmp.dip.totalInvested.toLocaleString()}</td>
                <td className="text-end fw-semibold">${cmp.dip.finalValue.toLocaleString()}</td>
                <td className="text-end">{cmp.dip.totalReturnPct.toFixed(2)}%</td>
                <td className="text-end">{cmp.dip.squeezePct >= 0 ? '+' : ''}{cmp.dip.squeezePct.toFixed(2)}%</td>
                <td className="text-end">{Number(cmp.dip.sharpe).toFixed(2)}</td>
                <td className="text-end">{cmp.dip.dcaMaxDrawdownPct}%</td>
              </tr>
              <tr>
                <td className="fw-semibold text-warning">Lump-Sum (Baseline)</td>
                <td className="text-end">${result.totalInvested.toLocaleString()}</td>
                <td className="text-end fw-semibold">${Number(result.lumpSumFinalValue || 0).toLocaleString()}</td>
                <td className="text-end">{result.lumpSumReturnPct.toFixed(2)}%</td>
                <td className="text-end">0.00%</td>
                <td className="text-end">{Number(result.lumpSharpe || 0).toFixed(2)}</td>
                <td className="text-end">{result.lumpMaxDrawdownPct}%</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <div style={{ height: '295px' }}>
        <Line data={{ labels: curve.map((p) => p.date), datasets }} options={options} />
      </div>
    </div>
  );
}
