import { useEffect, useState } from 'react';
import type { HostRoom } from '../multiplayer/useHostRoom';
import { HOST_ID, nextRuleOf, type Member } from '../multiplayer/protocol';
import { useT } from '../i18n';
import { Rich } from '../i18n/Rich';
import { RoomCode, useCodeHidden } from './RoomCode';
import { JoinQr } from './JoinQr';
import { joinLink } from './joinLink';
import { ChoiceChips } from './ChoiceChips';
import { Greeting } from './newyear/Greeting';
import { isPartyDay } from './newyear/partyDays';

/**
 * Invites phones, before or during a game: the code, who has joined and
 * which team they are on, and the host's own name and team.
 */
export function SharePanel({ host, lobby, newYear }: { host: HostRoom; lobby?: boolean; newYear?: boolean }) {
  const texts = useT();
  const s = texts.share;
  const [copied, setCopied] = useState(false);
  const [codeHidden] = useCodeHidden();
  const { room, status, teams, solo } = host;
  const me = room?.members.find((m) => m.id === HOST_ID);
  const [name, setName] = useState(me?.name ?? '');
  /** The member the host tapped, to move or remove. */
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    if (me && !name) setName(me.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.name]);

  if (!room) {
    return (
      <section className="panel share">
        <h2>{lobby ? s.inviteTitle : s.playTogether}</h2>
        <p className="hint">{s.intro}</p>
        <button className="ghost" onClick={host.share}>
          {s.shareCode}
        </button>
      </section>
    );
  }

  const link = joinLink(room.code);
  const greeting = newYear && isPartyDay();
  const shareLink = async () => {
    const data = { title: texts.app.name, text: s.shareText(room.code), url: link };
    try {
      if (navigator.share) await navigator.share(data);
      else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
      }
    } catch {
      // Cancelled, or no clipboard: the code is on screen anyway.
    }
  };
  const others = room.members.filter((m) => m.id !== HOST_ID);
  const unassigned = others.filter((m) => !m.teamId || !teams.some((t) => t.id === m.teamId));
  const pending = room.pending?.length ?? 0;
  const pickedMember = others.find((m) => m.id === picked) ?? null;
  const pick = (id: string) => setPicked((cur) => (cur === id ? null : id));

  return (
    <section className="panel share">
      {greeting && status?.kind === 'open' && (
        <Greeting>
          <JoinQr code={room.code} />
        </Greeting>
      )}
      <div className="share-head">
        <div>
          <p className="hint">{s.gameCode}</p>
          <RoomCode code={room.code} />
          <button className="ghost" onClick={shareLink}>
            {copied ? s.linkCopied : s.shareLink}
          </button>
        </div>
        {!greeting && status?.kind === 'open' && <JoinQr code={room.code} />}
      </div>
      <p className="hint">
        {status?.kind === 'open'
          ? codeHidden
            ? s.howToJoinHidden
            : s.howToJoin
          : status?.kind === 'error'
            ? status.message
            : s.opening}
      </p>

      {!solo && (
        <div className="host-me">
          {me?.emoji && (
            <button className="avatar-button" title={s.anotherPicture} onClick={() => host.act({ type: 'reroll' })}>
              {me.emoji}
            </button>
          )}
          <label className="field">
            <span>{s.yourName}</span>
            <input
              value={name}
              maxLength={24}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => name.trim() && host.act({ type: 'hello', memberId: HOST_ID, name })}
            />
          </label>
          <p className="hint">{s.yourTeam}</p>
          <div className="chips">
            {teams.map((t) => (
              <button
                key={t.id}
                className={`chip ${me?.teamId === t.id ? 'selected' : ''}`}
                aria-pressed={me?.teamId === t.id}
                onClick={() => host.act({ type: 'team', teamId: t.id })}
              >
                {t.name}
              </button>
            ))}
            <button
              className={`chip ${!me?.teamId ? 'selected' : ''}`}
              aria-pressed={!me?.teamId}
              onClick={() => host.act({ type: 'team', teamId: null })}
            >
              {s.justRunning}
            </button>
          </div>
        </div>
      )}

      {solo ? (
        <SoloPlayers host={host} lobby={lobby} picked={picked} onPick={pick} />
      ) : (
        <ul className="team-members">
          {teams.map((t) => {
            const members = room.members.filter((m) => m.teamId === t.id);
            return (
              <li key={t.id}>
                <strong>{t.name}</strong>
                <button
                  className="link small"
                  aria-label={s.rename(t.name)}
                  onClick={() => {
                    const next = window.prompt(s.newName(t.name), t.name);
                    if (next !== null) host.renameTeam(t.id, next);
                  }}
                >
                  ✎
                </button>
                <span>
                  {members.length ? (
                    members.map((m) => <MemberName key={m.id} member={m} picked={picked === m.id} onPick={pick} />)
                  ) : (
                    <span className="muted">{s.nobodyYet}</span>
                  )}
                </span>
              </li>
            );
          })}
          {unassigned.length > 0 && (
            <li>
              <strong className="muted">{s.choosingTeam}</strong>
              <span>
                {unassigned.map((m) => (
                  <MemberName key={m.id} member={m} picked={picked === m.id} onPick={pick} />
                ))}
              </span>
            </li>
          )}
        </ul>
      )}
      {pickedMember && (
        <div className="member-manage" role="group" aria-label={s.manage(pickedMember.name)}>
          {solo ? (
            <p>
              <strong>{pickedMember.name}</strong>
            </p>
          ) : (
            <>
              <p className="hint">
                <Rich text={s.moveTo(pickedMember.name)} />
              </p>
              <div className="chips">
                {teams.map((t) => (
                  <button
                    key={t.id}
                    className={`chip ${pickedMember.teamId === t.id ? 'selected' : ''}`}
                    aria-pressed={pickedMember.teamId === t.id}
                    onClick={() => {
                      host.move(pickedMember.id, t.id);
                      setPicked(null);
                    }}
                  >
                    {t.name}
                  </button>
                ))}
                <button
                  className={`chip ${!pickedMember.teamId ? 'selected' : ''}`}
                  aria-pressed={!pickedMember.teamId}
                  onClick={() => {
                    host.move(pickedMember.id, null);
                    setPicked(null);
                  }}
                >
                  {s.noTeam}
                </button>
              </div>
            </>
          )}
          <p>
            <button
              className="link danger"
              onClick={() => {
                if (!window.confirm(s.confirmRemove(pickedMember.name))) return;
                host.kick(pickedMember.id);
                setPicked(null);
              }}
            >
              {s.remove}
            </button>{' '}
            ·{' '}
            <button className="link" onClick={() => setPicked(null)}>
              {s.done}
            </button>
          </p>
        </div>
      )}
      {others.length > 0 && !pickedMember && <p className="hint">{s.tapName}</p>}
      {(room.kicked?.length ?? 0) > 0 && (
        <p className="hint">
          {s.removed}{' '}
          {room.kicked!.map((k, i) => (
            <span key={k.id}>
              {i > 0 && ', '}
              {k.name} (
              <button className="link" onClick={() => host.letBackIn(k.id)}>
                {s.letBackIn}
              </button>
              )
            </span>
          ))}
        </p>
      )}
      {pending > 0 && <p className="hint">{s.pending(pending)}</p>}
      <details className="own-app">
        <summary>{s.moreChoices}</summary>
        <div className="next-rule">
          <p className="hint">{s.nextRuleQuestion}</p>
          <ChoiceChips label={s.nextRuleLabel} options={['majority', 'anyone', 'host'] as const} value={nextRuleOf(room)} onSelect={host.setNextRule} nameOf={(r) => s.nextRules[r]} />
          <p className="hint">
            {s.nextRuleHints[nextRuleOf(room)]}
          </p>
        </div>
        <button className="link" onClick={() => host.stop('stopped')}>
          {s.stop}
        </button>
      </details>
    </section>
  );
}

