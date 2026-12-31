/**
 * The moving backgrounds, drawn on one small canvas that is stretched over the screen:
 * soft shapes don't need every pixel, and it keeps phones cool. The colours stay dark
 * enough for the texts that stand right on them.
 */
export interface Scene {
  /** Screen pixels per canvas pixel. */
  coarse: number;
  /** Makes what one size of canvas needs, and gives back the function that draws it at a time in seconds. */
  prepare: (c: CanvasRenderingContext2D, w: number, h: number) => (t: number) => void;
}

type Rgb = readonly [number, number, number];
const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const rgba = ([r, g, b]: Rgb, a: number) => `rgb(${r} ${g} ${b} / ${a})`;
/** The same "random" number every time for the same seed, so a turned phone keeps its picture. */
export const seeded = (n: number) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Wax that is warmed at the bottom, rises, cools and sinks: blobs whose fields melt together. */
const lava: Scene = {
  coarse: 6,
  prepare(c, w, h) {
    const image = c.createImageData(w, h);
    const px = image.data;
    const wide = w > h;
    const unit = Math.sqrt(w * h);
    const blobs = Array.from({ length: wide ? 10 : 7 }, (_, i) => ({
      r: unit * mix(0.055, 0.115, seeded(i)) * (wide ? 0.95 : 1),
      home: (i + 0.5 + (seeded(i + 20) - 0.5) * 0.7) / (wide ? 10 : 7),
      period: mix(34, 62, seeded(i + 40)),
      phase: seeded(i + 60) * 6.283,
      sway: mix(0.02, 0.07, seeded(i + 80)),
      x: 0,
      y: 0,
      r2: 0,
    }));
    return (t) => {
      for (const b of blobs) {
        const a = (t / b.period) * 6.283 + b.phase;
        b.x = w * (b.home + b.sway * Math.sin(a * 0.7 + b.phase * 3));
        // Lingers at the top and in the pool at the bottom, as the wax does.
        b.y = h * (0.52 - 0.6 * Math.sin(a + 0.35 * Math.sin(a)));
        b.r2 = (b.r * (1 + 0.1 * Math.sin(a * 2.3))) ** 2;
      }
      const pool = unit * 0.05;
      const waves = Array.from({ length: w }, (_, x) => 1 + 0.5 * Math.sin((x / unit) * 9 + t * 0.12));
      for (let y = 0, p = 0; y < h; y++) {
        const down = y / h;
        // The lamp's own light, from below.
        const glow = down * down;
        const back: Rgb = [mix(24, 74, glow), mix(15, 20, glow), mix(48, 52, glow)];
        // The wax: hot at the bottom, violet at the top.
        const k = clamp(down * 1.15 - 0.05);
        const wax: Rgb = [mix(104, 196, k), mix(28, 48, k), mix(134, 44, k)];
        const under = h + pool * 0.6 - y;
        const floor = (pool * pool) / (under * under);
        for (let x = 0; x < w; x++, p += 4) {
          let f = floor * waves[x];
          let gx = 0;
          let gy = (2 * floor) / under;
          for (const b of blobs) {
            const dx = x - b.x;
            const dy = y - b.y;
            const d2 = dx * dx + dy * dy + 1;
            const s = b.r2 / d2;
            f += s;
            const g = (-2 * s) / d2;
            gx += g * dx;
            gy += g * dy;
          }
          const slope = Math.sqrt(gx * gx + gy * gy) + 1e-6;
          const inside = clamp((f - 1) / slope / 1.7 + 0.5);
          // Lit from below: the underside of a blob is brighter than its top.
          const light = 0.72 + 0.3 * clamp(0.5 - (gy / (slope + 9 / unit)) * 0.8 * clamp(1.6 / f) ** 2);
          // A little of the wax's colour in the liquid around it.
          const halo = clamp(f - 0.25) * 0.3;
          for (let i = 0; i < 3; i++) {
            const liquid = mix(back[i], wax[i] * 0.7, halo);
            px[p + i] = mix(liquid, wax[i] * light, inside);
          }
          px[p + 3] = 255;
        }
      }
      c.putImageData(image, 0, 0);
    };
  },
};

