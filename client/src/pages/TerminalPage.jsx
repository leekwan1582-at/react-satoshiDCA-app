import { useEffect, useState } from 'react';
import { useAtom } from 'jotai';
import api from '../services/api.js';
import { getErrorMessage } from '../services/errorMessage.js';
import {
  activeModeAtom,
  activeResultAtom,
  chatHistoryAtom,
  datasetMetaAtom,
  rollingResultsAtom,
  tokenAtom,
} from '../atoms/index.js';
import ChatPanel from '../components/ChatPanel.jsx';
import ParamBar from '../components/ParamBar.jsx';
import KpiGrid from '../components/KpiGrid.jsx';
import EquityChart from '../components/EquityChart.jsx';
import DrawdownChart from '../components/DrawdownChart.jsx';
import AiAnalysisPanel from '../components/AiAnalysisPanel.jsx';
import YearBreakdownTable from '../components/YearBreakdownTable.jsx';
import RollingTable from '../components/RollingTable.jsx';
import RiskEdgeCallout from '../components/RiskEdgeCallout.jsx';
import {
  buildCsvContent,
  buildHtmlReport,
  buildRollingCsvContent,
  buildRollingHtmlReport,
  downloadTextFile,
} from '../utils/exportReport.js';

function omitKeys(obj, keys) {
  return Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)));
}

