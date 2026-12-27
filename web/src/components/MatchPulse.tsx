import type { Match } from '../types.js';
import type { MatchPulseStats } from '../matchStats.js';

interface Props {
  pulse: MatchPulseStats;
  match: Match;
}

export function MatchPulse({ pulse, match }: Props) {
  const maxOverRuns = Math.max(10, ...pulse.recentOvers.map((o) => o.runs));
  const shortA = match.team_a.replace(/^Krikbuzz\s+/i, '');
  const shortB = match.team_b.replace(/^Krikbuzz\s+/i, '');

  return (
    <section className="pulse-card" aria-label="Innings pulse and win probability">
      <div className="panel-head">
        <h2>Innings pulse</h2>
        <span className="panel-meta">
          Last 6: {pulse.lastSixRuns} {pulse.lastSixRuns === 1 ? 'run' : 'runs'}
        </span>
      </div>

      <div className="pulse-grid">
        <div className="pulse-stat">
          <span className="pulse-num four">{pulse.fours}</span>
          <span className="pulse-label">Fours</span>
        </div>
        <div className="pulse-stat">
          <span className="pulse-num six">{pulse.sixes}</span>
          <span className="pulse-label">Sixes</span>
        </div>
        <div className="pulse-stat">
          <span className="pulse-num">{pulse.dots}</span>
          <span className="pulse-label">Dots</span>
        </div>
      </div>

      {pulse.recentOvers.length > 0 && (
        <div className="manhattan" aria-label="Runs per over chart">
          <div className="manhattan-label">Runs per over</div>
          <div className="manhattan-bars">
            {pulse.recentOvers.map((ov) => {
              const heightPct = Math.max(12, Math.round((ov.runs / maxOverRuns) * 100));
              return (
                <div
                  key={ov.over}
                  className="manhattan-col"
                  title={`Over ${ov.over + 1}: ${ov.runs} runs, ${ov.wickets} wkts`}
                >
                  <span className="bar-runs">{ov.runs}</span>
                  <div className="bar-track">
                    <div
                      className={`bar-fill ${ov.wickets > 0 ? 'has-wicket' : ''}`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="bar-over">O{ov.over + 1}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="win-prob" aria-label="Win probability">
        <div className="win-prob-head">
          <span className="win-team a">
            {shortA} <strong>{pulse.winProb.teamA}%</strong>
          </span>
          <span className="win-label">Win prob</span>
          <span className="win-team b">
            <strong>{pulse.winProb.teamB}%</strong> {shortB}
          </span>
        </div>
        <div className="win-prob-track">
          <div className="win-prob-fill-a" style={{ width: `${pulse.winProb.teamA}%` }} />
          <div className="win-prob-fill-b" style={{ width: `${pulse.winProb.teamB}%` }} />
        </div>
      </div>
    </section>
  );
}
