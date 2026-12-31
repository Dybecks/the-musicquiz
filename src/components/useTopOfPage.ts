import { useLayoutEffect, useRef } from 'react';

/** Shows a new page from its top, however far down the one before was scrolled. `page` names the page. */
export function useTopOfPage(page: string) {
  useLayoutEffect(() => {
    // In braces: newer browsers return a promise from scrollTo, which React would take for a clean-up.
    window.scrollTo(0, 0);
  }, [page]);
}

/**
 * The same for a new song or turn, so nobody starts it down among the last one's cards, with the
 * name of the team out of sight. `turn` is null while there is nothing to answer: the answer
 * scrolls to itself.
 */
export function useTopOfTurn(turn: string | null) {
  const last = useRef(turn);
  useLayoutEffect(() => {
    if (turn === null || turn === last.current) return;
    last.current = turn;
    window.scrollTo(0, 0);
  }, [turn]);
}
