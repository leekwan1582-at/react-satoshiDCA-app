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

export default function EquityChart({ equityCurve }) {
  if (!Array.isArray(equityCurve) || equityCurve.length === 0) {
    return (
      <div className="text-center text-body-secondary py-5">
        Run a backtest to visualize the equity curve.
      </div>
    );
  }

  const data = {
    labels: equityCurve.map((p) => p.date),
    datasets: [
      {
        label: 'Portfolio Equity ($)',
        data: equityCurve.map((p) => p.equity),
        borderColor: '#10b981',
        backgroundColor: 'rgba(16, 185, 129, 0.12)',
        fill: true,
        tension: 0.15,
        pointRadius: 0,
      },
      {
        label: 'Cumulative Invested ($)',
        data: equityCurve.map((p) => p.cumInvested),
        borderColor: '#64748b',
        borderDash: [5, 5],
        fill: false,
        tension: 0.1,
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
        ticks: {
          callback: (v) => `$${Number(v).toLocaleString()}`,
        },
      },
    },
  };

  return (
    <div style={{ height: '310px' }}>
      <Line data={data} options={options} />
    </div>
  );
}
