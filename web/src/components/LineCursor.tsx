import { useEffect, useRef, type CSSProperties } from 'react';

const DEFAULTS = {
  colors: ['#F5C44C', '#E03A3E', '#2BB673', '#60A5FA'],
  colorShift: 2.5,
  opacity: 85,
  thickness: 2.2,
  trails: 1,
  trailLength: 16,
  label: false,
  labelText: '',
  labelColor: '#FFFFFF',
  labelFont: {
    fontFamily: 'Inter',
    fontWeight: 400,
    fontSize: 48,
    lineHeight: '1.5em',
    letterSpacing: '0em',
    textAlign: 'left' as const,
  },
};

interface TrailPoint {
  x: number;
  y: number;
}

export interface LineCursorProps {
  colors: string[];
  colorShift: number;
  opacity: number;
  thickness: number;
  trails: number;
  trailLength: number;
  label: boolean;
  labelText: string;
  labelColor: string;
  labelFont: CSSProperties;
  style?: CSSProperties;
}

function drawCricketBat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  alpha: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;

  // Soft drop shadow so the bat pops cleanly on both dark & light themes
  ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;

  // Longer English willow blade (pointing down from handle at origin)
  ctx.beginPath();
  ctx.moveTo(0, 12);
  ctx.lineTo(-7, 17);
  ctx.lineTo(-7.8, 52);
  ctx.quadraticCurveTo(-7.5, 59, 0, 59.5);
  ctx.quadraticCurveTo(7.5, 59, 7.8, 52);
  ctx.lineTo(7, 17);
  ctx.closePath();

  const bladeGrad = ctx.createLinearGradient(-8, 17, 8, 54);
  bladeGrad.addColorStop(0, '#f5dca8');
  bladeGrad.addColorStop(0.5, '#e2b974');
  bladeGrad.addColorStop(1, '#c59247');
  ctx.fillStyle = bladeGrad;
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(92, 61, 22, 0.55)';
  ctx.lineWidth = 0.85;
  ctx.stroke();

  // Center spine ridge highlight
  ctx.beginPath();
  ctx.moveTo(0, 17);
  ctx.lineTo(0, 55);
  ctx.strokeStyle = 'rgba(255, 245, 214, 0.6)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Subtle wood grain lines
  ctx.strokeStyle = 'rgba(138, 92, 34, 0.25)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(-3.6, 20);
  ctx.lineTo(-3.9, 53);
  ctx.moveTo(3.6, 20);
  ctx.lineTo(3.9, 53);
  ctx.stroke();

  // Krikbuzz crimson & brass sticker band across mid-blade
  ctx.fillStyle = '#e03a3e';
  ctx.fillRect(-6.8, 28, 13.6, 6);
  ctx.fillStyle = '#f5c44c';
  ctx.fillRect(-6.8, 34, 13.6, 2.2);

  // Splice / shoulder collar
  ctx.fillStyle = '#20293d';
  ctx.fillRect(-2.7, 10, 5.4, 3.6);

  // Long handle with crimson/brass rubber grip rings
  ctx.fillStyle = '#182032';
  ctx.beginPath();
  ctx.roundRect(-2.5, -14, 5, 25, 2.4);
  ctx.fill();

  ctx.fillStyle = '#e03a3e';
  for (let gy = -10.5; gy <= 6; gy += 4.2) {
    ctx.fillRect(-2.5, gy, 5, 1.6);
  }

  // Handle knob cap
  ctx.fillStyle = '#f5c44c';
  ctx.beginPath();
  ctx.arc(0, -14, 2.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export default function LineCursor(props: Partial<LineCursorProps>) {
  const {
    colors = DEFAULTS.colors,
    opacity = DEFAULTS.opacity,
    thickness = DEFAULTS.thickness,
    trailLength = DEFAULTS.trailLength,
    style,
  } = props;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const colorKey = (colors ?? []).filter(Boolean).join('|');

  useEffect(() => {
    const canvas = canvasRef.current;
    const frame = frameRef.current;
    if (!canvas || !frame) return;

    if (typeof window.matchMedia === 'function') {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      if (window.matchMedia('(pointer: coarse)').matches) return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const palette = colorKey ? colorKey.split('|') : DEFAULTS.colors;
    const primaryAccent = palette[0] || '#F5C44C';
    const maxLen = Math.max(6, Math.round(trailLength));
    const batAlpha = Math.min(1, Math.max(0.2, opacity / 100));

    let running = true;
    let rafId = 0;
    let started = false;

    const target = { x: 0, y: 0 };
    const bat = { x: 0, y: 0, vx: 0, vy: 0, angle: -0.62, swingBoost: 0 };
    const trail: TrailPoint[] = [];

    function onBallHit() {
      bat.swingBoost = 0.95;
    }

    function resize() {
      if (!canvas || !frame) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(frame.clientWidth));
      const h = Math.max(1, Math.round(frame.clientHeight));
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function updatePosition(e: MouseEvent) {
      const rect = frame!.getBoundingClientRect();
      target.x = e.clientX - rect.left;
      target.y = e.clientY - rect.top;
    }

    function onFirstMove(e: MouseEvent) {
      document.removeEventListener('mousemove', onFirstMove);
      document.addEventListener('mousemove', updatePosition, { passive: true });
      updatePosition(e);
      bat.x = target.x;
      bat.y = target.y;
      started = true;
      loop();
    }

    function loop() {
      if (!running || !ctx || !canvas || !frame) return;
      const w = frame.clientWidth;
      const h = frame.clientHeight;
      ctx.clearRect(0, 0, w, h);

      // Spring-follow physics for a snappy cricket-bat swing feel
      const prevX = bat.x;
      const prevY = bat.y;
      bat.vx = (target.x - bat.x) * 0.28;
      bat.vy = (target.y - bat.y) * 0.28;
      bat.x += bat.vx;
      bat.y += bat.vy;

      const speed = Math.hypot(bat.x - prevX, bat.y - prevY);
      bat.swingBoost *= 0.86;
      const baseAngle =
        speed > 0.4
          ? -0.62 + Math.max(-0.85, Math.min(0.85, bat.vx * 0.045))
          : -0.62;
      const targetAngle = baseAngle - bat.swingBoost;
      bat.angle += (targetAngle - bat.angle) * 0.22;

      // Record swing trail from the longer bat's sweet spot
      const tipDist = 44;
      const tipX = bat.x + 12 - Math.sin(bat.angle) * tipDist;
      const tipY = bat.y + 12 + Math.cos(bat.angle) * tipDist;
      trail.push({ x: tipX, y: tipY });
      if (trail.length > maxLen) trail.shift();

      // Subtle golden swing arc behind the bat
      if (trail.length > 2) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 1; i < trail.length; i++) {
          const t = i / trail.length;
          ctx.beginPath();
          ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
          ctx.lineTo(trail[i].x, trail[i].y);
          ctx.strokeStyle = primaryAccent;
          ctx.globalAlpha = t * 0.45 * batAlpha;
          ctx.lineWidth = Math.max(0.9, thickness * t * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Draw the wooden cricket bat offset slightly from the pointer tip
      drawCricketBat(ctx, bat.x + 12, bat.y + 12, bat.angle, batAlpha);

      rafId = window.requestAnimationFrame(loop);
    }

    function handleFocus() {
      if (!running) {
        running = true;
        if (started) loop();
      }
    }

    function handleBlur() {
      running = false;
    }

    document.addEventListener('mousemove', onFirstMove, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(resize);
      ro.observe(frame);
    }
    window.addEventListener('focus', handleFocus);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('krikbuzz:ball', onBallHit);

    resize();

    return () => {
      running = false;
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('mousemove', onFirstMove);
      document.removeEventListener('mousemove', updatePosition);
      ro?.disconnect();
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('krikbuzz:ball', onBallHit);
    };
  }, [colorKey, opacity, thickness, trailLength]);

  return (
    <div
      ref={frameRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        pointerEvents: 'none',
        zIndex: 40,
        ...style,
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          display: 'block',
          pointerEvents: 'none',
        }}
      />
    </div>
  );
}

LineCursor.displayName = 'LineCursor';
