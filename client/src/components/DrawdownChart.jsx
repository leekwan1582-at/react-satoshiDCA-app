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

export default function DrawdownChart({ result }) {
  if (!result || !Array.isArray(result.equityCurve) || result.equityCurve.length === 0) {
    return (
      <div className="text-center text-body-secondary py-5">
        Run a backtest to analyze underwater drawdowns.
      </div>
    );
  }

  const cushionPct = Number(
    (Math.abs(result.lumpMaxDrawdownPct || 0) - Math.abs(result.dcaMaxDrawdownPct || 0)).toFixed(2)
  );

  const hasCompare =
    result.equityCurve[0]?.fixedDrawdownPct !== undefined &&
    result.equityCurve[0]?.dipDrawdownPct !== undefined;

  const data = {
    labels: result.equityCurve.map((p) => p.date),
    datasets: hasCompare
      ? [
          {
            label: 'Fixed DCA DD (%)',
            data: result.equityCurve.map((p) => p.fixedDrawdownPct ?? 0),
            borderColor: '#10b981',
            backgroundColor: 'rgba(16, 185, 129, 0.12)',
            fill: true,
            tension: 0.15,
            pointRadius: 0,
          },
          {
            label: 'Smart Dip DD (%)',
            data: result.equityCurve.map((p) => p.dipDrawdownPct ?? 0),
            borderColor: '#3b82f6',
            backgroundColor: 'rgba(59, 130, 246, 0.08)',
            fill: false,
            tension: 0.15,
            pointRadius: 0,
          },
          {
            label: 'Lump-Sum DD (%)',
            data: result.equityCurve.map((p) => p.lumpDrawdownPct ?? 0),
            borderColor: '#ef4444',
            backgroundColor: 'rgba(239, 68, 68, 0.08)',
            fill: true,
            tension: 0.15,
            pointRadius: 0,
          },
        ]
      : [
          {
            label: 'DCA Drawdown (%)',
            data: result.equityCurve.map((p) => p.dcaDrawdownPct ?? 0),
            borderColor: '#10b981',
            backgroundColor: 'rgba(16, 185, 129, 0.14)',
            fill: true,
            tension: 0.15,
            pointRadius: 0,
          },
          {
            label: 'Lump-Sum Drawdown (%)',
            data: result.equityCurve.map((p) => p.lumpDrawdownPct ?? 0),
            borderColor: '#ef4444',
            backgroundColor: 'rgba(239, 68, 68, 0.10)',
            fill: true,
            tension: 0.15,
            pointRadius: 0,
          },
        ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    scales: {
      x: { ticks: { maxTicksLimit: 8 } },
      y: {
        max: 0,
        ticks: {
          callback: (v) => `${v}%`,
        },
      },
    },
  };

  return (
    <div>
      <div className="row g-2 mb-3 small font-monospace">
        <div className="col-6 col-md-3">
          <div className="p-2 rounded bg-body-tertiary border">
            <div className="text-body-secondary">DCA Max DD</div>
            <div className="fw-bold text-success">{result.dcaMaxDrawdownPct}%</div>
            <div className="text-body-secondary" style={{ fontSize: '0.72rem' }}>
              {result.dcaWorstDrawdownDate || '—'}
            </div>
          </div>
        </div>
        <div className="col-6 col-md-3">
          <div className="p-2 rounded bg-body-tertiary border">
            <div className="text-body-secondary">Lump-Sum Max DD</div>
            <div className="fw-bold text-danger">{result.lumpMaxDrawdownPct}%</div>
            <div className="text-body-secondary" style={{ fontSize: '0.72rem' }}>
              {result.lumpWorstDrawdownDate || '—'}
            </div>
          </div>
        </div>
        <div className="col-6 col-md-3">
          <div className="p-2 rounded bg-body-tertiary border">
            <div className="text-body-secondary">DD Cushion</div>
            <div className={`fw-bold ${cushionPct >= 0 ? 'text-success' : 'text-warning'}`}>
              {cushionPct >= 0 ? '+' : ''}
              {cushionPct} pts
            </div>
            <div className="text-body-secondary" style={{ fontSize: '0.72rem' }}>
              Vol {result.dcaVolPct}% vs {result.lumpVolPct}%
            </div>
          </div>
        </div>
        <div className="col-6 col-md-3">
          <div className="p-2 rounded bg-body-tertiary border">
            <div className="text-body-secondary">Time Under Water</div>
            <div className="fw-bold">
              {result.dcaTimeUnderWaterPct ?? 0}% vs {result.lumpTimeUnderWaterPct ?? 0}%
            </div>
            <div className="text-body-secondary" style={{ fontSize: '0.72rem' }}>
              DCA vs Lump-Sum
            </div>
          </div>
        </div>
      </div>

      <div style={{ height: '250px' }}>
        <Line data={data} options={options} />
      </div>
    </div>
  );
}
