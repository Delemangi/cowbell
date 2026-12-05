// Where the bell goes in a layout: beside Herdr's status bar, else beside the
// sidebar's footer. Pure: no Herdr imports, so the Node tests can load it.

const childrenOf = (node) => [
  ...(Array.isArray(node?.children) ? node.children : []),
  ...(Array.isArray(node?.floating) ? node.floating : []),
];

const walk = (node, visit, parent = null) => {
  if (!node || typeof node !== 'object') return;
  visit(node, parent);
  for (const child of childrenOf(node)) walk(child, visit, node);
};

export const hasNode = (tree, id) => {
  let found = false;
  walk(tree, (node) => {
    if (node.id === id) found = true;
  });
  return found;
};

const isStatusBar = (node) =>
  node.type === 'block' && node.content?.mod === 'workspace-status';

// The sidebar's bottom row in Herdr's layouts: Settings and Add machine.
const isSidebarFooter = (node) =>
  node.type === 'block' &&
  ((node.content?.mod === 'sheet-side' &&
    node.content?.props?.part === 'foot') ||
    (node.content?.mod === 'workspace-chrome' &&
      node.content?.props?.footer === true));

// The block the bell sits beside, its parent, and which kind it is.
export const bellSpot = (tree) => {
  const found = { sidebar: null, status: null };
  walk(tree, (node, parent) => {
    if (!parent) return;
    if (!found.status && isStatusBar(node)) found.status = { node, parent };
    if (!found.sidebar && isSidebarFooter(node)) {
      found.sidebar = { node, parent };
    }
  });
  if (found.status) return { ...found.status, at: 'status' };
  if (found.sidebar) return { ...found.sidebar, at: 'sidebar' };
  return null;
};

export const BELL_PX = 30;

const bellBlock = (mod, id, at) => ({
  content: { mod, props: { at, bell: true } },
  id,
  size: { px: BELL_PX },
  type: 'block',
});

// The layout with the bell added, or null when the id is taken or there is
// nowhere to put it. In a row, the bell goes right after its neighbor; in a
// column, the neighbor and the bell get a new row of the neighbor's height.
export const withBellAdded = (tree, mod, id) => {
  if (hasNode(tree, id)) return null;
  const spot = bellSpot(tree);
  if (!spot) return null;
  const bell = bellBlock(mod, id, spot.at);

  const place = (node) => {
    if (!node || typeof node !== 'object') return node;
    const out = { ...node };
    if (Array.isArray(node.children)) {
      out.children = node.children.flatMap((child) => {
        if (child !== spot.node) return [place(child)];
        if (node.type === 'row') return [child, bell];
        return {
          children: [{ ...child, size: { weight: 1 } }, bell],
          id: `${id}-row`,
          resizable: false,
          size: child.size,
          type: 'row',
        };
      });
    }
    if (Array.isArray(node.floating)) out.floating = node.floating.map(place);
    return out;
  };
  return place(tree);
};

// Layouts Herdr ships and replaces on every start; `layout.set` changes only
// their clicks, so the bell goes in a personal copy instead.
const SHIPPED = new Set(['main', 'terminals', 'win98']);

export const isShipped = (name = '') => SHIPPED.has(String(name));

export const copyName = (name) => `${name}-cowbell`;
