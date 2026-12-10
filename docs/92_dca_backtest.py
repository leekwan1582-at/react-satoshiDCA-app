"""
================================================================================
92: DCA (Dollar Cost Averaging) Backtest for Daily Price Data
================================================================================
Loads a daily parquet file and runs DCA with configurable amount,
frequency, and date range. Supports single-run and rolling-window modes.

Usage:
  # Single run
  python examples/92_dca_backtest.py --file btcusd_1d.parquet --start 2015-01-01 --end 2020-01-01

  # Rolling 3-year windows (saves to output/dca/ as dca_report_1.html, etc.)
  python examples/92_dca_backtest.py --file btcusd_1d.parquet --rolling
"""

import argparse
import sys
from pathlib import Path

import numpy as np
import pandas as pd

parser = argparse.ArgumentParser(description="DCA Backtest for daily price data.")
parser.add_argument("--file", type=str, required=True,
                    help="Path to daily parquet file with Close column")
parser.add_argument("--amount", type=float, default=500.0)
parser.add_argument("--freq", type=str, default="MS")
parser.add_argument("--start", type=str, default=None)
parser.add_argument("--end", type=str, default=None)
parser.add_argument("--initial-cash", type=float, default=0.0)
parser.add_argument("--csv", type=str, default=None)
parser.add_argument("--html", type=str, default=None)
parser.add_argument("--rolling", action="store_true", default=False,
                    help="Run rolling windows, saving to output/dca/")
parser.add_argument("--rolling-window", type=str, default="3y",
                    help="Rolling window size (e.g. 3y, 2y, 1y, 6m). Default: 3y")
parser.add_argument("--rolling-step", type=str, default="1y",
                    help="Step between rolling start dates (e.g. 1y, 6m, 3m, 1m). Default: 1y")
args = parser.parse_args()


def _parse_offset(s):
    """Convert '3y' → 36 (months), '6m' → 6 (months)."""
    s = s.strip().lower()
    if s.endswith("y"):
        return int(s[:-1]) * 12
    elif s.endswith("m"):
        return int(s[:-1])
    else:
        raise ValueError(f"Invalid offset: {s}. Use e.g. 1y, 6m, 3m.")


def dca_backtest(close, amount, freq="MS", initial_cash=0.0):
    if isinstance(close, pd.Series):
        close = close.to_frame("asset")
    close = close.sort_index().ffill()
    schedule = close.resample(freq).first().index
    contrib = pd.DataFrame(0.0, index=close.index, columns=close.columns)
    contrib.loc[contrib.index.isin(schedule)] = amount
    units = contrib.div(close).replace([np.inf, -np.inf], 0.0).fillna(0.0)
    cu = units.cumsum()
    ci = contrib.cumsum()
    eq = cu * close
    return {"close": close, "contribution": contrib, "cum_units": cu,
            "cum_invested": ci, "equity": eq, "pnl": eq - ci,
            "return_pct": eq.div(ci).sub(1.0)}


