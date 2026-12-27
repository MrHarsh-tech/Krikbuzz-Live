import { useEffect, useState } from 'react';
import type { Ball } from '../types.js';

interface Props {
  ball: Ball | null;
}

type BurstKind = 'run' | 'four' | 'six' | 'wicket' | 'extra';

function classifyBall(ball: Ball): { kind: BurstKind; label: string; caption?: string } | null {
  const totalRuns = ball.runsBat + ball.extraRuns;
  if (ball.wicket) {
    return { kind: 'wicket', label: 'OUT!', caption: ball.wicketKind ?? 'Wicket' };
  }
  if (ball.extraType === 'wide') {
    return { kind: 'extra', label: `WD +${totalRuns}`, caption: 'Wide ball' };
  }
  if (ball.extraType === 'noball') {
    return { kind: 'extra', label: `NB +${totalRuns}`, caption: 'No ball' };
  }
  if (ball.runsBat === 6) {
    return { kind: 'six', label: '+6', caption: 'MASSIVE SIX!' };
  }
  if (ball.runsBat === 4) {
    return { kind: 'four', label: '+4', caption: 'FOUR!' };
  }
  if (ball.runsBat > 0) {
    return { kind: 'run', label: `+${ball.runsBat}` };
  }
  return null;
}

function HeartbeatText({
  text,
  className = '',
  baseDelay = 0,
}: {
  text: string;
  className?: string;
  baseDelay?: number;
}) {
  return (
    <span className={`hb-text ${className}`}>
      {text.split('').map((char, index) => (
        <span
          key={`${char}-${index}`}
          className={`hb-char ${char === '+' ? 'hb-plus' : ''}`}
          style={{ animationDelay: `${baseDelay + index * 0.05}s` }}
        >
          {char}
        </span>
      ))}
    </span>
  );
}

export function EventBurst({ ball }: Props) {
  const [active, setActive] = useState<{
    key: number;
    kind: BurstKind;
    label: string;
    caption?: string;
  } | null>(null);

  useEffect(() => {
    if (!ball) return;
    const info = classifyBall(ball);
    if (!info) return;

    // Trigger a quick swing animation on the cricket bat cursor
    window.dispatchEvent(new CustomEvent('krikbuzz:ball', { detail: { kind: info.kind } }));

    setActive({ key: ball.seq, ...info });
    const duration = info.kind === 'six' ? 1400 : 900;
    const timer = window.setTimeout(() => {
      setActive((curr) => (curr?.key === ball.seq ? null : curr));
    }, duration);

    return () => window.clearTimeout(timer);
  }, [ball]);

  if (!active) return null;

  return (
    <div className="event-burst-layer" aria-hidden="true">
      {active.kind === 'six' && (
        <div key={`rocket-${active.key}`} className="rocket-launch">
          <svg className="rocket-svg" viewBox="0 0 80 140" width="76" height="132">
            {/* Exhaust flame */}
            <path
              className="rocket-flame"
              d="M40 94 C28 112 31 128 40 138 C49 128 52 112 40 94 Z"
              fill="#FF6F00"
            />
            <path
              className="rocket-flame-core"
              d="M40 95 C34 107 35 118 40 124 C45 118 46 107 40 95 Z"
              fill="#FFF2A8"
            />
            {/* Fins */}
            <path d="M24 72 L10 92 L26 88 Z" fill="#E03A3E" />
            <path d="M56 72 L70 92 L54 88 Z" fill="#E03A3E" />
            {/* Body */}
            <path
              d="M40 10 C55 28 58 56 56 90 L24 90 C22 56 25 28 40 10 Z"
              fill="#F5F3EC"
              stroke="#121A2B"
              strokeWidth="2.5"
            />
            {/* Nose cone */}
            <path d="M40 10 C48 21 52 32 54 40 L26 40 C28 32 32 21 40 10 Z" fill="#E03A3E" />
            {/* Brass stripe */}
            <rect x="24" y="76" width="32" height="7" fill="#F5C44C" />
            {/* Window */}
            <circle cx="40" cy="56" r="8.5" fill="#182342" stroke="#F5C44C" strokeWidth="2.5" />
            <text
              x="40"
              y="60"
              textAnchor="middle"
              fill="#F5C44C"
              fontSize="10"
              fontWeight="800"
              fontFamily="Barlow Condensed, sans-serif"
            >
              6
            </text>
          </svg>
          <span className="rocket-spark s1" />
          <span className="rocket-spark s2" />
          <span className="rocket-spark s3" />
          <span className="rocket-spark s4" />
        </div>
      )}

      {active.kind === 'four' && (
        <div key={`rays-${active.key}`} className="four-streaks">
          <span className="streak st1" />
          <span className="streak st2" />
          <span className="streak st3" />
        </div>
      )}

      <div key={`pop-${active.key}`} className={`burst-pill ${active.kind}`}>
        <HeartbeatText text={active.label} className="burst-value" />
        {active.caption && (
          <HeartbeatText
            text={active.caption}
            className="burst-caption"
            baseDelay={active.label.length * 0.05 + 0.08}
          />
        )}
      </div>
    </div>
  );
}
