// What the mod asks of the machine: starting the relay, writing what Discord
// should show, and reading how the relay is doing. Runs in Herdr.
import { appHome, exec, readTextFile, writeTextFile } from 'herdr';

// How old the relay's last status may be before it counts as gone; it writes
// one every five seconds.
const RELAY_STALE_MS = 15_000;

export const relayDir = () => `${appHome()}/data/cowbell`;
const presenceFile = () => `${relayDir()}/presence.json`;
const statusFile = () => `${relayDir()}/relay.json`;

// Starts the relay (it ends at once if one already runs). Resolves to null,
// or why it couldn't start.
export const startRelay = async () => {
  try {
    const result = await exec(
      'node',
      [`${appHome()}/mods/cowbell/start.js`, relayDir()],
      { timeout: 15_000 },
    );
    return result.code === 0
      ? null
      : (result.stderr.trim().split('\n').at(-1) ?? 'The relay did not start');
  } catch {
    return 'Node.js was not found on PATH';
  }
};

// The relay's last status, with `alive` false when it is gone.
export const readRelay = async () => {
  let value = null;
  try {
    value = JSON.parse((await readTextFile(statusFile())) ?? 'null');
  } catch {
    // A missing or half-written file reads as no relay.
  }
  const alive =
    typeof value?.at === 'number' &&
    Date.now() - value.at < RELAY_STALE_MS &&
    value.status !== 'stopped';
  return {
    alive,
    message: typeof value?.message === 'string' ? value.message : '',
    status: alive ? String(value.status) : 'stopped',
  };
};

// Writes presence.json. writeTextFile replaces a file only while it still
// holds what was last read, so the last text is kept for the next write.
/* eslint-disable require-atomic-updates -- The bell's tick runs one write at a time. */
export const createWriter = () => {
  let expected;
  const write = async (text) => {
    if (expected === undefined) expected = await readTextFile(presenceFile());
    await writeTextFile(presenceFile(), text, expected);
    expected = text;
  };
  return async (text) => {
    try {
      await write(text);
    } catch {
      // Changed by someone else (another window): read it again, once.
      expected = undefined;
      await write(text);
    }
  };
};
/* eslint-enable require-atomic-updates -- Only createWriter needs it. */
