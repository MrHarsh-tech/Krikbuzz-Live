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

type FeedFilter = 'all' | 'boundaries' | 'wickets';
const DEFAULT_VISIBLE = 12;

export function BallFeed({ balls, isLoading, isEmpty, error }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState<FeedFilter>('all');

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

  const filteredBalls = useMemo(() => {
    if (filter === 'boundaries') {
      return inningsBalls.filter((b) => !b.wicket && b.extraType === null && (b.runsBat === 4 || b.runsBat === 6));
    }
    if (filter === 'wickets') {
      return inningsBalls.filter((b) => b.wicket);
    }
    return inningsBalls;
  }, [inningsBalls, filter]);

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
      <section className="panel" aria-label="Ball by ball">
        <div className="panel-head"><h2>Ball-by-ball</h2></div>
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
      <section className="panel" aria-label="Ball by ball">
        <div className="panel-head"><h2>Ball-by-ball</h2></div>
        <ErrorState message={error.message} onRetry={() => window.location.reload()} />
      </section>
    );
  }

  if (isEmpty || inningsBalls.length === 0) {
    return (
      <section className="panel" aria-label="Ball by ball">
        <div className="panel-head"><h2>Ball-by-ball</h2></div>
        <EmptyState message="No deliveries yet. The next ball is on its way." />
      </section>
    );
  }

  const latest = inningsBalls[0];
  const visibleBalls = expanded ? filteredBalls : filteredBalls.slice(0, DEFAULT_VISIBLE);
  const hasMore = filteredBalls.length > DEFAULT_VISIBLE;

  return (
    <section className="panel" aria-label="Ball-by-ball commentary" aria-live="polite">
      <div className="panel-head feed-head-wrap">
        <div className="feed-title-group">
          <h2>Ball-by-ball</h2>
          <span className="panel-meta">Inn {latest.innings}</span>
        </div>

        <div className="filter-pills" role="tablist" aria-label="Filter deliveries">
          {([
            { id: 'all', label: 'All' },
            { id: 'boundaries', label: 'Boundaries' },
            { id: 'wickets', label: 'Wickets' },
          ] as const).map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              className={`filter-pill ${filter === f.id ? 'active' : ''}`}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {visibleBalls.length === 0 ? (
        <EmptyState message={`No ${filter} yet in Innings ${latest.innings}.`} />
      ) : (
        <div className="ball-list">
          {visibleBalls.map((ball, index) => {
            const prev = index > 0 ? visibleBalls[index - 1] : null;
            const showOverEnd = filter === 'all' && prev && prev.over !== ball.over;
            const summary = showOverEnd ? overSummaries.get(ball.over) : null;

            return (
              <div key={ball.seq}>
                {summary && (
                  <div className="over-end-divider">
                    <span className="over-end-title">Over {ball.over + 1}</span>
                    <span className="over-end-stats">
                      {summary.runs} {summary.runs === 1 ? 'run' : 'runs'}
                      {summary.wickets > 0 ? ` · ${summary.wickets} wkt${summary.wickets > 1 ? 's' : ''}` : ''}
                    </span>
                  </div>
                )}
                <BallItem ball={ball} isLatest={filter === 'all' && index === 0} />
              </div>
            );
          })}
        </div>
      )}

      {hasMore && (
        <div className="feed-footer">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? 'Show latest 12' : `Show all ${filteredBalls.length} balls`}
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
        ? '0'
        : String(totalRuns);

  return (
    <article className={`ball-row ${tone} ${isLatest ? 'latest' : ''}`}>
      <span className="ball-over-num">{ball.over}.{ball.ballInOver}</span>

      <div className="ball-center">
        <span className="ball-matchup">
          <strong>{ball.batter}</strong>
          <span className="ball-verb">vs</span>
          <span>{ball.bowler}</span>
        </span>
        {ball.commentary && <p className="ball-commentary">{ball.commentary}</p>}
      </div>

      <span className={`ball-result-badge ${tone}`}>{resultBadge}</span>
    </article>
  );
}
