import { useState } from 'react';
import { useT } from '../i18n';
import { Rich } from '../i18n/Rich';
import { Choice } from './Choice';
import { readStored } from '../lib/storage';
import { EveTitle } from './newyear/Eve';
import { isPartyDay } from './newyear/partyDays';

export const TARGET_KEY = 'mq.target';
/** Cards needed to win, as chosen last time. */
export const savedTarget = () => Number(readStored(TARGET_KEY)) || 10;

/** Two songs on a timeline, and the mystery song on its way in between: the game at a glance. */
const EXAMPLE = [
  { year: 1976, title: 'Dancing Queen', artist: 'ABBA' },
  { year: 1991, title: 'Smells Like Teen Spirit', artist: 'Nirvana' },
];
function StartExample() {
  const [before, after] = EXAMPLE.map((song) => (
    <div key={song.year} className="start-card">
      <span className="year">{song.year}</span>
      <span className="title">{song.title}</span>
      <span className="artist">{song.artist}</span>
    </div>
  ));
  // The text beside it says the same.
  return (
    <div className="start-example" aria-hidden>
      {before}
      <div className="start-gap">
        <div className="vinyl">?</div>
      </div>
      {after}
    </div>
  );
}

/** The quiz about 2026 is on the first page from Christmas until the end of January. */
const isNewYear = (now = new Date()) => now >= new Date(2026, 11, 20) && now < new Date(2027, 1, 1);

/** The first page: host a game or join one. It loads on its own, before the setup screens and the song catalogue. */
export function StartPage({ onHost, onNewYear, onJoin }: { onHost: () => void; onNewYear: () => void; onJoin: () => void }) {
  const t = useT();
  const ts = t.setup;
  // On a phone most people come to join; the game itself runs on a bigger screen.
  const [phone] = useState(() => window.matchMedia?.('(max-width: 639px)').matches ?? false);
  const join = <Choice key="join" icon="📱" title={ts.joinTitle} detail={ts.joinDetail} onSelect={onJoin} />;
  const host = <Choice key="host" icon="📺" title={ts.hostTitle} detail={ts.hostDetail} onSelect={onHost} />;
  return (
    <main className="setup flow start-page">
      {isPartyDay() && <EveTitle />}
      <section className="start-hero">
        <div>
          <h1>{ts.introTitle}</h1>
          <p>
            <Rich text={ts.intro(savedTarget())} />
          </p>
        </div>
        <StartExample />
      </section>
      <h2 className="screen-title">{ts.hostOrJoin}</h2>
      {isNewYear() && (
        <div className="choices ny-choice">
          <Choice icon="🎆" title={t.newYear.cardTitle} detail={t.newYear.cardDetail} onSelect={onNewYear} />
        </div>
      )}
      <div className="choices">
        {phone ? [join, host] : [host, join]}
      </div>
    </main>
  );
}
