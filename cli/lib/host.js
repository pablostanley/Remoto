// The computer's end of a session: sends terminal output, takes phone input.
//
// Computer -> phone: snap (recent output, replaces the screen), out, alive,
//                    warn, exit. snap and out carry a counter, q, so a phone
//                    can tell when it missed something and ask for a snap.
// Phone -> computer: hello, in, size, ping, bye, end. Each carries the phone's
//                    id and a counter, s, so a message can't be replayed.

import { createQueue, openChannelKeys } from './channel.js';

const BUFFER_CHARS = 50000;
const MAX_CHUNK_CHARS = 50000;
const FIRST_FLUSH_MS = 10;
const MIN_FLUSH_MS = 100;
const CHARS_PER_MS = 40; // about 40 KB/s, so runaway output can't eat the free quota
const PHONE_TIMEOUT_MS = 45000;

export async function createHost({ secret, connect, onInput, onResize, onPhones, onEnd, onLink }) {
  const keys = await openChannelKeys(secret, 'computer');
  const outgoing = createQueue();
  const incoming = createQueue();
  const phones = new Map(); // id -> last time we heard from it
  const counters = new Map(); // id -> last s accepted
  let buffer = '';
  let pending = '';
  let q = 0;
  let isUp = false;
  let flushTimer = null;
  let nextFlushAt = 0;

  const send = (message) => outgoing(async () => channel.send(await keys.seal(message)));

  const tail = () => {
    if (buffer.length <= BUFFER_CHARS) return buffer;
    const cut = buffer.slice(-BUFFER_CHARS);
    const newline = cut.indexOf('\n');
    return newline >= 0 && newline < 2000 ? cut.slice(newline + 1) : cut;
  };

  const sendSnap = (nonce) => {
    pending = '';
    const data = tail();
    nextFlushAt = Date.now() + Math.max(MIN_FLUSH_MS, data.length / CHARS_PER_MS);
    send({ t: 'snap', q: ++q, n: nonce, d: data });
  };

  const flush = () => {
    clearTimeout(flushTimer);
    flushTimer = null;
    if (!pending || !isUp || phones.size === 0) return;
    if (pending.length > MAX_CHUNK_CHARS) {
      sendSnap(null);
      return;
    }
    const data = pending;
    pending = '';
    nextFlushAt = Date.now() + Math.max(MIN_FLUSH_MS, data.length / CHARS_PER_MS);
    send({ t: 'out', q: ++q, d: data });
  };

  const seePhone = (id) => {
    const isNew = !phones.has(id);
    phones.set(id, Date.now());
    if (isNew) onPhones?.(phones.size, 1);
  };

  const losePhone = (id) => {
    if (phones.delete(id)) onPhones?.(phones.size, -1);
    if (phones.size === 0) pending = '';
  };

  const resize = ({ cols, rows }) => {
    const ok = (n) => Number.isInteger(n) && n > 0 && n <= 1000;
    if (ok(cols) && ok(rows)) onResize?.(cols, rows);
  };

  const receive = (text) =>
    incoming(async () => {
      const m = await keys.open(text);
      if (!m || typeof m.c !== 'string' || !Number.isSafeInteger(m.s)) return;
      if (m.s <= (counters.get(m.c) ?? 0)) return;
      counters.set(m.c, m.s);

      if (m.t === 'bye') return losePhone(m.c);
      if (m.t === 'end') return onEnd?.();
      seePhone(m.c);

      if (m.t === 'hello') {
        resize(m);
        flush(); // other phones get this first, so the snap is complete for everyone
        sendSnap(m.n);
      } else if (m.t === 'in' && typeof m.d === 'string') {
        onInput?.(m.d);
      } else if (m.t === 'size') {
        resize(m);
      } else if (m.t === 'ping') {
        send({ t: 'alive', q });
      }
    });

  const channel = connect({
    topic: keys.topic,
    onMessage: receive,
    onUp() {
      isUp = true;
      onLink?.(true);
      if (phones.size > 0) sendSnap(null);
    },
    onDown() {
      isUp = false;
      pending = '';
      onLink?.(false);
    },
  });

  const sweep = setInterval(() => {
    for (const [id, seenAt] of phones) {
      if (Date.now() - seenAt > PHONE_TIMEOUT_MS) losePhone(id);
    }
  }, 5000);

  return {
    output(data) {
      buffer += data;
      if (buffer.length > BUFFER_CHARS * 2) buffer = buffer.slice(-BUFFER_CHARS);
      if (!isUp || phones.size === 0) return;
      pending += data;
      if (pending.length > MAX_CHUNK_CHARS * 2) pending = pending.slice(-MAX_CHUNK_CHARS - 1);
      if (!flushTimer) {
        flushTimer = setTimeout(flush, Math.max(FIRST_FLUSH_MS, nextFlushAt - Date.now()));
      }
    },
    warn: (minutes) => send({ t: 'warn', minutes }),
    async close(reason) {
      clearInterval(sweep);
      flush();
      const sent = send({ t: 'exit', reason });
      await Promise.race([sent, new Promise((resolve) => setTimeout(resolve, 1500))]);
      channel.close();
    },
  };
}
