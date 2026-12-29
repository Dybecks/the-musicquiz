import { useLayoutEffect } from 'react';

/** Shows a new page from its top, however far down the one before was scrolled. `page` names the page. */
export function useTopOfPage(page: string) {
  useLayoutEffect(() => {
    // In braces: newer browsers return a promise from scrollTo, which React would take for a clean-up.
    window.scrollTo(0, 0);
  }, [page]);
}
