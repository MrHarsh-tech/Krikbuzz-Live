import { useState } from 'react';
import { ApiError } from '../api.js';

interface Props {
  isAuthenticated: boolean;
  onRequireAuth: () => void;
  onAsk: (question: string) => Promise<string>;
}

const QUICK_CHIPS = [
  'Current score?',
  'Who is the top scorer?',
  'Most wickets?',
  'How many boundaries?',
];

export function InlineAskBar({ isAuthenticated, onRequireAuth, onAsk }: Props) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (q: string) => {
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    const trimmed = q.trim();
    if (!trimmed || loading) return;

    setQuestion(trimmed);
    setLoading(true);
    setError(null);
    try {
      const res = await onAsk(trimmed);
      setAnswer(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onRequireAuth();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to answer');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="inline-ask" aria-label="Ask the match">
      <div className="inline-ask-head">
        <span className="inline-ask-title">Ask the match</span>
        <div className="inline-chips">
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              className="inline-chip"
              disabled={loading}
              onClick={() => void submit(chip)}
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      <form
        className="inline-ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(question);
        }}
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about score, top scorer, wickets, boundaries…"
          disabled={loading}
          aria-label="Ask a match question"
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={loading}>
          {loading ? 'Checking…' : isAuthenticated ? 'Ask' : 'Sign in'}
        </button>
      </form>

      {error && <p className="inline-ask-error" role="alert">{error}</p>}
      {answer && (
        <div className="inline-ask-answer" role="status" aria-live="polite">
          <span>{answer}</span>
          <button
            type="button"
            className="inline-clear"
            aria-label="Clear answer"
            onClick={() => setAnswer(null)}
          >
            ×
          </button>
        </div>
      )}
    </section>
  );
}
