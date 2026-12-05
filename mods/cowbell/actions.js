// What Cowbell does in Herdr besides drawing: its settings, the palette's
// toggle and putting the bell in the layout.
import { layout, layouts, nextCommand, run, setShared, shared } from 'herdr';

import { copyName, hasNode, isShipped, withBellAdded } from './layout.js';
import { readSettings } from './presence.js';

export const MOD = 'cowbell';
export const BELL_ID = 'cowbell-bell';
const SETTINGS_KEY = 'cowbell.settings';
const SWITCH_WAIT_MS = 3_000;
const SWITCH_STEP_MS = 100;

// Kept in Herdr's shared values, so the bell and the dialog see the same.
export const loadSettings = () => readSettings(shared(SETTINGS_KEY));
export const saveSettings = (change) =>
  setShared(SETTINGS_KEY, { ...loadSettings(), ...change });

const shownLayout = () => String(shared('layout') ?? '');

export const hasBell = () => {
  try {
    return hasNode(layout(), BELL_ID);
  } catch {
    // When the layout can't be read, nothing is offered.
    return true;
  }
};

// The palette's "Pause or resume Discord presence" reaches the bell. Each
// command asks for the next; closing the copy cancels the wait.
export const listenForToggle = (cx) => {
  const waitForCommand = async (later) => {
    let command;
    try {
      command = await nextCommand();
    } catch {
      return;
    }
    if (command === 'toggle') {
      saveSettings({ enabled: !loadSettings().enabled });
      later.notify();
    }
    // Not awaited, so the waits don't pile up into one chain.
    if (typeof command === 'string') waitForCommand(later);
  };
  cx.spawn(waitForCommand);
};

const waitForLayout = async (later, name) => {
  let waited = 0;
  while (shownLayout() !== name) {
    if (waited >= SWITCH_WAIT_MS) return false;
    await later.sleep(SWITCH_STEP_MS);
    waited += SWITCH_STEP_MS;
  }
  return true;
};

// Adds the bell to the shown layout; Herdr's own layouts get a personal copy
// first, made once. Resolves to null when the bell is there, else why not.
export const placeBell = async (later) => {
  if (!withBellAdded(layout(), MOD, BELL_ID)) {
    return hasNode(layout(), BELL_ID)
      ? null
      : 'This layout has no status bar or sidebar footer for the bell.';
  }
  const name = shownLayout();
  if (isShipped(name)) {
    const copy = copyName(name);
    if (layouts().includes(copy)) run('layout.switch', { name: copy });
    else run('layout.clone', { as: copy, name });
    if (!(await waitForLayout(later, copy))) {
      return `Herdr didn't switch to "${copy}".`;
    }
  }
  const next = withBellAdded(layout(), MOD, BELL_ID);
  if (next) run('layout.set', { layout: next });
  return hasNode(layout(), BELL_ID) ? null : "Herdr didn't take the change.";
};
