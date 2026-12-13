# Discord art assets

The images uploaded to Cowbell's Discord application as Rich Presence art
assets. Each file's name is its asset key. They aren't part of the mod; Discord
serves them.

- `herdr.png`: Herdr's app icon, rendered from the `herdr-app.svg` the app
  ships. Its ram is adapted from
  [herdrdev/herdr](https://github.com/herdrdev/herdr/blob/HEAD/assets/logo.svg)
  (Apache-2.0).
- `agents/*.png`: the agent icons Herdr ships, on their program tile color,
  keyed by Herdr's `programs.json` key. They come from
  [LobeHub icons](https://github.com/lobehub/lobe-icons) (MIT,
  [notice](agents/LICENSE-LobeHub.txt)) and the agents' own marks; `omp.png`
  is redrawn from oh-my-pi's mark (MIT, [notice](agents/LICENSE-oh-my-pi.txt)).
  The brands are their owners' trademarks.

To add an agent, render its icon at 512×512 or larger, save it as
`agents/<program>.png`, upload it in the Discord Developer Portal under Rich
Presence → Art Assets with the program's key as its name, and add the key to
`AGENT_ICONS` in `mods/cowbell/presence.js`.
