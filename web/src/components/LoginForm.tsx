import { useState, useEffect, useRef } from 'react';
import { api } from '../api';
import { useStore } from '../store';

interface Props {
  onSuccess: () => void;
  onClose?: () => void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (cfg: {
            client_id: string;
            callback: (res: { credential?: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || '';

export function LoginForm({ onSuccess, onClose }: Props) {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleReady, setGoogleReady] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement>(null);
  const setAuth = useStore((state) => state.setAuth);

  // Load Google Identity Services when VITE_GOOGLE_CLIENT_ID is configured
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    let cancelled = false;

    const initGoogle = () => {
      if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async (response) => {
          if (!response.credential) {
            setError('Google did not return a credential.');
            return;
          }
          setError(null);
          setLoading(true);
          try {
            const { token, user } = await api.auth.google(response.credential);
            setAuth(user, token);
            onSuccess();
          } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Google sign-in failed');
          } finally {
            setLoading(false);
          }
        },
      });
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        shape: 'rectangular',
        text: 'continue_with',
        width: 344,
      });
      setGoogleReady(true);
    };

    if (window.google?.accounts?.id) {
      initGoogle();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>('script[data-google-gsi]');
    if (existing) {
      existing.addEventListener('load', initGoogle);
      return () => {
        cancelled = true;
        existing.removeEventListener('load', initGoogle);
      };
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.googleGsi = 'true';
    script.addEventListener('load', initGoogle);
    document.head.appendChild(script);

    return () => {
      cancelled = true;
      script.removeEventListener('load', initGoogle);
    };
  }, [onSuccess, setAuth]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (isLogin) {
        const { token, user } = await api.auth.login(email, password);
        setAuth(user, token);
      } else {
        const { token, user } = await api.auth.signup(email, password, name);
        setAuth(user, token);
      }
      onSuccess();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Authentication failed';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-form">
      <div className="login-form-header">
        <h3>{isLogin ? 'Welcome back' : 'Create your account'}</h3>
        {onClose && (
          <button type="button" onClick={onClose} className="modal-close" aria-label="Close">
            ×
          </button>
        )}
      </div>
      <p className="login-subtitle">
        {isLogin ? 'Sign in to predict overs, chat, and ask the match.' : 'Join Krikbuzz Live as a fan.'}
      </p>

      {GOOGLE_CLIENT_ID && (
        <>
          <div className="google-auth-slot">
            <div ref={googleBtnRef} className={`google-gsi-container ${googleReady ? 'ready' : ''}`} />
          </div>

          <div className="auth-divider" aria-hidden="true">
            <span>or</span>
          </div>
        </>
      )}

      <form onSubmit={handleSubmit}>
        {!isLogin && (
          <div className="form-group">
            <label htmlFor="auth-name">Name</label>
            <input
              id="auth-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your display name"
              required
              minLength={1}
              maxLength={100}
              autoComplete="name"
            />
          </div>
        )}

        <div className="form-group">
          <label htmlFor="auth-email">Email</label>
          <input
            id="auth-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            required
            autoComplete="email"
            autoFocus
          />
        </div>

        <div className="form-group">
          <label htmlFor="auth-password">Password</label>
          <input
            id="auth-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={isLogin ? 'Your password' : 'At least 8 characters'}
            required
            minLength={8}
            maxLength={128}
            autoComplete={isLogin ? 'current-password' : 'new-password'}
          />
        </div>

        {error && <div className="form-error" role="alert">{error}</div>}

        <button type="submit" disabled={loading} className="btn btn-primary btn-block">
          {loading ? 'Please wait...' : isLogin ? 'Sign in' : 'Sign up'}
        </button>
      </form>

      <div className="login-switch">
        <button
          type="button"
          onClick={() => {
            setIsLogin(!isLogin);
            setError(null);
          }}
          className="btn btn-link"
        >
          {isLogin ? "Don't have an account? Sign up" : 'Already have an account? Sign in'}
        </button>
      </div>
    </div>
  );
}
