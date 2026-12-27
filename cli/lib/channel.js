// Encrypted session channel, shared by the CLI and the web app.
//
// The CLI makes one random secret per session and puts it in the link's
// #fragment, which browsers never send to a server. The channel name and both
// encryption keys come from that secret, so whoever carries the messages sees
// only a random channel name and ciphertext.
//
// This file is the source. web/lib/channel.js is a copy: run
// `npm run sync:channel` after changing it.

const subtle = globalThis.crypto.subtle;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const EVENT = 'm';

export function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(text) {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

export function randomId(bytes = 16) {
  return toBase64Url(globalThis.crypto.getRandomValues(new Uint8Array(bytes)));
}

export const createSecret = () => randomId(32);

export function isSecret(text) {
  return typeof text === 'string' && /^[A-Za-z0-9_-]{43}$/.test(text);
}

// role is 'computer' or 'phone'. Each direction has its own key, so a message
// can't be bounced back to the side that sent it.
export async function openChannelKeys(secret, role) {
  const master = await subtle.importKey('raw', fromBase64Url(secret), 'HKDF', false, [
    'deriveBits',
    'deriveKey',
  ]);
  const params = (info) => ({
    name: 'HKDF',
    hash: 'SHA-256',
    salt: new Uint8Array(32),
    info: encoder.encode(`remoto/v2/${info}`),
  });
  const deriveKey = (info, usage) =>
    subtle.deriveKey(params(info), master, { name: 'AES-GCM', length: 256 }, false, [usage]);

  const other = role === 'computer' ? 'phone' : 'computer';
  const [topic, sendKey, receiveKey] = await Promise.all([
    subtle.deriveBits(params('topic'), master, 128),
    deriveKey(`from-${role}`, 'encrypt'),
    deriveKey(`from-${other}`, 'decrypt'),
  ]);

  return {
    topic: `remoto:${toBase64Url(new Uint8Array(topic))}`,

    async seal(message) {
      const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
      const data = encoder.encode(JSON.stringify(message));
      const sealed = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, sendKey, data));
      const packed = new Uint8Array(iv.length + sealed.length);
      packed.set(iv);
      packed.set(sealed, iv.length);
      return toBase64Url(packed);
    },

    // Returns null for anything not written by the other side with this secret.
    async open(text) {
      try {
        const packed = fromBase64Url(text);
        const data = await subtle.decrypt(
          { name: 'AES-GCM', iv: packed.subarray(0, 12) },
          receiveKey,
          packed.subarray(12)
        );
        return JSON.parse(decoder.decode(data));
      } catch {
        return null;
      }
    },
  };
}

// Runs async work one item at a time, so encryption can't reorder messages.
export function createQueue() {
  let tail = Promise.resolve();
  return (work) => {
    tail = tail.then(work).catch(() => {});
    return tail;
  };
}

// Keeps one Realtime channel open and rejoins it after drops.
export function connectChannel({ RealtimeClient, transport = undefined, config, topic, onMessage, onUp, onDown }) {
  const endpoint = `${config.url.replace(/^http/, 'ws')}/realtime/v1`;
  let client = null;
  let channel = null;
  let isUp = false;
  let closed = false;
  let retry = null;

  const setUp = (next) => {
    if (isUp === next) return;
    isUp = next;
    if (next) onUp?.();
    else onDown?.();
  };

  const drop = () => {
    clearTimeout(retry);
    const oldClient = client;
    client = null;
    channel = null;
    oldClient?.disconnect();
  };

  const open = () => {
    drop();
    if (closed) return;
    client = new RealtimeClient(endpoint, { params: { apikey: config.key }, transport });
    const current = client.channel(topic, { config: { broadcast: { self: false } } });
    channel = current;
    current.on('broadcast', { event: EVENT }, ({ payload }) => {
      if (channel === current && typeof payload?.d === 'string') onMessage(payload.d);
    });
    current.subscribe((status) => {
      if (channel !== current) return;
      if (status === 'SUBSCRIBED') {
        clearTimeout(retry);
        setUp(true);
        return;
      }
      setUp(false);
      // The library rejoins by itself. Start over if that hasn't worked.
      clearTimeout(retry);
      retry = setTimeout(open, status === 'CLOSED' ? 1000 : 10000);
    });
  };

  open();

  return {
    async send(text) {
      if (!isUp || !channel) return false;
      return (await channel.send({ type: 'broadcast', event: EVENT, payload: { d: text } })) === 'ok';
    },
    restart() {
      setUp(false);
      open();
    },
    close() {
      closed = true;
      isUp = false;
      drop();
    },
  };
}
