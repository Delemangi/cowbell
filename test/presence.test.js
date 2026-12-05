import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  agentSummary,
  buildActivity,
  DEFAULT_SETTINGS,
  fitText,
  HERDR_URL,
  IDLE_MS,
  isAppId,
  isIdle,
  lastWorked,
  presenceOf,
  programSummary,
  readSettings,
} from '../mods/cowbell/presence.js';

const space = (id, name, active = false) => ({ active, id, name });
const agent = (address, status, extra = {}) => ({
  address,
  focused: false,
  program: { key: 'claude', name: 'Claude Code' },
  status,
  ...extra,
});

const spaces = [
  space('s1', 'sandglass', true),
  space('s2', 'secret'),
  space('s3', '~'),
];
const settings = (change = {}) => ({ ...DEFAULT_SETTINGS, ...change });

describe('readSettings', () => {
  test('fills in defaults and drops what is malformed', () => {
    assert.deepEqual(readSettings(null), DEFAULT_SETTINGS);
    assert.deepEqual(
      readSettings({
        agent: 'yes',
        clientId: 'abc',
        enabled: false,
        hidden: ['a', 3],
      }),
      { ...DEFAULT_SETTINGS, enabled: false, hidden: ['a'] },
    );
    assert.equal(
      readSettings({ clientId: ' 123456789012345678 ' }).clientId,
      '123456789012345678',
    );
  });

  test('isAppId takes Discord snowflakes only', () => {
    assert.ok(isAppId('123456789012345678'));
    assert.ok(!isAppId('12345'));
    assert.ok(!isAppId('12345678901234567a'));
  });
});

describe('text', () => {
  test('fitText keeps Discord’s 2 to 128 characters', () => {
    assert.equal(fitText(''), null);
    assert.equal([...fitText('x')].length, 2);
    const long = fitText('a'.repeat(200));
    assert.equal([...long].length, 128);
    assert.ok(long.endsWith('…'));
  });

  test('agentSummary counts agents and working ones', () => {
    assert.equal(agentSummary([]), 'No agents running');
    assert.equal(agentSummary([agent('a', 'idle')]), '1 agent');
    assert.equal(
      agentSummary([
        agent('a', 'working'),
        agent('b', 'working'),
        agent('c', 'blocked'),
      ]),
      '3 agents · 2 working',
    );
  });
});

describe('programs', () => {
  test('programSummary counts per program, most first, then by name', () => {
    const codex = { key: 'codex', name: 'Codex' };
    const amp = { key: 'amp', name: 'Amp' };
    assert.equal(programSummary([]), '');
    assert.equal(
      programSummary([
        agent('a', 'idle', { program: codex }),
        agent('b', 'idle', { program: amp }),
        agent('c', 'idle'),
        agent('d', 'idle'),
      ]),
      '2 Claude Code · 1 Amp · 1 Codex',
    );
    assert.equal(
      programSummary([{ address: 'x', app: 'mystery', status: 'idle' }]),
      '1 mystery',
    );
  });

  test('the focused agent’s icon wins over the busiest program', () => {
    const activity = buildActivity({
      agents: [
        agent('a', 'working'),
        agent('b', 'working'),
        agent('c', 'idle', { program: { key: 'codex', name: 'Codex' } }),
      ],
      focused: { agent: 'c' },
      settings: DEFAULT_SETTINGS,
      spaces,
    });
    assert.equal(activity.assets.small_image, 'codex');
  });
});

