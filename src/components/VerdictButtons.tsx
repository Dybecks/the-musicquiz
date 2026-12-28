import { useEffect, useState } from 'react';
import { useT } from '../i18n';

/** How long the verdict waits after a buzz, in seconds. */
const VERDICT_WAIT = 3;

/**
 * Mode 'buzz': right or wrong, for whoever judges the answer. They come up where
 * the buzzer was, so for the first seconds they can't be pressed: someone just too
 * late to buzz would otherwise give a verdict by mistake. Counts from when this
 * screen shows them, so a slow connection or another clock doesn't shorten the wait.
 */
export function VerdictButtons({ onJudge }: { onJudge: (right: boolean) => void }) {
  const tm = useT().modes;
  const [left, setLeft] = useState(VERDICT_WAIT);
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  const waiting = left > 0;
  const count = waiting ? ` (${left})` : '';
  return (
    <>
      <button className="primary big" disabled={waiting} onClick={() => onJudge(true)}>
        {tm.buzzRight}
        {count}
      </button>
      <button className="ghost big" disabled={waiting} onClick={() => onJudge(false)}>
        {tm.buzzWrong}
        {count}
      </button>
    </>
  );
}
