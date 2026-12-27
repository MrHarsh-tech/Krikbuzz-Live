import type { Ball, Scoreboard as ScoreboardType, Match } from '../types.js';
import type { MatchPulseStats } from '../matchStats.js';

interface Props {
  data: ScoreboardType | null;
  match: Match;
  pulse: MatchPulseStats;
  latestBall: Ball | null;
}

function getTeamMeta(name: string): { short: string; code: string } {
  const short = name.replace(/^Krikbuzz\s+/i, '');
  const code = short.slice(0, 2).toUpperCase();
  return { short, code };
}

function getPip(ball: Ball): { label: string; cls: string } {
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
    return <div className="hero-board skeleton" aria-live="polite" />;
  }

  const innings = data.innings ?? 1;
  const teamA = getTeamMeta(match.team_a);
  const teamB = getTeamMeta(match.team_b);
  const battingShort = innings === 1 ? teamA.short : teamB.short;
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

  const currentOverBalls = data.currentOver ?? [];
  const overRuns = currentOverBalls.reduce((sum, b) => sum + b.runsBat + b.extraRuns, 0);
  const legalInOver = currentOverBalls.filter((b) => b.legal).length;
  const emptySlots = Math.max(0, 6 - legalInOver);

  return (
    <section className={`hero-board ${flashTone}`} aria-live="polite" aria-label="Match scoreboard">
      {/* Top status bar */}
      <div className="hero-meta-row">
        <div className="hero-meta-left">
          <span className={`live-pill ${data.inningsComplete ? 'complete' : 'live'}`}>
            <span className="live-dot" aria-hidden="true" />
            {data.inningsComplete ? 'Innings break' : 'Live'}
          </span>
          <span className="hero-match-label">
            {match.name} · {match.overs_per_innings}-over sim
          </span>
        </div>
        <span className="hero-innings-label">Innings {innings} of 2</span>
      </div>

      {/* Centered crest - score - crest stage */}
      <div className="hero-center-stage">
        <div className={`hero-team left ${innings === 1 ? 'is-batting' : ''}`}>
          <div className="team-crest crest-a" aria-hidden="true">{teamA.code}</div>
          <div className="team-info">
            <span className="team-short">{teamA.short}</span>
            <span className="team-sub">
              {pulse.firstInningsSummary
                ? `${pulse.firstInningsSummary.runs}/${pulse.firstInningsSummary.wickets} (${pulse.firstInningsSummary.overs})`
                : innings === 1
                  ? 'Batting'
                  : 'Yet to bat'}
            </span>
          </div>
        </div>

        <div className="hero-score-center">
          <div key={`${data.runs}-${data.wickets}`} className="hero-score-num score-pop">
            <span>{data.runs}</span>
            <span className="hero-slash">/</span>
            <span className="hero-wkts">{data.wickets}</span>
          </div>
          <div className="hero-score-sub">
            <span>{data.overs} overs</span>
            <span className="dot-sep" aria-hidden="true">·</span>
            <span>CRR {data.runRate.toFixed(2)}</span>
            {chase && (
              <>
                <span className="dot-sep" aria-hidden="true">·</span>
                <span className="hero-req">RRR {chase.requiredRate.toFixed(2)}</span>
              </>
            )}
          </div>
        </div>

        <div className={`hero-team right ${innings === 2 ? 'is-batting' : ''}`}>
          <div className="team-info">
            <span className="team-short">{teamB.short}</span>
            <span className="team-sub">
              {innings === 2 ? `Target ${chase?.target ?? '—'}` : 'Bowling'}
            </span>
          </div>
          <div className="team-crest crest-b" aria-hidden="true">{teamB.code}</div>
        </div>
      </div>

      {/* Compact live strip: bowler | this over | batters */}
      <div className="hero-strip">
        <div className="strip-bowler">
          <span className="strip-role">Bowling</span>
          {pulse.currentBowler ? (
            <span className="strip-line">
              <strong>{pulse.currentBowler.name}</strong>{' '}
              <span className="strip-muted">
                {pulse.currentBowler.wickets}-{pulse.currentBowler.runs} ({pulse.currentBowler.overs})
              </span>
            </span>
          ) : (
            <span className="strip-muted">—</span>
          )}
        </div>

        <div className="strip-over">
          <span className="strip-role">
            Over {(latestBall ? latestBall.over : Math.floor(parseInt(data.overs.split('.')[0] || '0', 10))) + 1} · {overRuns} {overRuns === 1 ? 'run' : 'runs'}
          </span>
          <div className="strip-pips">
            {currentOverBalls.map((b, i) => {
              const cls = b.wicket
                ? 'wicket'
                : b.extraType
                  ? 'extra'
                  : b.runsBat === 6
                    ? 'six'
                    : b.runsBat === 4
                      ? 'four'
                      : b.runsBat === 0
                        ? 'dot'
                        : 'run';
              const lbl = b.wicket
                ? 'W'
                : b.extraType === 'wide'
                  ? 'WD'
                  : b.extraType === 'noball'
                    ? 'NB'
                    : String(b.runsBat);
              return (
                <span key={i} className={`over-pip sm ${cls}`}>{lbl}</span>
              );
            })}
            {Array.from({ length: emptySlots }).map((_, i) => (
              <span key={`e-${i}`} className="over-pip sm empty" aria-hidden="true" />
            ))}
          </div>
        </div>

        <div className="strip-batters">
          <span className="strip-role">Batting</span>
          {pulse.currentBatter && (
            <span className="strip-line">
              <strong>{pulse.currentBatter.name}*</strong>{' '}
              <span className="strip-muted">
                {pulse.currentBatter.runs} ({pulse.currentBatter.balls})
              </span>
            </span>
          )}
          {pulse.partnerBatter && (
            <span className="strip-line">
              <strong>{pulse.partnerBatter.name}</strong>{' '}
              <span className="strip-muted">
                {pulse.partnerBatter.runs} ({pulse.partnerBatter.balls})
              </span>
            </span>
          )}
        </div>
      </div>

      {/* Bottom status line: chase equation or partnership */}
      <div className="hero-equation">
        {chase ? (
          chase.runsNeeded > 0 ? (
            <span>
              <strong>{battingShort}</strong> need{' '}
              <strong className="accent">{chase.runsNeeded}</strong>{' '}
              {chase.runsNeeded === 1 ? 'run' : 'runs'} from{' '}
              <strong>{chase.ballsRemaining}</strong>{' '}
              {chase.ballsRemaining === 1 ? 'ball' : 'balls'}
            </span>
          ) : (
            <strong className="accent">{battingShort} won the chase!</strong>
          )
        ) : (
          <span>
            Partnership: <strong>{pulse.partnership.runs}</strong> ({pulse.partnership.balls}) · Extras: <strong>{data.extras.total}</strong>
          </span>
        )}

        {pulse.lastTenBalls.length > 0 && (
          <div className="hero-recent">
            <span className="strip-role">Last {pulse.lastTenBalls.length}</span>
            <div className="last-ten-chips">
              {pulse.lastTenBalls.map((b) => {
                const chip = getPip(b);
                return (
                  <span key={b.seq} className={`mini-chip ${chip.cls}`}>{chip.label}</span>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
