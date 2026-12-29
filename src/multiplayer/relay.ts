import type { MqttClient } from 'mqtt';

/**
 * The fallback for when the browsers can't open a direct WebRTC link (some
 * Wi-Fi routers, carriers and company networks won't let one through, and
 * the free TURN relays come and go). Then the messages go through a public
 * MQTT broker over a WebSocket instead, which works on any network that can
 * open a web page. It is slower than the direct link, but the game only
 * sends small messages. VITE_RELAY_URL names other brokers (comma separated).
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
/**
 * Several free public brokers, so the relay works when one of them is down
 * or its port is blocked on the network. The host listens on all of them; a
 * phone uses the first one where the host answers.
 */
export const BROKERS: string[] = import.meta.env.VITE_RELAY_URL
  ? String(import.meta.env.VITE_RELAY_URL).split(',').map((u) => u.trim()).filter(Boolean)
  : ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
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

/** The MQTT library, loaded once and only when the relay is used. */
let library: Promise<typeof import('mqtt')> | null = null;

async function connectBroker(url: string): Promise<MqttClient> {
  library ??= import('mqtt');
  const mqtt = await library;
  const connect = mqtt.connect ?? (mqtt as unknown as { default: typeof mqtt }).default.connect;
  // Without `writeCache` the library doesn't keep 65,536 small buffers (7 MB) for sending a little faster.
  return connect(url, { writeCache: false, clientId: `mq-${randomId()}`, reconnectPeriod: 3000, connectTimeout: 10000, clean: true });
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

/**
 * The host's side: it listens on every broker, and every phone that comes
 * through one of them is handed to `accept`.
 */
export function relayHost(code: string, accept: (link: RelayLink) => void): RelayHost {
  const clients: MqttClient[] = [];
  let closed = false;
  /** By broker and phone: a phone's id is only unique on its own broker. */
  const links = new Map<string, { link: RelayLink; heard: number }>();

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const l of links.values()) if (now - l.heard > RELAY_SILENCE_MS) l.link.close();
  }, RELAY_BEAT_MS);

  BROKERS.forEach((url, b) => {
    void connectBroker(url)
      .then((c) => {
        if (closed) return void c.end(true);
        clients.push(c);
        const down = (phone: string, f: Frame) => c.publish(topic(code, `down/${phone}`), JSON.stringify(f));
        c.on('connect', () => c.subscribe(topic(code, 'up/+')));
        c.on('message', (t, payload) => {
          const phone = t.split('/').pop();
          const f = parse(payload);
          if (!phone || !f) return;
          const key = `${b}/${phone}`;
          let l = links.get(key);
          if (f.t === 'bye') return l?.link.close();
          if (!l) {
            const link = new RelayLink(
              (frame) => down(phone, frame),
              () => links.delete(key),
            );
            l = { link, heard: Date.now() };
            links.set(key, l);
            link.open = true;
            accept(link);
            down(phone, { t: 'hi' });
          }
          l.heard = Date.now();
          if (f.t === 'msg') l.link.emit('data', f.d);
        });
      })
      .catch(() => {});
  });

  return {
    close() {
      closed = true;
      clearInterval(sweep);
      // Let the goodbyes the host just sent go out first.
      setTimeout(() => clients.forEach((c) => c.end()), 500);
    },
  };
}

export interface PhoneRelay extends RelayLink {
  /** Got through to at least one broker (whether or not the host answered there). */
  reached: () => boolean;
}

/**
 * A phone's side. It knocks on every broker at once and stays with the
 * first one where the host answers. It opens (fires 'open') then, and again
 * whenever the host has forgotten it.
 */
export function relayPhone(code: string): PhoneRelay {
  const me = randomId();
  const clients: MqttClient[] = [];
  /** The broker the host answered on. */
  let chosen: MqttClient | null = null;
  let gone = false;
  let reached = false;
  let beat: ReturnType<typeof setInterval> | undefined;
  const up = (c: MqttClient, f: Frame) => c.connected && c.publish(topic(code, `up/${me}`), JSON.stringify(f));
  const link = new RelayLink(
    (f) => chosen && up(chosen, f),
    () => {
      gone = true;
      clearInterval(beat);
      for (const c of chosen ? [chosen] : clients) up(c, { t: 'bye' });
      setTimeout(() => clients.forEach((c) => c.end()), 300);
    },
  ) as PhoneRelay;
  link.reached = () => reached;

  for (const url of BROKERS) {
    void connectBroker(url)
      .then((c) => {
        if (gone) return void c.end(true);
        clients.push(c);
        c.on('connect', () => {
          reached = true;
          c.subscribe(topic(code, `down/${me}`), () => up(c, { t: 'hi' }));
        });
        c.on('message', (_t, payload) => {
          const f = parse(payload);
          if (!f || gone) return;
          if (!chosen) {
            if (f.t !== 'hi') return;
            chosen = c;
            // One way to the host is enough: let the other brokers go.
            for (const other of clients) if (other !== c) other.end(true);
          }
          if (c !== chosen) return;
          if (f.t === 'hi') {
            link.open = true;
            link.emit('open');
          } else if (f.t === 'msg' && link.open) link.emit('data', f.d);
        });
      })
      .catch(() => {});
  }
  // Still here: to the host once there is one, to every broker until then.
  beat = setInterval(() => {
    if (gone) return;
    for (const c of chosen ? [chosen] : clients) up(c, { t: 'hi' });
  }, RELAY_BEAT_MS);

  return link;
}
