import type { DataConnection, Peer, PeerOptions } from 'peerjs';
import { cleanAudio, peerIdFor, type Audio, type ClientMessage, type HostMessage, type RoomView } from './protocol';
import { msg } from '../i18n';
import { inParts, joinParts } from './parts';
import { relayHost, relayPhone, type PhoneRelay } from './relay';

/** What the game needs of a connection: a PeerJS DataConnection or a RelayLink. */
interface Link {
  readonly open: boolean;
  send(data: unknown): void;
  close(): void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  on(event: 'open' | 'data' | 'close' | 'error', fn: (...args: any[]) => void): unknown;
}
/** PeerJS's connection, with messages too big for it sent in parts (parts.ts). */
function asLink(c: DataConnection): Link {
  const whole = joinParts();
  return {
    get open() {
      return c.open;
    },
    send(data) {
      for (const part of inParts(data)) void c.send(part);
    },
    close: () => c.close(),
    on(event, fn) {
      const conn = c as unknown as Link;
      if (event !== 'data') return conn.on(event, fn);
      return conn.on('data', (data) => {
        const message = whole(data);
        if (message !== undefined) fn(message);
      });
    },
  };
}

/**
 * The connections between the host device and the phones. They are direct
 * WebRTC connections between the browsers (PeerJS); a PeerJS server only
 * introduces them to each other. The public PeerJS cloud server is used
 * unless VITE_PEER_HOST names another one, so the game still needs no
 * backend of its own.
 */

/**
 * How the two browsers find a way to each other. STUN servers tell each
 * browser its public address, which is enough on most networks. When the
 * routers in between won't let a direct link through (some home routers when
 * both are on the same Wi-Fi, mobile carriers, company networks), the link has
 * to go through a TURN relay. PeerJS's own free relay is often down, so a
 * relay of your own can be set with VITE_TURN_URLS (comma separated),
 * VITE_TURN_USERNAME and VITE_TURN_CREDENTIAL.
 */
export function iceServers(env: Record<string, string | undefined> = import.meta.env): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];
  const own = (env.VITE_TURN_URLS ?? '')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);
  if (own.length) servers.push({ urls: own, username: env.VITE_TURN_USERNAME, credential: env.VITE_TURN_CREDENTIAL });
  // PeerJS's free relay, last: it is used when nothing else gets through.
  servers.push({
    urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'],
    username: 'peerjs',
    credential: 'peerjsp',
  });
  return servers;
}

function peerOptions(): PeerOptions {
  const env = import.meta.env;
  const config: RTCConfiguration = { iceServers: iceServers(), sdpSemantics: 'unified-plan' } as RTCConfiguration;
  if (!env.VITE_PEER_HOST) return { config };
  return {
    host: env.VITE_PEER_HOST,
    port: env.VITE_PEER_PORT ? Number(env.VITE_PEER_PORT) : undefined,
    path: env.VITE_PEER_PATH || '/',
    secure: env.VITE_PEER_SECURE !== 'false',
    config,
  };
}

/** Fetches PeerJS ahead, while someone types their name to join. */
export const warmUp = () => void import('peerjs').catch(() => {});

/** PeerJS is only loaded when a room is opened or joined. */
export async function makePeer(id?: string): Promise<Peer> {
  const { Peer } = await import('peerjs');
  return id ? new Peer(id, peerOptions()) : new Peer(peerOptions());
}

const RETRY_MS = 3000;
/**
 * A connection that isn't open after this long is stuck (the browsers can
 * wait forever for a way through that never comes): drop it and try again.
 * The same goes for reaching the PeerJS server.
 */
export const OPEN_TIMEOUT_MS = 12000;
/**
 * A phone that is joining and has no direct link after this long tries the relay
 * too, without giving up on the direct one. A direct link that works is there
 * well before this, and is better: it is faster.
 */
export const RELAY_AFTER_MS = 3000;
/** Tries that never got through, before a phone that hasn't joined yet says why it is waiting. */
const STUCK_TRIES = 2;
/**
 * Phones on Wi-Fi or mobile data drop out for a moment now and then. A phone
 * gone for less than this is still counted as in the game on the host (its
 * vote and lock kept), and a phone shows "reconnecting" only after this long,
 * so a short blip changes nothing on any screen.
 */
export const GRACE_MS = 8000;

export type HostStatus =
  | { kind: 'opening' }
  | { kind: 'open' }
  /** Someone else has this code: the caller picks a new one. */
  | { kind: 'taken' }
  | { kind: 'error'; message: string };

export interface HostHandlers {
  onStatus: (status: HostStatus) => void;
  onMessage: (memberId: string, msg: ClientMessage) => void;
  onLeave: (memberId: string) => void;
}

