import { useEffect } from 'react';

/** The page uses the whole width and bigger text while it is shown on a TV (`.on-tv` in styles.css). */
export function useTvPage(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    document.documentElement.classList.add('on-tv');
    return () => document.documentElement.classList.remove('on-tv');
  }, [on]);
}
