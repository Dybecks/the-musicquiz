import { useEffect, useRef, type CSSProperties } from 'react';
import { type Drift, type SkyLook } from './skies';

interface Props {
  look: SkyLook;
  /** Fireworks go up by themselves, around the middle of the screen. */
  fireworks?: boolean;
  /** Small, softer fireworks now and then, all over: for a phone, where they go around what is on the screen. */
  quiet?: boolean;
  /** Each time this goes up, a volley of fireworks. */
  volley?: number;
}

const COLOURS = ['#ffe08a', '#ff6f91', '#7fe3ff', '#b9ff9e', '#d3a6ff', '#ffffff', '#ffb066'];

interface Spark { x: number; y: number; vx: number; vy: number; life: number; fade: number; colour: string; size: number; glitter: boolean; bright: number }
interface Flash { x: number; y: number; life: number; colour: string; reach: number }
interface Rocket { x: number; y: number; toY: number; vx: number; vy: number; colour: string; small: boolean }
interface Flake { x: number; y: number; z: number; turn: number; sway: number }

const pick = <T,>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)];

/** Fewer things to draw on a phone, whose battery has to last until midnight. */
const amount = (width: number) => (width < 700 ? 0.45 : 1);

const HOW_MANY: Record<Drift, number> = { snow: 130, hearts: 34, buds: 44, embers: 70, petals: 48, daisies: 34, glitter: 90, stars: 110, leaves: 36, rain: 140, none: 0 };

/** One thing in the sky, at the origin, about `s` pixels big. */
function drawFlake(c: CanvasRenderingContext2D, drift: Drift, s: number, light: string, seed: number) {
  c.fillStyle = light;
  switch (drift) {
    case 'hearts':
      c.beginPath();
      c.moveTo(0, s * 0.9);
      c.bezierCurveTo(-s * 1.5, -s * 0.2, -s * 0.7, -s * 1.2, 0, -s * 0.4);
      c.bezierCurveTo(s * 0.7, -s * 1.2, s * 1.5, -s * 0.2, 0, s * 0.9);
      c.fill();
      return;
    case 'buds':
    case 'petals':
    case 'leaves':
      if (drift === 'leaves') c.fillStyle = ['#ffb13d', '#e8622c', '#c93a2b', '#f2d16b'][Math.floor(seed * 4)];
      c.beginPath();
      c.moveTo(0, -s);
      c.quadraticCurveTo(s * 0.9, -s * 0.1, 0, s);
      c.quadraticCurveTo(-s * 0.9, -s * 0.1, 0, -s);
      c.fill();
      return;
    case 'daisies':
      c.fillStyle = '#fff';
      for (let i = 0; i < 8; i++) {
        c.rotate(Math.PI / 4);
        c.beginPath();
        c.ellipse(0, -s * 0.72, s * 0.22, s * 0.5, 0, 0, 7);
        c.fill();
      }
      c.fillStyle = '#ffc93d';
      c.beginPath();
      c.arc(0, 0, s * 0.32, 0, 7);
      c.fill();
      return;
    case 'rain':
      c.fillRect(-0.6, -s * 2.4, 1.2, s * 4.8);
      return;
    default:
      c.beginPath();
      c.arc(0, 0, s * 0.5, 0, 7);
      c.fill();
  }
}

/**
 * The sky behind the New Year quiz: the month's colours, what falls or glitters in it, and
 * fireworks. Behind everything, and only for the eye: nobody needs it to play.
 */
