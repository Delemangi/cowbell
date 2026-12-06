// What Discord shows, built from Herdr's spaces and agents and the person's
// settings. Pure: no Herdr imports, so the Node tests can load it.

// The Discord app Cowbell shows under ("Playing Herdr").
export const DEFAULT_CLIENT_ID = '1578877804358148098';

export const DEFAULT_SETTINGS = Object.freeze({
  // Show the focused (else busiest) agent's icon, named on hover.
  agent: true,
  // Show a "Get Herdr" link button.
  button: true,
  // Another Discord app to show under; '' uses Cowbell's own.
  clientId: '',
  // Share anything at all.
  enabled: true,
  // Space names never shown, whatever `spaces` says.
  hidden: Object.freeze([]),
  // Share nothing once no agent has worked for IDLE_MS.
  idle: true,
  // Show the agents by program, e.g. "3 Claude · 1 Codex", all on hover.
  programs: true,
  // Show the focused space's name.
  spaces: false,
  // Show the time since sharing started.
  time: true,
});

const BOOLEANS = [
  'agent',
  'button',
  'enabled',
  'idle',
  'programs',
  'spaces',
  'time',
];
// How long agents may sit without working before the presence goes away.
export const IDLE_MS = 30 * 60_000;
const APP_ID = /^\d{17,20}$/u;

// Settings as stored, with anything missing or malformed set to its default.
export const readSettings = (stored) => {
  const value = stored && typeof stored === 'object' ? stored : {};
  const settings = { ...DEFAULT_SETTINGS };
  for (const key of BOOLEANS) {
    if (typeof value[key] === 'boolean') settings[key] = value[key];
  }
  if (Array.isArray(value.hidden)) {
    settings.hidden = value.hidden.filter((name) => typeof name === 'string');
  }
  if (
    typeof value.clientId === 'string' &&
    APP_ID.test(value.clientId.trim())
  ) {
    settings.clientId = value.clientId.trim();
  }
  return settings;
};

export const isAppId = (text = '') => APP_ID.test(String(text).trim());

export const clientIdOf = (settings) => settings.clientId || DEFAULT_CLIENT_ID;

// Discord takes 2 to 128 characters per line.
const MAX_TEXT = 128;
const MIN_TEXT = 2;
// A blank character (braille U+2800) that Discord counts, for
// one-character names.
const FILLER = '⠀';

export const fitText = (text = '') => {
  const trimmed = String(text).trim();
  if (!trimmed) return null;
  const chars = [...trimmed];
  if (chars.length > MAX_TEXT) {
    return `${chars.slice(0, MAX_TEXT - 1).join('')}…`;
  }
  return chars.length < MIN_TEXT ? trimmed + FILLER : trimmed;
};

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// About how many characters Discord shows on a line before cutting it. The
// counts line is lowercase and digits, which are narrower, so it gets more.
const LINE_CHARS = 32;
const COUNTS_CHARS = 34;

// Agents that need the person: asking something (blocked), or finished
// while they weren't looking (done).
const WAITING = new Set(['blocked', 'done']);

// "3 agents · 1 working · 2 waiting", or that none run. When that is too
// long, the total goes; the programs line adds up to it.
export const agentSummary = (agents) => {
  if (agents.length === 0) return 'No agents running';
  const working = agents.filter((a) => a.status === 'working').length;
  const waiting = agents.filter((a) => WAITING.has(a.status)).length;
  const counts = [
    working > 0 ? `${working} working` : null,
    waiting > 0 ? `${waiting} waiting` : null,
  ].filter(Boolean);
  const full = [plural(agents.length, 'agent'), ...counts].join(' · ');
  return full.length <= COUNTS_CHARS || counts.length < 2
    ? full
    : counts.join(' · ');
};

// The space the person is looking at.
const focusedSpace = (spaces, focused) =>
  spaces.find((s) => s.id === focused?.space) ??
  spaces.find((s) => s.active) ??
  null;

// The agent the person is looking at, if any.
const focusedAgent = (agents, focused) =>
  agents.find((a) => a.address === focused?.agent) ??
  agents.find((a) => a.focused) ??
  null;

// A space Herdr names after the home folder is called "~".
const spaceLabel = (space) => (space.name === '~' ? 'Home' : space.name);

export const isHidden = (settings, space) =>
  !settings.spaces || settings.hidden.includes(space?.name);

// Herdr's agent programs with an uploaded Discord icon, keyed as in
// programs.json; assets/agents/ holds them.
const AGENT_ICONS = new Set([
  'amp',
  'antigravity',
  'claude',
  'codex',
  'copilot',
  'crush',
  'cursor',
  'dsh-tui',
  'gemini',
  'goose',
  'grok',
  'hermes',
  'kimi',
  'kiro',
  'omp',
  'opencode',
  'pi',
  'pig',
  'qoder',
]);