export default function TerminalPage() {
  const [activeMode, setActiveMode] = useAtom(activeModeAtom);
  const [activeResult, setActiveResult] = useAtom(activeResultAtom);
  const [rollingResults, setRollingResults] = useAtom(rollingResultsAtom);
  const [chatHistory, setChatHistory] = useAtom(chatHistoryAtom);
  const [token] = useAtom(tokenAtom);
  const [, setDatasetMeta] = useAtom(datasetMetaAtom);

  const [activeTab, setActiveTab] = useState(activeMode === 'rolling' ? 'rolling' : 'equity');
  const [riskInsights, setRiskInsights] = useState(null);
  const [analysisData, setAnalysisData] = useState(null);
  const [loadingAnalysis, setLoadingAnalysis] = useState(false);
  const [analysisError, setAnalysisError] = useState('');
  const [loadingBacktest, setLoadingBacktest] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const [metaRes, riskRes] = await Promise.all([
          api.get('/candles/meta'),
          api.get('/backtests/risk-edge'),
        ]);
        if (!ignore) {
          setDatasetMeta(metaRes.data);
          if (riskRes.data?.insights) setRiskInsights(riskRes.data.insights);
        }
      } catch (err) {
        console.warn('Failed to load dataset metadata / risk insights:', err?.message || err);
      }
    })();
    return () => {
      ignore = true;
    };
  }, [setDatasetMeta]);

  const isRolling = activeMode === 'rolling';
  const hasRollingData = Boolean(
    rollingResults && Array.isArray(rollingResults.windows) && rollingResults.windows.length > 0
  );
  const currentTab = isRolling
    ? activeTab === 'analysis'
      ? 'analysis'
      : 'rolling'
    : activeTab === 'rolling'
      ? 'equity'
      : activeTab;

  useEffect(() => {
    if (activeResult || activeMode !== 'single') return undefined;
    let ignore = false;
    (async () => {
      try {
        setLoadingBacktest(true);
        const runRes = await api.post('/backtests/run', {
          mode: 'single',
          amount: 500,
          freq: 'MS',
          startDate: '2020-01-01',
          endDate: '2024-12-31',
        });
        if (!ignore && runRes.data?.result) {
          setActiveResult(runRes.data.result);
        }
      } catch (err) {
        if (!ignore) {
          setErrorMsg(getErrorMessage(err, 'Could not load initial backtest.'));
        }
      } finally {
        if (!ignore) setLoadingBacktest(false);
      }
    })();
    return () => {
      ignore = true;
    };
  }, [activeResult, activeMode, setActiveResult]);

  useEffect(() => {
    if (!token) return undefined;
    let ignore = false;
    (async () => {
      try {
        const { data } = await api.get('/chat/history');
        if (ignore || !Array.isArray(data.messages) || data.messages.length === 0) return;
        const historyMsgs = data.messages.map((m) => ({
          id: `h-${m.id}`,
          role: m.role,
          content: m.content,
        }));
        setChatHistory((prev) => {
          const seeded = prev.filter((m) => m.id === 'welcome');
          return [...seeded, ...historyMsgs];
        });
      } catch (err) {
        console.warn('Failed to hydrate chat history:', err?.message || err);
      }
    })();
    return () => {
      ignore = true;
    };
  }, [token, setChatHistory]);

  const handleModeChange = (nextMode) => {
    setActiveMode(nextMode);
    setAnalysisData(null);
    setAnalysisError('');
    setErrorMsg('');
    setActiveTab(nextMode === 'rolling' ? 'rolling' : 'equity');
  };

  const handleRunBacktest = async (params) => {
    setErrorMsg('');
    setAnalysisData(null);
    setAnalysisError('');
    setLoadingBacktest(true);
    try {
      const { data } = await api.post('/backtests/run', params);
      if (data.rollingResults || params.mode === 'rolling') {
        setActiveMode('rolling');
        setRollingResults(data.rollingResults || null);
        setActiveTab('rolling');
      } else {
        setActiveMode('single');
        if (data.result) setActiveResult(data.result);
        setActiveTab((prev) => (prev === 'rolling' ? 'equity' : prev));
      }
    } catch (err) {
      setErrorMsg(getErrorMessage(err, 'Backtest failed.'));
    } finally {
      setLoadingBacktest(false);
    }
  };

  const handleSendMessage = async (text) => {
    setErrorMsg('');
    const userMsg = { id: `u-${Date.now()}`, role: 'user', content: text };
    setChatHistory((prev) => [...prev, userMsg]);
    setLoadingChat(true);

    try {
      const { data } = await api.post('/chat', { message: text });
      const aiMsg = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: data.reply || 'Done.',
      };
      setChatHistory((prev) => [...prev, aiMsg]);

      if (data.rollingResults) {
        setActiveMode('rolling');
        setRollingResults(data.rollingResults);
        setAnalysisData(null);
        setAnalysisError('');
        setActiveTab('rolling');
      } else if (data.result) {
        setActiveMode('single');
        setActiveResult(data.result);
        setAnalysisData(null);
        setAnalysisError('');
        setActiveTab((prev) => (prev === 'rolling' ? 'equity' : prev));
      }
    } catch (err) {
      const msg = getErrorMessage(err, 'Chat request failed.');
      setChatHistory((prev) => [
        ...prev,
        { id: `e-${Date.now()}`, role: 'assistant', content: `Error: ${msg}` },
      ]);
    } finally {
      setLoadingChat(false);
    }
  };

  const handleRunAnalysis = async () => {
    if (isRolling) {
      if (!hasRollingData) return;
    } else if (!activeResult) {
      return;
    }

    setAnalysisError('');
    setLoadingAnalysis(true);
    try {
      const payload = isRolling
        ? {
            rollingResults: {
              ...rollingResults,
              windows: rollingResults.windows.map((w) => omitKeys(w, ['equityCurve', 'yearBreakdown'])),
            },
          }
        : { result: omitKeys(activeResult, ['equityCurve']) };
      const { data } = await api.post('/chat/analyze', payload);
      setAnalysisData(data);
    } catch (err) {
      setAnalysisError(getErrorMessage(err, 'Failed to generate AI analysis.'));
    } finally {
      setLoadingAnalysis(false);
    }
  };

  return (
    <div className="row g-3">
      <div className="col-lg-5">
        <ChatPanel
          messages={chatHistory}
          loading={loadingChat}
          onSendMessage={handleSendMessage}
        />
      </div>

      <div className="col-lg-7">
        {errorMsg && (
          <div className="alert alert-danger alert-dismissible py-2 small" role="alert">
            {errorMsg}
            <button
              type="button"
              className="btn-close btn-sm"
              onClick={() => setErrorMsg('')}
            ></button>
          </div>
        )}

        <ParamBar
          loading={loadingBacktest}
          mode={activeMode}
          onModeChange={handleModeChange}
          onRunBacktest={handleRunBacktest}
        />
        <KpiGrid
          mode={activeMode}
          result={activeResult}
          rollingResults={rollingResults}
        />

        <div className="card shadow-sm">
          <div className="card-header d-flex flex-wrap align-items-center justify-content-between gap-2 py-2">
            <ul className="nav nav-pills card-header-pills small">
              {isRolling ? (
                <>
                  <li className="nav-item">
                    <button
                      type="button"
                      className={`nav-link py-1 px-2 ${currentTab === 'rolling' ? 'active' : ''}`}
                      onClick={() => setActiveTab('rolling')}
                    >
                      <i className="bi bi-layers me-1"></i>Rolling Windows
                    </button>
                  </li>
                  <li className="nav-item">
                    <button
                      type="button"
                      className={`nav-link py-1 px-2 ${currentTab === 'analysis' ? 'active' : ''}`}
                      onClick={() => setActiveTab('analysis')}
                    >
                      <i className="bi bi-stars me-1"></i>AI Analysis
                    </button>
                  </li>
                </>
              ) : (
                <>
                  <li className="nav-item">
                    <button
                      type="button"
                      className={`nav-link py-1 px-2 ${currentTab === 'equity' ? 'active' : ''}`}
                      onClick={() => setActiveTab('equity')}
                    >
                      <i className="bi bi-graph-up me-1"></i>Equity Curve
                    </button>
                  </li>
                  <li className="nav-item">
                    <button
                      type="button"
                      className={`nav-link py-1 px-2 ${currentTab === 'years' ? 'active' : ''}`}
                      onClick={() => setActiveTab('years')}
                    >
                      <i className="bi bi-calendar3 me-1"></i>Year Breakdown
                    </button>
                  </li>
                  <li className="nav-item">
                    <button
                      type="button"
                      className={`nav-link py-1 px-2 ${currentTab === 'drawdown' ? 'active' : ''}`}
                      onClick={() => setActiveTab('drawdown')}
                    >
                      <i className="bi bi-graph-down-arrow me-1"></i>Drawdown
                    </button>
                  </li>
                  <li className="nav-item">
                    <button
                      type="button"
                      className={`nav-link py-1 px-2 ${currentTab === 'analysis' ? 'active' : ''}`}
                      onClick={() => setActiveTab('analysis')}
                    >
                      <i className="bi bi-stars me-1"></i>AI Analysis
                    </button>
                  </li>
                </>
              )}
            </ul>

            {isRolling ? (
              hasRollingData && (
                <div className="d-flex gap-1">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary py-0 px-2"
                    onClick={() =>
                      downloadTextFile(
                        `satoshidca_rolling_${rollingResults.rollingWindow}_${rollingResults.rollingStep}.csv`,
                        buildRollingCsvContent(rollingResults),
                        'text/csv'
                      )
                    }
                  >
                    <i className="bi bi-filetype-csv me-1"></i>CSV
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary py-0 px-2"
                    onClick={() =>
                      downloadTextFile(
                        `satoshidca_rolling_${rollingResults.rollingWindow}_${rollingResults.rollingStep}.html`,
                        buildRollingHtmlReport(rollingResults),
                        'text/html'
                      )
                    }
                  >
                    <i className="bi bi-file-earmark-code me-1"></i>HTML
                  </button>
                </div>
              )
            ) : (
              activeResult && (
                <div className="d-flex gap-1">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary py-0 px-2"
                    onClick={() =>
                      downloadTextFile(
                        `satoshidca_${activeResult.startDate}_${activeResult.endDate}.csv`,
                        buildCsvContent(activeResult),
                        'text/csv'
                      )
                    }
                  >
                    <i className="bi bi-filetype-csv me-1"></i>CSV
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary py-0 px-2"
                    onClick={() =>
                      downloadTextFile(
                        `satoshidca_report_${activeResult.startDate}_${activeResult.endDate}.html`,
                        buildHtmlReport(activeResult),
                        'text/html'
                      )
                    }
                  >
                    <i className="bi bi-file-earmark-code me-1"></i>HTML
                  </button>
                </div>
              )
            )}
          </div>

          <div className="card-body">
            {!isRolling && currentTab === 'equity' && (
              <EquityChart result={activeResult} equityCurve={activeResult?.equityCurve} />
            )}
            {!isRolling && currentTab === 'years' && (
              <YearBreakdownTable rows={activeResult?.yearBreakdown} />
            )}
            {!isRolling && currentTab === 'drawdown' && (
              <DrawdownChart result={activeResult} />
            )}
            {isRolling && currentTab === 'rolling' && (
              <RollingTable rollingResults={rollingResults} />
            )}
            {currentTab === 'analysis' && (
              <AiAnalysisPanel
                mode={activeMode}
                result={activeResult}
                rollingResults={rollingResults}
                analysisData={analysisData}
                loading={loadingAnalysis}
                error={analysisError}
                onRunAnalysis={handleRunAnalysis}
              />
            )}
          </div>
        </div>

        <RiskEdgeCallout insights={riskInsights} onRunPreset={handleRunBacktest} />
      </div>
    </div>
  );
}