def build_html(result, args, total_inv, final_val, total_pnl, total_ret,
               n_contribs, avg_price, last_price, lump_ret, sharpe, years, squeeze_val=None, start_str="", end_str=""):
    eq = result["equity"].iloc[:, 0]
    ci = result["cum_invested"]
    step = max(1, len(eq) // 100)
    labels = ",".join(f"'{d.date()}'" for d in eq.index[::step])
    vals = ",".join(f"{v:.2f}" for v in eq.values[::step])
    squeeze_val = squeeze_val if squeeze_val is not None else total_ret - lump_ret
    yr_rows = ""
    for y in sorted(years):
        m = eq.index.year == y
        if not m.any():
            continue
        yi = float(ci.loc[m].iloc[-1, 0])
        yv = float(eq.loc[m].iloc[-1])
        yn = yv - yi
        yr = (yv / yi - 1) * 100 if yi > 0 else 0.0
        yc = int(result["contribution"].loc[m].ne(0).sum().iloc[0])
        cls = "pos" if yn >= 0 else "neg"
        yr_rows += f"<tr><td>{y}</td><td>${yi:,.0f}</td><td class='{cls}'>${yv:,.0f}</td><td class='{cls}'>${yn:+,.0f}</td><td class='{cls}'>{yr:+.2f}%</td><td>{yc}</td></tr>"
    sq_cls = "pos" if squeeze_val >= 0 else "neg"
    return f"""<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<title>DCA — BTCUSD</title>
<script src="https://cdn.jsdelivr.net/npm/chart.js@4"></script>
<style>
body{{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;margin:20px;background:#f5f7fa;color:#333;}}
table{{border-collapse:collapse;margin:12px 0;background:white;box-shadow:0 1px 3px rgba(0,0,0,0.1);}}
th,td{{padding:6px 12px;text-align:left;border-bottom:1px solid #ecf0f1;}}
th{{background:#34495e;color:white;}}
.card{{background:white;padding:14px 18px;margin:12px 0;border-radius:4px;box-shadow:0 1px 3px rgba(0,0,0,0.1);}}
.pos{{color:#27ae60;font-weight:bold;}} .neg{{color:#e74c3c;font-weight:bold;}}
</style></head><body>
<h1>DCA Backtest — BTCUSD</h1>
<div class='card'>
<p><strong>{start_str or eq.index[0].date()} → {end_str or eq.index[-1].date()}</strong> &nbsp;
Freq: {args.freq} &nbsp; Amount: ${args.amount:,.0f}</p>
</div>
<div class='card'>
<h2>Summary</h2>
<p style='font-size:1.1em'><strong>${total_inv:,.0f} → ${final_val:,.0f} &nbsp; ({total_ret:+.2f}%)</strong></p>
<table>
<tr><th>Metric</th><th>Value</th></tr>
<tr><td>Invested</td><td>${total_inv:,.0f} ({n_contribs} contributions)</td></tr>
<tr><td>Final Value</td><td class='{"pos" if total_pnl>=0 else "neg"}'>${final_val:,.0f}</td></tr>
<tr><td>P&amp;L</td><td class='{"pos" if total_pnl>=0 else "neg"}'>${total_pnl:+,.0f} ({total_ret:+.2f}%)</td></tr>
<tr><td>DCA Return</td><td class='{"pos" if total_ret>=0 else "neg"}'>{total_ret:+.2f}%</td></tr>
<tr><td>Lump-Sum Return</td><td>{lump_ret:+.2f}%</td></tr>
<tr><td>Squeeze</td><td class='{sq_cls}'>{squeeze_val:+.2f}%</td></tr>
<tr><td>Annualized Sharpe</td><td>{sharpe:.3f}</td></tr>
<tr><td>Avg Cost Basis</td><td>${avg_price:,.2f}</td><tr><td>Final Price</td><td>${last_price:,.2f}</td></tr>
</table>
</div>
<div class='card'><h2>Equity Curve</h2><canvas id='c' height='250'></canvas></div>
<div class='card'><h2>Year Breakdown</h2>
<table><tr><th>Year</th><th>Invested</th><th>Value</th><th>P&amp;L</th><th>Return</th><th>Contribs</th></tr>{yr_rows}</table></div>
<script>new Chart(document.getElementById('c'),{{type:'line',data:{{labels:[{labels}],datasets:[{{label:'Equity',data:[{vals}],borderColor:'#4C72B0',fill:false,tension:0.1}}]}},
options:{{responsive:true,plugins:{{legend:{{display:false}}}},
scales:{{x:{{ticks:{{maxTicksLimit:10}}}},y:{{ticks:{{callback:v=>'$'+v.toLocaleString()}}}}}}}}}});</script>
<p style='margin-top:24px;color:#999;font-size:.85em'>92_dca_backtest.py</p></body></html>"""


def run_dca(close, args, start, end, csv_path=None, html_path=None, label=""):
    period = close[start:end] if start and end else close
    if len(period) == 0:
        return None

    r = dca_backtest(period, args.amount, args.freq, args.initial_cash)
    eq, ci = r["equity"].iloc[:, 0], r["cum_invested"]
    fv = float(eq.iloc[-1])
    ti = float(ci.iloc[-1])
    tp = fv - ti
    tr = (fv / ti - 1) * 100 if ti > 0 else 0.0
    nc = int(r["contribution"].ne(0).sum().iloc[0])
    ap = float(r["close"].iloc[-1, 0])
    lp = float(period.iloc[-1])
    lr = (lp / period.iloc[0] - 1) * 100 if period.iloc[0] > 0 else 0.0
    pr = eq.pct_change().dropna()
    sh = np.sqrt(252) * pr.mean() / pr.std() if pr.std() > 0 else 0.0
    years = sorted(eq.index.year.unique())

    print(f"\n{'='*60}{label}")
    print(f"  {start} → {end}  |  ${ti:>8,.0f} → ${fv:>10,.0f}  ({tr:>+7.2f}%)  lump={lr:>+7.2f}%  squeeze={tr-lr:>+7.2f}%  sharpe={sh:.2f}")
    for y in years:
        m = eq.index.year == y
        yi = float(ci.loc[m].iloc[-1, 0])
        yv = float(eq.loc[m].iloc[-1])
        yc = int(r["contribution"].loc[m].ne(0).sum().iloc[0])
        print(f"    {y}:  ${yi:>8,.0f} → ${yv:>10,.0f} ({(yv/yi-1)*100 if yi>0 else 0:>+7.2f}%)  [{yc}x]")

    if csv_path:
        pd.DataFrame({"Close": r["close"].iloc[:, 0], "Contribution": r["contribution"].iloc[:, 0],
                       "CumInvested": r["cum_invested"].iloc[:, 0], "Equity": r["equity"].iloc[:, 0],
                       "PnL": r["pnl"].iloc[:, 0], "Return%": r["return_pct"].iloc[:, 0] * 100},
                      index=r["close"].index).to_csv(csv_path)
        print(f"  CSV → {csv_path}")
    if html_path:
        squeeze_val = tr - lr
        html = build_html(r, args, ti, fv, tp, tr, nc, ap, lp, lr, sh, years,
                          squeeze_val=squeeze_val, start_str=start, end_str=end)
        Path(html_path).write_text(html, encoding="utf-8")
        print(f"  HTML → {html_path}")
    return {"tr": tr, "tp": tp, "sh": sh, "lr": lr, "squeeze": tr - lr}


# ====================================================================
# Load data
# ====================================================================
fp = Path(args.file)
if not fp.exists():
    print(f"  ❌ File not found: {fp}")
    sys.exit(1)
print(f"\n  Loading {fp}...")
close = pd.read_parquet(fp)["Close"].sort_index().ffill()
print(f"  {close.index[0].date()} → {close.index[-1].date()}  ({len(close)} bars)  ${close.iloc[0]:.2f} → ${close.iloc[-1]:.2f}")

# ====================================================================
# Rolling mode
# ====================================================================
if args.rolling:
    win_months = _parse_offset(args.rolling_window)
    step_months = _parse_offset(args.rolling_step)
    out = Path("output/dca")
    out.mkdir(parents=True, exist_ok=True)
    res = []
    first = pd.Timestamp(close.index[0])
    last = pd.Timestamp(close.index[-1])
    i = 0
    while True:
        ws = first + pd.DateOffset(months=i * step_months)
        we = ws + pd.DateOffset(months=win_months)
        if we > last:
            break
        i += 1
        s_str, e_str = ws.strftime("%Y-%m-%d"), we.strftime("%Y-%m-%d")
        r = run_dca(close, args, s_str, e_str, csv_path=out / f"dca_results_{i}.csv",
                     html_path=out / f"dca_report_{i}.html", label=f" [win {i}]")
        if r:
            res.append({"win": i, "per": f"{s_str}→{e_str}", **r})
    if res:
        print(f"\n{'='*70}")
        print(f"  ROLLING: {len(res)} windows  (window={args.rolling_window}, step={args.rolling_step})")
        print(f"  {'Win':>4s} {'Period':<24s} {'DCA%':>9s} {'Lump%':>9s} {'Squeeze':>9s}  Sharpe")
        print(f"  {'─'*58}")
        for r in res:
            print(f"  {r['win']:>4d} {r['per']:<24s} {r['tr']:>+8.2f}% {r['lr']:>+8.2f}% {r['squeeze']:>+8.2f}%  {r['sh']:.2f}")
        w = sum(1 for r in res if r['tr'] >= r['lr'])
        print(f"\n  DCA beat lump-sum: {w}/{len(res)}")
        print(f"  Output: {out.resolve()}")
    sys.exit(0)

# ====================================================================
# Single run
# ====================================================================
s = args.start or str(close.index[0].date())
e = args.end or str(close.index[-1].date())
run_dca(close, args, s, e, csv_path=args.csv, html_path=args.html)
print()
