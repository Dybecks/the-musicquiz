import { useLayoutEffect, useRef, type RefObject } from 'react';

const MOVE: KeyframeAnimationOptions = { duration: 650, easing: 'cubic-bezier(0.22, 0.8, 0.25, 1)' };

/** What moves on the TV screen when the answer comes, and when the next song starts. */
const PARTS = { video: '.tv-screen', turn: '.board-main', boards: '.tv-boards-place' } as const;
type Rects = Partial<Record<keyof typeof PARTS, DOMRect>>;

function measure(game: HTMLElement | null): Rects {
  const rects: Rects = {};
  for (const [name, selector] of Object.entries(PARTS) as [keyof typeof PARTS, string][]) {
    const rect = game?.querySelector(selector)?.getBoundingClientRect();
    if (rect?.width && rect.height) rects[name] = rect;
  }
  return rects;
}

/**
 * The TV screen changes places when every team has answered: the answer takes the
 * timelines' place beside the video. Everything glides from where it was instead of
 * jumping: the video grows or shrinks, the turn slides over, and the
 * timelines slide in small under the video.
 */
export function useSmoothMove(main: RefObject<HTMLElement | null>, on: boolean, answer: boolean) {
  const shown = useRef(answer);
  const before = useRef<Rects | null>(null);
  // Still the old page while rendering: this is where everything moves from.
  if (on && shown.current !== answer) before.current = measure(main.current);

  useLayoutEffect(() => {
    shown.current = answer;
    const from = before.current;
    before.current = null;
    const game = main.current;
    if (!on || !from || !game) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const to = measure(game);
    const running: Animation[] = [];
    const play = (selector: string, frames: Keyframe[], options: KeyframeAnimationOptions) => {
      const part = game.querySelector(selector);
      if (part?.animate) running.push(part.animate(frames, options));
    };
    if (from.video && to.video) {
      const { left, top, width } = to.video;
      play(PARTS.video, [{ transformOrigin: '0 0', transform: `translate(${from.video.left - left}px, ${from.video.top - top}px) scale(${from.video.width / width})` }, { transformOrigin: '0 0', transform: 'none' }], MOVE);
    }
    if (from.turn && to.turn)
      play(PARTS.turn, [{ opacity: 0, transform: `translate(${from.turn.left - to.turn.left}px, ${from.turn.top - to.turn.top}px)` }, { opacity: 1, offset: 0.35 }, { opacity: 1, transform: 'none' }], MOVE);
    // The timelines turn into the small ones under the video, and back. On a narrow screen they stay as they are.
    if (from.boards && to.boards && (from.boards.left !== to.boards.left || from.boards.width !== to.boards.width))
      play(PARTS.boards, [{ opacity: 0, transform: `translate(${from.boards.left - to.boards.left}px, ${from.boards.top - to.boards.top}px)` }, { opacity: 1, offset: 0.5 }, { opacity: 1, transform: 'none' }], MOVE);
    // Hidden while guessing: they come up from below with the answer.
    if (!from.boards && to.boards)
      play(PARTS.boards, [{ opacity: 0, transform: 'translateY(40px)' }, { opacity: 1, transform: 'none' }], MOVE);
    return () => running.forEach((a) => a.cancel());
  }, [main, on, answer]);
}