/** Curtains of light over a dark sky. */
const aurora: Scene = {
  coarse: 5,
  prepare(c, w, h) {
    const image = c.createImageData(w, h);
    const px = image.data;
    const curtains = [
      { base: 0.5, tall: 0.42, speed: 1, strength: 0.95, low: [40, 178, 120], high: [92, 52, 170] },
      { base: 0.68, tall: 0.34, speed: -0.7, strength: 0.75, low: [30, 150, 140], high: [130, 44, 140] },
      { base: 0.36, tall: 0.3, speed: 1.4, strength: 0.5, low: [70, 170, 90], high: [60, 60, 170] },
    ];
    const stretch = w > h ? 1 : 0.55;
    return (t) => {
      for (let y = 0, p = 0; y < h; y++) {
        const down = y / h;
        for (let x = 0; x < w; x++, p += 4) {
          px[p] = mix(8, 22, down);
          px[p + 1] = mix(10, 22, down);
          px[p + 2] = mix(34, 52, down);
          px[p + 3] = 255;
        }
      }
      for (const [n, one] of curtains.entries()) {
        const s = t * 0.09 * one.speed;
        for (let x = 0; x < w; x++) {
          const u = (x / w) * stretch * 6.283;
          const foot = h * (one.base + 0.09 * Math.sin(u * 0.9 + s * 1.7 + n * 2) + 0.045 * Math.sin(u * 2.3 - s * 2.6 + n));
          const rays = 0.72 + 0.16 * Math.sin(u * 11 + s * 9 + 3 * Math.sin(u * 2 + s)) + 0.12 * Math.sin(u * 23 - s * 12);
          const power = one.strength * rays * clamp(0.55 + 0.6 * Math.sin(u * 0.8 - s * 1.3 + n * 2.4));
          if (power < 0.02) continue;
          const tall = h * one.tall * (0.8 + 0.3 * Math.sin(u * 1.7 + s * 2));
          const from = Math.max(0, Math.floor(foot - tall * 1.4));
          const to = Math.min(h, Math.ceil(foot + h * 0.07));
          for (let y = from; y < to; y++) {
            const up = (foot - y) / tall;
            // A clear lower edge, and a long fade upwards.
            const a = power * (up < 0 ? clamp(1 + (up * tall) / (h * 0.07)) ** 2 : clamp(1 - up / 1.4) ** 2.2);
            const k = clamp(up * 1.3);
            const p = (y * w + x) * 4;
            for (let i = 0; i < 3; i++) px[p + i] = Math.min(255, px[p + i] + mix(one.low[i], one.high[i], k) * a * 0.72);
          }
        }
      }
      c.putImageData(image, 0, 0);
    };
  },
};

/** The spots of a mirror ball, wandering over the walls. */
const disco: Scene = {
  coarse: 2,
  prepare(c, w, h) {
    const colours: Rgb[] = [[255, 79, 139], [255, 193, 69], [96, 170, 255], [190, 110, 255]];
    const sprites = colours.map((colour) => {
      const one = document.createElement('canvas');
      one.width = one.height = 64;
      const s = one.getContext('2d')!;
      const soft = s.createRadialGradient(32, 32, 8, 32, 32, 31);
      soft.addColorStop(0, rgba(colour, 1));
      soft.addColorStop(0.55, rgba(colour, 0.85));
      soft.addColorStop(1, rgba(colour, 0));
      s.fillStyle = soft;
      s.fillRect(0, 0, 64, 64);
      return one;
    });
    const back = c.createRadialGradient(w / 2, -h * 0.1, 0, w / 2, -h * 0.1, Math.hypot(w, h));
    back.addColorStop(0, '#2c1b4e');
    back.addColorStop(0.55, '#181330');
    back.addColorStop(1, '#0f0d1c');
    const size = Math.sqrt(w * h) * 0.042;
    const rows = w > h ? 8 : 13;
    return (t) => {
      c.globalAlpha = 1;
      c.fillStyle = back;
      c.fillRect(0, 0, w, h);
      c.globalCompositeOperation = 'lighter';
      for (let row = 0; row < rows; row++) {
        const around = 20;
        const y = ((row + 0.5) / rows) * h * 1.06 - h * 0.03;
        for (let i = 0; i < around; i++) {
          // Around the ball; the half that points away from us isn't seen.
          const a = (((i + (row % 2) / 2 + seeded(row * 31 + i) * 0.35) / around) * 6.283 + t * 0.07) % 6.283;
          const front = Math.cos(a);
          if (front < 0.12) continue;
          const x = w / 2 + Math.tan(a) * Math.max(w, h * 0.8) * 0.3;
          if (x < -w * 0.1 || x > w * 1.1) continue;
          // The further out on the wall, the longer the spot.
          const long = Math.min(2.2, 1 / front);
          const n = row * around + i;
          c.globalAlpha = (0.2 + 0.22 * seeded(n)) * (0.75 + 0.25 * Math.sin(t * (0.5 + seeded(n + 7)) + n));
          const s = size * (0.75 + 0.5 * seeded(n + 3));
          c.drawImage(sprites[(row + i * 3) % sprites.length], x - (s * long) / 2, y + (y - h / 2) * 0.12 * (long - 1) - s / 2, s * long, s);
        }
      }
      c.globalCompositeOperation = 'source-over';
    };
  },
};