export const HERDR_URL = 'https://herdr.dev';

const programName = (agent) => agent?.program?.name || agent?.app || 'Agent';

// Shorter names for the visible line, keyed as in programs.json; the hover
// keeps Herdr's own.
const SHORT_NAMES = new Map([
  ['claude', 'Claude'],
  ['command-code', 'Command'],
  ['dsh-tui', 'DeepSeek'],
  ['mastracode', 'Mastra'],
]);

const shortName = (agent) =>
  SHORT_NAMES.get(agent?.program?.key) ?? programName(agent);

// QuickJS has no Intl, so names sort by code point.
const byText = (a, b) => {
  if (a < b) return -1;
  return a > b ? 1 : 0;
};

// "3 Claude Code", "1 Codex", most first, then by name.
const programCounts = (agents, nameOf) => {
  const counts = new Map();
  for (const agent of agents) {
    const name = nameOf(agent);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts]
    .toSorted(([a, x], [b, y]) => y - x || byText(a, b))
    .map(([name, count]) => `${count} ${name}`);
};

// Agents per program, most first: "3 Claude Code · 1 Codex".
export const programSummary = (agents) =>
  programCounts(agents, programName).join(' · ');

// As many programs as fit in `room` characters, short-named, then how many
// more there are: "8 OpenCode · 1 Claude +2". At least one always shows.
export const fitPrograms = (agents, room = LINE_CHARS) => {
  const parts = programCounts(agents, shortName);
  const withRest = (shown) => {
    const more = parts.length - shown;
    return parts.slice(0, shown).join(' · ') + (more > 0 ? ` +${more}` : '');
  };
  for (let shown = parts.length; shown > 1; shown -= 1) {
    const text = withRest(shown);
    if ([...text].length <= room) return text;
  }
  return withRest(Math.min(1, parts.length));
};

// The agent whose icon shows: the focused one, else the program with the
// most agents working, then the most agents.
const iconAgent = (agents, focused) => {
  const agent = focusedAgent(agents, focused);
  if (agent) return agent;
  const score = (key) => {
    const same = agents.filter((a) => a.program?.key === key);
    return (
      same.filter((a) => a.status === 'working').length * 1_000 + same.length
    );
  };
  return (
    agents.toSorted(
      (a, b) => score(b.program?.key) - score(a.program?.key),
    )[0] ?? null
  );
};

const smallIcon = (agent) => {
  const key = agent?.program?.key;
  return AGENT_ICONS.has(key)
    ? { small_image: key, small_text: programName(agent) }
    : {};
};

// When an agent last worked: now while one works, else the latest change of
// state (finishing, or going idle). Null when Herdr can't tell.
export const lastWorked = (agents, now) => {
  if (agents.some((a) => a.status === 'working')) return now;
  const times = agents
    .map((a) => a.since)
    .filter((since) => typeof since === 'number');
  return times.length > 0 ? Math.max(...times) : null;
};

// True when the idle setting hides the presence: agents run but none has
// worked for IDLE_MS. With no agents, or no times, nothing is hidden.
export const isIdle = (agents, settings, now = Date.now()) => {
  if (!settings.idle) return false;
  const last = lastWorked(agents, now);
  return last !== null && now - last > IDLE_MS;
};

// The activity for Discord's SET_ACTIVITY, or null to share nothing.
export const buildActivity = ({
  agents = [],
  focused,
  now = Date.now(),
  settings,
  spaces = [],
}) => {
  if (!settings.enabled || isIdle(agents, settings, now)) return null;
  const space = focusedSpace(spaces, focused);
  const where = space && !isHidden(settings, space) ? spaceLabel(space) : null;
  // The space name comes first and leaves the programs the rest of the line.
  const room = LINE_CHARS - (where ? [...where].length + 3 : 0);
  const details = fitText(
    [where, settings.programs ? fitPrograms(agents, room) : null]
      .filter(Boolean)
      .join(' · '),
  );
  // Hovering the logo shows every program by its full name.
  const everyProgram = settings.programs ? programSummary(agents) : '';
  return {
    assets: {
      large_image: 'herdr',
      large_text: fitText(everyProgram) ?? 'Herdr',
      ...(settings.agent && smallIcon(iconAgent(agents, focused))),
    },
    ...(settings.button && {
      buttons: [{ label: 'Get Herdr', url: HERDR_URL }],
    }),
    ...(details && { details }),
    state: fitText(agentSummary(agents)),
  };
};

// What the mod writes for the relay. `at` is added when it is written.
export const presenceOf = ({ agents, focused, settings, spaces }) => ({
  activity: buildActivity({ agents, focused, settings, spaces }),
  clientId: clientIdOf(settings),
  elapsed: settings.time,
  v: 1,
});
