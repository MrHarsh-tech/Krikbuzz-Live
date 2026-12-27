import { useState, useMemo } from 'react';
import type { Ball, Match } from '../types.js';
import { computeInningsScorecard } from '../matchStats.js';
import { EmptyState } from './EmptyState.js';

interface Props {
  balls: Ball[];
  match: Match;
}

export function ScorecardView({ balls, match }: Props) {
  const latest = balls[0];
  const currentCycle = latest?.cycle ?? 1;
  const latestInnings = latest?.innings ?? 1;

  const [selectedInnings, setSelectedInnings] = useState<number>(latestInnings);

  const activeInnings = selectedInnings === 2 && latestInnings < 2 ? 1 : selectedInnings;

  const card = useMemo(
    () => computeInningsScorecard(balls, match, currentCycle, activeInnings),
    [balls, match, currentCycle, activeInnings]
  );

  if (!latest) {
    return (
      <section className="panel" aria-label="Match scorecard">
        <EmptyState message="No deliveries bowled yet." />
      </section>
    );
  }

  const maxOverRuns = Math.max(8, ...card.overBars.map((o) => o.runs));

  return (
    <section className="scorecard-view" aria-label="Full match scorecard">
      <div className="sc-innings-tabs" role="tablist" aria-label="Innings selector">
        {[1, 2].map((inn) => {
          const disabled = inn === 2 && latestInnings < 2;
          const teamName = inn === 1 ? match.team_a : match.team_b;
          return (
            <button
              key={inn}
              type="button"
              role="tab"
              aria-selected={activeInnings === inn}
              disabled={disabled}
              className={`sc-inn-btn ${activeInnings === inn ? 'active' : ''}`}
              onClick={() => setSelectedInnings(inn)}
            >
              <span>Innings {inn}</span>
              <span className="sc-inn-team">{teamName.replace(/^Krikbuzz\s+/i, '')}</span>
            </button>
          );
        })}
      </div>

      <div className="panel">
        <div className="panel-head">
          <h2>{card.battingTeam} Batting</h2>
          <span className="sc-total">
            <strong>{card.runs}/{card.wickets}</strong> ({card.overs} ov · RR {card.runRate.toFixed(2)})
          </span>
        </div>

        <div className="sc-table-wrap">
          <table className="sc-table">
            <thead>
              <tr>
                <th className="col-name">Batter</th>
                <th>R</th>
                <th>B</th>
                <th>4s</th>
                <th>6s</th>
                <th>SR</th>
              </tr>
            </thead>
            <tbody>
              {card.batters.map((bt) => (
                <tr key={bt.name} className={bt.outText === null ? 'is-batting' : ''}>
                  <td className="col-name">
                    <span className="sc-player-name">
                      {bt.name}
                      {bt.outText === null && <span className="sc-star">*</span>}
                    </span>
                    <span className="sc-dismissal">{bt.outText ?? 'not out'}</span>
                  </td>
                  <td className="num strong">{bt.runs}</td>
                  <td className="num">{bt.balls}</td>
                  <td className="num">{bt.fours}</td>
                  <td className="num">{bt.sixes}</td>
                  <td className="num muted">{bt.strikeRate.toFixed(0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="sc-extras-row">
          <span>Extras</span>
          <strong>
            {card.extras.total} <span className="muted">(Wd {card.extras.wides}, Nb {card.extras.noBalls})</span>
          </strong>
        </div>

        {card.fallOfWickets.length > 0 && (
          <div className="sc-fow">
            <span className="sc-fow-label">Fall of wickets</span>
            <div className="sc-fow-list">
              {card.fallOfWickets.map((f) => (
                <span key={f.wicket} className="sc-fow-chip">
                  <strong>{f.wicket}-{f.score}</strong> {f.batter} ({f.overs})
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="panel">
        <div className="panel-head">
          <h2>{card.bowlingTeam} Bowling</h2>
        </div>

        <div className="sc-table-wrap">
          <table className="sc-table">
            <thead>
              <tr>
                <th className="col-name">Bowler</th>
                <th>O</th>
                <th>R</th>
                <th>W</th>
                <th>Econ</th>
              </tr>
            </thead>
            <tbody>
              {card.bowlers.map((bw) => (
                <tr key={bw.name}>
                  <td className="col-name">
                    <span className="sc-player-name">{bw.name}</span>
                  </td>
                  <td className="num">{bw.overs}</td>
                  <td className="num">{bw.runs}</td>
                  <td className="num strong wicket-num">{bw.wickets}</td>
                  <td className="num muted">{bw.economy.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {card.overBars.length > 0 && (
        <div className="panel">
          <div className="panel-head">
            <h2>Runs per over</h2>
            <span className="panel-meta">Innings {activeInnings}</span>
          </div>
          <div className="sc-manhattan">
            {card.overBars.map((ov) => {
              const heightPct = Math.max(12, Math.round((ov.runs / maxOverRuns) * 100));
              return (
                <div key={ov.over} className="sc-m-col">
                  <span className="sc-m-runs">{ov.runs}</span>
                  <div className="sc-m-track">
                    <div
                      className={`sc-m-fill ${ov.wickets > 0 ? 'has-w' : ''}`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="sc-m-over">Over {ov.over + 1}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