/** Bars that dance from the bottom of the screen, as on an old stereo. They don't listen to the music. */
const bars: Scene = {
  coarse: 1.5,
  prepare(c, w, h) {
    const count = w > h ? 36 : 15;
    const step = w / count;
    const led = step * (w > h ? 0.3 : 0.36);
    const most = Math.floor((h * 0.62) / led);
    const back = c.createLinearGradient(0, 0, 0, h);
    back.addColorStop(0, '#171329');
    back.addColorStop(1, '#251638');
    const colour = c.createLinearGradient(0, h, 0, h * 0.38);
    colour.addColorStop(0, '#8a2a66');
    colour.addColorStop(0.5, '#a43c50');
    colour.addColorStop(1, '#a8743a');
    return (t) => {
      c.globalAlpha = 1;
      c.fillStyle = back;
      c.fillRect(0, 0, w, h);
      c.fillStyle = colour;
      // About 100 beats a minute, softened: a dance floor, not a strobe.
      const beat = Math.pow(0.5 + 0.5 * Math.sin(t * 5.2), 3);
      for (let i = 0; i < count; i++) {
        const u = i / count;
        const wave = 0.5 + 0.5 * Math.sin(u * 9 + t * 0.7) * Math.sin(u * 4.3 - t * 0.43);
        const own = 0.5 + 0.5 * Math.sin(t * (1.6 + 2.2 * seeded(i)) + seeded(i + 50) * 6.283);
        const level = clamp(0.1 + 0.44 * wave + 0.26 * own + 0.2 * beat * (1 - u));
        const lit = Math.max(1, level * most);
        for (let n = 0; n < lit; n++) {
          c.globalAlpha = 0.62 * Math.min(1, lit - n);
          c.fillRect(i * step + step * 0.12, h - (n + 1) * led, step * 0.76, led * 0.68);
        }
      }
    };
  },
};

/** Flying slowly through the stars. */
const stars: Scene = {
  coarse: 1,
  prepare(c, w, h) {
    const reach = Math.hypot(w, h) / 2;
    const back = c.createRadialGradient(w * 0.3, h * 0.25, 0, w * 0.3, h * 0.25, reach * 1.7);
    back.addColorStop(0, '#33205e');
    back.addColorStop(0.45, '#191a42');
    back.addColorStop(1, '#0b0c1e');
    const all = Array.from({ length: w < 700 ? 170 : 380 }, (_, i) => ({ a: seeded(i) * 6.283, d: Math.sqrt(seeded(i + 300)), z: seeded(i + 600), blink: 0.5 + seeded(i + 900) * 1.6, colour: ['#ffffff', '#ffffff', '#cfe0ff', '#ffe3b8', '#ffc2dc'][i % 5] }));
    return (t) => {
      c.globalAlpha = 1;
      c.fillStyle = back;
      c.fillRect(0, 0, w, h);
      for (const s of all) {
        const z = 1 - ((s.z + t * 0.016) % 1);
        const away = (s.d * 0.42 * reach) / (z + 0.06);
        const x = w / 2 + Math.cos(s.a) * away;
        const y = h * 0.45 + Math.sin(s.a) * away;
        if (x < -4 || y < -4 || x > w + 4 || y > h + 4) continue;
        c.globalAlpha = clamp((1 - z) * 3) * (0.7 + 0.3 * Math.sin(t * s.blink + s.a * 9));
        c.fillStyle = s.colour;
        c.beginPath();
        c.arc(x, y, 0.9 + 2.1 * (1 - z) ** 2, 0, 7);
        c.fill();
      }
      // Now and then a shooting star.
      const turn = Math.floor(t / 9);
      const k = (t / 9 - turn) * 9;
      if (k < 1.1) {
        const x = w * mix(0.1, 0.7, seeded(turn)) + k * reach * 0.8;
        const y = h * mix(0.04, 0.35, seeded(turn + 0.5)) + k * reach * 0.3;
        const tail = c.createLinearGradient(x, y, x - reach * 0.24, y - reach * 0.09);
        tail.addColorStop(0, '#fff');
        tail.addColorStop(1, 'transparent');
        c.globalAlpha = 0.85 * Math.sin((k / 1.1) * Math.PI);
        c.strokeStyle = tail;
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x - reach * 0.24, y - reach * 0.09);
        c.stroke();
      }
    };
  },
};

