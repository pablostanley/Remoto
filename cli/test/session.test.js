import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createSecret, isSecret, openChannelKeys } from '../lib/channel.js';
import { createHost } from '../lib/host.js';
import { createPhone } from '../../web/lib/phone.ts';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// A stand-in for Realtime that can drop messages and disconnect people.
function createBus() {
  const members = new Set();
  const bus = {
    log: [],
    drop: () => false,
    join: (handlers) => {
      const me = { up: false, handlers };
      members.add(me);
      const goUp = () => setTimeout(() => { me.up = true; handlers.onUp(); }, 1);
      goUp();
      return {
        me,
        async send(text) {
          if (!me.up) return false;
          bus.log.push(text);
          if (bus.drop(me)) return true;
          for (const other of members) if (other !== me && other.up) setTimeout(() => other.handlers.onMessage(text), 1);
          return true;
        },
        restart() { me.up = false; handlers.onDown(); goUp(); },
        close() { me.up = false; members.delete(me); },
      };
    },
  };
  return bus;
}

async function setup({ secret = createSecret(), phoneSecret = secret } = {}) {
  const bus = createBus();
  const typed = [];
  const links = {};
  let ended = 0;
  const host = await createHost({
    secret,
    connect: (h) => (links.host = bus.join(h)),
    onInput: (d) => typed.push(d),
    onEnd: () => ended++,
  });
  const addPhone = async () => {
    const phone = { screen: '', states: [] };
    const session = await createPhone({
      secret: phoneSecret,
      connect: (h) => (phone.link = bus.join(h)),
      onState: (s, reason) => phone.states.push(reason ? `${s}:${reason}` : s),
      onOutput: (d, replace) => { phone.screen = replace ? d : phone.screen + d; },
    });
    return Object.assign(phone, { session });
  };
  return { bus, host, typed, links, addPhone, ended: () => ended };
}

test('a phone sees earlier output, then live output, and can type', async () => {
  const { host, typed, addPhone } = await setup();
  await wait(10);
  host.output('before\r\n');
  const phone = await addPhone();
  await wait(60);
  assert.equal(phone.screen, 'before\r\n');
  assert.deepEqual(phone.states, ['connected']);
  for (let i = 0; i < 20; i++) host.output(`línea ${i} ✓\r\n`);
  assert.equal(phone.session.input('ls'), true);
  assert.equal(phone.session.input('\r'), true);
  await wait(300);
  assert.match(phone.screen, /^before[\s\S]*línea 19 ✓\r\n$/);
  assert.deepEqual(typed, ['ls', '\r']);
  await host.close('exit');
  await wait(20);
  assert.equal(phone.states.at(-1), 'ended:exit');
});

test('the wrong secret sees nothing and controls nothing', async () => {
  const { host, bus, typed, addPhone } = await setup({ phoneSecret: createSecret() });
  host.output('private');
  const phone = await addPhone();
  await wait(60);
  assert.equal(phone.screen, '');
  assert.equal(phone.session.input('rm'), false);
  assert.deepEqual(typed, []);
  assert.ok(!bus.log.join('').includes('private'));
  await phone.session.close();
  await host.close('exit');
});

test('replayed and reflected messages are ignored', async () => {
  const { host, bus, links, typed, addPhone } = await setup();
  const phone = await addPhone();
  await wait(60);
  phone.session.input('y\r');
  await wait(30);
  const seen = [...bus.log];
  for (const text of seen) {
    links.host.me.handlers.onMessage(text);
    phone.link.me.handlers.onMessage(text);
  }
  await wait(30);
  assert.deepEqual(typed, ['y\r']);
  await phone.session.close();
  await host.close('exit');
});

test('a phone that misses output catches up', async () => {
  const { host, bus, links, addPhone } = await setup();
  const phone = await addPhone();
  await wait(60);
  host.output('one ');
  await wait(150);
  bus.drop = (from) => from === links.host.me;
  host.output('two ');
  await wait(150);
  bus.drop = () => false;
  host.output('three');
  await wait(300);
  assert.equal(phone.screen, 'one two three');
  await phone.session.close();
  await host.close('exit');
});

test('both sides recover from a dropped connection', async () => {
  const { host, links, typed, addPhone } = await setup();
  const phone = await addPhone();
  await wait(60);
  host.output('one ');
  await wait(150);
  phone.link.restart();
  assert.equal(phone.session.input('lost'), false);
  host.output('two ');
  await wait(150);
  links.host.restart();
  host.output('three');
  await wait(300);
  assert.equal(phone.screen, 'one two three');
  assert.equal(phone.session.input('ok'), true);
  await wait(20);
  assert.deepEqual(typed, ['ok']);
  await phone.session.close();
  await host.close('exit');
});

test('two phones stay in sync and either can end the session', async () => {
  const { host, addPhone, ended } = await setup();
  const first = await addPhone();
  await wait(60);
  host.output('a');
  await wait(5);
  const second = await addPhone();
  await wait(200);
  host.output('b');
  await wait(200);
  assert.equal(first.screen, 'ab');
  assert.equal(second.screen, 'ab');
  await second.session.end();
  await wait(20);
  assert.equal(ended(), 1);
  await first.session.close();
  await host.close('ended');
});

test('runaway output stays within the rate limits', async () => {
  const { host, bus, addPhone } = await setup();
  const phone = await addPhone();
  await wait(60);
  const before = bus.log.length;
  const started = Date.now();
  while (Date.now() - started < 1500) {
    host.output('x'.repeat(5000) + '\n');
    await wait(2);
  }
  const sent = bus.log.slice(before);
  assert.ok(sent.length <= 16, `${sent.length} messages`);
  assert.ok(sent.every((m) => m.length < 200_000));
  assert.ok(sent.join('').length < 250_000, `${sent.join('').length} characters`);
  await phone.session.close();
  await host.close('exit');
});

test('nothing is sent while no phone is connected', async () => {
  const { host, bus } = await setup();
  await wait(10);
  host.output('quiet');
  await wait(50);
  assert.equal(bus.log.length, 0);
  await host.close('exit');
});

test('secrets fit in a link, and both sides agree on the channel', async () => {
  const secret = createSecret();
  assert.ok(isSecret(secret));
  assert.ok(!isSecret(secret + 'x'));
  const [a, b] = await Promise.all([openChannelKeys(secret, 'computer'), openChannelKeys(secret, 'phone')]);
  assert.equal(a.topic, b.topic);
  assert.ok(!a.topic.includes(secret));
});

test('the web app has the same channel code', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.equal(read('../../web/lib/channel.js'), read('../lib/channel.js'));
});