export interface HostLink {
  /** To every phone: the same message, or one made for each member. */
  broadcast: (msg: HostMessage | ((memberId: string) => HostMessage)) => void;
  sendTo: (memberId: string, msg: HostMessage) => void;
  /** Tells one phone it is out (it stops reconnecting) and drops its connection. */
  dismiss: (memberId: string, reason: string) => void;
  close: (reason?: string) => void;
}

/**
 * Opens a room under `code`. If the code is taken it tries again a few
 * times (this device's own room from before a reload is kept by the server
 * for a little while), and then reports it as taken.
 */
export function openHost(code: string, handlers: HostHandlers): HostLink {
  let peer: Peer | null = null;
  let closed = false;
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Open connections, by member id. */
  const conns = new Map<string, Link>();
  /** Phones whose connection dropped: they count as left only if not back within GRACE_MS. */
  const leaving = new Map<string, ReturnType<typeof setTimeout>>();

  /** A phone's connection, direct or through the relay. */
  const accept = (conn: Link) => {
    let memberId: string | null = null;
    conn.on('data', (data) => {
      const msg = data as ClientMessage;
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
      if (msg.type === 'hello') {
        if (typeof msg.memberId !== 'string' || !msg.memberId) return;
        memberId = msg.memberId.slice(0, 40);
        clearTimeout(leaving.get(memberId));
        leaving.delete(memberId);
        const old = conns.get(memberId);
        if (old && old !== conn) old.close();
        conns.set(memberId, conn);
      }
      if (memberId) handlers.onMessage(memberId, msg);
    });
    const gone = () => {
      const id = memberId;
      if (!id || conns.get(id) !== conn) return;
      conns.delete(id);
      clearTimeout(leaving.get(id));
      leaving.set(
        id,
        setTimeout(() => {
          leaving.delete(id);
          if (!closed && !conns.has(id)) handlers.onLeave(id);
        }, GRACE_MS),
      );
    };
    conn.on('close', gone);
    conn.on('error', () => {
      gone();
      // Not left half open: the phone would think it is in the game, and never hear from it again.
      conn.close();
    });
  };
  // The way in for phones whose direct link can't get through.
  const relay = relayHost(code, accept);

  const start = async (roomCode: string) => {
    handlers.onStatus({ kind: 'opening' });
    let p: Peer;
    try {
      p = await makePeer(peerIdFor(roomCode));
    } catch (e) {
      handlers.onStatus({ kind: 'error', message: msg().errors.connectionCode(String(e)) });
      return;
    }
    if (closed) return p.destroy();
    peer = p;
    p.on('open', () => {
      tries = 0;
      handlers.onStatus({ kind: 'open' });
    });
    p.on('connection', (c) => accept(asLink(c)));
    // Lost the PeerJS server (not the phones): reconnect so new phones can still join.
    p.on('disconnected', () => {
      if (!closed && !p.destroyed) timer = setTimeout(() => !closed && !p.destroyed && p.reconnect(), RETRY_MS);
    });
    p.on('error', (err) => {
      if (closed) return;
      if (err.type === 'unavailable-id') {
        p.destroy();
        if (++tries > 3) {
          relay.close();
          handlers.onStatus({ kind: 'taken' });
        }
        else timer = setTimeout(() => void start(roomCode), RETRY_MS);
      } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) {
        handlers.onStatus({ kind: 'error', message: msg().errors.serverRetrying });
        p.destroy();
        timer = setTimeout(() => void start(roomCode), RETRY_MS * 2);
      } else if (err.type === 'browser-incompatible') {
        handlers.onStatus({ kind: 'error', message: msg().errors.noWebRtcShare });
      }
    });
  };

  void start(code);

  return {
    broadcast(msg) {
      for (const [memberId, conn] of conns) if (conn.open) conn.send(typeof msg === 'function' ? msg(memberId) : msg);
    },
    sendTo(memberId, msg) {
      const conn = conns.get(memberId);
      if (conn?.open) conn.send(msg);
    },
    dismiss(memberId, reason) {
      const conn = conns.get(memberId);
      if (!conn) return;
      conns.delete(memberId);
      if (conn.open) conn.send({ type: 'closed', reason } satisfies HostMessage);
      // Give the goodbye a moment to go out.
      setTimeout(() => conn.close(), 300);
    },
    // Phones show the reason in their own language: 'ended', 'stopped' and
    // 'removed' are codes for texts in src/i18n (see closedReason in Remote.tsx).
    close(reason = 'ended') {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      relay.close();
      for (const t of leaving.values()) clearTimeout(t);
      leaving.clear();
      let said = false;
      for (const conn of conns.values()) {
        if (!conn.open) continue;
        conn.send({ type: 'closed', reason } satisfies HostMessage);
        said = true;
      }
      // Give the goodbye a moment to go out.
      const p = peer;
      if (said) setTimeout(() => p?.destroy(), 300);
      else p?.destroy();
    },
  };
}

