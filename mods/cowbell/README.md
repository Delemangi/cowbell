# Cowbell

Shares what Herdr's agents are doing as Discord Rich Presence: "Playing
Herdr", agents by program, how many are working or waiting for you, the
focused (else busiest) agent's icon and a Get Herdr button. See the
repository's README for install and settings.

- The bell (status bar or sidebar footer) keeps the presence up to date and
  opens the settings when clicked. Presence runs only while it is in the
  layout.
- `relay-main.js`, started by `start.js`, holds the Discord connection; it
  needs Node.js 24+ on `PATH` and the Discord desktop app on the same machine.
- Files: `data/cowbell/` in Herdr's home holds `presence.json` (written by
  the mod), `relay.json` (the relay's status) and `relay.log`.
- Settings live in Herdr's shared values under `cowbell.settings`.
