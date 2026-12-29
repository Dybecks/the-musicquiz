import { useEffect, useState } from 'react';
import { useT } from '../i18n';

/** Fills the whole screen with the game, without the browser's tabs and address bar. Left out where the browser can't. */
export function FullscreenButton() {
  const t = useT().tv;
  const [on, setOn] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    const follow = () => setOn(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', follow);
    return () => {
      document.removeEventListener('fullscreenchange', follow);
      // Without this button there may be no way out: a touch screen has no Esc key.
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);
  if (!document.fullscreenEnabled) return null;
  const toggle = () => void (on ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  return (
    <button className="link" onClick={toggle}>
      {on ? t.leaveFullscreen : t.fullscreen}
    </button>
  );
}
