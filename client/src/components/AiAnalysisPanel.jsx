import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  buildAnalysisDoc,
  buildAnalysisMarkdown,
  downloadTextFile,
} from '../utils/exportReport.js';

export default function AiAnalysisPanel({
  mode = 'single',
  result,
  rollingResults,
  analysisData,
  loading,
  error,
  onRunAnalysis,
}) {
  const [feedback, setFeedback] = useState(null); // 'good' | 'bad' | null
  const [copied, setCopied] = useState(false);

  const isRolling = mode === 'rolling';
  const hasTarget = isRolling
    ? Boolean(rollingResults && Array.isArray(rollingResults.windows) && rollingResults.windows.length > 0)
    : Boolean(result);
  const analysisTarget = isRolling ? rollingResults : result;

  if (!hasTarget) {
    return (
      <div className="text-center text-body-secondary py-5">
        {isRolling
          ? 'Run a rolling backtest first to generate an AI rolling analysis.'
          : 'Run a backtest first to generate an AI model analysis.'}
      </div>
    );
  }

  const handleCopy = async () => {
    if (!analysisData?.analysis) return;
    try {
      await navigator.clipboard.writeText(analysisData.analysis);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored in restricted contexts
    }
  };

  const exportSuffix = isRolling
    ? `rolling_analysis_${rollingResults.rollingWindow || '3y'}_${rollingResults.rollingStep || '1y'}`
    : `analysis_${result.startDate}_${result.endDate}`;

  const handleExportMarkdown = () => {
    const md = buildAnalysisMarkdown(analysisTarget, analysisData);
    downloadTextFile(
      `satoshidca_${exportSuffix}.md`,
      md,
      'text/markdown;charset=utf-8'
    );
  };

  const handleExportDocs = () => {
    const doc = buildAnalysisDoc(analysisTarget, analysisData);
    downloadTextFile(
      `satoshidca_${exportSuffix}.doc`,
      doc,
      'application/msword;charset=utf-8'
    );
  };

  const actionLabel = isRolling ? 'Analyze Rolling Windows' : 'Analyze Backtest';

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div className="d-flex align-items-center gap-2 small">
          <span className="fw-semibold">
            <i className="bi bi-stars text-primary me-1"></i>
            {isRolling ? 'Rolling Analysis' : 'Model Analysis'}
          </span>
          {analysisData && (
            <>
              <span className="badge text-bg-secondary font-monospace">
                {analysisData.provider} • {analysisData.model} (T={analysisData.temperature})
              </span>
              {analysisData.fallbackUsed && (
                <span className="badge text-bg-warning">Deterministic Fallback</span>
              )}
            </>
          )}
        </div>

        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={loading}
          onClick={() => {
            setFeedback(null);
            onRunAnalysis();
          }}
        >
          {loading ? (
            <>
              <span className="spinner-border spinner-border-sm me-1"></span>Analyzing...
            </>
          ) : (
            <>
              <i className="bi bi-magic me-1"></i>
              {analysisData ? 'Regenerate Analysis' : actionLabel}
            </>
          )}
        </button>
      </div>

      {error && <div className="alert alert-danger py-2 small">{error}</div>}

      {analysisData ? (
        <div className="p-3 rounded bg-body-tertiary border">
          {analysisData.verdict && (
            <div
              className={`alert ${
                analysisData.verdict.status === 'working'
                  ? 'alert-success'
                  : analysisData.verdict.status === 'mixed'
                    ? 'alert-warning'
                    : 'alert-danger'
              } py-2 px-3 mb-3 small`}
              role="status"
            >
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-1">
                <span className="fw-semibold">
                  <i
                    className={`bi ${
                      analysisData.verdict.status === 'working'
                        ? 'bi-check-circle-fill'
                        : analysisData.verdict.status === 'mixed'
                          ? 'bi-exclamation-triangle-fill'
                          : 'bi-x-circle-fill'
                    } me-1`}
                  ></i>
                  Summary / Conclusion
                </span>
                <div className="d-flex align-items-center gap-1">
                  {analysisData.verdict.symbol && (
                    <span className="badge text-bg-dark font-monospace">
                      {analysisData.verdict.symbol}
                    </span>
                  )}
                  <span
                    className={`badge ${
                      analysisData.verdict.status === 'working'
                        ? 'text-bg-success'
                        : analysisData.verdict.status === 'mixed'
                          ? 'text-bg-warning'
                          : 'text-bg-danger'
                    }`}
                  >
                    {analysisData.verdict.label}
                  </span>
                </div>
              </div>
              {analysisData.verdict.summary && (
                <div className="mb-0">{analysisData.verdict.summary}</div>
              )}
            </div>
          )}

          <div className="small lh-base">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                h3: ({ children }) => <h6 className="fw-bold mt-2 mb-1 text-primary">{children}</h6>,
                ul: ({ children }) => <ul className="mb-2 ps-3">{children}</ul>,
                li: ({ children }) => <li className="mb-1">{children}</li>,
                p: ({ children }) => <p className="mb-2">{children}</p>,
                table: ({ children }) => (
                  <div className="table-responsive mb-3">
                    <table className="table table-sm table-bordered mb-0 font-monospace" style={{ fontSize: '0.76rem' }}>
                      {children}
                    </table>
                  </div>
                ),
                thead: ({ children }) => <thead className="table-light">{children}</thead>,
              }}
            >
              {analysisData.analysis}
            </ReactMarkdown>
          </div>

          <div className="d-flex flex-wrap align-items-center gap-1 pt-2 mt-2 border-top">
            <button
              type="button"
              className={`btn btn-sm ${feedback === 'good' ? 'btn-success' : 'btn-outline-secondary'}`}
              onClick={() => setFeedback((f) => (f === 'good' ? null : 'good'))}
              title="Good response"
            >
              <i className={`bi ${feedback === 'good' ? 'bi-hand-thumbs-up-fill' : 'bi-hand-thumbs-up'}`}></i>
              <span className="ms-1 small d-none d-sm-inline">Good response</span>
            </button>

            <button
              type="button"
              className={`btn btn-sm ${feedback === 'bad' ? 'btn-danger' : 'btn-outline-secondary'}`}
              onClick={() => setFeedback((f) => (f === 'bad' ? null : 'bad'))}
              title="Bad Response"
            >
              <i className={`bi ${feedback === 'bad' ? 'bi-hand-thumbs-down-fill' : 'bi-hand-thumbs-down'}`}></i>
              <span className="ms-1 small d-none d-sm-inline">Bad Response</span>
            </button>

            <button
              type="button"
              className="btn btn-sm btn-outline-secondary"
              onClick={handleCopy}
              title="Copy Response"
            >
              <i className={`bi ${copied ? 'bi-check2 text-success' : 'bi-clipboard'}`}></i>
              <span className="ms-1 small">{copied ? 'Copied!' : 'Copy Response'}</span>
            </button>

            <div className="dropdown">
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary dropdown-toggle"
                data-bs-toggle="dropdown"
                aria-expanded="false"
                title="More export options"
              >
                <i className="bi bi-three-dots"></i>
              </button>
              <ul className="dropdown-menu dropdown-menu-end shadow-sm">
                <li>
                  <button type="button" className="dropdown-item small" onClick={handleExportDocs}>
                    <i className="bi bi-file-earmark-text me-2"></i>Export to docs
                  </button>
                </li>
                <li>
                  <button type="button" className="dropdown-item small" onClick={handleExportMarkdown}>
                    <i className="bi bi-markdown me-2"></i>Export to markdown
                  </button>
                </li>
              </ul>
            </div>
          </div>
        </div>
      ) : (
        <div className="text-body-secondary small py-4 text-center border rounded bg-body-tertiary">
          {isRolling ? (
            <>
              Click <strong>Analyze Rolling Windows</strong> to have the configured{' '}
              <code>LLM_PROVIDER</code> evaluate entry-timing resilience, win rate, regime behavior,
              and rolling tweaks.
            </>
          ) : (
            <>
              Click <strong>Analyze Backtest</strong> to have the configured{' '}
              <code>LLM_PROVIDER</code> evaluate your Squeeze, Drawdown, Sharpe, and next strategy
              tweaks.
            </>
          )}
        </div>
      )}
    </div>
  );
}
