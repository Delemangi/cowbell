# Agent notes

Cowbell is one Herdr mod, `mods/cowbell/`, that shares Herdr's agents as
Discord Rich Presence. Read `README.md` for its behavior.

## Runtimes

- `main.js` and the modules it imports (`actions.js`, `bridge.js`,
  `dialog.js`, `layout.js`, `presence.js`) run in Herdr's QuickJS runtime, not
  Node. There is no `Intl`, `Temporal`, `structuredClone`, `process` or
  `node:*` module there.
- `herdr`, `gpui-kit` and `gpui-base` are provided by Herdr at runtime. The
  authoritative API is the `herdr.d.ts` shipped with the installed app.
- `discord.js`, `relay.js`, `relay-main.js` and `start.js` run under Node 24+.
  The mod runs `start.js` with `exec('node', …)`; it starts `relay-main.js`
  detached, which imports `relay.js` and `discord.js`.
- A new QuickJS module goes in `QUICKJS_FILES` in `eslint.config.js`, so the
  runtime's limits are linted.
- `mods/cowbell/package.json` marks the helpers as ES modules once the mod is
  copied out of this repo; keep it.
- The mod must be installed as `mods/cowbell`: helper and icon paths are built
  from that name.

## Rules

- Keep `presence.js` and `layout.js` free of Herdr imports so the Node tests
  can load them.
- Space names stay off Discord unless the person turns them on; never add
  paths, branch names, terminal titles or other project details to the
  presence.
- Keep the relay's activity updates at least 4 s apart (Discord allows five
  per 20 s) and its heartbeat staleness at 30 s.
- The bell's heartbeat must never wait on starting the relay.
- A new agent icon needs an uploaded Discord art asset with the same key, and
  an entry in `AGENT_ICONS` and `assets/agents/`.

## Checks

```sh
npm run validate              # syntax check, ESLint, Prettier on Markdown, tests
herdr-app check mods/cowbell  # loads the mod in Herdr
```

`herdr-app check` does not render the view, so verify UI changes in Herdr.
