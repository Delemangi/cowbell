// Starts the relay in the background and returns at once, so Herdr's exec
// doesn't wait for it: node start.js <folder>. The relay exits by itself
// when another one already runs.
/* eslint-disable security/detect-non-literal-fs-filename -- The path is the relay's own folder. */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const dir = path.resolve(process.argv[2] ?? '.');
mkdirSync(dir, { recursive: true });

// The relay outlives this script and stops itself; no timeout applies.
// eslint-disable-next-line n/require-child-process-timeout -- See above.
const child = spawn(
  process.execPath,
  [path.join(import.meta.dirname, 'relay-main.js'), dir],
  { detached: true, stdio: 'ignore', windowsHide: true },
);
child.unref();
process.stdout.write(`${child.pid ?? ''}\n`);
