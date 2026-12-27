import { useState, useRef, useEffect } from 'react';
import type { ChatMessage } from '../types.js';
import { ApiError } from '../api.js';

interface Props {
  matchId: string;
  messages: ChatMessage[];
  isAuthenticated: boolean;
  onRequireAuth: () => void;
  onSend: (text: string) => Promise<void>;
}

export function Chat({ messages, isAuthenticated, onRequireAuth, onSend }: Props) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const sendMessage = async () => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setError(null);

    try {
      await onSend(trimmed);
      setText('');
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          onRequireAuth();
          return;
        }
        if (err.status === 429) {
          setError('Too many messages — please wait a few seconds before sending again.');
        } else if (err.status === 422) {
          setError(`Message blocked by moderation: ${err.message}`);
        } else {
          setError(err.message);
        }
      } else {
        setError('Failed to send message');
      }
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  return (
    <section className="chat" aria-labelledby="chat-title">
      <div className="feed-header">
        <h2 id="chat-title">Fan Chat</h2>
        <span className="feed-count">Moderated · 5/10s limit</span>
      </div>

      <div className="chat-messages" role="log" aria-live="polite" aria-label="Chat messages">
        {messages.length === 0 ? (
          <div className="chat-empty">No messages yet. Be the first fan to chime in!</div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className="chat-message">
              <div className="message-header">
                <span className="message-user">{msg.userName}</span>
                <time className="message-time" dateTime={msg.ts}>
                  {new Date(msg.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </time>
              </div>
              <div className="message-text">{msg.text}</div>
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {isAuthenticated ? (
        <form onSubmit={handleSubmit} className="chat-form">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type a message (Enter to send, max 280 chars)..."
            maxLength={280}
            disabled={sending}
            rows={2}
            aria-label="Chat message"
          />
          <div className="chat-form-footer">
            <span className="char-count">{text.length}/280</span>
            <button type="submit" disabled={!text.trim() || sending} className="btn btn-primary btn-sm">
              {sending ? 'Sending...' : 'Send'}
            </button>
          </div>
          {error && <div className="chat-error" role="alert">{error}</div>}
        </form>
      ) : (
        <div className="chat-login-prompt">
          <p>Sign in to join the live fan chat.</p>
          <button type="button" onClick={onRequireAuth} className="btn btn-primary btn-sm">
            Sign in
          </button>
        </div>
      )}
    </section>
  );
}
