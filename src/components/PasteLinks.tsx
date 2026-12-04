import { useState } from 'react';
import { parseSongLinks } from '../spotify/songLinks';
import { useT } from '../i18n';
import { Rich } from '../i18n/Rich';

interface Props {
  /** Called with the Spotify track ids of the pasted song links. */
  onIds: (ids: string[]) => void;
  /** The button's text for this many songs. */
  buttonLabel: (n: number) => string;
  busy?: boolean;
  /** Empty the box after sending (on a phone, to paste the next ones). */
  clearAfter?: boolean;
}

/** A box to paste Spotify song links into, copied from the Spotify app. Needs no login. */
export function PasteLinks({ onIds, buttonLabel, busy, clearAfter }: Props) {
  const t = useT().links;
  const [text, setText] = useState('');
  const { ids, other } = parseSongLinks(text);
  const typed = text.trim().length > 0;

  return (
    <div className="paste-links">
      <p className="hint">
        <Rich text={t.how} />
      </p>
      <textarea
        rows={4}
        value={text}
        placeholder={t.placeholder}
        aria-label={t.title}
        spellCheck={false}
        onChange={(e) => setText(e.target.value)}
      />
      {typed && <p className={ids.length ? 'hint' : 'warn'}>{ids.length ? t.found(ids.length) : other ? t.playlistLink : t.noneFound}</p>}
      {ids.length > 0 && other > 0 && <p className="hint">{t.playlistIgnored}</p>}
      <div className="row-actions">
        <button
          className="primary"
          disabled={busy || ids.length === 0}
          onClick={() => {
            onIds(ids);
            if (clearAfter) setText('');
          }}
        >
          {buttonLabel(ids.length)}
        </button>
      </div>
    </div>
  );
}
