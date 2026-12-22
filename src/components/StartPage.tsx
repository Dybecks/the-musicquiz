import { useT } from '../i18n';
import { Rich } from '../i18n/Rich';
import { Choice } from './Choice';

export const TARGET_KEY = 'mq.target';
/** Cards needed to win, as chosen last time. */
export const savedTarget = () => Number(localStorage.getItem(TARGET_KEY)) || 10;

/** The first page: host a game or join one. It loads on its own, before the setup screens and the song catalogue. */
export function StartPage({ onHost, onJoin }: { onHost: () => void; onJoin: () => void }) {
  const ts = useT().setup;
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
        <Choice icon="📺" title={ts.hostTitle} detail={ts.hostDetail} onSelect={onHost} />
        <Choice icon="📱" title={ts.joinTitle} detail={ts.joinDetail} onSelect={onJoin} />
      </div>
    </main>
  );
}
