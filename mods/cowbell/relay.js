// The relay: one Node process that holds the Discord connection while Herdr
// runs. The mod writes presence.json; the relay mirrors it to Discord and
// writes relay.json with how that goes. When the mod stops writing (Herdr
// closed or asleep), the relay clears the presence and ends.
/* eslint-disable security/detect-non-literal-fs-filename -- Paths are the relay's own folder. */
import { readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { connect as connectDiscord } from './discord.js';

export const PRESENCE_FILE = 'presence.json';
export const STATUS_FILE = 'relay.json';
// Discord's code for an app ID it doesn't know.
const UNKNOWN_APP = 4_000;

const readJson = async (file) => {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return null;
  }
};

// Written beside it, then moved over it, so the mod never reads half a file.
const writeJson = async (file, value) => {
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(value));
  await rename(temporary, file);
};

// The presence the mod asked for, as Discord takes it: with the elapsed
// clock from `since` when asked for.
export const toDiscord = (presence, since) => {
  const activity = presence?.activity;
  if (!activity || typeof activity !== 'object') return null;
  return since && presence.elapsed
    ? { ...activity, timestamps: { start: since } }
    : activity;
};

const ignore = () => null;

// Waits for the promise, but no longer than ms; a rejection counts as done.
const settle = async (promise, ms) => {
  let timer;
  try {
    await Promise.race([
      promise,
      new Promise((resolve) => {
        timer = setTimeout(resolve, ms);
      }),
    ]);
  } catch {
    // Ending anyway.
  } finally {
    clearTimeout(timer);
  }
};

const failureStatus = (error) => {
  if (error?.code === 'absent') return 'waiting';
  if (error?.code === UNKNOWN_APP) return 'rejected';
  return 'waiting';
};

export const runRelay = ({
  connect = connectDiscord,
  dir,
  // The least time between two activity updates; Discord allows five in 20 s.
  gapMs = 4_000,
  heartbeatMs = 5_000,
  log = ignore,
  now = Date.now,
  paths,
  pollMs = 1_000,
  // Retry waits: Discord not running, and an app it refused.
  rejectedRetryMs = 60_000,
  retryMs = 15_000,
  // How old the mod's last write may be before Herdr counts as gone.
  staleMs = 30_000,
}) => {
  const presenceFile = path.join(dir, PRESENCE_FILE);
  const statusFile = path.join(dir, STATUS_FILE);
  const startedAt = now();

  let client = null;
  let clientId = '';
  let connecting = false;
  let nextAttempt = 0;
  let status = 'waiting';
  let message = '';
  let lastSent = null;
  let lastSendAt = 0;
  let sending = false;
  let since = null;
  let lastStatus = '';
  let lastStatusAt = 0;
  let stopped = false;
  let timer = null;
  const { promise: done, resolve: finished } = Promise.withResolvers();

  const writeStatus = async (force = false) => {
    const snapshot = JSON.stringify({ message, status });
    if (
      !force &&
      snapshot === lastStatus &&
      now() - lastStatusAt < heartbeatMs
    ) {
      return;
    }
    lastStatus = snapshot;
    lastStatusAt = now();
    try {
      await writeJson(statusFile, {
        at: lastStatusAt,
        message,
        pid: process.pid,
        status,
        v: 1,
      });
    } catch (error) {
      log(`status not written: ${error.message}`);
    }
  };

  const setStatus = (next, text = '') => {
    if (next !== status || text !== message) {
      log(text ? [next, text].join(': ') : next);
    }
    status = next;
    message = text;
  };

  const dropClient = () => {
    client?.close();
    client = null;
    lastSent = null;
  };

  const onLost = () => {
    client = null;
    lastSent = null;
    setStatus('waiting', 'Discord closed the connection');
    nextAttempt = now() + retryMs;
  };

  const open = async () => {
    connecting = true;
    const wanted = clientId;
    // Set once connect resolves; a loss before then is remembered in `lost`.
    let opened = null;
    let lost = false;
    try {
      const next = await connect({
        clientId: wanted,
        onClose: () => {
          lost = true;
          if (opened && client === opened) onLost();
        },
        paths,
      });
      opened = next;
      if (stopped || wanted !== clientId) {
        next.close();
      } else if (lost) {
        onLost();
      } else {
        client = next;
        lastSent = null;
        setStatus('connected');
      }
    } catch (error) {
      const next = failureStatus(error);
      setStatus(
        next,
        next === 'rejected' ? 'Discord does not know this application ID' : '',
      );
      nextAttempt = now() + (next === 'rejected' ? rejectedRetryMs : retryMs);
    } finally {
      connecting = false;
    }
  };

  const send = async (activity, key) => {
    sending = true;
    lastSendAt = now();
    try {
      await client.setActivity(activity);
      lastSent = key;
    } catch (error) {
      log(`activity not set: ${error.message}`);
    } finally {
      sending = false;
    }
  };

  const stop = async () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    const current = client;
    client = null;
    if (current) {
      await settle(current.setActivity(null), 1_000);
      current.close();
    }
    setStatus('stopped');
    await writeStatus(true);
    finished();
  };

  // Connects as the app the mod names, again when it changes.
  const syncClient = (wantedId) => {
    if (wantedId !== clientId) {
      clientId = wantedId;
      dropClient();
      nextAttempt = 0;
    }
    if (!clientId) {
      setStatus('no-app');
    } else if (!client && !connecting && now() >= nextAttempt) {
      open();
    }
  };

  // Sends the activity when it changed, no more often than gapMs.
  const syncActivity = async (presence, fresh) => {
    const activity = fresh ? toDiscord(presence, since) : null;
    if (activity && since === null) since = now();
    if (!activity) since = null;
    const shown = toDiscord(presence, since);
    const key = JSON.stringify(fresh ? shown : null);
    if (client && !sending && key !== lastSent && now() - lastSendAt >= gapMs) {
      await send(fresh ? shown : null, key);
    }
  };

  const tick = async () => {
    const presence = await readJson(presenceFile);
    const fresh =
      typeof presence?.at === 'number' && now() - presence.at <= staleMs;
    if (!fresh && now() - startedAt > staleMs) {
      log('Herdr stopped writing; ending');
      await stop();
      return;
    }

    syncClient(String(presence?.clientId ?? ''));
    await syncActivity(presence, fresh);
    await writeStatus();
  };

  const loop = async () => {
    try {
      await tick();
    } catch (error) {
      log(`tick failed: ${error.message}`);
    }
    if (!stopped) timer = setTimeout(loop, pollMs);
  };
  loop();

  return { done, stop };
};
