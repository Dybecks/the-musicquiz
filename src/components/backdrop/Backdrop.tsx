import { useEffect, useRef } from 'react';
import { useT } from '../../i18n';
import { ChoiceChips } from '../ChoiceChips';
import { Sky } from '../newyear/Sky';
import { NIGHT } from '../newyear/skies';
import { BACKDROPS, setBackdrop, useBackdrop, useBackdropPick } from './choice';
import { SCENES, type Scene } from './scenes';

/** 30 pictures a second are enough for something this slow. */
const FRAME_MS = 1000 / 31;

function Moving({ scene }: { scene: Scene }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!;
    const c = el.getContext('2d', { alpha: false });
    if (!c) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let draw: (t: number) => void = () => {};
    let frame = 0;
    let last = 0;
    const show = () => draw(performance.now() / 1000);
    const resize = () => {
      const w = Math.max(1, Math.round(el.clientWidth / scene.coarse));
      const h = Math.max(1, Math.round(el.clientHeight / scene.coarse));
      if (w === el.width && h === el.height && last) return;
      el.width = w;
      el.height = h;
      draw = scene.prepare(c, w, h);
      last = 1;
      show();
    };
    resize();
    window.addEventListener('resize', resize);
    // The browser stops asking for pictures while the page is hidden.
    const loop = (at: number) => {
      if (at - last >= FRAME_MS - 4) {
        last = at;
        show();
      }
      frame = requestAnimationFrame(loop);
    };
    if (!still) frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, [scene]);
  return <canvas ref={canvas} />;
}

/** What moves behind the pages, as picked on this device. Only for the eye. */
export function Backdrop() {
  const kind = useBackdrop();
  if (kind === 'off') return null;
  return (
    <div className="backdrop" aria-hidden>
      {kind === 'fireworks' ? <Sky look={NIGHT} quiet /> : <Moving key={kind} scene={SCENES[kind]} />}
    </div>
  );
}

const OPTIONS = ['music', ...BACKDROPS] as const;

/** Which background, or none. */
export function BackdropChips() {
  const t = useT().backdrop;
  return (
    <>
      <ChoiceChips label={t.title} options={OPTIONS} value={useBackdropPick() ?? 'music'} onSelect={(k) => setBackdrop(k === 'music' ? null : k)} nameOf={(k) => (k === 'music' ? t.music : t.names[k])} />
      <p className="hint">{t.thisDevice}</p>
    </>
  );
}

/** At the bottom of the pages without a gear: folded, as it is seldom needed. */
export function BackdropFold() {
  const t = useT().backdrop;
  return (
    <details className="share-more backdrop-fold">
      <summary>{t.now(t.names[useBackdrop()])}</summary>
      <BackdropChips />
    </details>
  );
}