/** Records that turn slowly, some of them half outside the screen. */
const vinyl: Scene = {
  coarse: 1.5,
  prepare(c, w, h) {
    const back = c.createLinearGradient(0, 0, w, h);
    back.addColorStop(0, '#35204f');
    back.addColorStop(0.55, '#221a3a');
    back.addColorStop(1, '#3d1c38');
    const unit = Math.sqrt(w * h);
    const labels = ['#b83a68', '#8f5f22', '#266a70', '#6a45b0', '#a5482f'];
    // Placed by hand: along the edges and in the corners, where the pages leave the most room.
    const places = w > h
      ? [[0.03, 0.2, 0.24], [0.96, 0.12, 0.19], [0.99, 0.72, 0.27], [0.14, 0.93, 0.21], [0.52, 1, 0.2], [0.5, 0.08, 0.13]]
      : [[0.05, 0.1, 0.24], [1, 0.27, 0.22], [0, 0.52, 0.2], [0.98, 0.72, 0.27], [0.16, 0.95, 0.24]];
    const discs = places.map(([x, y, r], i) => {
      const size = unit * r;
      const one = document.createElement('canvas');
      one.width = one.height = Math.ceil(size * 2);
      const s = one.getContext('2d')!;
      s.translate(size, size);
      const ring = (radius: number, fill: string) => {
        s.fillStyle = fill;
        s.beginPath();
        s.arc(0, 0, radius, 0, 7);
        s.fill();
      };
      ring(size, '#0d0b14');
      s.lineWidth = 1;
      for (let g = size * 0.42; g < size * 0.97; g += Math.max(2.5, size * 0.03)) {
        s.strokeStyle = `rgb(255 255 255 / ${0.035 + 0.05 * seeded(g + i)})`;
        s.beginPath();
        s.arc(0, 0, g, 0, 7);
        s.stroke();
      }
      ring(size * 0.36, labels[i % labels.length]);
      // The print on the label shows that it turns.
      s.fillStyle = 'rgb(255 255 255 / 0.32)';
      s.fillRect(-size * 0.2, -size * 0.23, size * 0.4, size * 0.05);
      s.fillRect(-size * 0.13, -size * 0.15, size * 0.26, size * 0.03);
      s.fillStyle = 'rgb(0 0 0 / 0.25)';
      s.beginPath();
      s.arc(0, 0, size * 0.36, 0.35, Math.PI - 0.35);
      s.fill();
      ring(size * 0.035, '#0d0b14');
      return { x, y, size, one, speed: (i % 2 ? 1 : 1.25) * 0.42, phase: seeded(i) * 6.283 };
    });
    return (t) => {
      c.globalAlpha = 1;
      c.fillStyle = back;
      c.fillRect(0, 0, w, h);
      for (const d of discs) {
        const x = w * d.x + Math.sin(t * 0.09 + d.phase) * unit * 0.025;
        const y = h * d.y + Math.cos(t * 0.075 + d.phase) * unit * 0.025;
        c.save();
        c.translate(x, y);
        c.save();
        c.rotate(t * d.speed + d.phase);
        c.drawImage(d.one, -d.size, -d.size);
        c.restore();
        // The light on the grooves stays where the lamp is.
        c.fillStyle = 'rgb(255 255 255 / 0.05)';
        for (const [from, wide] of [[-0.95, 0.42], [-0.86, 0.22], [2.19, 0.42], [2.28, 0.22]]) {
          c.beginPath();
          c.arc(0, 0, d.size * 0.97, from, from + wide);
          c.arc(0, 0, d.size * 0.38, from + wide, from, true);
          c.fill();
        }
        c.restore();
      }
    };
  },
};

