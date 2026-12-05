import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  connect,
  createDecoder,
  encode,
  OP,
  socketPaths,
} from '../mods/cowbell/discord.js';
import { fakeDiscord, tempSocket, UNKNOWN_APP_ID } from './fake-discord.js';

const APP_ID = '123456789012345678';

describe('frames', () => {
  test('a frame split across chunks is decoded once whole', () => {
    const bytes = Buffer.concat([
      encode(OP.FRAME, { a: 1 }),
      encode(OP.PING, { b: 'ü' }),
    ]);
    const decode = createDecoder();
    assert.deepEqual(decode(bytes.subarray(0, 5)), []);
    assert.deepEqual(decode(bytes.subarray(5, 20)), [
      { data: { a: 1 }, op: OP.FRAME },
    ]);
    assert.deepEqual(decode(bytes.subarray(20)), [
      { data: { b: 'ü' }, op: OP.PING },
    ]);
  });

  test('a frame that is not JSON decodes with no data', () => {
    const body = Buffer.from('nope');
    const header = Buffer.alloc(8);
    header.writeUInt32LE(OP.FRAME, 0);
    header.writeUInt32LE(body.length, 4);
    assert.deepEqual(createDecoder()(Buffer.concat([header, body])), [
      { data: null, op: OP.FRAME },
    ]);
  });
});

describe('socketPaths', () => {
  test('Windows uses the ten named pipes', () => {
    const paths = socketPaths('win32', {});
    assert.equal(paths.length, 10);
    assert.equal(paths[0], String.raw`\\.\pipe\discord-ipc-0`);
  });

  test('Unix looks in each temporary folder and the sandboxes, once each', () => {
    const paths = socketPaths('linux', {
      TMPDIR: '/home/me/tmp',
      XDG_RUNTIME_DIR: '/run/user/1000',
    });
    assert.equal(paths[0], '/run/user/1000/discord-ipc-0');
    assert.ok(
      paths.includes('/run/user/1000/app/com.discordapp.Discord/discord-ipc-0'),
    );
    assert.ok(paths.includes('/home/me/tmp/snap.discord/discord-ipc-9'));
    assert.equal(new Set(paths).size, paths.length);
  });
});

describe('connect', () => {
  test('says hello, sets an activity and answers pings', async (t) => {
    const discord = await fakeDiscord();
    t.after(() => discord.close());
    const client = await connect({ clientId: APP_ID, paths: [discord.path] });
    t.after(() => client.close());
    assert.deepEqual(discord.frames[0], {
      data: { client_id: APP_ID, v: 1 },
      op: OP.HANDSHAKE,
    });
    await client.setActivity({ state: 'Testing' });
    assert.deepEqual(discord.activities(), [{ state: 'Testing' }]);

    discord.send(OP.PING, { n: 7 });
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    assert.ok(discord.frames.some((f) => f.op === OP.PONG && f.data.n === 7));
    client.close();
    await discord.close();
  });

  test('skips a path nobody listens on', async (t) => {
    const discord = await fakeDiscord();
    t.after(() => discord.close());
    const client = await connect({
      clientId: APP_ID,
      paths: [tempSocket(), discord.path],
    });
    t.after(() => client.close());
    assert.equal(typeof client.setActivity, 'function');
    client.close();
    await discord.close();
  });

  test('no Discord rejects as absent', async () => {
    await assert.rejects(connect({ clientId: APP_ID, paths: [tempSocket()] }), {
      code: 'absent',
    });
  });

  test('an unknown application is refused with Discord’s code', async (t) => {
    const discord = await fakeDiscord();
    t.after(() => discord.close());
    await assert.rejects(
      connect({ clientId: UNKNOWN_APP_ID, paths: [discord.path] }),
      { code: 4_000 },
    );
    await discord.close();
  });

  test('close() sends CLOSE before hanging up, and reports nothing', async (t) => {
    const discord = await fakeDiscord();
    t.after(() => discord.close());
    const reasons = [];
    const client = await connect({
      clientId: APP_ID,
      onClose: (error) => {
        reasons.push(error.code);
      },
      paths: [discord.path],
    });
    client.close();
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    assert.ok(discord.frames.some((f) => f.op === OP.CLOSE));
    assert.deepEqual(reasons, []);
    await discord.close();
  });

  test('a request Discord never answers drops the connection', async (t) => {
    const discord = await fakeDiscord(undefined, { silent: true });
    t.after(() => discord.close());
    const reasons = [];
    const client = await connect({
      clientId: APP_ID,
      onClose: (error) => {
        reasons.push(error.code);
      },
      paths: [discord.path],
      requestTimeoutMs: 50,
    });
    await assert.rejects(client.setActivity({ state: 'Testing' }), {
      code: 'timeout',
    });
    assert.deepEqual(reasons, ['timeout']);
    await discord.close();
  });

  test('Discord quitting is reported once', async (t) => {
    const discord = await fakeDiscord();
    t.after(() => discord.close());
    const reasons = [];
    await connect({
      clientId: APP_ID,
      onClose: (error) => {
        reasons.push(error.code);
      },
      paths: [discord.path],
    });
    await discord.close();
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    assert.equal(reasons.length, 1);
  });
});
