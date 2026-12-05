// The settings dialog's parts, and how the bell looks.
import { h_flex as hFlex, Input, v_flex as vFlex } from 'gpui-base';
import { div, svg } from 'gpui-kit';
import { closeOverlay } from 'herdr';

import { saveSettings } from './actions.js';
import { clientIdOf, isAppId, isHidden } from './presence.js';

export const BELL_ICON = 'mods/cowbell/bell.svg';
const CLOSE_ICON = 'mods/workspace-chrome/x.svg';
const DISCORD_BLURPLE = '#5865F2';

// The bell's color (a theme color's name, or a color) and what it says.
export const bellState = (settings, relay, startError) => {
  if (!settings.enabled) {
    return { color: 'dim', text: 'Discord presence is paused' };
  }
  if (startError) return { color: 'blocked', text: startError };
  if (!clientIdOf(settings)) {
    return { color: 'blocked', text: 'No Discord app ID set' };
  }
  if (!relay?.alive) return { color: 'dim', text: 'Starting…' };
  if (relay.status === 'connected') {
    return { color: DISCORD_BLURPLE, text: 'Sharing on Discord' };
  }
  if (relay.status === 'rejected') {
    return {
      color: 'blocked',
      text: relay.message || 'Discord refused the app ID',
    };
  }
  return { color: 'dim', text: 'Waiting for the Discord desktop app' };
};

export const colorOf = (name, t) => t[name] ?? name;

export const header = (t, state, overlay) =>
  hFlex()
    .gap(8)
    .items_center()
    .child(svg(BELL_ICON).size(16).text_color(colorOf(state.color, t)))
    .child(div().font_semibold().text_size(14).child('Cowbell'))
    .child(
      div()
        .flex_1()
        .min_w(0)
        .truncate()
        .text_size(11)
        .text_color(t.muted)
        .child(state.text),
    )
    .when(Boolean(overlay), (el) =>
      el.child(
        div()
          .id('cowbell-close')
          .p(4)
          .rounded(5)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .tooltip('Close')
          .on_click(() => closeOverlay(overlay))
          .child(svg(CLOSE_ICON).size(12).text_color(t.muted)),
      ),
    );

const line = (text, color) =>
  div().truncate().text_size(11.5).text_color(color).child(text);

// What Discord shows right now, as a small card.
export const preview = (t, activity, settings) =>
  vFlex()
    .p(10)
    .gap(2)
    .rounded(8)
    .bg(t.raised)
    .child(
      div()
        .text_size(9.5)
        .text_color(t.dim)
        .child('YOUR DISCORD PROFILE SHOWS'),
    )
    .when(activity === null, (el) =>
      el.child(
        line(
          settings.enabled
            ? 'Nothing: no agent has worked for 30 minutes'
            : 'Nothing: sharing is off',
          t.muted,
        ),
      ),
    )
    .when(activity !== null, (el) =>
      el
        .child(div().font_semibold().text_size(12).child('Playing Herdr'))
        .when(Boolean(activity?.details), (e) =>
          e.child(line(activity.details, t.foreground)),
        )
        .child(line(activity?.state ?? '', t.foreground))
        .when(Boolean(activity?.assets?.small_text), (e) =>
          e.child(line(`Icon: ${activity.assets.small_text}`, t.dim)),
        )
        .when(settings.time, (e) => e.child(line('00:42 elapsed', t.dim)))
        .when(Boolean(activity?.buttons), (e) =>
          e.child(line('[ Get Herdr ]', t.dim)),
        ),
    );

export const toggleRow = (t, { about, id, label, on }) =>
  hFlex()
    .id(`cowbell-toggle-${id}`)
    .py(6)
    .gap(10)
    .items_center()
    .cursor_pointer()
    .on_click((_event, cx) => {
      saveSettings({ [id]: !on });
      cx.notify();
    })
    .child(
      vFlex()
        .flex_1()
        .min_w(0)
        .child(div().text_size(12.5).child(label))
        .child(div().text_size(10.5).text_color(t.dim).child(about)),
    )
    .child(
      div()
        .w(28)
        .h(16)
        .flex_none()
        .rounded(8)
        .bg(on ? t.accent : t.border)
        .child(
          div()
            .size(12)
            .mt(2)
            .ml(on ? 14 : 2)
            .rounded(6)
            .bg(on ? (t.accent_foreground ?? '#ffffff') : t.muted),
        ),
    );

const spaceChip = (t, settings, name) => {
  const hidden = isHidden(settings, { name });
  return div()
    .id(`cowbell-space-${name}`)
    .h(20)
    .px(7)
    .flex()
    .items_center()
    .rounded(5)
    .cursor_pointer()
    .bg(hidden ? t.background : t.raised)
    .border(1)
    .border_color(hidden ? t.border : t.raised)
    .text_size(11)
    .text_color(hidden ? t.dim : t.foreground)
    .when(hidden, (el) => el.line_through())
    .tooltip(hidden ? `${name}: hidden` : `${name}: shown`)
    .on_click((_event, cx) => {
      const rest = settings.hidden.filter((n) => n !== name);
      saveSettings({ hidden: hidden ? rest : [...rest, name] });
      cx.notify();
    })
    .child(name);
};

// Spaces as chips: a struck-out one never shows its name.
export const spaceList = (t, settings, names) =>
  vFlex()
    .gap(6)
    .child(
      div()
        .text_size(10.5)
        .text_color(t.dim)
        .child('Click a space to keep its name off Discord.'),
    )
    .child(
      hFlex()
        .flex_wrap()
        .gap(4)
        .max_h(120)
        .overflow_y_scroll()
        .children(names.map((name) => spaceChip(t, settings, name))),
    );

export const appField = (t, input) => {
  const text = input.value().trim();
  const valid = text === '' || isAppId(text);
  return vFlex()
    .gap(4)
    .child(div().text_size(12.5).child('Discord app ID'))
    .child(
      Input.new(input)
        .h(28)
        .px(8)
        .rounded(6)
        .border(1)
        .border_color(valid ? t.input : t.blocked)
        .bg(t.background)
        .text_size(12)
        .text_color(t.foreground),
    )
    .child(
      div()
        .text_size(10.5)
        .text_color(valid ? t.dim : t.blocked)
        .child(
          valid
            ? 'Its name is the heading Discord shows ("Playing …").'
            : 'An app ID is 17 to 20 digits.',
        ),
    );
};

export const placeRow = (t, { error, onClick, placing }) =>
  vFlex()
    .gap(4)
    .child(
      div()
        .id('cowbell-place')
        .h(28)
        .px(10)
        .flex()
        .items_center()
        .justify_center()
        .rounded(6)
        .cursor_pointer()
        .bg(t.solid ?? t.accent)
        .text_color(t.solid_foreground ?? t.accent_foreground)
        .text_size(12)
        .on_click(onClick)
        .child(placing ? 'Adding…' : 'Add the bell to this layout'),
    )
    .child(
      div()
        .text_size(10.5)
        .text_color(error ? t.blocked : t.dim)
        .child(error ?? 'Presence runs while the bell is in the layout.'),
    );
