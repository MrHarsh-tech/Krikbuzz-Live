import type { Ball, Scoreboard as ScoreboardType, Match } from '../types.js';
import type { MatchPulseStats } from '../matchStats.js';

interface Props {
  data: ScoreboardType | null;
  match: Match;
  pulse: MatchPulseStats;
  latestBall: Ball | null;
}

function getMiniChip(ball: Ball): { label: string; cls: string } {
  if (ball.wicket) return { label: 'W', cls: 'wicket' };
  if (ball.extraType === 'wide') return { label: 'WD', cls: 'extra' };
  if (ball.extraType === 'noball') return { label: 'NB', cls: 'extra' };
  if (ball.runsBat === 6) return { label: '6', cls: 'six' };
  if (ball.runsBat === 4) return { label: '4', cls: 'four' };
  if (ball.runsBat === 0) return { label: '0', cls: 'dot' };
  return { label: String(ball.runsBat), cls: 'run' };
}

export function Scoreboard({ data, match, pulse, latestBall }: Props) {
  if (!data) {
    return <div className="scorebug skeleton" aria-live="polite" />;
  }

  const innings = data.innings ?? 1;
  const battingTeam = innings === 1 ? match.team_a : match.team_b;
  const bowlingTeam = innings === 1 ? match.team_b : match.team_a;
  const chase = pulse.chase;

  const flashTone = latestBall
    ? latestBall.wicket
      ? 'flash-wicket'
      : latestBall.extraType === null && latestBall.runsBat === 6
        ? 'flash-six'
        : latestBall.extraType === null && latestBall.runsBat === 4
          ? 'flash-four'
          : ''
    : '';

  return (
    <section
      className={`scorebug ${innings === 1 ? 'team-a' : 'team-b'} ${flashTone}`}
      aria-live="polite"
      aria-label="Match scoreboard"
    >
      <div className="scorebug-top">
        <div className="scorebug-fixture">
          <span className="fixture-name">{match.name}</span>
          <span className="fixture-meta">
            Innings {innings} of 2 · {match.overs_per_innings}-over demo · 1 ball / 3s
          </span>
        </div>

        <span className={`live-pill ${data.inningsComplete ? 'complete' : 'live'}`}>
          <span className="live-dot" aria-hidden="true" />
          {data.inningsComplete ? 'Innings complete' : 'Live'}
        </span>
      </div>

      <div className="scorebug-stage">
        <div className="scorebug-batting">
          <div className="team-line">
            <span className="team-primary">{battingTeam}</span>
            <span className="team-vs">vs {bowlingTeam}</span>
          </div>
          <div key={`${data.runs}-${data.wickets}`} className="score-display score-pop">
            <span className="score-runs">{data.runs}</span>
            <span className="score-sep">/</span>
            <span className="score-wickets">{data.wickets}</span>
          </div>
        </div>

        <div className="scorebug-metrics">
          <div className="metric-box">
            <span className="metric-value">{data.overs}</span>
            <span className="metric-label">Overs</span>
          </div>
          <div className="metric-box">
            <span className="metric-value">{data.runRate.toFixed(2)}</span>
            <span className="metric-label">Run rate</span>
          </div>
          <div className="metric-box">
            <span className="metric-value">{data.extras.total}</span>
            <span className="metric-label">Extras</span>
          </div>
        </div>
      </div>

      {chase && (
        <div className="chase-strip">
          <div className="chase-text">
            {chase.runsNeeded > 0 ? (
              <span>
                Need <strong>{chase.runsNeeded}</strong>{' '}
                {chase.runsNeeded === 1 ? 'run' : 'runs'} off{' '}
                <strong>{chase.ballsRemaining}</strong>{' '}
                {chase.ballsRemaining === 1 ? 'ball' : 'balls'}
              </span>
            ) : (
              <strong>Target reached ({chase.target})</strong>
            )}
            {chase.runsNeeded > 0 && (
              <span className="chase-target">
                Target {chase.target} · Req {chase.requiredRate.toFixed(2)}
              </span>
            )}
          </div>
          <div className="chase-track" aria-hidden="true">
            <div className="chase-fill" style={{ width: `${chase.progressPct}%` }} />
          </div>
        </div>
      )}

      <div className="duel-bar">
        <div className="duel-players">
          {pulse.currentBatter && (
            <div className="duel-item">
              <span className="duel-role">Batter</span>
              <strong className="duel-name">{pulse.currentBatter.name}</strong>
              <span className="duel-stats">
                {pulse.currentBatter.runs} ({pulse.currentBatter.balls}) · {pulse.currentBatter.fours}×4 · {pulse.currentBatter.sixes}×6
              </span>
            </div>
          )}

          {pulse.currentBowler && (
            <div className="duel-item">
              <span className="duel-role">Bowler</span>
              <strong className="duel-name">{pulse.currentBowler.name}</strong>
              <span className="duel-stats">
                {pulse.currentBowler.wickets}-{pulse.currentBowler.runs} ({pulse.currentBowler.overs}) · Econ {pulse.currentBowler.economy.toFixed(2)}
              </span>
            </div>
          )}
        </div>

        <div className="duel-summary">
          <div className="partnership-box">
            <span className="duel-role">Partnership</span>
            <span className="partnership-val">
              <strong>{pulse.partnership.runs}</strong>
              <span className="duel-stats">({pulse.partnership.balls})</span>
            </span>
          </div>

          {pulse.lastTenBalls.length > 0 && (
            <div className="last-ten">
              <span className="duel-role">Last {pulse.lastTenBalls.length}</span>
              <div className="last-ten-chips">
                {pulse.lastTenBalls.map((b) => {
                  const chip = getMiniChip(b);
                  return (
                    <span key={b.seq} className={`mini-chip ${chip.cls}`}>
                      {chip.label}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
