import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  buildAnalysisDoc,
  buildAnalysisMarkdown,
  downloadTextFile,
} from '../utils/exportReport.js';

export default function AiAnalysisPanel({ result, analysisData, loading, error, onRunAnalysis }) {
  const [feedback, setFeedback] = useState(null); // 'good' | 'bad' | null
  const [copied, setCopied] = useState(false);

  if (!result) {
    return (
      <div className="text-center text-body-secondary py-5">
        Run a backtest first to generate an AI model analysis.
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

  const handleExportMarkdown = () => {
    const md = buildAnalysisMarkdown(result, analysisData);
    downloadTextFile(
      `satoshidca_analysis_${result.startDate}_${result.endDate}.md`,
      md,
      'text/markdown;charset=utf-8'
    );
  };

  const handleExportDocs = () => {
    const doc = buildAnalysisDoc(result, analysisData);
    downloadTextFile(
      `satoshidca_analysis_${result.startDate}_${result.endDate}.doc`,
      doc,
      'application/msword;charset=utf-8'
    );
  };

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div className="d-flex align-items-center gap-2 small">
          <span className="fw-semibold">
            <i className="bi bi-stars text-primary me-1"></i>Model Analysis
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
              {analysisData ? 'Regenerate Analysis' : 'Analyze Backtest'}
            </>
          )}
        </button>
      </div>

      {error && <div className="alert alert-danger py-2 small">{error}</div>}

      {analysisData ? (
        <div className="p-3 rounded bg-body-tertiary border">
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
          Click <strong>Analyze Backtest</strong> to have the configured <code>LLM_PROVIDER</code>{' '}
          evaluate your Squeeze, Drawdown, Sharpe, and next strategy tweaks.
        </div>
      )}
    </div>
  );
}