/** A drive towards a city in the eighties: a striped sun, a skyline and a grid of light. */
const neon: Scene = {
  coarse: 1.5,
  prepare(c, w, h) {
    const wide = w > h;
    const far = Math.round(h * (wide ? 0.6 : 0.58));
    const sky = c.createLinearGradient(0, 0, 0, far);
    sky.addColorStop(0, '#0f0b26');
    sky.addColorStop(0.6, '#2a124c');
    sky.addColorStop(1, '#5c1c5e');
    const ground = c.createLinearGradient(0, far, 0, h);
    ground.addColorStop(0, '#35103f');
    ground.addColorStop(0.5, '#150a26');
    ground.addColorStop(1, '#100820');
    const r = wide ? h * 0.36 : w * 0.38;
    const middle = far - r * 0.42;
    const sun = c.createLinearGradient(0, middle - r, 0, far);
    sun.addColorStop(0, '#93532a');
    sun.addColorStop(0.55, '#a83458');
    sun.addColorStop(1, '#8a2478');
    // The houses, the tallest beside the sun.
    const houses: { x: number; wide: number; tall: number; lit: number[] }[] = [];
    const step = w / (wide ? 34 : 15);
    for (let i = 0, x = 0; x < w; i++) {
      const size = step * (0.7 + 0.8 * seeded(i));
      const side = Math.abs((x + size / 2) / w - 0.5) * 2;
      houses.push({ x, wide: size, tall: h * (0.035 + 0.13 * seeded(i + 40) * (side > (wide ? 0.4 : 0.7) ? 1 : 0.35)), lit: Array.from({ length: 6 }, (_, n) => seeded(i * 9 + n + 80)) });
      x += size;
    }
    const line = '#c23f9c';
    return (t) => {
      c.globalAlpha = 1;
      c.fillStyle = sky;
      c.fillRect(0, 0, w, far);
      c.fillStyle = sun;
      c.beginPath();
      c.arc(w / 2, middle, r, 0, 7);
      c.fill();
      // Stripes that sink through the sun, thicker further down.
      c.fillStyle = sky;
      for (let i = 0; i < 7; i++) {
        const k = (i + ((t * 0.12) % 1)) / 7;
        c.fillRect(w / 2 - r, middle - r * 0.1 + k * r * 0.6, r * 2, r * 0.075 * k + 0.5);
      }
      c.fillStyle = '#130a26';
      for (const b of houses) c.fillRect(b.x, far - b.tall, b.wide + 1, b.tall);
      c.fillStyle = '#d9a24a';
      for (const [n, b] of houses.entries()) {
        for (const [i, seed] of b.lit.entries()) {
          if (seed < 0.35) continue;
          const y = far - b.tall * (0.88 - Math.floor(i / 2) * 0.27);
          c.globalAlpha = 0.5 * (Math.sin(t * 0.25 * (0.5 + seed) + n * 5 + i * 2) > -0.6 ? 1 : 0.15);
          c.fillRect(b.x + b.wide * (i % 2 ? 0.6 : 0.2), y, b.wide * 0.2, Math.max(1.5, h * 0.006));
        }
      }
      c.globalAlpha = 1;
      c.fillStyle = ground;
      c.fillRect(0, far, w, h - far);
      c.strokeStyle = line;
      c.lineWidth = 1.3;
      const deep = h - far;
      for (let i = 0; i < 15; i++) {
        // Even steps in the distance, seen from just above the road.
        const z = i + 1 - ((t * 0.5) % 1);
        const y = far + deep / (z * 0.75 + 0.25);
        if (y > h + 2) continue;
        c.globalAlpha = 0.6 * clamp((y - far) / (deep * 0.35) + 0.12);
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(w, y);
        c.stroke();
      }
      c.globalAlpha = 0.34;
      c.beginPath();
      const lanes = wide ? 26 : 16;
      for (let i = -lanes; i <= lanes; i++) {
        c.moveTo(w / 2 + i * w * 0.028, far);
        c.lineTo(w / 2 + i * w * (wide ? 0.15 : 0.28), h);
      }
      c.stroke();
      c.globalAlpha = 0.9;
      c.fillStyle = line;
      c.fillRect(0, far - 1, w, 1.6);
      c.globalAlpha = 1;
    };
  },
};

