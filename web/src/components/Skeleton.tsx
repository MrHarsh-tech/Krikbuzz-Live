interface Props {
  type: 'scoreboard' | 'feed' | 'card';
  count?: number;
}

export function Skeleton({ type, count = 3 }: Props) {
  if (type === 'scoreboard') {
    return (
      <div className="skeleton scoreboard" aria-hidden="true">
        <div className="skeleton-line wide" />
        <div className="skeleton-line" />
        <div className="skeleton-line short" />
      </div>
    );
  }

  if (type === 'feed') {
    return (
      <div className="skeleton feed" aria-hidden="true">
        {Array.from({ length: count }).map((_, i) => (
          <div key={i} className="skeleton-line" />
        ))}
      </div>
    );
  }

  return (
    <div className="skeleton card" aria-hidden="true">
      <div className="skeleton-line wide" />
      <div className="skeleton-line" />
      <div className="skeleton-line short" />
    </div>
  );
}