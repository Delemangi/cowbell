import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  bellSpot,
  copyName,
  hasNode,
  isShipped,
  withBellAdded,
} from '../mods/cowbell/layout.js';

const status = {
  content: { mod: 'workspace-status' },
  id: 'status',
  size: { px: 28 },
  type: 'block',
};
const terminals = { id: 'main', type: 'block' };
const footer = {
  content: { mod: 'sheet-side', props: { part: 'foot' } },
  id: 'sidebar-footer',
  size: { px: 32 },
  type: 'block',
};
const sidebar = {
  children: [{ id: 'lists', type: 'block' }, footer],
  id: 'sidebar',
  type: 'column',
};

const bellOf = (tree) => {
  let bell = null;
  const walk = (node) => {
    if (node.id === 'bell') bell = node;
    const children = node.children ?? [];
    for (const child of children) walk(child);
  };
  walk(tree);
  return bell;
};

test('the bell shares a new row with a status bar in a column', () => {
  const tree = {
    children: [{ children: [terminals, status], id: 'work', type: 'column' }],
    id: 'root',
    type: 'row',
  };
  const next = withBellAdded(tree, 'cowbell', 'bell');
  const row = next.children[0].children[1];
  assert.equal(row.type, 'row');
  assert.deepEqual(row.size, { px: 28 });
  assert.deepEqual(
    row.children.map((c) => c.id),
    ['status', 'bell'],
  );
  assert.deepEqual(row.children[0].size, { weight: 1 });
  assert.deepEqual(row.children[1].content, {
    mod: 'cowbell',
    props: { at: 'status', bell: true },
  });
});

test('in a row already beside the status bar, the bell goes right after it', () => {
  const button = {
    content: { mod: 'sandglass' },
    id: 'sandglass-button',
    type: 'block',
  };
  const tree = {
    children: [
      {
        children: [{ ...status, size: { weight: 1 } }, button],
        id: 'bar',
        type: 'row',
      },
    ],
    id: 'root',
    type: 'column',
  };
  const next = withBellAdded(tree, 'cowbell', 'bell');
  assert.deepEqual(
    next.children[0].children.map((c) => c.id),
    ['status', 'bell', 'sandglass-button'],
  );
});

test('without a status bar, the bell goes beside the sidebar footer', () => {
  const tree = { children: [sidebar, terminals], id: 'root', type: 'row' };
  assert.equal(bellSpot(tree).at, 'sidebar');
  const next = withBellAdded(tree, 'cowbell', 'bell');
  assert.equal(bellOf(next).content.props.at, 'sidebar');
  assert.equal(next.children[0].children[1].id, 'bell-row');
});

test('the status bar wins over the sidebar footer', () => {
  const tree = {
    children: [
      sidebar,
      { children: [terminals, status], id: 'work', type: 'column' },
    ],
    id: 'root',
    type: 'row',
  };
  assert.equal(bellSpot(tree).at, 'status');
});

test('nothing to do when the bell is there or there is no place for it', () => {
  const tree = { children: [terminals, status], id: 'root', type: 'column' };
  const once = withBellAdded(tree, 'cowbell', 'bell');
  assert.equal(withBellAdded(once, 'cowbell', 'bell'), null);
  assert.ok(hasNode(once, 'bell'));
  assert.equal(
    withBellAdded(
      { children: [terminals], id: 'root', type: 'row' },
      'cowbell',
      'bell',
    ),
    null,
  );
});

test('the input layout is left as it was', () => {
  const tree = { children: [terminals, status], id: 'root', type: 'column' };
  const before = JSON.stringify(tree);
  withBellAdded(tree, 'cowbell', 'bell');
  assert.equal(JSON.stringify(tree), before);
});

test('Herdr’s own layouts get a personal copy', () => {
  assert.ok(isShipped('main'));
  assert.ok(!isShipped('main-panels'));
  assert.equal(copyName('main'), 'main-cowbell');
});
