// A stand-in for the Discord desktop app's RPC socket.
import { randomUUID } from 'node:crypto';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

import { createDecoder, encode, OP } from '../mods/cowbell/discord.js';

export const UNKNOWN_APP_ID = '00000000000000000';

export const tempSocket = () =>
  process.platform === 'win32'
    ? String.raw`\\.\pipe\cowbell-test-` + randomUUID()
    : path.join(os.tmpdir(), `cowbell-test-${randomUUID().slice(0, 8)}.sock`);

// Discord's answer to a command: an ERROR for a refused activity.
const answer = ({ args, cmd, nonce }, refuse) => {
  const refused = cmd === 'SET_ACTIVITY' && refuse(args?.activity ?? null);
  return {
    cmd,
    data: refused ? { code: 4_002, message: 'Bad activity' } : {},
    evt: refused ? 'ERROR' : null,
    nonce,
  };
};

// Answers the handshake (refusing UNKNOWN_APP_ID as Discord does) and, unless
// `silent`, every command; `frames` collects what clients sent.
export const fakeDiscord = async ({
  // Activities Discord answers with an ERROR.
  refuse = () => false,
  silent = false,
  where = tempSocket(),
} = {}) => {
  const frames = [];
  const sockets = new Set();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    const decode = createDecoder();
    socket.on('data', (chunk) => {
      for (const frame of decode(chunk)) {
        frames.push(frame);
        if (frame.op === OP.HANDSHAKE) {
          if (frame.data.client_id === UNKNOWN_APP_ID) {
            socket.end(
              encode(OP.CLOSE, { code: 4_000, message: 'Invalid Client ID' }),
            );
          } else {
            socket.write(
              encode(OP.FRAME, {
                cmd: 'DISPATCH',
                data: { v: 1 },
                evt: 'READY',
              }),
            );
          }
        } else if (!silent && frame.op === OP.FRAME) {
          socket.write(encode(OP.FRAME, answer(frame.data, refuse)));
        }
      }
    });
  });
  await new Promise((resolve) => {
    server.listen(where, resolve);
  });
  return {
    activities: () =>
      frames
        .filter((f) => f.op === OP.FRAME && f.data.cmd === 'SET_ACTIVITY')
        .map((f) => f.data.args.activity ?? null),
    close: () =>
      new Promise((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
    frames,
    path: where,
    // Sends a frame to every connected client.
    send: (op, payload) => {
      for (const socket of sockets) socket.write(encode(op, payload));
    },
  };
};
