import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { useStore } from './store';
import { api, ApiError } from './api';
import { WSClient } from './ws';
import { computeMatchPulse } from './matchStats';
import { LoginForm } from './components/LoginForm';
import { Scoreboard } from './components/Scoreboard';
import { BroadcastStage } from './components/BroadcastStage';
import { BallFeed } from './components/BallFeed';
import { ScorecardView } from './components/ScorecardView';
import { InlineAskBar } from './components/InlineAskBar';
import { PredictionCard } from './components/PredictionCard';
import { Leaderboard } from './components/Leaderboard';
import { Chat } from './components/Chat';
import { ConnectionBanner } from './components/ConnectionBanner';
import { TabBar } from './components/TabBar';
import { Skeleton } from './components/Skeleton';
import { ErrorState } from './components/ErrorState';
import { EventBurst } from './components/EventBurst';

const DESKTOP_TABS = [
  { id: 'live', label: 'Live' },
  { id: 'scorecard', label: 'Scorecard' },
] as const;

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 28 28" width="24" height="24" aria-hidden="true">
      <circle cx="14" cy="14" r="12" fill="currentColor" />
      <path
        d="M8.5 4.2c3.5 5 3.5 14.6 0 19.6M19.5 4.2c-3.5 5-3.5 14.6 0 19.6"
        fill="none"
        stroke="#0A0C10"
        strokeWidth="1.8"
        strokeDasharray="2.2 2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function App() {
  const {
    isAuthenticated,
    user,
    currentMatch,
    scoreboard,
    balls,
    userPredictions,
    leaderboard,
    chatMessages,
    connectionStatus,
    activeTab,
    setActiveTab,
    setCurrentMatch,
    setScoreboard,
    addBalls,
    updateBallCommentary,
    setLeaderboard,
    addChatMessage,
    setChatHistory,
    setConnectionStatus,
    setAuth,
    logout,
    setUserPrediction,
  } = useStore();

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [liveEventBall, setLiveEventBall] = useState<(typeof balls)[number] | null>(null);
  const [showStickyScore, setShowStickyScore] = useState(false);
  const [railTab, setRailTab] = useState<'chat' | 'leaderboard'>('chat');
  const scorecardSentinelRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WSClient | null>(null);

  const openLogin = useCallback(() => setAuthModalOpen(true), []);
  const closeLogin = useCallback(() => setAuthModalOpen(false), []);

  const pulse = useMemo(
    () =>
      currentMatch
        ? computeMatchPulse(balls, currentMatch)
        : {
            fours: 0,
            sixes: 0,
            dots: 0,
            wickets: 0,
            lastSixRuns: 0,
            currentBatter: null,
            partnerBatter: null,
            currentBowler: null,
            firstInningsSummary: null,
            chase: null,
            partnership: { runs: 0, balls: 0 },
            lastTenBalls: [],
            winProb: { teamA: 50, teamB: 50 },
            recentOvers: [],
          },
    [balls, currentMatch]
  );

  const handleAsk = useCallback(
    async (question: string) => {
      if (!currentMatch) return '';
      try {
        const { answer } = await api.ask.ask(currentMatch.id, question);
        return answer;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          openLogin();
        }
        throw err;
      }
    },
    [currentMatch, openLogin]
  );

  const handlePredict = useCallback(
    async (innings: number, over: number, bucket: '0-5' | '6-10' | '11+') => {
      if (!currentMatch) return;
      const { prediction } = await api.predictions.create(currentMatch.id, innings, over, bucket);
      const key = `${prediction.cycle}-${prediction.innings}-${prediction.over}`;
      setUserPrediction(key, prediction);
    },
    [currentMatch, setUserPrediction]
  );

  const handleChatSend = useCallback(
    async (text: string) => {
      if (!currentMatch) return;
      await api.chat.post(currentMatch.id, text);
    },
    [currentMatch]
  );

  useEffect(() => {
    const node = scorecardSentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => setShowStickyScore(!entry.isIntersecting),
      { threshold: 0, rootMargin: '-60px 0px 0px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [currentMatch]);

  useEffect(() => {
    if (!authModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLogin();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen, closeLogin]);

  useEffect(() => {
    const storedToken = localStorage.getItem('auth_token');
    if (storedToken) {
      api.auth
        .me()
        .then(({ user: me }) => setAuth(me, storedToken))
        .catch(() => logout());
    }
  }, [setAuth, logout]);

  useEffect(() => {
    api.matches
      .list()
      .then(({ matches }) => {
        const demo = matches.find((m) => m.id === 'demo') ?? matches[0];
        if (demo) setCurrentMatch(demo);
      })
      .catch((err) => {
        console.error('Failed to load matches:', err);
        setLoadError(err instanceof Error ? err : new Error('Failed to load matches'));
        setInitialLoading(false);
      });
  }, [setCurrentMatch]);

  useEffect(() => {
    if (!currentMatch) return;
    let cancelled = false;

    const init = async () => {
      setInitialLoading(true);
      setLoadError(null);
      let lastSeq = 0;

      try {
        const [scoreboardRes, ballsRes, leaderboardRes, chatRes] = await Promise.all([
          api.matches.scoreboard(currentMatch.id),
          api.matches.balls(currentMatch.id, 0),
          api.predictions.leaderboard(currentMatch.id),
          api.chat.history(currentMatch.id, 50),
        ]);

        if (cancelled) return;

        setScoreboard(scoreboardRes);
        addBalls(ballsRes.balls);
        setLeaderboard(leaderboardRes.leaderboard);
        setChatHistory(chatRes.messages);

        if (ballsRes.balls.length > 0) {
          lastSeq = Math.max(...ballsRes.balls.map((b) => b.seq));
        }
      } catch (err) {
        if (cancelled) return;
        console.error('Failed to load initial data:', err);
        setLoadError(err instanceof Error ? err : new Error('Failed to load match data'));
      } finally {
        if (!cancelled) setInitialLoading(false);
      }

      if (cancelled) return;

      const ws = new WSClient(currentMatch.id, lastSeq);
      wsRef.current = ws;

      let replayDone = false;
      const unsubscribeMessage = ws.onMessage((message) => {
        if (message.type === 'ball') {
          addBalls([message]);
          if (replayDone) setLiveEventBall(message);
        } else if (message.type === 'replay_done') {
          replayDone = true;
        } else if (message.type === 'commentary') {
          updateBallCommentary(message.seq, message.text);
        } else if (message.type === 'chat') {
          addChatMessage(message);
        } else if (message.type === 'leaderboard') {
          setLeaderboard(message.leaderboard);
        }
      });

      const unsubscribeStatus = ws.onStatusChange((status) => {
        setConnectionStatus(status as 'connecting' | 'live' | 'reconnecting' | 'offline');
      });

      ws.connect();

      return () => {
        unsubscribeMessage();
        unsubscribeStatus();
        ws.disconnect();
        wsRef.current = null;
      };
    };

    let cleanupWs: (() => void) | undefined;
    init().then((fn) => {
      if (cancelled) fn?.();
      else cleanupWs = fn;
    });

    return () => {
      cancelled = true;
      cleanupWs?.();
      wsRef.current?.disconnect();
      wsRef.current = null;
    };
  }, [currentMatch, setScoreboard, addBalls, updateBallCommentary, addChatMessage, setLeaderboard, setChatHistory, setConnectionStatus]);

  if (!currentMatch && loadError) {
    return (
      <div className="app">
        <header className="header">
          <div className="header-inner">
            <div className="header-brand">
              <BrandMark />
              <h1>Krikbuzz</h1>
            </div>
          </div>
        </header>
        <main className="main-error">
          <ErrorState message={loadError.message} onRetry={() => window.location.reload()} />
        </main>
      </div>
    );
  }

  if (!currentMatch) {
    return (
      <div className="app loading">
        <header className="header">
          <div className="header-inner">
            <div className="header-brand">
              <BrandMark />
              <h1>Krikbuzz</h1>
            </div>
          </div>
        </header>
        <main className="shell">
          <Skeleton type="scoreboard" />
          <Skeleton type="feed" count={5} />
        </main>
      </div>
    );
  }

  const shortA = currentMatch.team_a.replace(/^Krikbuzz\s+/i, '');
  const shortB = currentMatch.team_b.replace(/^Krikbuzz\s+/i, '');
  const desktopActive = activeTab === 'scorecard' ? 'scorecard' : 'live';

  return (
    <div className="app">
      <EventBurst ball={liveEventBall} />

      <header className="header">
        <div className="header-inner">
          <div className="header-brand">
            <BrandMark />
            <h1>Krikbuzz</h1>
          </div>

          <nav className="desktop-nav" role="tablist" aria-label="Primary navigation">
            {DESKTOP_TABS.map((tab) => (
              <button
                key={tab.id}
                role="tab"
                aria-selected={desktopActive === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`desktop-tab-btn ${desktopActive === tab.id ? 'active' : ''}`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <div className="header-right">
            <span className={`conn-pill ${connectionStatus}`}>
              <span className="conn-pill-dot" aria-hidden="true" />
              <span className="conn-pill-text">
                {connectionStatus === 'live'
                  ? 'Live'
                  : connectionStatus === 'connecting'
                    ? 'Connecting'
                    : connectionStatus === 'reconnecting'
                      ? 'Reconnecting'
                      : 'Offline'}
              </span>
            </span>

            {isAuthenticated ? (
              <div className="user-menu">
                <span className="user-badge">
                  <span className="user-avatar" aria-hidden="true">
                    {(user?.name || 'U').charAt(0).toUpperCase()}
                  </span>
                  <span className="user-name">{user?.name}</span>
                </span>
                <button onClick={logout} className="btn btn-ghost btn-sm">
                  Sign out
                </button>
              </div>
            ) : (
              <button onClick={openLogin} className="btn btn-primary btn-sm">
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      <ConnectionBanner status={connectionStatus} />

      {showStickyScore && scoreboard && (
        <div className="sticky-scorebar" role="status" aria-live="polite">
          <div className="sticky-scorebar-inner">
            <span className="sticky-team">
              <strong>{(scoreboard.innings ?? 1) === 1 ? shortA : shortB}</strong>{' '}
              <span className="sticky-score">{scoreboard.runs}/{scoreboard.wickets}</span>{' '}
              <span className="sticky-overs">({scoreboard.overs})</span>
            </span>
            {pulse.currentBatter && (
              <>
                <span className="sticky-sep" aria-hidden="true">|</span>
                <span className="sticky-detail">
                  {pulse.currentBatter.name} <strong>{pulse.currentBatter.runs}*</strong>
                </span>
              </>
            )}
            {pulse.currentBowler && (
              <>
                <span className="sticky-sep" aria-hidden="true">|</span>
                <span className="sticky-detail">
                  {pulse.currentBowler.name}{' '}
                  <strong>{pulse.currentBowler.wickets}-{pulse.currentBowler.runs}</strong>
                </span>
              </>
            )}
          </div>
        </div>
      )}

      <main className="shell">
        <div ref={scorecardSentinelRef}>
          <Scoreboard data={scoreboard} match={currentMatch} pulse={pulse} latestBall={balls[0] ?? null} />
        </div>

        <div className="workspace-grid">
          <div className="workspace-main">
            {/* Desktop always shows Live or Scorecard here; mobile switches cleanly between all 4 */}
            {activeTab === 'scorecard' ? (
              <div id="scorecard-panel" role="tabpanel">
                <ScorecardView balls={balls} match={currentMatch} />
              </div>
            ) : activeTab === 'predict' ? (
              <div id="predict-panel" role="tabpanel" className="mobile-only-panel">
                <PredictionCard
                  match={currentMatch}
                  scoreboard={scoreboard}
                  balls={balls}
                  userPredictions={userPredictions}
                  isAuthenticated={isAuthenticated}
                  onRequireAuth={openLogin}
                  onPredict={handlePredict}
                />
                <Leaderboard leaderboard={leaderboard} />
              </div>
            ) : activeTab === 'chat' ? (
              <div id="chat-panel" role="tabpanel" className="mobile-only-panel">
                <Chat
                  matchId={currentMatch.id}
                  messages={chatMessages}
                  isAuthenticated={isAuthenticated}
                  onRequireAuth={openLogin}
                  onSend={handleChatSend}
                />
              </div>
            ) : (
              <div id="live-panel" role="tabpanel" className="live-stack">
                <BroadcastStage
                  match={currentMatch}
                  scoreboard={scoreboard}
                  balls={balls}
                  latestBall={balls[0] ?? null}
                />
                <InlineAskBar
                  isAuthenticated={isAuthenticated}
                  onRequireAuth={openLogin}
                  onAsk={handleAsk}
                />
                <BallFeed
                  balls={balls}
                  match={currentMatch}
                  isLoading={initialLoading && balls.length === 0}
                  isEmpty={!initialLoading && balls.length === 0}
                  error={loadError}
                />
              </div>
            )}
          </div>

          {/* Always-live interactive rail on desktop */}
          <aside className="workspace-rail" aria-label="Interactive match panel">
            <PredictionCard
              match={currentMatch}
              scoreboard={scoreboard}
              balls={balls}
              userPredictions={userPredictions}
              isAuthenticated={isAuthenticated}
              onRequireAuth={openLogin}
              onPredict={handlePredict}
            />

            <div className="rail-tabbed-card">
              <div className="rail-tabs" role="tablist" aria-label="Fan chat and leaderboard">
                <button
                  type="button"
                  role="tab"
                  aria-selected={railTab === 'chat'}
                  className={`rail-tab-btn ${railTab === 'chat' ? 'active' : ''}`}
                  onClick={() => setRailTab('chat')}
                >
                  Fan chat
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={railTab === 'leaderboard'}
                  className={`rail-tab-btn ${railTab === 'leaderboard' ? 'active' : ''}`}
                  onClick={() => setRailTab('leaderboard')}
                >
                  Leaderboard
                </button>
              </div>

              {railTab === 'chat' ? (
                <Chat
                  matchId={currentMatch.id}
                  messages={chatMessages}
                  isAuthenticated={isAuthenticated}
                  onRequireAuth={openLogin}
                  onSend={handleChatSend}
                />
              ) : (
                <Leaderboard leaderboard={leaderboard} />
              )}
            </div>

            <div className="panel win-prob-card">
              <div className="win-prob-head">
                <span className="win-team a">{shortA} <strong>{pulse.winProb.teamA}%</strong></span>
                <span className="win-label">Win prob</span>
                <span className="win-team b"><strong>{pulse.winProb.teamB}%</strong> {shortB}</span>
              </div>
              <div className="win-prob-track">
                <div className="win-prob-fill-a" style={{ width: `${pulse.winProb.teamA}%` }} />
                <div className="win-prob-fill-b" style={{ width: `${pulse.winProb.teamB}%` }} />
              </div>
            </div>
          </aside>
        </div>
      </main>

      <TabBar activeTab={activeTab} onChange={setActiveTab} />

      {authModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Account sign in"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeLogin();
          }}
        >
          <div className="modal-content">
            <LoginForm onSuccess={closeLogin} onClose={closeLogin} />
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
