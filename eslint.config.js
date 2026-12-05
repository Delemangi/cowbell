import { base, node, perfectionist, prettier } from 'eslint-config-imperium';

// Modules Herdr provides to mods at runtime.
const HERDR_MODULES = ['^herdr$', '^gpui-kit$', '^gpui-base$'];

// What Herdr runs in QuickJS: main.js and every module it imports. The relay
// (`discord.js`, `relay.js`, `relay-main.js`, `start.js`) runs under Node.
const QUICKJS_FILES = [
  'mods/cowbell/actions.js',
  'mods/cowbell/bridge.js',
  'mods/cowbell/dialog.js',
  'mods/cowbell/layout.js',
  'mods/cowbell/main.js',
  'mods/cowbell/presence.js',
];
const NOT_IN_QUICKJS = 'Herdr runs this in QuickJS, which does not have it.';
const NODE_ONLY_GLOBALS = [
  'AbortSignal',
  'Buffer',
  'Intl',
  'Temporal',
  '__dirname',
  '__filename',
  'process',
  'require',
  'structuredClone',
];

const config = [
  { ignores: ['mods/cowbell/gpui-kit.d.ts'] },
  ...base,
  node,
  prettier,
  perfectionist,
  {
    rules: {
      // Field names mirror Discord's RPC payloads.
      camelcase: ['error', { properties: 'never' }],
      'import-x/no-unresolved': ['error', { ignore: HERDR_MODULES }],
      // Herdr's QuickJS runtime and Node 24 have no Temporal.
      'unicorn/prefer-temporal': ['off'],
    },
  },
  {
    // eslint-plugin-sonarjs 4.2.3 applies this rule to every file, not only tests.
    files: ['**/*.js'],
    ignores: ['**/test/**/*.test.js'],
    rules: { 'sonarjs/no-empty-test-file': ['off'] },
  },
  {
    files: QUICKJS_FILES,
    rules: {
      'no-restricted-globals': [
        'error',
        ...NODE_ONLY_GLOBALS.map((name) => ({ message: NOT_IN_QUICKJS, name })),
      ],
      'no-restricted-imports': [
        'error',
        { patterns: [{ message: NOT_IN_QUICKJS, regex: '^node:' }] },
      ],
      'no-restricted-syntax': [
        'error',
        {
          message: NOT_IN_QUICKJS,
          selector: 'ImportExpression[source.value=/^node:/]',
        },
      ],
    },
  },
];

export default config;
