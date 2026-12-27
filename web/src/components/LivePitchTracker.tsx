import { useState, useMemo } from 'react';
import type { Ball } from '../types.js';

interface Props {
  balls: Ball[];
  latestBall: Ball | null;
  embedded?: boolean;
}

interface ShotVisual {
  seq: number;
  tone: 'dot' | 'run' | 'four' | 'six' | 'wicket' | 'extra';
  badge: string;
  headline: string;
  subline: string;
  path: string;
  endX: number;
  endY: number;
  stroke: string;
}

// 16:10 coordinate space centered symmetrically around the oval
const CX = 260;
const CY = 162;
const STRIKER_Y = 162; // ONE shared origin: striker's crease center of pitch

const FIELDERS: Array<{ label: string; x: number; y: number }> = [
  { label: 'Slip', x: 234, y: 120 },
  { label: 'Third man', x: 132, y: 78 },
  { label: 'Point', x: 170, y: 156 },
  { label: 'Cover', x: 178, y: 206 },
  { label: 'Mid-off', x: 218, y: 236 },
  { label: 'Mid-on', x: 302, y: 236 },
  { label: 'Mid-wkt', x: 342, y: 204 },
  { label: 'Sq leg', x: 350, y: 156 },
  { label: 'Fine leg', x: 386, y: 78 },
];

function pickAngle(seq: number, minDeg: number, maxDeg: number): number {
  const hash = Math.abs(Math.sin(seq * 12.9898) * 43758.5453) % 1;
  return minDeg + hash * (maxDeg - minDeg);
}

function buildShot(ball: Ball): ShotVisual {
  const totalRuns = ball.runsBat + ball.extraRuns;

  if (ball.wicket) {
    const angleDeg = pickAngle(ball.seq, -150, -30);
    const rad = (angleDeg * Math.PI) / 180;
    const endX = CX + Math.cos(rad) * 34;
    const endY = STRIKER_Y + Math.sin(rad) * 34;
    return {
      seq: ball.seq,
      tone: 'wicket',
      badge: 'WICKET',
      headline: ball.wicketKind ? `OUT · ${ball.wicketKind}` : 'OUT',
      subline:
        ball.wicketKind === 'run out'
          ? `${ball.batter} (run out)`
          : `${ball.batter} b ${ball.bowler}`,
      path: `M ${CX} ${STRIKER_Y} L ${endX} ${endY}`,
      endX,
      endY,
      stroke: '#EF4444',
    };
  }

  if (ball.extraType === 'wide' || ball.extraType === 'noball') {
    const isWide = ball.extraType === 'wide';
    const side = ball.seq % 2 === 0 ? -1 : 1;
    const endX = CX + side * (isWide ? 48 : 26);
    const endY = STRIKER_Y - (isWide ? 18 : 30);
    return {
      seq: ball.seq,
      tone: 'extra',
      badge: isWide ? 'WIDE' : 'NO BALL',
      headline: `+${totalRuns} extra`,
      subline: `${ball.bowler} to ${ball.batter}`,
      path: `M ${CX} ${STRIKER_Y} L ${endX} ${endY}`,
      endX,
      endY,
      stroke: '#FACC15',
    };
  }

  if (ball.runsBat === 6) {
    const angleDeg = pickAngle(ball.seq, -172, -8);
    const rad = (angleDeg * Math.PI) / 180;
    const endX = CX + Math.cos(rad) * 184;
    const endY = STRIKER_Y + Math.sin(rad) * 130;
    return {
      seq: ball.seq,
      tone: 'six',
      badge: 'SIX',
      headline: `+6 · ${ball.batter}`,
      subline: `off ${ball.bowler}`,
      path: `M ${CX} ${STRIKER_Y} L ${endX} ${endY}`,
      endX,
      endY,
      stroke: '#22C55E',
    };
  }

  if (ball.runsBat === 4) {
    const angleDeg = pickAngle(ball.seq, -170, -10);
    const rad = (angleDeg * Math.PI) / 180;
    const endX = CX + Math.cos(rad) * 172;
    const endY = STRIKER_Y + Math.sin(rad) * 120;
    return {
      seq: ball.seq,
      tone: 'four',
      badge: 'FOUR',
      headline: `+4 · ${ball.batter}`,
      subline: `off ${ball.bowler}`,
      path: `M ${CX} ${STRIKER_Y} L ${endX} ${endY}`,
      endX,
      endY,
      stroke: '#38BDF8',
    };
  }

  if (ball.runsBat > 0) {
    const angleDeg = pickAngle(ball.seq, 0, 360);
    const rad = (angleDeg * Math.PI) / 180;
    const dist = 56 + ball.runsBat * 28;
    const endX = CX + Math.cos(rad) * dist;
    const endY = STRIKER_Y + Math.sin(rad) * (dist * 0.72);
    return {
      seq: ball.seq,
      tone: 'run',
      badge: `+${ball.runsBat}`,
      headline: `${ball.batter}`,
      subline: `off ${ball.bowler}`,
      path: `M ${CX} ${STRIKER_Y} L ${endX} ${endY}`,
      endX,
      endY,
      stroke: '#FACC15',
    };
  }

  const stubAngle = pickAngle(ball.seq, 0, 360);
  const rad = (stubAngle * Math.PI) / 180;
  const endX = CX + Math.cos(rad) * 28;
  const endY = STRIKER_Y + Math.sin(rad) * 22;
  return {
    seq: ball.seq,
    tone: 'dot',
    badge: 'DOT',
    headline: 'No run',
    subline: `${ball.batter} off ${ball.bowler}`,
    path: `M ${CX} ${STRIKER_Y} L ${endX} ${endY}`,
    endX,
    endY,
    stroke: 'rgba(255,255,255,0.35)',
  };
}