export type ClientStatus =
  | { kind: 'connecting' }
  | { kind: 'connected' }
  | { kind: 'reconnecting' }
  | { kind: 'not-found' }
  /** Never got through to the host yet: still trying, but probably a network that blocks it. */
  | { kind: 'stuck'; server: boolean; relay: boolean }
  | { kind: 'closed'; reason: string }
  | { kind: 'error'; message: string };

export interface ClientHandlers {
  onStatus: (status: ClientStatus) => void;
  onView: (view: RoomView) => void;
  /** The host added songs this phone sent. */
  onSongsAdded?: (added: number, skipped: number) => void;
  /** The song to play on this phone, for members who listen here. */
  onAudio?: (audio: Audio | null) => void;
}

export interface ClientLink {
  /** False when there is no connection right now: the message is lost. */
  send: (msg: ClientMessage) => boolean;
  close: () => void;
}

/**
 * Joins the room `code`. Once joined, a lost connection is retried until
 * `close` is called, so a host reload or a phone going to sleep is survived.
 * A short drop is retried quietly: "reconnecting" is reported only once the
 * phone has been away for GRACE_MS.
 */
export function joinRoom(code: string, memberId: string, name: string, handlers: ClientHandlers): ClientLink {
  let peer: Peer | null = null;
  let conn: Link | null = null;
  /** The way through the relay, started once the direct link has failed. */
  let relay: PhoneRelay | null = null;
  /** Talking to the host through the relay: the direct link is given up. */
  let relayed = false;
  let closed = false;
  let joined = false;
  /** Retries since the connection was last open: the first one goes quickly. */
  let attempts = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let serverTimer: ReturnType<typeof setTimeout> | undefined;
  /** Shows "reconnecting" if the phone isn't back in time. */
  let graceTimer: ReturnType<typeof setTimeout> | undefined;
  /** Gives up on a connection or a PeerJS server that doesn't open in time. */
  let openTimer: ReturnType<typeof setTimeout> | undefined;
  /** Starts the relay while the direct link is still being tried. */
  let relayTimer: ReturnType<typeof setTimeout> | undefined;
  /** Tries that timed out or failed before the phone ever joined. */
  let failed = 0;
  /** The PeerJS server answered at least once (shown when the phone is stuck). */
  let serverReached = false;

  const connected = () => {
    clearTimeout(graceTimer);
    clearTimeout(openTimer);
    clearTimeout(relayTimer);
    graceTimer = undefined;
    attempts = 0;
    failed = 0;
    handlers.onStatus({ kind: 'connected' });
  };

  const away = () => {
    // Not in the game yet: there is nothing to reconnect to. Keep saying
    // "connecting", and say why it takes so long once it clearly does.
    if (!joined) {
      startRelay();
      if (++failed >= STUCK_TRIES) handlers.onStatus({ kind: 'stuck', server: serverReached, relay: !!relay?.reached() });
      return;
    }
    if (graceTimer) return;
    graceTimer = setTimeout(() => {
      if (closed) return;
      startRelay();
      handlers.onStatus({ kind: 'reconnecting' });
    }, GRACE_MS);
  };

  /** Messages from the host, whichever way they come. */
  const wire = (c: Link) => {
    c.on('data', (data: unknown) => {
      const msg = data as HostMessage;
      if (msg?.type === 'state') handlers.onView(msg.view);
      else if (msg?.type === 'songs-added') handlers.onSongsAdded?.(msg.added, msg.skipped ?? 0);
      else if (msg?.type === 'audio') handlers.onAudio?.(cleanAudio(msg.audio));
      else if (msg?.type === 'closed') {
        closed = true;
        clearTimeout(graceTimer);
        clearTimeout(relayTimer);
        handlers.onStatus({ kind: 'closed', reason: msg.reason });
        peer?.destroy();
        relay?.close();
      }
    });
  };

  const hello = (c: Link) => {
    joined = true;
    connected();
    c.send({ type: 'hello', memberId, name } satisfies ClientMessage);
  };

  /**
   * The direct link isn't getting through: try the relay alongside it. The
   * first one to reach the host is kept.
   */
  const startRelay = () => {
    if (relay || closed) return;
    const r = relayPhone(code);
    relay = r;
    wire(r);
    r.on('open', () => {
      if (closed || relay !== r) return;
      if (!relayed) {
        if (conn?.open) {
          // The direct link made it after all.
          relay = null;
          return r.close();
        }
        relayed = true;
        clearTimeout(timer);
        clearTimeout(serverTimer);
        clearTimeout(openTimer);
        const old = conn;
        conn = r;
        old?.close();
        const p = peer;
        peer = null;
        p?.destroy();
      }
      // Also when the host's page was reloaded and it doesn't know this phone any more.
      hello(r);
    });
  };

  /** Joining takes long: don't wait for the direct link to give up before trying the relay. */
  const relaySoon = () => {
    if (joined) return;
    clearTimeout(relayTimer);
    relayTimer = setTimeout(startRelay, RELAY_AFTER_MS);
  };

  const retry = () => {
    if (closed || relayed) return;
    clearTimeout(timer);
    away();
    timer = setTimeout(connect, attempts++ === 0 ? 300 : RETRY_MS);
  };

  /**
   * Lost the PeerJS server, which only introduces phones to the host. An
   * open connection to the host keeps working without it: keep it, and get
   * back to the server in the background for when it is needed.
   */
  const serverLost = (p: Peer) => {
    if (!conn?.open) return retry();
    clearTimeout(serverTimer);
    serverTimer = setTimeout(() => {
      if (!closed && !p.destroyed && p.disconnected) p.reconnect();
    }, RETRY_MS);
  };

  const connect = () => {
    if (closed || relayed || !peer || peer.destroyed) return;
    if (peer.disconnected) {
      peer.reconnect();
      return; // 'open' fires again and connects.
    }
    // Let go of the old connection first: closing it must not look like losing the new one.
    const old = conn;
    conn = null;
    old?.close();
    const c = asLink(peer.connect(peerIdFor(code), { reliable: true, serialization: 'json' }));
    conn = c;
    relaySoon();
    clearTimeout(openTimer);
    openTimer = setTimeout(() => {
      if (closed || conn !== c || c.open) return;
      conn = null;
      c.close();
      retry();
    }, OPEN_TIMEOUT_MS);
    c.on('open', () => {
      if (conn !== c) return;
      if (relay && !relayed) {
        // Got through directly: the relay isn't needed.
        relay.close();
        relay = null;
      }
      hello(c);
    });
    wire(c);
    c.on('close', () => conn === c && retry());
    c.on('error', () => conn === c && retry());
  };

  const setupPeer = async () => {
    if (relayed) return;
    let p: Peer;
    try {
      p = await makePeer();
    } catch (e) {
      handlers.onStatus({ kind: 'error', message: msg().errors.connectionCode(String(e)) });
      return;
    }
    if (closed || relayed) return p.destroy();
    peer = p;
    relaySoon();
    // Couldn't reach the PeerJS server: start over with a new peer.
    clearTimeout(openTimer);
    openTimer = setTimeout(() => {
      if (closed || peer !== p || p.open) return;
      peer = null;
      p.destroy();
      away();
      void setupPeer();
    }, OPEN_TIMEOUT_MS);
    // Back on the server: connect, unless the connection to the host never went away.
    p.on('open', () => {
      serverReached = true;
      if (!conn?.open) connect();
    });
    p.on('disconnected', () => serverLost(p));
    p.on('error', (err) => {
      if (closed || peer !== p) return;
      if (err.type === 'peer-unavailable' && !joined) {
        closed = true;
        clearTimeout(relayTimer);
        relay?.close();
        handlers.onStatus({ kind: 'not-found' });
        p.destroy();
      } else if (err.type === 'browser-incompatible') {
        closed = true;
        clearTimeout(relayTimer);
        relay?.close();
        handlers.onStatus({ kind: 'error', message: msg().errors.noWebRtcJoin });
      } else if (p.destroyed) {
        // This peer is gone for good: start over with a new one.
        away();
        clearTimeout(timer);
        timer = setTimeout(() => void setupPeer(), RETRY_MS);
      } else if (['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected'].includes(err.type)) {
        serverLost(p);
      } else {
        retry();
      }
    });
  };

  handlers.onStatus({ kind: 'connecting' });
  void setupPeer();

  return {
    send(msg) {
      if (!conn?.open) return false;
      conn.send(msg);
      return true;
    },
    close() {
      closed = true;
      clearTimeout(timer);
      clearTimeout(serverTimer);
      clearTimeout(graceTimer);
      clearTimeout(openTimer);
      clearTimeout(relayTimer);
      conn?.close();
      relay?.close();
      peer?.destroy();
    },
  };
}
