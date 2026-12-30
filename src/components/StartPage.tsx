import { useState } from 'react';
import { useT } from '../i18n';
import { Rich } from '../i18n/Rich';
import { Choice } from './Choice';
import { readStored } from '../lib/storage';

export const TARGET_KEY = 'mq.target';
/** Cards needed to win, as chosen last time. */
export const savedTarget = () => Number(readStored(TARGET_KEY)) || 10;

/** The first page: host a game or join one. It loads on its own, before the setup screens and the song catalogue. */
export function StartPage({ onHost, onJoin }: { onHost: () => void; onJoin: () => void }) {
  const ts = useT().setup;
  // On a phone most people come to join; the game itself runs on a bigger screen.
  const [phone] = useState(() => window.matchMedia?.('(max-width: 639px)').matches ?? false);
  const join = <Choice key="join" icon="📱" title={ts.joinTitle} detail={ts.joinDetail} onSelect={onJoin} />;
  const host = <Choice key="host" icon="📺" title={ts.hostTitle} detail={ts.hostDetail} onSelect={onHost} />;
  return (
    <main className="setup flow">
      <section className="panel intro">
        <h1>{ts.introTitle}</h1>
        <p>
          <Rich text={ts.intro(savedTarget())} />
        </p>
      </section>
      <h2 className="screen-title">{ts.hostOrJoin}</h2>
      <div className="choices">
        {phone ? [join, host] : [host, join]}
      </div>
    </main>
  );
}
