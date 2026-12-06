# Cowbell

A [Herdr](https://herdr.dev) mod that shares what your agents are doing as
Discord Rich Presence:

> **Playing Herdr**
> 3 Claude · 1 Codex
> 4 agents · 1 working · 2 waiting
> 00:42 elapsed · [Get Herdr]

with Herdr's ram as the image and the agent you're looking at as a small icon
on it. Programs that don't fit on the line are counted ("+2"); hovering the
ram lists them all. Space names are never shown unless you turn them on.

![The settings dialog](preview.png)

## Install

Requires Herdr 0.1.20 or newer, Node.js 24 or newer on `PATH`, and the Discord
desktop app on the same machine (Windows, macOS or Linux, including Flatpak and
Snap builds). From a clone:

```sh
npm run install:mod
herdr-app check "$HOME/.config/herdr-app/mods/cowbell"
```

Then open the palette, run "Cowbell" and click **Add the bell to this layout**.
The bell goes in the status bar (or the sidebar's footer when there is none);
Herdr's own layouts get a personal copy named `<layout>-cowbell` first.
Presence runs while the bell is in the layout. Click the bell for the settings;
"Pause or resume Discord presence" in the palette toggles sharing.

The script honors `$HERDR_APP_HOME`. To update, pull and run it again.

## Settings

| Setting                 | Default | Shows                                          |
| ----------------------- | ------- | ---------------------------------------------- |
| Share on Discord        | on      | anything at all                                |
| Hide when idle          | on      | nothing after 30 minutes with no agent working |
| Show agents by program  | on      | "3 Claude · 1 Codex"                           |
| Show the agent's icon   | on      | the focused (else busiest) agent's icon        |
| Show space names        | off     | the space you're in; single spaces can be kept off |
| Show elapsed time       | on      | time since sharing started                     |
| Show a Get Herdr button | on      | a link to herdr.dev (others see it; you don't) |

A different Discord application ID can be set too; its name becomes the
"Playing …" heading.

## How it works

The bell writes what Discord should show to
`~/.config/herdr-app/data/cowbell/presence.json` every few seconds. A small
Node process, the relay, holds the connection to Discord's local IPC socket,
mirrors that file into Rich Presence and reports back in `relay.json`. Only one
relay runs per Herdr home. When Herdr stops writing for 30 seconds (closed or
asleep), the relay clears the presence and exits; the bell starts it again.

Nothing leaves the machine except through the Discord app. The relay logs to
`relay.log` in the same folder.

## Development

```sh
npm ci
npm run validate  # syntax check, ESLint (eslint-config-imperium), tests
npm run format    # ESLint with --fix
```

- `mods/cowbell/`: the mod, as installed. No runtime dependencies.
- `test/`: Node tests, including a fake Discord IPC server.
- `assets/`: the Discord art assets and their credits.
- `scripts/`: the syntax check and the installer.
- `AGENTS.md`: runtime limits and rules for coding agents.

CI runs ESLint and the tests through the shared
[workflows](https://github.com/Delemangi/.github/tree/main/.github/workflows),
plus the tests on macOS and Windows with the latest Node LTS, on Linux, macOS
and Windows with Node 24, and a load check in Herdr itself.

## License

This project is licensed under the terms of the MIT license. The art assets
carry their own licenses; see [assets/README.md](assets/README.md).
