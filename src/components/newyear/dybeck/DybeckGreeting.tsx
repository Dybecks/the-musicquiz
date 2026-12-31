import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useT } from '../../../i18n';
import left from './left.webp';
import right from './right.webp';
import { toot } from './toot';

type Side = 'left' | 'right';

/** Where things go on each head, in the pixels of its picture. */
const HEADS = {
  left: { src: left, width: 383, eyes: [[82, 292], [212, 260]], mouth: [142, 456], hat: [196, 62], tilt: -9, lens: 57, pitch: 1 },
  right: { src: right, width: 378, eyes: [[48, 296], [157, 278]], mouth: [96, 440], hat: [186, 58], tilt: 5, lens: 52, pitch: 1.26 },
} as const;

/** When the blowers go, in ms after the welcome came up: one, the other, then both. */
const TOOTS: [number, Side[]][] = [[2300, ['left']], [3700, ['right']], [5200, ['left', 'right']]];

const STAR = Array.from({ length: 10 }, (_, i) => {
  const a = (i * Math.PI) / 5 - Math.PI / 2;
  const r = i % 2 ? 0.62 : 1.22;
  return `${(Math.cos(a) * r).toFixed(3)},${(Math.sin(a) * r).toFixed(3)}`;
}).join(' ');

function Head({ side, blow, onBlow }: { side: Side; blow: number; onBlow: () => void }) {
  const t = useT().newYear;
  const { src, width, eyes, mouth, hat, tilt, lens } = HEADS[side];
  const [[x1, y1], [x2, y2]] = eyes;
  const slope = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  const id = `dy-${side}`;
  const stripes = side === 'left' ? ['#ff4f86', '#ffe08a'] : ['#35c9f0', '#ffffff'];
  return (
    <button className={`dy-head dy-${side}`} aria-label={t.blow} onClick={onBlow}>
      <svg viewBox={`0 0 ${width} 560`} aria-hidden>
        <defs>
          <pattern id={`${id}-hat`} width="46" height="46" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
            <rect width="46" height="46" fill={side === 'left' ? '#6b3df5' : '#e5304f'} />
            <rect width="18" height="46" fill={side === 'left' ? '#ffd34d' : '#fff3d6'} />
          </pattern>
          <pattern id={`${id}-roll`} width="34" height="34" patternUnits="userSpaceOnUse">
            <rect width="34" height="34" fill={stripes[0]} />
            <rect width="17" height="34" fill={stripes[1]} />
          </pattern>
          <linearGradient id={`${id}-shade`} x1="0" x2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
            <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.38" />
          </linearGradient>
        </defs>
        <image href={src} width={width} height="560" />

        <g transform={`translate(${hat[0]} ${hat[1]}) rotate(${tilt})`}>
          <path d="M-128 18 L0 -232 L128 18 Q0 62 -128 18Z" fill={`url(#${id}-hat)`} />
          <path d="M-128 18 L0 -232 L128 18 Q0 62 -128 18Z" fill={`url(#${id}-shade)`} />
          <path d="M-134 16 Q0 66 134 16" fill="none" stroke="#fff" strokeWidth="20" strokeLinecap="round" strokeDasharray="1 19" />
          <g className="dy-pompom">
            {Array.from({ length: 14 }, (_, i) => (
              <line key={i} x1="0" y1="-232" x2={Math.cos((i * Math.PI) / 7) * 38} y2={-232 + Math.sin((i * Math.PI) / 7) * 38} stroke={i % 2 ? '#fff' : '#ffd34d'} strokeWidth="9" strokeLinecap="round" />
            ))}
          </g>
        </g>

        {side === 'left' ? (
          <g fill="rgb(255 224 138 / 0.14)" stroke="#ffd34d" strokeWidth="13">
            <circle cx={x1} cy={y1} r={lens} />
            <circle cx={x2} cy={y2} r={lens} />
            <path d={`M${x1 + lens} ${y1 - 14} Q${(x1 + x2) / 2} ${(y1 + y2) / 2 - 30} ${x2 - lens} ${y2 + 8}`} fill="none" />
            <path d={`M${x2 + lens} ${y2 - 8} L352 262`} fill="none" />
            <g className="dy-year" fill="#ffd34d" stroke="#5a2f00" strokeWidth="5" paintOrder="stroke" textAnchor="middle" fontSize="86">
              <text transform={`translate(${x1} ${y1 - lens + 8}) rotate(${slope})`}>20</text>
              <text transform={`translate(${x2} ${y2 - lens + 8}) rotate(${slope})`}>27</text>
            </g>
          </g>
        ) : (
          <g fill="rgb(255 111 175 / 0.2)" stroke="#ff6fb1" strokeWidth="13" strokeLinejoin="round">
            <path d={`M${x1 + 30} ${y1 - 4} L${x2 - 30} ${y2 - 2} M${x2 + 48} ${y2 - 16} L330 290`} fill="none" />
            {eyes.map(([x, y]) => (
              <polygon key={x} points={STAR} transform={`translate(${x} ${y}) rotate(${slope}) scale(${lens})`} strokeWidth={13 / lens} />
            ))}
          </g>
        )}

        <g key={blow} className={`dy-blower ${blow ? 'blowing' : ''}`} transform={`translate(${mouth[0]} ${mouth[1]}) rotate(${side === 'left' ? 4 : 6})`}>
          <g className="dy-tube">
            <rect x="-300" y="-17" width="262" height="34" rx="6" fill={`url(#${id}-roll)`} />
            <rect x="-300" y="2" width="262" height="15" fill="#000" opacity="0.16" />
          </g>
          <g className="dy-coil">
            <circle cx="-50" cy="6" r="34" fill={stripes[0]} />
            <path d="M-50 6 m0 -4 a8 8 0 1 1 -9 9 a17 17 0 1 0 17 -21 a26 26 0 1 0 14 32" fill="none" stroke={stripes[1]} strokeWidth="8" strokeLinecap="round" />
          </g>
          <path d="M8 -11 L-40 -18 L-40 18 L8 11Z" fill="#fff3d6" stroke="#c99a2e" strokeWidth="4" />
        </g>
      </svg>
    </button>
  );
}

/**
 * Two hosts in party hats around the QR code. Their blowers roll out by themselves at first, and
 * with a tap after that. `silent`: no sound until someone taps, for a room full of phones.
 */
export default function DybeckGreeting({ children, silent = false }: { children?: ReactNode; silent?: boolean }) {
  const t = useT().newYear;
  const [blown, setBlown] = useState({ left: 0, right: 0 });
  const blow = useCallback((side: Side, sound = true) => {
    setBlown((b) => ({ ...b, [side]: b[side] + 1 }));
    if (sound) toot(HEADS[side].pitch);
  }, []);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const timers = TOOTS.map(([ms, sides]) => setTimeout(() => sides.forEach((side) => blow(side, !silent)), ms));
    return () => timers.forEach(clearTimeout);
  }, [blow, silent]);
  return (
    <figure className="dy">
      <div>
        <Head side="left" blow={blown.left} onBlow={() => blow('left')} />
        {children}
        <Head side="right" blow={blown.right} onBlow={() => blow('right')} />
      </div>
      <figcaption>{t.dybeck}</figcaption>
    </figure>
  );
}
