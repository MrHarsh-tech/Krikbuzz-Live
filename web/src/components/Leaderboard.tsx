import type { LeaderboardEntry } from '../types.js';
import { EmptyState } from './EmptyState.js';

interface Props {
  leaderboard: LeaderboardEntry[];
}

export function Leaderboard({ leaderboard }: Props) {
  return (
    <aside className="leaderboard" aria-labelledby="leaderboard-title">
      <div className="card-heading-row">
        <h2 id="leaderboard-title">Leaderboard</h2>
        {leaderboard.length > 0 && (
          <span className="feed-count">
            {leaderboard.length} {leaderboard.length === 1 ? 'fan' : 'fans'}
          </span>
        )}
      </div>

      {leaderboard.length === 0 ? (
        <EmptyState message="No predictions scored yet" />
      ) : (
        <>
          <ul className="leaderboard-list" role="list">
            {leaderboard.slice(0, 10).map((entry) => (
              <li key={entry.userId} className="leaderboard-item">
                <span className={`rank ${entry.rank <= 3 ? 'top' : ''}`}>#{entry.rank}</span>
                <span className="name">{entry.name}</span>
                <span className="points">{entry.points} pts</span>
              </li>
            ))}
          </ul>
          {leaderboard.length > 10 && (
            <p className="leaderboard-more">+{leaderboard.length - 10} more</p>
          )}
        </>
      )}
    </aside>
  );
}
