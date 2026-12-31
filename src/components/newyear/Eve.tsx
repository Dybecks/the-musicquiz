import { useT } from '../../i18n';
import { Sky } from './Sky';
import { NIGHT } from './skies';

/** New Year's Eve behind the pages before a game: a night sky with fireworks. */
export function Eve() {
  return (
    <div className="ny-eve">
      <Sky look={NIGHT} quiet />
    </div>
  );
}

/** "Happy New Year!" at the top of those pages. */
export function EveTitle() {
  return <p className="ny-eve-title">{useT().newYear.greeting}</p>;
}
