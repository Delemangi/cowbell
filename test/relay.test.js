/* eslint-disable security/detect-non-literal-fs-filename -- Paths are the tests' own temporary folders. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { runRelay, toDiscord } from '../mods/cowbell/relay.js';
import { fakeDiscord, tempSocket, UNKNOWN_APP_ID } from './fake-discord.js';

const APP_ID = '123456789012345678';
const FAST = { gapMs: 0, heartbeatMs: 0, pollMs: 10, retryMs: 20 };

const folder = () => mkdtempSync(path.join(os.tmpdir(), 'cowbell-'));

const writePresence = (dir, presence) =>
  writeFileSync(
    path.join(dir, 'presence.json'),
    JSON.stringify({ at: Date.now(), clientId: APP_ID, v: 1, ...presence }),
  );

const readStatus = (dir) => {
  try {
    return JSON.parse(readFileSync(path.join(dir, 'relay.json'), 'utf8'));
  } catch {
    return null;
  }
};

const until = async (check) => {
  const end = Date.now() + 3_000;
  while (Date.now() < end) {
    if (check()) return;
    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
  }
  assert.fail('timed out');
};

test('toDiscord adds the elapsed clock only when asked', () => {
  const activity = { state: 'x' };
  assert.deepEqual(toDiscord({ activity, elapsed: true }, 5), {
    state: 'x',
    timestamps: { start: 5 },
  });
  assert.deepEqual(toDiscord({ activity, elapsed: false }, 5), activity);
  assert.equal(toDiscord({ activity: null }, 5), null);
});

test('mirrors the presence to Discord, then clears it when Herdr stops writing', async (t) => {
  const discord = await fakeDiscord();
  t.after(() => discord.close());
  const dir = folder();
  writePresence(dir, { activity: { state: 'One' }, elapsed: true });
  const relay = runRelay({ ...FAST, dir, paths: [discord.path], staleMs: 300 });
  t.after(() => relay.stop());

  await until(() => discord.activities().length === 1);
  const [first] = discord.activities();
  assert.equal(first.state, 'One');
  assert.equal(typeof first.timestamps.start, 'number');
  // The status is written after Discord answers, a moment after it records.
  await until(() => readStatus(dir)?.status === 'connected');

  writePresence(dir, { activity: { state: 'Two' }, elapsed: true });
  await until(() => discord.activities().length === 2);
  // The clock keeps running across changes.
  assert.equal(
    discord.activities()[1].timestamps.start,
    first.timestamps.start,
  );

  await relay.done;
  assert.equal(discord.activities().at(-1), null);
  assert.equal(readStatus(dir)?.status, 'stopped');
  await discord.close();
});

test('an unchanged presence is sent once', async (t) => {
  const discord = await fakeDiscord();
  t.after(() => discord.close());
  const dir = folder();
  writePresence(dir, { activity: { state: 'Same' } });
  const relay = runRelay({ ...FAST, dir, paths: [discord.path] });
  t.after(() => relay.stop());
  await until(() => discord.activities().length === 1);
  writePresence(dir, { activity: { state: 'Same' } });
  await new Promise((resolve) => {
    setTimeout(resolve, 100);
  });
  assert.equal(discord.activities().length, 1);
  await relay.stop();
  await discord.close();
});

test('waits for Discord, and connects once it opens', async (t) => {
  const where = tempSocket();
  const dir = folder();
  writePresence(dir, { activity: { state: 'Later' } });
  const relay = runRelay({ ...FAST, dir, paths: [where] });
  t.after(() => relay.stop());
  await until(() => readStatus(dir)?.status === 'waiting');
  const discord = await fakeDiscord({ where });
  t.after(() => discord.close());
  await until(() => discord.activities().length === 1);
  assert.equal(discord.activities()[0].state, 'Later');
  await relay.stop();
  await discord.close();
});

test('reports an application Discord refuses, and one that is missing', async (t) => {
  const discord = await fakeDiscord();
  t.after(() => discord.close());
  const dir = folder();
  writePresence(dir, { activity: { state: 'x' }, clientId: UNKNOWN_APP_ID });
  const relay = runRelay({ ...FAST, dir, paths: [discord.path] });
  t.after(() => relay.stop());
  await until(() => readStatus(dir)?.status === 'rejected');
  writePresence(dir, { activity: { state: 'x' }, clientId: '' });
  await until(() => readStatus(dir)?.status === 'no-app');
  assert.deepEqual(discord.activities(), []);
  await relay.stop();
  await discord.close();
});

test('a null activity clears the presence but keeps the connection', async (t) => {
  const discord = await fakeDiscord();
  t.after(() => discord.close());
  const dir = folder();
  writePresence(dir, { activity: { state: 'On' } });
  const relay = runRelay({ ...FAST, dir, paths: [discord.path] });
  t.after(() => relay.stop());
  await until(() => discord.activities().length === 1);
  writePresence(dir, { activity: null });
  await until(() => discord.activities().length === 2);
  assert.equal(discord.activities()[1], null);
  assert.equal(readStatus(dir)?.status, 'connected');
  await relay.stop();
  await discord.close();
});

const pause = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 150);
  });

test('an activity Discord refuses is not sent again until it changes', async (t) => {
  const discord = await fakeDiscord({
    refuse: (activity) => activity?.state === 'Bad',
  });
  t.after(() => discord.close());
  const dir = folder();
  writePresence(dir, { activity: { state: 'Bad' } });
  const relay = runRelay({ ...FAST, dir, paths: [discord.path] });
  t.after(() => relay.stop());

  await until(() => discord.activities().length === 1);
  await pause();
  assert.equal(discord.activities().length, 1);

  writePresence(dir, { activity: { state: 'Good' } });
  await until(() => discord.activities().at(-1)?.state === 'Good');
  await relay.stop();
});

test('an unreadable presence.json keeps the last one and the connection', async (t) => {
  const discord = await fakeDiscord();
  t.after(() => discord.close());
  const dir = folder();
  writePresence(dir, { activity: { state: 'One' } });
  const relay = runRelay({ ...FAST, dir, paths: [discord.path] });
  t.after(() => relay.stop());

  await until(() => readStatus(dir)?.status === 'connected');
  writeFileSync(path.join(dir, 'presence.json'), '{"at": 1');
  await pause();
  assert.equal(readStatus(dir)?.status, 'connected');
  assert.deepEqual(
    discord.activities().map((a) => a?.state),
    ['One'],
  );
  await relay.stop();
});
