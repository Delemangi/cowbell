// Cowbell: shares what Herdr is doing as Discord Rich Presence.
// The bell in the status bar keeps the presence up to date; clicking it opens
// the settings dialog, the same view without `bell` in its props.
import { h_flex as hFlex, InputState, v_flex as vFlex } from 'gpui-base';
import { svg, View } from 'gpui-kit';
import {
  agents,
  checking,
  focused,
  props as herdrProps,
  run,
  spaces,
  theme,
} from 'herdr';

import {
  hasBell,
  listenForToggle,
  loadSettings,
  MOD,
  placeBell,
  saveSettings,
} from './actions.js';
import { createWriter, readRelay, startRelay } from './bridge.js';
import {
  appField,
  BELL_ICON,
  bellState,
  colorOf,
  header,
  placeRow,
  preview,
  spaceList,
  toggleRow,
} from './dialog.js';
import { buildActivity, isAppId, presenceOf } from './presence.js';

const TICK_MS = 2_000;
// The relay counts Herdr as gone after 30 s without a write.
const HEARTBEAT_MS = 10_000;
// The least time between two tries to start the relay.
const RESTART_MS = 30_000;

const TOGGLES = [
  {
    about: 'Turn sharing on or off. The palette can too.',
    id: 'enabled',
    label: 'Share on Discord',
  },
  {
    about: 'Share nothing after 30 minutes with no agent working.',
    id: 'idle',
    label: 'Hide when idle',
  },
  {
    about: 'How many of each, e.g. 3 Claude Code · 1 Codex.',
    id: 'programs',
    label: 'Show agents by program',
  },
  {
    about: 'The agent you are looking at, as a small icon.',
    id: 'agent',
    label: 'Show the agent’s icon',
  },
  {
    about: 'The name of the space you are in.',
    id: 'spaces',
    label: 'Show space names',
  },
  {
    about: 'Time since sharing started.',
    id: 'time',
    label: 'Show elapsed time',
  },
  {
    about: 'A link to herdr.dev. Others see it; you don’t.',
    id: 'button',
    label: 'Show a Get Herdr button',
  },
];

const herdrState = () => ({
  agents: agents(),
  focused: focused(),
  spaces: spaces(),
});

export default class Cowbell extends View {
  // Adds the bell to the shown layout, from the dialog's button.
  addBell(cx) {
    if (this.placing) return;
    this.placing = true;
    this.placeError = null;
    cx.notify();
    cx.spawn(async (later) => {
      try {
        this.placeError = await placeBell(later);
      } finally {
        this.placing = false;
        later.notify();
      }
    });
  }

  init(_props, cx) {
    const props = herdrProps() ?? {};
    this.bell = props.bell === true;
    this.at = props.at === 'sidebar' ? 'sidebar' : 'status';
    this.overlay = props.overlay ?? null;
    this.relay = null;
    this.startError = null;
    this.lastText = '';
    this.lastWriteAt = 0;
    this.lastStartAt = 0;
    this.busy = false;
    this.placing = false;
    this.placeError = null;
    this.write = createWriter();
    if (!this.bell) {
      this.appInput = InputState.new({ placeholder: 'Blank: Cowbell’s own' });
      this.appInput.set_value(loadSettings().clientId);
      this.appInput.on('change', (_event, later) => {
        const text = this.appInput.value().trim();
        if (text === '' || isAppId(text)) saveSettings({ clientId: text });
        later.notify();
      });
    }
    if (checking()) return;

    const work = this.bell
      ? (later) => this.tick(later)
      : (later) => this.poll(later);
    if (this.bell) listenForToggle(cx);
    work(cx);
    // eslint-disable-next-line unicorn/no-array-method-this-argument -- Herdr's timer, not Array#every.
    cx.timer.every(TICK_MS, work);
  }

  // The dialog only shows how the relay is doing.
  poll(cx) {
    cx.spawn(async (later) => {
      this.relay = await readRelay();
      later.notify();
    });
  }

  render() {
    const t = theme();
    return this.bell ? this.renderBell(t) : this.renderDialog(t);
  }

  renderBell(t) {
    const state = bellState(loadSettings(), this.relay, this.startError);
    return hFlex()
      .id('cowbell-bell')
      .size_full()
      .items_center()
      .justify_center()
      .bg(t.chrome)
      .when(this.at === 'status', (el) => el.border_t(1).border_color(t.border))
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .tooltip(`Cowbell: ${state.text}`)
      .on_click(() => run('mod.open', { name: MOD }))
      .child(svg(BELL_ICON).size(13).text_color(colorOf(state.color, t)));
  }

  renderDialog(t) {
    const settings = loadSettings();
    const state = herdrState();
    const names = [...new Set(state.spaces.map((s) => s.name))];
    return vFlex()
      .id('cowbell-dialog')
      .size_full()
      .min_h(0)
      .overflow_y_scroll()
      .p(16)
      .gap(14)
      .bg(t.popover ?? t.surface)
      .text_color(t.foreground)
      .child(header(t, bellState(settings, this.relay, null), this.overlay))
      .child(preview(t, buildActivity({ ...state, settings }), settings))
      .child(
        vFlex()
          .gap(2)
          .children(
            TOGGLES.map((toggle) =>
              toggleRow(t, { ...toggle, on: settings[toggle.id] }),
            ),
          ),
      )
      .when(settings.spaces, (el) => el.child(spaceList(t, settings, names)))
      .child(appField(t, this.appInput))
      .when(!hasBell(), (el) =>
        el.child(
          placeRow(t, {
            error: this.placeError,
            onClick: (_event, cx) => this.addBell(cx),
            placing: this.placing,
          }),
        ),
      );
  }

  // The bell's work: write what Discord should show when it changed, or as a
  // heartbeat, and start the relay when it is gone. Each part goes on when
  // the other fails, and the start runs on its own, so a slow exec never
  // holds back the heartbeat.
  tick(cx) {
    if (this.busy) return;
    this.busy = true;
    cx.spawn(async (later) => {
      try {
        await this.writePresence();
      } catch {
        // The relay's folder isn't there until the relay first starts.
      }
      try {
        this.relay = await readRelay();
        if (this.relay.alive) {
          this.startError = null;
        } else if (Date.now() - this.lastStartAt > RESTART_MS) {
          this.lastStartAt = Date.now();
          later.spawn(async (after) => {
            this.startError = await startRelay();
            after.notify();
          });
        }
      } finally {
        this.busy = false;
        later.notify();
      }
    });
  }

  async writePresence() {
    const presence = presenceOf({ ...herdrState(), settings: loadSettings() });
    const text = JSON.stringify(presence);
    if (
      text === this.lastText &&
      Date.now() - this.lastWriteAt <= HEARTBEAT_MS
    ) {
      return;
    }
    await this.write(JSON.stringify({ ...presence, at: Date.now() }));
    this.lastText = text;
    this.lastWriteAt = Date.now();
  }
}
