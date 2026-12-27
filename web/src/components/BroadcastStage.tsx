import { useState, useRef } from 'react';
import type { Ball, Match, Scoreboard } from '../types.js';
import { LivePitchTracker } from './LivePitchTracker.js';

interface Props {
  match: Match;
  scoreboard: Scoreboard | null;
  balls: Ball[];
  latestBall: Ball | null;
}

type StageMode = 'stream' | 'tracker';

export function BroadcastStage({ match, scoreboard, balls, latestBall }: Props) {
  const envStreamUrl = (import.meta.env.VITE_STREAM_URL as string | undefined)?.trim() || null;
  const streamUrl = match.streamUrl || envStreamUrl;
  const isHls = Boolean(streamUrl && /\.m3u8(\?|$)/i.test(streamUrl));

  const [mode, setMode] = useState<StageMode>(streamUrl ? 'stream' : 'tracker');
  const [streamError, setStreamError] = useState<string | null>(null);
  const [muted, setMuted] = useState(true);
  const videoRef = useRef<HTMLVideoElement>(null);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (videoRef.current) videoRef.current.muted = next;
  };

  return (
    <section className="stage-card" aria-label="Live match broadcast">
      <div className="stage-topbar">
        <div className="stage-title-group">
          <span className="tracker-live-dot" aria-hidden="true" />
          <span className="tracker-title">
            {mode === 'stream' ? 'Broadcast feed' : 'Ball Tracker'}
          </span>
          {!streamUrl && mode === 'tracker' && (
            <span className="tracker-note">Sim · 1 ball / 3s</span>
          )}
        </div>

        <div className="stage-switch" role="tablist" aria-label="View mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'stream'}
            className={`stage-switch-btn ${mode === 'stream' ? 'active' : ''}`}
            onClick={() => setMode('stream')}
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polygon points="23 7 16 12 23 17 23 7" />
              <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
            </svg>
            Video
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'tracker'}
            className={`stage-switch-btn ${mode === 'tracker' ? 'active' : ''}`}
            onClick={() => setMode('tracker')}
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M9 5c2.5 3.5 2.5 10.5 0 14M15 5c-2.5 3.5-2.5 10.5 0 14" />
            </svg>
            Tracker
          </button>
        </div>
      </div>

      {mode === 'tracker' ? (
        <LivePitchTracker balls={balls} latestBall={latestBall} embedded />
      ) : (
        <div className="video-shell">
          {streamUrl && !streamError ? (
            <>
              <video
                ref={videoRef}
                className="broadcast-video"
                src={streamUrl}
                controls
                autoPlay
                muted={muted}
                playsInline
                onError={() =>
                  setStreamError(
                    isHls
                      ? 'Your browser does not play HLS (.m3u8) natively. Plug in hls.js or a native HLS stream URL.'
                      : 'Unable to load the video stream right now.'
                  )
                }
              />
              <div className="video-hud">
                <span className="video-live-badge">
                  <span className="live-dot" aria-hidden="true" />
                  Live
                </span>
                <button
                  type="button"
                  onClick={toggleMute}
                  className="video-mute-btn"
                  aria-label={muted ? 'Unmute broadcast' : 'Mute broadcast'}
                >
                  {muted ? 'Unmute' : 'Mute'}
                </button>
              </div>
            </>
          ) : (
            <div className="video-standby">
              <div className="standby-glow" aria-hidden="true" />
              <div className="standby-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="23 7 16 12 23 17 23 7" />
                  <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                </svg>
              </div>
              <h3>{streamError ? 'Stream unavailable' : 'Broadcast feed standby'}</h3>
              <p>
                {streamError
                  ? streamError
                  : 'Ready for a licensed live stream. Set STREAM_URL on the server or VITE_STREAM_URL in .env to play live video here.'}
              </p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setStreamError(null);
                  setMode('tracker');
                }}
              >
                Open Live Ball Tracker
              </button>

              {scoreboard && (
                <div className="standby-ticker" aria-hidden="true">
                  <span>{match.team_a} vs {match.team_b}</span>
                  <strong>
                    {scoreboard.runs}/{scoreboard.wickets} ({scoreboard.overs})
                  </strong>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