export function LivePitchTracker({ balls, latestBall, embedded = false }: Props) {
  const [showFielders, setShowFielders] = useState(true);

  const inningsShots = useMemo(() => {
    if (!latestBall) return [];
    return balls
      .filter((b) => b.cycle === latestBall.cycle && b.innings === latestBall.innings)
      .slice(0, 18)
      .reverse()
      .map(buildShot);
  }, [balls, latestBall]);

  const shot = latestBall ? buildShot(latestBall) : null;

  const stageContent = (
    <div className="tracker-stage">
      <div className="tracker-controls-row">
        <div className="wheel-legend" aria-hidden="true">
          <span><i className="leg-dot four" />4</span>
          <span><i className="leg-dot six" />6</span>
          <span><i className="leg-dot run" />1–3</span>
          <span><i className="leg-dot dot" />Dot</span>
        </div>

        <button
          type="button"
          className={`fielder-toggle ${showFielders ? 'on' : ''}`}
          onClick={() => setShowFielders((v) => !v)}
          aria-pressed={showFielders}
        >
          Fielders {showFielders ? 'ON' : 'OFF'}
        </button>
      </div>

      <div className="stadium-frame">
        <svg
          className="stadium-svg"
          viewBox="0 0 520 325"
          role="img"
          aria-label={shot ? `${shot.badge}: ${shot.headline}` : 'Cricket ground wagon wheel'}
        >
          <defs>
            <radialGradient id="broadcastOutfield" cx="50%" cy="50%" r="52%">
              <stop offset="0%" stopColor="#145334" />
              <stop offset="68%" stopColor="#0E3E27" />
              <stop offset="100%" stopColor="#092919" />
            </radialGradient>
            <linearGradient id="broadcastPitch" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#CBB286" />
              <stop offset="100%" stopColor="#AD9264" />
            </linearGradient>
            <clipPath id="broadcastGroundClip">
              <ellipse cx={CX} cy={CY} rx="200" ry="140" />
            </clipPath>
          </defs>

          {/* Outer stadium rim */}
          <ellipse cx={CX} cy={CY} rx="216" ry="152" fill="#070B14" stroke="rgba(255,255,255,0.08)" strokeWidth="1.5" />

          {/* Darker broadcast outfield with mowing stripes */}
          <ellipse cx={CX} cy={CY} rx="200" ry="140" fill="url(#broadcastOutfield)" />
          <g clipPath="url(#broadcastGroundClip)" opacity="0.1">
            {[60, 112, 164, 216, 268, 320, 372, 424].map((x) => (
              <rect key={x} x={x} y="16" width="26" height="294" fill="#FFFFFF" />
            ))}
          </g>

          {/* Boundary rope */}
          <ellipse cx={CX} cy={CY} rx="188" ry="130" fill="none" stroke="rgba(255,255,255,0.58)" strokeWidth="1.6" />

          {/* 30-yard dashed circle */}
          <ellipse cx={CX} cy={CY} rx="98" ry="72" fill="none" stroke="rgba(255,255,255,0.42)" strokeWidth="1.2" strokeDasharray="4 4" />

          {/* Central pitch strip */}
          <rect x={CX - 14} y={CY - 32} width="28" height="64" rx="4" fill="url(#broadcastPitch)" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
          <line x1={CX - 12} y1={CY - 16} x2={CX + 12} y2={CY - 16} stroke="#FFFFFF" strokeWidth="1.1" opacity="0.85" />
          <line x1={CX - 12} y1={CY + 16} x2={CX + 12} y2={CY + 16} stroke="#FFFFFF" strokeWidth="1.1" opacity="0.85" />

          {/* Stumps */}
          <g stroke={shot?.tone === 'wicket' ? '#EF4444' : '#FFFFFF'} strokeWidth="1.6" strokeLinecap="round">
            <line x1={CX - 3} y1={CY - 25} x2={CX - 3} y2={CY - 19} />
            <line x1={CX} y1={CY - 25} x2={CX} y2={CY - 19} />
            <line x1={CX + 3} y1={CY - 25} x2={CX + 3} y2={CY - 19} />
          </g>
          <g stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" opacity="0.85">
            <line x1={CX - 3} y1={CY + 19} x2={CX - 3} y2={CY + 25} />
            <line x1={CX} y1={CY + 19} x2={CX} y2={CY + 25} />
            <line x1={CX + 3} y1={CY + 19} x2={CX + 3} y2={CY + 25} />
          </g>

          {/* Historical wagon wheel lines — ALL starting from striker crease center */}
          <g className="wagon-wheel">
            {inningsShots.map((s) => {
              if (s.seq === latestBall?.seq) return null;
              return (
                <path
                  key={s.seq}
                  d={s.path}
                  fill="none"
                  stroke={s.stroke}
                  strokeWidth={s.tone === 'four' || s.tone === 'six' ? 2.1 : s.tone === 'dot' ? 1.2 : 1.5}
                  strokeOpacity={s.tone === 'dot' ? 0.35 : s.tone === 'four' || s.tone === 'six' ? 0.6 : 0.45}
                  strokeLinecap="round"
                />
              );
            })}
          </g>

          {/* Striker origin anchor */}
          <circle cx={CX} cy={STRIKER_Y} r="3" fill="#FFFFFF" opacity="0.9" />

          {/* Toggleable fielders (both dots AND labels hidden when OFF) */}
          {showFielders && (
            <g className="fielders-layer">
              {FIELDERS.map((f) => (
                <g key={f.label} transform={`translate(${f.x}, ${f.y})`}>
                  <circle r="4" fill="#FFFFFF" stroke="#070B14" strokeWidth="1.5" />
                  <text
                    y="-8"
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize="10"
                    fontWeight="600"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                    className="fielder-label"
                  >
                    {f.label}
                  </text>
                </g>
              ))}
            </g>
          )}

          {/* Latest shot highlighted line + animated ball dot */}
          {shot && latestBall && (
            <g key={latestBall.seq} className="shot-group">
              <path
                d={shot.path}
                fill="none"
                stroke={shot.stroke}
                strokeWidth={shot.tone === 'six' || shot.tone === 'four' ? 3.2 : shot.tone === 'dot' ? 1.8 : 2.4}
                strokeLinecap="round"
                className="shot-path"
              />
              <circle
                r={shot.tone === 'six' || shot.tone === 'four' ? 6 : 4.8}
                fill="#FFFFFF"
                stroke={shot.stroke}
                strokeWidth="2.2"
              >
                <animateMotion dur="0.5s" fill="freeze" path={shot.path} />
              </circle>
              {shot.tone === 'wicket' && (
                <circle
                  cx={shot.endX}
                  cy={shot.endY}
                  r="14"
                  fill="none"
                  stroke="#EF4444"
                  strokeWidth="2.2"
                  className="shot-ring"
                />
              )}
            </g>
          )}
        </svg>
      </div>

      {shot && latestBall ? (
        <div key={latestBall.seq} className={`tracker-callout ${shot.tone}`}>
          <span className="callout-badge">{shot.badge}</span>
          <div className="callout-copy">
            <strong>{shot.headline}</strong>
            <span>{shot.subline}</span>
          </div>
        </div>
      ) : (
        <div className="tracker-callout dot">
          <span className="callout-badge">DOT</span>
          <div className="callout-copy">
            <strong>Waiting for first ball</strong>
            <span>Wagon wheel ready</span>
          </div>
        </div>
      )}
    </div>
  );

  if (embedded) return stageContent;

  return (
    <section className={`tracker-card ${shot ? shot.tone : ''}`} aria-label="Ball Tracker">
      <div className="tracker-topbar">
        <span className="tracker-title">
          <span className="tracker-live-dot" aria-hidden="true" />
          Ball Tracker
        </span>
        <span className="tracker-note">Sim · 1 ball / 3s</span>
      </div>
      {stageContent}
    </section>
  );
}