/** Paper that tumbles down, as after a win. */
const confetti: Scene = {
  coarse: 1.5,
  prepare(c, w, h) {
    const back = c.createRadialGradient(w / 2, 0, 0, w / 2, 0, Math.hypot(w, h));
    back.addColorStop(0, '#38215f');
    back.addColorStop(0.6, '#1c1638');
    back.addColorStop(1, '#141024');
    const colours = ['#d8447a', '#cf9a34', '#3f9fc4', '#8f5fd8', '#3fae84', '#d0633f'];
    const size = Math.max(5, Math.sqrt(w * h) * 0.0125);
    const all = Array.from({ length: w > h ? 90 : 48 }, (_, i) => ({ x: seeded(i), y: seeded(i + 200), z: 0.5 + 0.7 * seeded(i + 400), spin: 0.8 + 1.6 * seeded(i + 600), turn: seeded(i + 800) * 6.283, long: 1.3 + seeded(i + 900), round: i % 6 === 0, colour: colours[i % colours.length] }));
    return (t) => {
      c.globalAlpha = 1;
      c.fillStyle = back;
      c.fillRect(0, 0, w, h);
      for (const p of all) {
        const y = ((p.y + (t * 0.035 * p.z)) % 1) * (h + size * 6) - size * 3;
        const x = p.x * w + Math.sin(t * 0.6 * p.z + p.turn) * size * 3.5;
        // The paper flips over: it narrows to its edge, and its back is darker.
        const flip = Math.cos(t * p.spin + p.turn);
        c.save();
        c.translate(x, y);
        c.rotate(p.turn + Math.sin(t * 0.5 * p.spin + p.turn) * 0.9);
        c.scale(1, Math.max(0.08, Math.abs(flip)));
        c.globalAlpha = (flip > 0 ? 0.62 : 0.36) * (0.55 + 0.4 * p.z);
        c.fillStyle = p.colour;
        const s = size * p.z;
        c.beginPath();
        if (p.round) c.arc(0, 0, s * 0.75, 0, 7);
        else c.rect(-s * 0.55, (-s * p.long) / 2, s * 1.1, s * p.long);
        c.fill();
        c.restore();
      }
      c.globalAlpha = 1;
    };
  },
};

/** Soap bubbles on their way up. */
const bubbles: Scene = {
  coarse: 1.5,
  prepare(c, w, h) {
    const back = c.createLinearGradient(0, 0, 0, h);
    back.addColorStop(0, '#1a1440');
    back.addColorStop(0.55, '#15264e');
    back.addColorStop(1, '#123c54');
    const unit = Math.sqrt(w * h);
    // One bubble per tint, drawn once and stretched to each size.
    const sprites = ([[255, 120, 190], [110, 200, 255], [150, 255, 220], [200, 150, 255]] as Rgb[]).map((tint, i) => {
      const one = document.createElement('canvas');
      one.width = one.height = 256;
      const s = one.getContext('2d')!;
      const skin = s.createRadialGradient(128, 128, 60, 128, 128, 124);
      skin.addColorStop(0, rgba(tint, 0.03));
      skin.addColorStop(0.75, rgba(tint, 0.14));
      skin.addColorStop(0.95, rgba(tint, 0.5));
      skin.addColorStop(1, rgba(tint, 0));
      s.fillStyle = skin;
      s.fillRect(0, 0, 256, 256);
      // The window that shines in it, and its echo on the other side.
      s.lineCap = 'round';
      s.strokeStyle = 'rgb(255 255 255 / 0.75)';
      s.lineWidth = 9;
      s.beginPath();
      s.arc(128, 128, 96, 3.5 + i * 0.1, 4.25 + i * 0.1);
      s.stroke();
      s.strokeStyle = 'rgb(255 255 255 / 0.3)';
      s.lineWidth = 6;
      s.beginPath();
      s.arc(128, 128, 98, 0.45, 0.95);
      s.stroke();
      return one;
    });
    const all = Array.from({ length: w > h ? 30 : 18 }, (_, i) => ({ x: seeded(i), y: seeded(i + 100), r: unit * (0.014 + 0.062 * seeded(i + 300) ** 2), sway: seeded(i + 500) * 6.283 }));
    return (t) => {
      c.globalAlpha = 1;
      c.fillStyle = back;
      c.fillRect(0, 0, w, h);
      c.globalAlpha = 0.7;
      for (const [i, b] of all.entries()) {
        const speed = 0.02 + 0.03 * seeded(i + 700);
        const y = h + b.r * 2 - ((b.y + t * speed) % 1) * (h + b.r * 4);
        const x = b.x * w + Math.sin(t * 0.45 + b.sway) * unit * 0.022;
        // Wobbles a little, as soap does.
        const k = 1 + 0.035 * Math.sin(t * 1.7 + b.sway * 3);
        c.drawImage(sprites[i % sprites.length], x - b.r * k, y - b.r / k, b.r * 2 * k, (b.r * 2) / k);
      }
      c.globalAlpha = 1;
    };
  },
};

export const SCENES = { lava, aurora, disco, bars, stars, vinyl, neon, confetti, bubbles };
