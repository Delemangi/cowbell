# Cowbell

A [Herdr](https://herdr.dev) mod that shares what your agents are doing as
Discord Rich Presence:

> **Playing Herdr**
> 3 Claude · 1 Codex
> 4 agents · 1 working · 2 waiting
> 00:42 elapsed · [Get Herdr]

with Herdr's ram logo as the image and the agent you're looking at (else the
busiest one) as a small icon on it. Programs that don't fit on the line are counted ("+2"); hovering the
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

Then open the palette, run "Cowbell" (it opens the settings dialog) and click
**Add the bell to this layout**. The bell goes in the status bar, or the
sidebar's footer when there is none; a layout with neither can't take it.
Herdr's own layouts (Herdr, Terminals, Herdr 98) get a personal copy named
`<layout>-cowbell` first, or switch to that copy if it exists. Presence runs
while the bell is in the layout. Click the bell for the settings; "Pause or
resume Discord presence" in the palette toggles sharing.

The script installs into `$HERDR_APP_HOME` (default `~/.config/herdr-app`).
To update, pull and run it again; it also removes files the mod no longer
ships.

## Settings

| Setting                 | Default | Shows                                                   |
| ----------------------- | ------- | ------------------------------------------------------- |
| Share on Discord        | on      | anything at all (the master switch)                     |
| Hide when idle          | on      | nothing once no running agent has worked for 30 minutes |
| Show agents by program  | on      | "3 Claude · 1 Codex"                                    |
| Show the agent's icon   | on      | the focused (else busiest) agent's icon                 |
| Show space names        | off     | the space you're in; each space can be kept off by name |
| Show elapsed time       | on      | time since the presence last appeared                   |
| Show a Get Herdr button | on      | a link to herdr.dev (others see it; you don't)          |

A different Discord application ID (17 to 20 digits; blank for Cowbell's) can
be set too: its name becomes the "Playing …" heading, and changing it
reconnects. Its own art assets must use Cowbell's keys (`herdr` and the
agents' names, see [assets/README.md](assets/README.md)), or the images
don't show.

## The bell

The bell's color and tooltip say how sharing goes:

| Bell                                       | Means                                                                      |
| ------------------------------------------ | -------------------------------------------------------------------------- |
| Blurple                                    | Sharing on Discord                                                         |
| Dim, "Waiting for the Discord desktop app" | Discord isn't running or reachable; retried every 15 seconds               |
| Dim, "Starting…"                           | The relay is starting                                                      |
| Dim, paused                                | Sharing is off                                                             |
| Alert color                                | Node.js wasn't found, or Discord refused the app ID (retried every minute) |

## How it works

The bell checks Herdr's agents every 2 seconds and writes what Discord should
show to `data/cowbell/presence.json` in Herdr's home when it changes (and at
least every 10 seconds). A small Node process, the relay, holds the
connection to Discord's local IPC socket (`discord-ipc-0` to `-9`, including
Flatpak, Snap, Canary and Vesktop), mirrors that file into Rich Presence at
most every 4 seconds, and reports back in `relay.json`. Only one relay runs
per Herdr home. When Herdr stops writing for 30 seconds (closed or asleep),
the relay clears the presence and exits; the bell starts it again, at most
every 30 seconds. An activity Discord refuses is not sent again until it
changes.

Herdr running inside WSL can't reach the Discord app on Windows; run Herdr
on Windows instead.

Nothing leaves the machine except through the Discord app. The relay logs to
`relay.log` in the same folder.

## Development

```sh
npm ci
npm run validate  # syntax check, ESLint (eslint-config-imperium), Prettier on Markdown, tests
npm run format    # ESLint --fix and Prettier on Markdown
npm test          # the tests only
```

- `mods/cowbell/`: the mod, as installed. No runtime dependencies.
- `test/`: Node tests, including a fake Discord IPC server.
- `assets/`: the Discord art assets and their credits.
- `scripts/`: the syntax check (`check.js`) and the installer (`install.js`).
- `AGENTS.md`: runtime limits and rules for coding agents.

CI runs ESLint and the tests through the shared
[workflows](https://github.com/Delemangi/.github/tree/main/.github/workflows),
plus the tests on macOS and Windows with the latest Node LTS, on Linux, macOS
and Windows with Node 24, and a load check in Herdr itself.

## License

This project is licensed under the terms of the MIT license. The art assets
carry their own licenses; see [assets/README.md](assets/README.md).
