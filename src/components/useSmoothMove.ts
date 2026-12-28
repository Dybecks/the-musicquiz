import { useLayoutEffect, useRef, type RefObject } from 'react';

const MOVE: KeyframeAnimationOptions = { duration: 650, easing: 'cubic-bezier(0.22, 0.8, 0.25, 1)' };
const FADE: KeyframeAnimationOptions = { duration: 300, easing: 'ease-out' };

/** What moves on the TV screen when the answer comes, and when the next song starts. */
const PARTS = { video: '.tv-screen', turn: '.board-main', boards: '.tv-boards-place' } as const;
type Rects = Partial<Record<keyof typeof PARTS, DOMRect>> & { boardsStayed?: boolean };

function measure(game: HTMLElement | null): Rects {
  const rects: Rects = {};
  for (const [name, selector] of Object.entries(PARTS) as [keyof typeof PARTS, string][]) {
    const rect = game?.querySelector(selector)?.getBoundingClientRect();
    if (rect?.width && rect.height) rects[name] = rect;
  }
  const boards = game?.querySelector(PARTS.boards);
  rects.boardsStayed = !!boards && getComputedStyle(boards).visibility !== 'hidden';
  return rects;
}

/**
 * The TV screen changes places when every team has answered: the answer takes the
 * timelines' place beside the video. Everything glides from where it was instead of
 * jumping: the video grows or shrinks, the turn slides over, the timelines fade.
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
    const boards = game.querySelector<HTMLElement>(PARTS.boards);
    if (answer && from.boards && boards) {
      // Out of the way of the answer, but kept in place while it fades (styles.css).
      for (const side of ['left', 'top', 'width', 'height'] as const) boards.style.setProperty(`--was-${side}`, `${from.boards[side]}px`);
    }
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
    // On a narrow screen the timelines stay where they are, below the answer.
    const gone = !!boards && getComputedStyle(boards).visibility === 'hidden';
    if (answer && gone) play(PARTS.boards, [{ opacity: 1, visibility: 'visible' }, { opacity: 0, visibility: 'visible' }], FADE);
    else if (!answer && !from.boardsStayed) play(PARTS.boards, [{ opacity: 0 }, { opacity: 1 }], MOVE);
    return () => running.forEach((a) => a.cancel());
  }, [main, on, answer]);
}
