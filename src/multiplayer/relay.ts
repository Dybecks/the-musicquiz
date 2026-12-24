import type { MqttClient } from 'mqtt';

/**
 * The fallback for when the browsers can't open a direct WebRTC link (some
 * Wi-Fi routers, carriers and company networks won't let one through, and
 * the free TURN relays come and go). Then the messages go through a public
 * MQTT broker over a WebSocket instead, which works on any network that can
 * open a web page. It is slower than the direct link, but the game only
 * sends small messages. VITE_RELAY_URL names another broker.
 *
 * Topics, under the game's code:
 *   up/<phone>    phone → host: {t:'hi'} (also every few seconds while open), {t:'msg', d}, {t:'bye'}
 *   down/<phone>  host → phone: {t:'hi'} (the host has a new connection for it), {t:'msg', d}
 * A phone that gets 'hi' (again) says hello again, so a host page that was
 * reloaded gets to know its phones.
 *
 * The public broker is open to anyone who knows a game's topic, like the
 * PeerJS server is to anyone who knows a game's code.
 */
const BROKER: string = import.meta.env.VITE_RELAY_URL || 'wss://broker.hivemq.com:8884/mqtt';
const ROOT = 'the-musicquiz/v1';
/** A phone says it is still there this often… */
export const RELAY_BEAT_MS = 5000;
/** …and the host lets one go that it hasn't heard from in this long. */
export const RELAY_SILENCE_MS = 20000;

type Frame = { t: 'hi' } | { t: 'bye' } | { t: 'msg'; d: unknown };
type Handler = (...args: unknown[]) => void;

const topic = (code: string, rest: string) => `${ROOT}/${code.toLowerCase()}/${rest}`;
const randomId = () => Math.random().toString(36).slice(2, 12);

function parse(payload: Uint8Array | string): Frame | null {
  try {
    const f = JSON.parse(typeof payload === 'string' ? payload : new TextDecoder().decode(payload));
    return f && typeof f === 'object' && typeof f.t === 'string' ? (f as Frame) : null;
  } catch {
    return null;
  }
}

async function connectBroker(): Promise<MqttClient> {
  const mqtt = await import('mqtt');
  const connect = mqtt.connect ?? (mqtt as unknown as { default: typeof mqtt }).default.connect;
  return connect(BROKER, { clientId: `mq-${randomId()}`, reconnectPeriod: 3000, connectTimeout: 10000, clean: true });
}

/** A connection to one phone or to the host, shaped like the PeerJS one where the game uses it. */
export class RelayLink {
  open = false;
  private ended = false;
  private handlers = new Map<string, Handler[]>();
  constructor(
    private readonly sendFrame: (f: Frame) => void,
    private readonly onClose: () => void = () => {},
  ) {}
  on(event: 'open' | 'data' | 'close' | 'error', fn: Handler) {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), fn]);
    return this;
  }
  emit(event: string, ...args: unknown[]) {
    for (const fn of this.handlers.get(event) ?? []) fn(...args);
  }
  send(data: unknown) {
    if (this.open) this.sendFrame({ t: 'msg', d: data });
  }
  close() {
    if (this.ended) return;
    this.ended = true;
    const was = this.open;
    this.open = false;
    this.onClose();
    if (was) this.emit('close');
  }
}

export interface RelayHost {
  close: () => void;
}

/** The host's side: every phone that comes through the broker is handed to `accept`. */
export function relayHost(code: string, accept: (link: RelayLink) => void): RelayHost {
  let client: MqttClient | null = null;
  let closed = false;
  const links = new Map<string, { link: RelayLink; heard: number }>();
  const down = (phone: string, f: Frame) => client?.publish(topic(code, `down/${phone}`), JSON.stringify(f));

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const l of links.values()) if (now - l.heard > RELAY_SILENCE_MS) l.link.close();
  }, RELAY_BEAT_MS);

  void connectBroker()
    .then((c) => {
      if (closed) return void c.end(true);
      client = c;
      c.on('connect', () => c.subscribe(topic(code, 'up/+')));
      c.on('message', (t, payload) => {
        const phone = t.split('/').pop();
        const f = parse(payload);
        if (!phone || !f) return;
        let l = links.get(phone);
        if (f.t === 'bye') return l?.link.close();
        if (!l) {
          const link = new RelayLink(
            (frame) => down(phone, frame),
            () => links.delete(phone),
          );
          l = { link, heard: Date.now() };
          links.set(phone, l);
          link.open = true;
          accept(link);
          down(phone, { t: 'hi' });
        }
        l.heard = Date.now();
        if (f.t === 'msg') l.link.emit('data', f.d);
      });
    })
    .catch(() => {});

  return {
    close() {
      closed = true;
      clearInterval(sweep);
      // Let the goodbyes the host just sent go out first.
      setTimeout(() => client?.end(), 500);
    },
  };
}

/** A phone's side: opens (fires 'open') once the host answers, and again whenever the host has forgotten it. */
export function relayPhone(code: string): RelayLink {
  const me = randomId();
  let client: MqttClient | null = null;
  let gone = false;
  let beat: ReturnType<typeof setInterval> | undefined;
  const up = (f: Frame) => client?.publish(topic(code, `up/${me}`), JSON.stringify(f));
  const link = new RelayLink(up, () => {
    gone = true;
    clearInterval(beat);
    up({ t: 'bye' });
    setTimeout(() => client?.end(), 300);
  });

  void connectBroker()
    .then((c) => {
      if (gone) return void c.end(true);
      client = c;
      c.on('connect', () => {
        c.subscribe(topic(code, `down/${me}`), () => up({ t: 'hi' }));
      });
      c.on('message', (_t, payload) => {
        const f = parse(payload);
        if (!f || gone) return;
        if (f.t === 'hi') {
          link.open = true;
          link.emit('open');
        } else if (f.t === 'msg' && link.open) link.emit('data', f.d);
      });
      beat = setInterval(() => !gone && c.connected && up({ t: 'hi' }), RELAY_BEAT_MS);
    })
    .catch(() => {});

  return link;
}