export function Sky({ look, fireworks = false, quiet: quietly = false, volley = 0 }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const fire = useRef<HTMLCanvasElement>(null);
  const now = useRef({ look, fireworks, quietly, volleys: 0 });
  now.current.look = look;
  now.current.fireworks = fireworks;
  now.current.quietly = quietly;
  const seen = useRef(volley);
  if (volley !== seen.current) {
    if (volley > seen.current) now.current.volleys += 5;
    seen.current = volley;
  }

  useEffect(() => {
    const el = canvas.current!;
    const c = el.getContext('2d')!;
    // Fireworks on a layer that fades instead of being wiped, so every spark leaves a trail.
    const fireEl = fire.current!;
    const f2 = fireEl.getContext('2d')!;
    let quiet = 9;
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let width = 0;
    let height = 0;
    let flakes: Flake[] = [];
    let drift: Drift = 'none';
    let sparks: Spark[] = [];
    let flashes: Flash[] = [];
    let rockets: Rocket[] = [];
    let last = performance.now();
    let wait = 0.2;
    let frame = 0;

    const flake = (anywhere: boolean): Flake => ({
      x: Math.random() * width,
      y: anywhere ? Math.random() * height : drift === 'embers' ? height + 20 : -20,
      z: 0.35 + Math.random() * 0.65,
      turn: Math.random() * 6.3,
      sway: Math.random(),
    });
    const fill = () => {
      drift = now.current.look.drift;
      flakes = Array.from({ length: Math.round(HOW_MANY[drift] * amount(width)) }, () => flake(true));
    };
    const resize = () => {
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      width = el.clientWidth;
      height = el.clientHeight;
      for (const [one, ctx] of [[el, c], [fireEl, f2]] as const) {
        one.width = Math.round(width * dpr);
        one.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.lineCap = 'round';
      }
      fill();
      if (calm) draw(0);
    };

    const burst = (x: number, y: number, colour: string, small: boolean) => {
      const n = Math.round((95 + Math.random() * 70) * (width < 700 ? 0.55 : 1) * (small ? 0.7 : 1));
      const power = (small ? 0.8 : 1) * (0.75 + Math.random() * 0.6) * Math.min(560, Math.max(230, height * 0.52));
      const ring = Math.random() < 0.3;
      const second = Math.random() < 0.5 ? pick(COLOURS) : colour;
      const glitter = Math.random() < 0.4;
      flashes.push({ x, y, life: 1, colour, reach: power * 0.9 });
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + Math.random() * 0.12;
        const v = power * (ring ? 1 : 0.15 + Math.sqrt(Math.random()) * 0.9);
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, fade: 0.45 + Math.random() * 0.35, colour: i % 2 ? colour : second, size: 1.6 + Math.random() * 1.8, glitter, bright: small ? 0.9 : 1 });
      }
    };
    const send = (x: number, toY: number, small: boolean) => {
      const from = height + 10;
      const time = 0.9 + Math.random() * 0.3;
      rockets.push({ x, y: from, toY, vx: (Math.random() - 0.5) * 60, vy: (toY - from) / time, colour: pick(COLOURS), small });
    };
    /** A rocket to one side of the words in the middle, or above them. */
    const launch = () => {
      const side = Math.random();
      const x = side < 0.42 ? 0.06 + Math.random() * 0.22 : side < 0.84 ? 0.72 + Math.random() * 0.22 : 0.3 + Math.random() * 0.4;
      const toY = height * (side < 0.84 ? 0.12 + Math.random() * 0.42 : 0.06 + Math.random() * 0.1);
      send(width * x, toY, false);
    };

    // Buttons and lists are see-through: the fireworks are cut out behind them, so they stay easy to read.
    let holes: { x: number; y: number; w: number; h: number; round: number }[] = [];
    let nextLook = 0;
    const cutOut = (dt: number) => {
      if ((nextLook -= dt) <= 0) {
        nextLook = 0.15;
        const page = el.closest('.app') ?? document;
        holes = Array.from(page.querySelectorAll('button:not(.dy-head), summary, input, .ny-phone-list li'), (one) => {
          const { left, top, width: w, height: h } = one.getBoundingClientRect();
          return { x: left, y: top, w, h, round: parseFloat(getComputedStyle(one).borderTopLeftRadius) || 0 };
        }).filter((b) => b.w > 0 && b.y < height && b.y + b.h > 0);
      }
      f2.globalCompositeOperation = 'destination-out';
      f2.globalAlpha = 1;
      f2.fillStyle = '#000';
      f2.beginPath();
      for (const b of holes) {
        // Not in Safari before 16.
        if (typeof f2.roundRect === 'function') f2.roundRect(b.x, b.y, b.w, b.h, Math.min(b.round, b.h / 2, b.w / 2));
        else f2.rect(b.x, b.y, b.w, b.h);
      }
      f2.fill();
    };

    const moveFlakes = (dt: number, t: number) => {
      for (const f of flakes) {
        const s = f.z;
        if (drift === 'stars' || drift === 'glitter') continue;
        if (drift === 'rain') f.y += 900 * s * dt;
        else if (drift === 'embers') f.y -= (50 + 80 * s) * dt;
        else f.y += (drift === 'snow' ? 60 : 46) * s * dt;
        f.x += (drift === 'rain' ? -60 * s : Math.sin(t * (0.5 + f.sway) + f.turn) * 26 * s) * dt;
        f.turn += drift === 'rain' ? 0 : dt * (0.4 + f.sway) * (f.sway > 0.5 ? 1 : -1) * 0.8;
        if (f.y > height + 30 || (drift === 'embers' && f.y < -30)) Object.assign(f, flake(false));
      }
    };
    const drawFlakes = (t: number) => {
      const { light } = now.current.look;
      for (const f of flakes) {
        const still = drift === 'stars' || drift === 'glitter';
        const blink = still || drift === 'embers' ? 0.35 + 0.65 * Math.abs(Math.sin(t * (0.6 + f.sway * 1.6) + f.turn * 3)) : 1;
        c.globalAlpha = (drift === 'rain' ? 0.3 : 0.75) * f.z * blink;
        c.save();
        c.translate(f.x, drift === 'glitter' ? height * 0.45 + (f.y / height) * height * 0.55 : f.y);
        if (drift !== 'rain' && !still) c.rotate(f.turn);
        const size = drift === 'snow' ? 6 : drift === 'embers' || still ? 4.5 : drift === 'rain' ? 6 : drift === 'daisies' ? 13 : 10;
        drawFlake(c, drift, size * f.z, light, f.sway);
        c.restore();
      }
      c.globalAlpha = 1;
    };

    const draw = (dt: number) => {
      const t = performance.now() / 1000;
      if (drift !== now.current.look.drift) fill();
      c.clearRect(0, 0, width, height);
      moveFlakes(dt, t);
      drawFlakes(t);

      wait -= dt;
      if (now.current.volleys > 0 && wait < 0.55) {
        now.current.volleys--;
        launch();
        wait = 0.14;
      } else if (now.current.fireworks && wait <= 0) {
        launch();
        if (Math.random() < 0.35) launch();
        wait = 0.32 + Math.random() * 0.55;
      } else if (now.current.quietly && wait <= 0) {
        // Mostly high up, where a phone has the fewest buttons, and else out by an edge.
        const high = Math.random() < 0.7;
        const x = high ? 0.1 + Math.random() * 0.84 : Math.random() < 0.5 ? 0.02 : 0.98;
        send(width * x, height * (high ? 0.05 + Math.random() * 0.3 : 0.4 + Math.random() * 0.5), true);
        wait = 0.6 + Math.random() * 0.9;
      }

      if (rockets.length || sparks.length) quiet = 0;
      else if (quiet > 2) return;
      else if ((quiet += dt) > 2) return f2.clearRect(0, 0, width, height);
      drawFire(dt);
    };

    const drawFire = (dt: number) => {
      f2.globalCompositeOperation = 'destination-out';
      f2.globalAlpha = 1 - Math.exp(-6.5 * dt);
      f2.fillStyle = '#000';
      f2.fillRect(0, 0, width, height);
      f2.globalCompositeOperation = 'lighter';

      rockets = rockets.filter((r) => {
        const { x, y } = r;
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        f2.strokeStyle = r.colour;
        f2.lineWidth = 2.4;
        f2.globalAlpha = 0.8;
        f2.beginPath();
        f2.moveTo(x, y);
        f2.lineTo(r.x, r.y);
        f2.stroke();
        if (r.y > r.toY) return true;
        burst(r.x, r.y, r.colour, r.small);
        return false;
      });
      // The light of a burst on the sky around it.
      flashes = flashes.filter((f) => {
        f.life -= dt * 1.5;
        if (f.life <= 0) return false;
        const glow = f2.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.reach);
        glow.addColorStop(0, f.colour);
        glow.addColorStop(1, 'transparent');
        f2.globalAlpha = 0.05 * f.life;
        f2.fillStyle = glow;
        f2.fillRect(f.x - f.reach, f.y - f.reach, f.reach * 2, f.reach * 2);
        return true;
      });
      const drag = Math.exp(-1.9 * dt);
      sparks = sparks.filter((s) => {
        const { x, y } = s;
        s.vx *= drag;
        s.vy = s.vy * drag + 70 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.life -= s.fade * dt;
        if (s.life <= 0) return false;
        f2.globalAlpha = s.bright * Math.min(1, s.life * 1.5) * (s.glitter && s.life < 0.65 ? Math.random() : 0.9);
        f2.strokeStyle = s.colour;
        f2.lineWidth = s.size;
        f2.beginPath();
        f2.moveTo(x, y);
        f2.lineTo(s.x, s.y);
        f2.stroke();
        return true;
      });
      if (now.current.quietly) cutOut(dt);
      f2.globalAlpha = 1;
    };

    resize();
    window.addEventListener('resize', resize);
    const loop = (at: number) => {
      // A tab that was hidden carries on where it was.
      draw(Math.min(0.05, (at - last) / 1000));
      last = at;
      frame = requestAnimationFrame(loop);
    };
    if (!calm) frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const [top, middle, horizon] = look.sky;
  return (
    <div className="ny-sky" style={{ '--sky-top': top, '--sky-middle': middle, '--sky-horizon': horizon } as CSSProperties} aria-hidden>
      <canvas ref={canvas} />
      <canvas ref={fire} />
    </div>
  );
}
