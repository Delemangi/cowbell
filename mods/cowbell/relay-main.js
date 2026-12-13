// The relay process, started by start.js: node relay-main.js <folder>.
// Only one runs per folder; a second one exits at once.
/* eslint-disable security/detect-non-literal-fs-filename -- Paths are the relay's own folder. */
import { createHash } from 'node:crypto';
import { appendFileSync, rmSync, statSync, unlinkSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

import { socketPaths } from './discord.js';
import { runRelay } from './relay.js';

const LOG_LIMIT = 256 * 1_024;

const dir = path.resolve(process.argv[2] ?? '.');
const logFile = path.join(dir, 'relay.log');

const log = (line) => {
  try {
    // The log starts over once it grows past the limit.
    if (statSync(logFile, { throwIfNoEntry: false })?.size > LOG_LIMIT) {
      rmSync(logFile, { force: true });
    }
    appendFileSync(logFile, `${new Date().toISOString()} ${line}\n`);
  } catch {
    // Logging is best effort.
  }
};

// The longest Unix socket path every platform takes (macOS: 104 bytes).
const SOCKET_PATH_MAX = 100;

const lockId = createHash('sha256')
  .update(process.platform === 'win32' ? dir.toLowerCase() : dir)
  .digest('hex')
  .slice(0, 16);
// Where relays before this one kept the lock on Unix.
const tempLock = path.join(os.tmpdir(), `cowbell-${lockId}.sock`);

// A pipe or socket only one process can listen on. On Unix it sits in the
// relay's own folder, so a different TMPDIR can't start a second relay; a
// folder too deep for a socket path falls back to the temporary folder.
const lockPath = () => {
  if (process.platform === 'win32') {
    return String.raw`\\.\pipe\cowbell-` + lockId;
  }
  const own = path.join(dir, 'relay.sock');
  return Buffer.byteLength(own) <= SOCKET_PATH_MAX ? own : tempLock;
};

const listen = (where) =>
  new Promise((resolve, reject) => {
    const server = net.createServer((socket) => socket.end());
    server.once('error', reject);
    server.listen(where, () => resolve(server));
  });

const isAnswering = (where) =>
  new Promise((resolve) => {
    const socket = net.createConnection(where);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });

// The lock, or null when another relay holds it. A Unix socket left behind
// by a relay that crashed is removed and taken.
const takeLock = async () => {
  const where = lockPath();
  // A relay from before the update still holds the old lock.
  if (
    where !== tempLock &&
    process.platform !== 'win32' &&
    (await isAnswering(tempLock))
  ) {
    return null;
  }
  try {
    return await listen(where);
  } catch (error) {
    if (
      error.code !== 'EADDRINUSE' ||
      process.platform === 'win32' ||
      (await isAnswering(where))
    )
      return null;
    try {
      unlinkSync(where);
      return await listen(where);
    } catch {
      return null;
    }
  }
};

const lock = await takeLock();
if (lock) {
  log(`started (pid ${process.pid})`);
  const relay = runRelay({
    dir,
    log,
    paths: socketPaths(process.platform, process.env),
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      relay.stop();
    });
  }
  await relay.done;
  lock.close();
  // Nothing else keeps the process alive, so it ends here.
  log('exiting');
}
