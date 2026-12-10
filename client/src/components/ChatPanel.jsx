import { useState } from 'react';

const QUICK_PROMPTS = [
  'Run $500 monthly from 2020-01-01 to 2024-01-01',
  'Run rolling 4y window with $100 weekly',
  'Why is DCA better for risk management?',
  'What does Squeeze mean?',
];

export default function ChatPanel({ messages, loading, onSendMessage }) {
  const [draft, setDraft] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || loading) return;
    setDraft('');
    onSendMessage(text);
  };

  return (
    <div className="card h-100 d-flex flex-column shadow-sm">
      <div className="card-header d-flex align-items-center justify-content-between py-2">
        <span className="fw-semibold">
          <i className="bi bi-chat-dots text-primary me-2"></i>AI Strategy Assistant
        </span>
        <span className="badge text-bg-light border text-body-secondary">Tool Calling</span>
      </div>

      <div className="card-body overflow-auto flex-grow-1" style={{ minHeight: '320px', flexBasis: 0 }}>
        <div className="d-flex flex-column gap-3">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`d-flex ${isUser ? 'justify-content-end' : 'justify-content-start'}`}
              >
                <div
                  className={`rounded-3 px-3 py-2 small ${
                    isUser
                      ? 'bg-primary text-white'
                      : 'bg-body-secondary text-body border'
                  }`}
                  style={{ maxWidth: '88%', whiteSpace: 'pre-wrap' }}
                >
                  {msg.content}
                </div>
              </div>
            );
          })}
          {loading && (
            <div className="d-flex justify-content-start">
              <div className="bg-body-secondary border rounded-3 px-3 py-2 small text-body-secondary">
                <span className="spinner-border spinner-border-sm me-2" role="status"></span>
                Analyzing &amp; running backtest...
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="card-footer bg-body-tertiary mt-auto">
        <div className="d-flex flex-wrap gap-1 mb-2">
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              className="btn btn-xs btn-outline-secondary py-0 px-2"
              style={{ fontSize: '0.75rem' }}
              disabled={loading}
              onClick={() => onSendMessage(prompt)}
            >
              {prompt}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="input-group input-group-sm">
          <input
            type="text"
            className="form-control"
            placeholder="Ask e.g. 'Run $300 weekly from 2021-01-01 to 2024-01-01'..."
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            disabled={loading}
          />
          <button className="btn btn-primary" type="submit" disabled={loading || !draft.trim()}>
            <i className="bi bi-send-fill"></i>
          </button>
        </form>
      </div>
    </div>
  );
}
