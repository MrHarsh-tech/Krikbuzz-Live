import { useState, useMemo } from 'react';
import type { Ball, Match } from '../types.js';
import { EmptyState } from './EmptyState.js';
import { ErrorState } from './ErrorState.js';

interface Props {
  balls: Ball[];
  match: Match;
  isLoading: boolean;
  isEmpty: boolean;
  error: Error | null;
}

const DEFAULT_VISIBLE = 12;

export function BallFeed({ balls, isLoading, isEmpty, error }: Props) {
  const [expanded, setExpanded] = useState(false);

  // Dedupe by seq and scope strictly to the current match cycle & innings
  const inningsBalls = useMemo(() => {
    if (balls.length === 0) return [];
    const latest = balls[0];
    const seen = new Set<number>();
    const result: Ball[] = [];
    for (const b of balls) {
      if (b.cycle !== latest.cycle || b.innings !== latest.innings) continue;
      if (seen.has(b.seq)) continue;
      seen.add(b.seq);
      result.push(b);
    }
    return result;
  }, [balls]);

  const overSummaries = useMemo(() => {
    const map = new Map<number, { runs: number; wickets: number }>();
    for (const b of inningsBalls) {
      const s = map.get(b.over) ?? { runs: 0, wickets: 0 };
      s.runs += b.runsBat + b.extraRuns;
      if (b.wicket) s.wickets++;
      map.set(b.over, s);
    }
    return map;
  }, [inningsBalls]);

  if (isLoading) {
    return (
      <section className="feed-panel" aria-label="Recent balls">
        <div className="panel-head">
          <h2>Recent balls</h2>
        </div>
        <div className="feed-skeleton">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="ball-skeleton">
              <div className="skeleton-line short" />
              <div className="skeleton-line wide" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="feed-panel" aria-label="Recent balls">
        <div className="panel-head">
          <h2>Recent balls</h2>
        </div>
        <ErrorState message={error.message} onRetry={() => window.location.reload()} />
      </section>
    );
  }

  if (isEmpty || inningsBalls.length === 0) {
    return (
      <section className="feed-panel" aria-label="Recent balls">
        <div className="panel-head">
          <h2>Recent balls</h2>
        </div>
        <EmptyState message="No deliveries yet. The next ball is on its way." />
      </section>
    );
  }

  const latest = inningsBalls[0];
  const visibleBalls = expanded ? inningsBalls : inningsBalls.slice(0, DEFAULT_VISIBLE);
  const hasMore = inningsBalls.length > DEFAULT_VISIBLE;

  return (
    <section className="feed-panel" aria-label="Recent balls" aria-live="polite">
      <div className="panel-head">
        <h2>Recent balls</h2>
        <span className="panel-meta">
          Inn {latest.innings} · {inningsBalls.length} {inningsBalls.length === 1 ? 'ball' : 'balls'}
        </span>
      </div>

      <div className="ball-list">
        {visibleBalls.map((ball, index) => {
          const prev = index > 0 ? visibleBalls[index - 1] : null;
          const overJustFinished = prev && prev.over !== ball.over;
          const finishedSummary = overJustFinished ? overSummaries.get(ball.over) : null;

          return (
            <div key={ball.seq}>
              {finishedSummary && (
                <div className="over-end-divider">
                  <span className="over-end-title">End of Over {ball.over + 1}</span>
                  <span className="over-end-stats">
                    {finishedSummary.runs} {finishedSummary.runs === 1 ? 'run' : 'runs'}
                    {finishedSummary.wickets > 0
                      ? ` · ${finishedSummary.wickets} wkt${finishedSummary.wickets > 1 ? 's' : ''}`
                      : ''}
                  </span>
                </div>
              )}
              <BallItem ball={ball} isLatest={index === 0} />
            </div>
          );
        })}
      </div>

      {hasMore && (
        <div className="feed-footer">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded
              ? 'Show latest 12 balls'
              : `Show all ${inningsBalls.length} balls in Innings ${latest.innings}`}
          </button>
        </div>
      )}
    </section>
  );
}

function BallItem({ ball, isLatest }: { ball: Ball; isLatest: boolean }) {
  const totalRuns = ball.runsBat + ball.extraRuns;
  const isWicket = ball.wicket;
  const isExtra = ball.extraType !== null;
  const isSix = !isWicket && !isExtra && ball.runsBat === 6;
  const isFour = !isWicket && !isExtra && ball.runsBat === 4;

  const tone = isWicket
    ? 'wicket'
    : isExtra
      ? 'extra'
      : isSix
        ? 'six'
        : isFour
          ? 'four'
          : totalRuns === 0
            ? 'dot'
            : 'run';

  const resultBadge = isWicket
    ? 'W'
    : isExtra
      ? ball.extraType === 'wide'
        ? 'WD'
        : 'NB'
      : totalRuns === 0
        ? 'DOT'
        : String(totalRuns);

  const shortLine = formatCompactCommentary(ball);

  return (
    <article
      className={`ball-row ${tone} ${isLatest ? 'latest' : ''}`}
      aria-label={describeBall(ball)}
    >
      <span className="ball-over-num">{ball.over}.{ball.ballInOver}</span>

      <div className="ball-center">
        <span className="ball-matchup">
          <strong>{ball.batter}</strong>
          <span className="ball-verb">vs</span>
          <span>{ball.bowler}</span>
        </span>
        {shortLine && <p className="ball-commentary">{shortLine}</p>}
      </div>

      <span className={`ball-result-badge ${tone}`}>{resultBadge}</span>
    </article>
  );
}

function formatCompactCommentary(ball: Ball): string | null {
  if (!ball.commentary) return null;
  const text = ball.commentary.trim();
  if (text.startsWith('Dot ball from ')) return 'No run.';
  if (/^\d+ runs? to /.test(text)) return null;
  return text.length > 90 ? `${text.slice(0, 87)}…` : text;
}

function describeBall(ball: Ball): string {
  const totalRuns = ball.runsBat + ball.extraRuns;
  if (ball.wicket) return `Over ${ball.over}.${ball.ballInOver}, Wicket, ${ball.batter} ${ball.wicketKind ?? ''}`;
  if (ball.extraType) return `Over ${ball.over}.${ball.ballInOver}, ${ball.extraType}, plus ${totalRuns}`;
  if (totalRuns === 0) return `Over ${ball.over}.${ball.ballInOver}, Dot ball`;
  return `Over ${ball.over}.${ball.ballInOver}, ${totalRuns} runs`;
}