/** Everyone for themselves: who plays, each with their own phone or without one. */
function SoloPlayers({ host, lobby, picked, onPick }: { host: HostRoom; lobby?: boolean; picked: string | null; onPick: (id: string) => void }) {
  const texts = useT();
  const members = host.room!.members.filter((m) => m.id !== HOST_ID);
  // Before the start, those without a phone are typed in right beside this list.
  const withoutPhone = lobby ? [] : host.teams.filter((p) => !members.some((m) => m.teamId === p.id));
  const waiting = members.filter((m) => !host.teams.some((p) => p.id === m.teamId));
  const playing = members.filter((m) => !waiting.includes(m));
  return (
    <ul className="team-members">
      <li>
        <strong>{texts.setup.joined(playing.filter((m) => m.connected).length)}</strong>
        <span>
          {playing.length ? (
            playing.map((m) => <MemberName key={m.id} member={{ ...m, name: host.teams.find((p) => p.id === m.teamId)!.name }} picked={picked === m.id} onPick={onPick} />)
          ) : (
            <span className="muted">{texts.setup.nobodyJoined}</span>
          )}
        </span>
      </li>
      {withoutPhone.map((p) => (
        <li key={p.id}>
          <strong>{p.name}</strong>
          <span className="muted">{texts.share.noPhone}</span>
        </li>
      ))}
      {waiting.length > 0 && (
        <li>
          <strong className="muted">{texts.share.choosingTeam}</strong>
          <span>
            {waiting.map((m) => (
              <MemberName key={m.id} member={m} picked={picked === m.id} onPick={onPick} />
            ))}
          </span>
        </li>
      )}
    </ul>
  );
}

function MemberName({ member, picked, onPick }: { member: Member; picked: boolean; onPick: (id: string) => void }) {
  const s = useT().share;
  const content = (
    <>
      {member.emoji && <span className="avatar">{member.emoji}</span>}
      {member.name}
      {member.id === HOST_ID && s.host}
      {member.locked && ' ✓'}
      {member.listen && (
        <span title={s.listensHere} aria-label={s.listensHere}>
          {' 🎧'}
        </span>
      )}
      {member.songs ? <span className="muted">{s.memberSongs(member.songs)}</span> : null}
    </>
  );
  const cls = `member ${member.connected ? '' : 'offline'} ${picked ? 'picked' : ''}`;
  const title = member.connected ? undefined : s.notConnected;
  // The host's own device is managed above (name and team), not here.
  if (member.id === HOST_ID)
    return (
      <span className={cls} title={title}>
        {content}
      </span>
    );
  return (
    <button className={`${cls} member-button`} title={title} aria-pressed={picked} onClick={() => onPick(member.id)}>
      {content}
    </button>
  );
}