describe('idle', () => {
  const now = 10 * IDLE_MS;
  const quiet = [
    agent('a', 'idle', { since: now - IDLE_MS - 1 }),
    agent('b', 'done', { since: now - IDLE_MS - 5 }),
  ];

  test('lastWorked is now while one works, else the latest change', () => {
    assert.equal(lastWorked([agent('a', 'working', { since: 1 })], now), now);
    assert.equal(lastWorked(quiet, now), now - IDLE_MS - 1);
    assert.equal(lastWorked([agent('a', 'idle')], now), null);
    assert.equal(lastWorked([], now), null);
  });

  test('hides after IDLE_MS without work, unless turned off', () => {
    assert.ok(isIdle(quiet, DEFAULT_SETTINGS, now));
    assert.ok(!isIdle(quiet, settings({ idle: false }), now));
    assert.ok(!isIdle(quiet, DEFAULT_SETTINGS, now - 2));
    assert.ok(!isIdle([], DEFAULT_SETTINGS, now));
    assert.equal(
      buildActivity({
        agents: quiet,
        focused: null,
        now,
        settings: DEFAULT_SETTINGS,
        spaces,
      }),
      null,
    );
    assert.notEqual(
      buildActivity({
        agents: [...quiet, agent('c', 'working')],
        focused: null,
        now,
        settings: DEFAULT_SETTINGS,
        spaces,
      }),
      null,
    );
  });
});

describe('buildActivity', () => {
  const codex = { key: 'codex', name: 'Codex' };
  const agents = [
    agent('t1', 'working', { focused: true }),
    agent('t2', 'idle'),
    agent('t3', 'working', { program: codex }),
  ];
  const off = { agent: false, button: false, programs: false, spaces: false };

  test('by default: programs, counts, the agent’s icon and the button', () => {
    assert.deepEqual(
      buildActivity({
        agents,
        focused: { agent: 't3', space: 's1' },
        settings: DEFAULT_SETTINGS,
        spaces,
      }),
      {
        assets: {
          large_image: 'herdr',
          large_text: 'Herdr',
          small_image: 'codex',
          small_text: 'Codex',
        },
        buttons: [{ label: 'Get Herdr', url: HERDR_URL }],
        details: '2 Claude Code · 1 Codex',
        state: '3 agents · 2 working',
      },
    );
  });

  test('everything optional off leaves the logo and the counts', () => {
    assert.deepEqual(
      buildActivity({
        agents,
        focused: { agent: 't1', space: 's1' },
        settings: settings(off),
        spaces,
      }),
      {
        assets: { large_image: 'herdr', large_text: 'Herdr' },
        state: '3 agents · 2 working',
      },
    );
  });

  test('without a focused agent, the busiest program’s icon shows', () => {
    const activity = buildActivity({
      agents: [
        agent('a', 'idle', { program: codex }),
        agent('b', 'idle', { program: codex }),
        agent('c', 'working'),
      ],
      focused: null,
      settings: DEFAULT_SETTINGS,
      spaces,
    });
    assert.equal(activity.assets.small_image, 'claude');
  });

  test('a program without an uploaded icon shows none', () => {
    const activity = buildActivity({
      agents: [
        agent('a', 'idle', { program: { key: 'nvim', name: 'Neovim' } }),
      ],
      focused: null,
      settings: DEFAULT_SETTINGS,
      spaces,
    });
    assert.equal(activity.assets.small_image, undefined);
    assert.equal(activity.details, '1 Neovim');
  });

  test('space names come first when on, unless hidden', () => {
    const only = { ...off, spaces: true };
    const shown = (focused, change = {}) =>
      buildActivity({
        agents: [],
        focused,
        settings: settings({ ...only, ...change }),
        spaces,
      }).details;
    assert.equal(shown({ space: 's1' }), 'sandglass');
    assert.equal(shown({ space: 's3' }), 'Home');
    assert.equal(shown(null), 'sandglass');
    assert.equal(shown({ space: 's2' }, { hidden: ['secret'] }), undefined);
    assert.equal(
      buildActivity({
        agents,
        focused: { space: 's1' },
        settings: settings({ ...only, programs: true }),
        spaces,
      }).details,
      'sandglass · 2 Claude Code · 1 Codex',
    );
  });

  test('paused shares nothing', () => {
    assert.equal(
      buildActivity({
        agents,
        focused: null,
        settings: settings({ enabled: false }),
        spaces,
      }),
      null,
    );
  });
});

test('presenceOf carries the application and the clock setting', () => {
  const presence = presenceOf({
    agents: [],
    focused: null,
    settings: settings({ clientId: '123456789012345678', time: false }),
    spaces,
  });
  assert.equal(presence.clientId, '123456789012345678');
  assert.equal(presence.elapsed, false);
  assert.equal(presence.v, 1);
});
