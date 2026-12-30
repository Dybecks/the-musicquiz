import { useEffect, useState } from 'react';
import { useT } from '../i18n';
import type { VerdictVotes } from '../multiplayer/protocol';

/** How long the verdict waits after a buzz, in seconds. */
const VERDICT_WAIT = 3;

/**
 * Mode 'buzz': right or wrong, for whoever judges the answer. They come up where
 * the buzzer was, so for the first seconds they can't be pressed: someone just too
 * late to buzz would otherwise give a verdict by mistake. Counts from when this
 * screen shows them, so a slow connection or another clock doesn't shorten the wait.
 * With `votes` it is a vote that most of the judges decide: `mine` is this one's, which can be changed.
 */
export function VerdictButtons({ onJudge, votes, mine }: { onJudge: (right: boolean) => void; votes?: VerdictVotes; mine?: boolean }) {
  const tm = useT().modes;
  const [left, setLeft] = useState(VERDICT_WAIT);
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  /** Several judge: only the button voted for is lit. */
  const voting = !!votes && votes.total > 1;
  const waiting = left > 0;
  const count = waiting ? ` (${left})` : '';
  return (
    <>
      <button className={`${!voting || mine === true ? 'primary' : 'ghost'} big`} aria-pressed={voting ? mine === true : undefined} disabled={waiting} onClick={() => onJudge(true)}>
        {tm.buzzRight}
        {count}
      </button>
      <button className={`${voting && mine === false ? 'primary' : 'ghost'} big`} aria-pressed={voting ? mine === false : undefined} disabled={waiting} onClick={() => onJudge(false)}>
        {tm.buzzWrong}
        {count}
      </button>
      {voting && <VerdictStatus votes={votes} />}
    </>
  );
}

/** Mode 'buzz': how the vote on the answer stands, and what it takes. */
export function VerdictStatus({ votes }: { votes: VerdictVotes }) {
  const tm = useT().modes;
  return (
    <p className={`verdict-status ${votes.tie ? 'tie' : ''}`}>
      <strong>{tm.verdictCount(votes.right, votes.wrong)}</strong> {votes.tie ? tm.verdictTie : tm.verdictNeeded(votes.needed, votes.total)}
    </p>
  );
}
