/**
 * For tests only: an in-memory stand-in for the MQTT broker and the `mqtt`
 * package, so the relay can be tested without a network. Use it with
 * `vi.mock('mqtt', () => fakeMqtt)`.
 */
type Handler = (...args: unknown[]) => void;

const clients = new Set<FakeClient>();

const matches = (filter: string, topic: string) => {
  const f = filter.split('/');
  const t = topic.split('/');
  return f.length === t.length && f.every((part, i) => part === '+' || part === t[i]);
};

class FakeClient {
  connected = false;
  /** Each broker URL is a broker of its own. */
  constructor(public url: string) {
    clients.add(this);
    // Later, like over a network: after the caller has added its handlers.
    setTimeout(() => {
      if (this.ended || down.has(this.url)) return;
      this.connected = true;
      this.emit('connect');
    }, 0);
  }
  ended = false;
  subs: string[] = [];
  handlers = new Map<string, Handler[]>();
  on(event: string, fn: Handler) {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), fn]);
    return this;
  }
  emit(event: string, ...args: unknown[]) {
    for (const fn of this.handlers.get(event) ?? []) fn(...args);
  }
  subscribe(filter: string, cb?: () => void) {
    this.subs.push(filter);
    if (cb) queueMicrotask(cb);
  }
  publish(topic: string, payload: string) {
    if (!this.connected) return;
    published.push({ topic, payload });
    const bytes = new TextEncoder().encode(payload);
    queueMicrotask(() => {
      for (const c of clients) if (c.url === this.url && c.connected && c.subs.some((s) => matches(s, topic))) c.emit('message', topic, bytes);
    });
  }
  end() {
    this.ended = true;
    this.connected = false;
    clients.delete(this);
  }
}

/** Brokers that can't be reached. */
let down = new Set<string>();
export const published: { topic: string; payload: string }[] = [];

export const fakeMqtt = {
  connect: (url: string) => new FakeClient(url),
};

/** The host's clients (the ones listening to every phone) go away without a word, as when its page is closed. */
export function dropHost() {
  for (const c of [...clients]) if (c.subs.some((t) => t.endsWith('/up/+'))) c.end();
}

/** Clears the brokers between tests; new clients of the `unreachable` ones never connect. */
export function resetFakeBroker(unreachable: string[] = []) {
  for (const c of [...clients]) c.end();
  published.length = 0;
  down = new Set(unreachable);
}
