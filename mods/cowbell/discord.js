// Discord's local RPC: length-prefixed JSON frames over a named pipe
// (Windows) or a Unix socket, to the Discord desktop app on this machine.
// Runs under Node, in the relay.
/* eslint-disable security/detect-non-literal-fs-filename -- Paths are Discord's own sockets. */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';

export const OP = { CLOSE: 2, FRAME: 1, HANDSHAKE: 0, PING: 3, PONG: 4 };
const HEADER = 8;
const PIPES = 10;

export const encode = (op, payload) => {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  const header = Buffer.alloc(HEADER);
  header.writeUInt32LE(op, 0);
  header.writeUInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
};

// Splits a byte stream into frames, keeping a partial one for the next chunk.
export const createDecoder = () => {
  let pending = Buffer.alloc(0);
  return (chunk) => {
    pending = Buffer.concat([pending, chunk]);
    const frames = [];
    while (pending.length >= HEADER) {
      const size = pending.readUInt32LE(4);
      if (pending.length < HEADER + size) break;
      const op = pending.readUInt32LE(0);
      const text = pending.subarray(HEADER, HEADER + size).toString('utf8');
      pending = pending.subarray(HEADER + size);
      let data = null;
      try {
        data = JSON.parse(text);
      } catch {
        // A frame that isn't JSON carries nothing to act on.
      }
      frames.push({ data, op });
    }
    return frames;
  };
};

// Where Discord listens on Unix, under each temporary folder: directly, and
// inside the Flatpak and Snap sandboxes.
const SANDBOXES = [
  '',
  'app/com.discordapp.Discord',
  'app/com.discordapp.DiscordCanary',
  'app/dev.vencord.Vesktop',
  'snap.discord',
  'snap.discord-canary',
];

// Every place Discord may listen, in the order to try them.
export const socketPaths = (platform, env) => {
  const numbers = Array.from({ length: PIPES }, (_, i) => i);
  if (platform === 'win32') {
    return numbers.map((i) => String.raw`\\.\pipe\discord-ipc-` + i);
  }
  const bases = [
    ...new Set(
      [env.XDG_RUNTIME_DIR, env.TMPDIR, env.TMP, env.TEMP, '/tmp'].filter(
        Boolean,
      ),
    ),
  ];
  return bases.flatMap((base) =>
    SANDBOXES.flatMap((sandbox) =>
      numbers.map((i) => path.posix.join(base, sandbox, `discord-ipc-${i}`)),
    ),
  );
};

const openSocket = (where) =>
  new Promise((resolve, reject) => {
    const socket = net.createConnection(where);
    socket.once('connect', () => {
      socket.off('error', reject);
      resolve(socket);
    });
    socket.once('error', reject);
  });

// Connects to the first Discord that answers and says hello as the given
// app. Resolves to a client once Discord is ready; rejects with
// `code` 'absent' when no Discord listens, or the code Discord closed with
// (4000: an unknown app ID). `onClose` hears of a connection lost after
// that, including a request Discord never answered; not of close().
export const connect = async ({
  clientId,
  onClose = () => null,
  paths,
  requestTimeoutMs = 10_000,
  timeoutMs = 5_000,
}) => {
  // Named pipes can't be listed cheaply; Unix sockets that don't exist are
  // skipped before trying them.
  const candidates = paths.filter(
    (where) => where.startsWith(String.raw`\\`) || existsSync(where),
  );
  let socket = null;
  for (const where of candidates) {
    try {
      socket = await openSocket(where);
      break;
    } catch {
      // Not this one; Discord takes the first free number.
    }
  }
  if (!socket) {
    throw Object.assign(new Error('Discord is not running'), {
      code: 'absent',
    });
  }

  const decode = createDecoder();
  const pending = new Map();
  let ready = null;
  let closed = false;
  const send = (op, payload) => {
    if (!closed) socket.write(encode(op, payload));
  };

  // Ends the connection once. `byUs` (close()) lets queued frames out and
  // tells no one; otherwise the socket goes at once and the loss is reported.
  const finish = (error, byUs = false) => {
    if (closed) return;
    closed = true;
    for (const { reject, timer } of pending.values()) {
      clearTimeout(timer);
      reject(error);
    }
    pending.clear();
    if (byUs) {
      socket.end();
      return;
    }
    socket.destroy();
    // Before Discord is ready, the failure goes to connect's caller instead.
    if (ready) ready.reject(error);
    else onClose(error);
  };

  const onFrame = ({ data, op }) => {
    if (op === OP.PING) {
      send(OP.PONG, data);
    } else if (op === OP.CLOSE) {
      finish(
        Object.assign(new Error(data?.message ?? 'Discord closed'), {
          code: data?.code ?? 'closed',
        }),
      );
    } else if (op === OP.FRAME && data?.evt === 'READY') {
      ready?.resolve(data.data);
    } else if (op === OP.FRAME && pending.has(data?.nonce)) {
      const waiting = pending.get(data.nonce);
      pending.delete(data.nonce);
      clearTimeout(waiting.timer);
      if (data.evt === 'ERROR') {
        waiting.reject(new Error(data.data?.message ?? 'Discord error'));
      } else {
        waiting.resolve(data.data);
      }
    }
  };

  socket.on('data', (chunk) => {
    for (const frame of decode(chunk)) onFrame(frame);
  });
  socket.on('error', (error) => finish(error));
  socket.on('close', () =>
    finish(Object.assign(new Error('Discord closed'), { code: 'closed' })),
  );

  const hello = new Promise((resolve, reject) => {
    ready = { reject, resolve };
  });
  const helloTimer = setTimeout(
    () =>
      finish(
        Object.assign(new Error('Discord did not answer'), { code: 'timeout' }),
      ),
    timeoutMs,
  );
  send(OP.HANDSHAKE, { client_id: clientId, v: 1 });
  try {
    await hello;
  } finally {
    clearTimeout(helloTimer);
    ready = null;
  }

  const request = (cmd, args) =>
    new Promise((resolve, reject) => {
      if (closed) {
        reject(new Error('Discord closed'));
        return;
      }
      const nonce = randomUUID();
      // A Discord that stops answering counts as gone, so the caller
      // reconnects rather than waiting forever.
      const timer = setTimeout(
        () =>
          finish(
            Object.assign(new Error('Discord did not answer'), {
              code: 'timeout',
            }),
          ),
        requestTimeoutMs,
      );
      pending.set(nonce, { reject, resolve, timer });
      send(OP.FRAME, { args, cmd, nonce });
    });

  return {
    close: () => {
      if (closed) return;
      send(OP.CLOSE, {});
      finish(Object.assign(new Error('Closed'), { code: 'closed' }), true);
    },
    // Null clears the activity. Discord also clears it when the process
    // named by `pid` ends.
    setActivity: (activity) =>
      request('SET_ACTIVITY', {
        pid: process.pid,
        ...(activity && { activity }),
      }),
  };
};
