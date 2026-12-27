// The phone's end of a session. See cli/lib/host.js for the messages.

import { createQueue, openChannelKeys, randomId } from './channel.js';

export type PhoneState = 'connecting' | 'connected' | 'no-answer' | 'ended';

interface Channel {
  send(text: string): Promise<boolean>;
  restart(): void;
  close(): void;
}

interface Options {
  secret: string;
  connect(handlers: {
    topic: string;
    onMessage(text: string): void;
    onUp(): void;
    onDown(): void;
  }): Channel;
  onState(state: PhoneState, reason?: string): void;
  onOutput(data: string, replace: boolean): void;
  onWarn?(minutes: number): void;
}

const HELLO_RETRY_MS = 3000;
const HELLOS_BEFORE_NO_ANSWER = 4;
const PING_MS = 15000;
const SILENCE_MS = 35000;

export async function createPhone({ secret, connect, onState, onOutput, onWarn }: Options) {
  const keys = await openChannelKeys(secret, 'phone');
  const outgoing = createQueue();
  const incoming = createQueue();
  const id = randomId();
  let counter = 0;
  let size = { cols: 0, rows: 0 };
  let state: PhoneState = 'connecting';
  let isUp = false;
  let nonce: string | null = null; // set while we wait for a snap
  let hellos = 0;
  let lastQ = 0;
  let lastHeard = Date.now();
  let helloTimer: ReturnType<typeof setTimeout> | undefined;

  const setState = (next: PhoneState, reason?: string) => {
    if (state === next || state === 'ended') return;
    state = next;
    onState(next, reason);
  };

  const send = (message: Record<string, unknown>) => {
    const s = ++counter;
    return outgoing(async () => channel.send(await keys.seal({ ...message, c: id, s })));
  };

  const hello = () => {
    clearTimeout(helloTimer);
    if (state === 'ended' || !isUp) return;
    nonce = randomId();
    hellos += 1;
    if (hellos > HELLOS_BEFORE_NO_ANSWER) setState('no-answer');
    send({ t: 'hello', n: nonce, ...size });
    helloTimer = setTimeout(() => {
      // A phone that was asleep can hold a dead connection that still looks open.
      if (hellos % 3 === 0) channel.restart();
      else hello();
    }, HELLO_RETRY_MS);
  };

  const resync = () => {
    if (nonce && hellos > 0) return;
    hellos = 0;
    hello();
  };

  const finish = (reason?: string) => {
    if (state === 'ended') return;
    setState('ended', reason);
    clearTimeout(helloTimer);
    clearInterval(ping);
    channel.close();
  };

  const receive = (text: string) =>
    incoming(async () => {
      const m = await keys.open(text);
      if (!m || state === 'ended') return;
      lastHeard = Date.now();

      if (m.t === 'snap') {
        const mine = nonce !== null && m.n === nonce;
        if (!mine && (nonce !== null || m.q <= lastQ)) return;
        // A snap another phone asked for holds nothing new unless we missed something.
        const redraw = mine || m.n === null || m.q !== lastQ + 1;
        lastQ = m.q;
        if (mine) {
          nonce = null;
          hellos = 0;
          clearTimeout(helloTimer);
        }
        if (redraw) onOutput(m.d, true);
        setState('connected');
      } else if (m.t === 'out') {
        if (nonce !== null || m.q <= lastQ) return;
        if (m.q !== lastQ + 1) return resync();
        lastQ = m.q;
        onOutput(m.d, false);
      } else if (m.t === 'alive') {
        if (nonce === null && m.q > lastQ) resync();
      } else if (m.t === 'warn') {
        onWarn?.(m.minutes);
      } else if (m.t === 'exit') {
        finish(m.reason);
      }
    });

  const channel = connect({
    topic: keys.topic,
    onMessage: receive,
    onUp() {
      isUp = true;
      hello();
    },
    onDown() {
      isUp = false;
      clearTimeout(helloTimer);
      if (state === 'connected') setState('connecting');
    },
  });

  const ping = setInterval(() => {
    if (!isUp || nonce !== null) return;
    if (Date.now() - lastHeard > SILENCE_MS) {
      setState('connecting');
      resync();
    } else {
      send({ t: 'ping' });
    }
  }, PING_MS);

  return {
    // Returns false when nothing was sent, so the caller can keep the text.
    input(data: string) {
      if (state !== 'connected') return false;
      send({ t: 'in', d: data });
      return true;
    },
    resize(cols: number, rows: number) {
      if (cols === size.cols && rows === size.rows) return;
      size = { cols, rows };
      if (state === 'connected') send({ t: 'size', cols, rows });
    },
    // Call when the page comes back to the foreground.
    wake() {
      if (state === 'ended') return;
      if (isUp) {
        nonce = null;
        hellos = 0;
        hello();
      } else {
        channel.restart();
      }
    },
    reconnect() {
      hellos = 0;
      setState('connecting');
      channel.restart();
    },
    async end() {
      if (state === 'connected') await send({ t: 'end' });
      finish('ended');
    },
    async close() {
      if (state === 'ended') return;
      state = 'ended';
      clearTimeout(helloTimer);
      clearInterval(ping);
      await send({ t: 'bye' });
      channel.close();
    },
  };
}
