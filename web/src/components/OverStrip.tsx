import type { Ball, Match, Scoreboard } from '../types.js';

interface Props {
  balls: Ball[];
  match: Match;
  scoreboard: Scoreboard | null;
}

function getBallLabel(ball: Ball): { label: string; cls: string; description: string } {
  const totalRuns = ball.runsBat + ball.extraRuns;
  if (ball.wicket) {
    return { label: 'W', cls: 'wicket', description: `OUT (${ball.wicketKind ?? 'wicket'})` };
  }
  if (ball.extraType === 'wide') {
    return { label: 'WD', cls: 'extra', description: `Wide +${totalRuns}` };
  }
  if (ball.extraType === 'noball') {
    return { label: 'NB', cls: 'extra', description: `No ball +${totalRuns}` };
  }
  if (ball.runsBat === 6) {
    return { label: '6', cls: 'six', description: 'SIX (+6)' };
  }
  if (ball.runsBat === 4) {
    return { label: '4', cls: 'four', description: 'FOUR (+4)' };
  }
  if (ball.runsBat === 0) {
    return { label: '0', cls: 'dot', description: 'Dot ball' };
  }
  return { label: String(ball.runsBat), cls: 'run', description: `+${ball.runsBat}` };
}

export function OverStrip({ balls, scoreboard }: Props) {
  if (!scoreboard) {
    return <div className="over-ribbon skeleton" />;
  }

  const latest = balls[0];
  if (!latest) {
    return (
      <section className="over-ribbon empty" aria-label="Current over">
        <span>Waiting for the opening delivery</span>
      </section>
    );
  }

  const currentOverBalls = balls
    .filter((b) => b.cycle === latest.cycle && b.innings === latest.innings && b.over === latest.over)
    .sort((a, b) => a.seq - b.seq);

  const overRuns = currentOverBalls.reduce((sum, b) => sum + b.runsBat + b.extraRuns, 0);
  const legalCount = currentOverBalls.filter((b) => b.legal).length;
  const remainingSlots = Math.max(0, 6 - legalCount);
  const progressPct = Math.min(100, Math.round((legalCount / 6) * 100));

  return (
    <section className="over-ribbon" aria-label={`Over ${latest.over + 1}`}>
      <div className="over-ribbon-row">
        <div className="over-ribbon-left">
          <span className="over-title">Over {latest.over + 1}</span>
          <span className="over-summary">
            - {overRuns} {overRuns === 1 ? 'run' : 'runs'}
          </span>
        </div>

        <div className="over-pips">
          {currentOverBalls.map((ball) => {
            const { label, cls, description } = getBallLabel(ball);
            return (
              <span
                key={ball.seq}
                className={`over-pip ${cls}`}
                title={`${ball.over}.${ball.ballInOver}: ${ball.batter} vs ${ball.bowler} — ${description}`}
                aria-label={`Ball ${ball.over}.${ball.ballInOver}: ${description}`}
              >
                {label}
              </span>
            );
          })}
          {Array.from({ length: remainingSlots }).map((_, i) => (
            <span key={`empty-${i}`} className="over-pip empty" aria-hidden="true" />
          ))}
        </div>

        <span className="over-count">{legalCount}/6</span>
      </div>

      <div className="over-progress-track" aria-hidden="true">
        <div className="over-progress-fill" style={{ width: `${progressPct}%` }} />
      </div>
    </section>
  );
}
