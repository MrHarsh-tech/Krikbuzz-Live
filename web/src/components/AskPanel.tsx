import { useState } from 'react';
import { ApiError } from '../api.js';

interface Props {
  matchId: string;
  isAuthenticated: boolean;
  onRequireAuth: () => void;
  onAsk: (question: string) => Promise<string>;
}

const SUGGESTIONS = [
  'What is the current score?',
  'Who is the top scorer?',
  'Who has the most wickets?',
  'How many boundaries so far?',
  'Who will win?',
];

export function AskPanel({ isAuthenticated, onRequireAuth, onAsk }: Props) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const askQuestion = async (q: string) => {
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    const trimmed = q.trim();
    if (!trimmed || asking) return;

    setQuestion(trimmed);
    setAsking(true);
    setError(null);
    setAnswer(null);

    try {
      const result = await onAsk(trimmed);
      setAnswer(result);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 429) {
        setError('Rate limited — please wait a minute before asking again.');
      } else {
        setError(err instanceof Error ? err.message : 'Failed to get answer');
      }
    } finally {
      setAsking(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void askQuestion(question);
  };

  const handleVoice = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => any;
      webkitSpeechRecognition?: new () => any;
    };
    const SpeechRecognition = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError('Voice input is not supported in this browser.');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) setQuestion(transcript);
    };

    recognition.onerror = (event: any) => {
      setError(`Voice recognition error: ${event.error}`);
    };

    recognition.start();
  };

  return (
    <section className="ask-panel" aria-labelledby="ask-title">
      <div className="card-heading-row">
        <h2 id="ask-title">Ask the Match</h2>
        <span className="feed-count">Grounded in DB stats</span>
      </div>

      <div className="suggestion-chips" aria-label="Example questions">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            className="suggestion-chip"
            onClick={() => void askQuestion(s)}
            disabled={asking}
          >
            {s}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="ask-form">
        <div className="ask-input-wrap">
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g., Who is the top scorer? What's the current run rate?"
            maxLength={500}
            disabled={asking}
            rows={3}
            aria-label="Your question about the match"
          />
          <button
            type="button"
            onClick={handleVoice}
            disabled={asking}
            className="voice-btn"
            aria-label="Voice input"
            title="Ask with voice"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" y1="19" x2="12" y2="22" />
            </svg>
          </button>
        </div>

        <div className="ask-actions">
          {!isAuthenticated ? (
            <button type="button" onClick={onRequireAuth} className="btn btn-primary btn-sm">
              Sign in to ask
            </button>
          ) : (
            <button type="submit" disabled={!question.trim() || asking} className="btn btn-primary btn-sm">
              {asking ? 'Checking stats...' : 'Ask'}
            </button>
          )}
        </div>

        {error && <div className="ask-error" role="alert">{error}</div>}
      </form>

      {answer && (
        <div className="ask-answer" role="region" aria-live="polite" aria-label="Answer">
          <h3>Answer</h3>
          <p>{answer}</p>
        </div>
      )}
    </section>
  );
}
