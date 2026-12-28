import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));

function officialPrimitives() {
  return {
    Button: (props, ...children) => ({ type: 'UIModalButton', props, children }),
    Tooltip: (props, child) => ({ type: 'UITooltip', props, children: [child] }),
    Modal: (props, child) => ({ type: 'UIModal', props, children: [child] }),
    Checkbox: (props) => ({ type: 'UICheckbox', props }),
    StateDot: (props) => ({ type: 'UIStateDot', props }),
    HoverCard: (props) => ({ type: 'UIHoverCard', props }),
    IconRightUpOutlineRegular: (props) => ({ type: 'UIRightUpIcon', props }),
    IconFlatListOutlineRegular: (props) => ({ type: 'UIFlatListIcon', props })
  };
}

/** Load client.js in a fresh vm context with a small React stub. */
function makeHarness(primitives = {}, viewport = { width: 1400, height: 860 }) {
  let def;
  const ReactStub = {
    Fragment: Symbol('Fragment'),
    createElement(type, props, ...children) { return { type, props: props || {}, children: children.flat(Infinity) }; },
    useReducer(_, initial) { return [initial, () => {}]; },
    useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}]; },
    useRef(initial) { return { current: initial }; },
    useCallback(fn) { return fn; },
    useMemo(fn) { return fn(); },
    useEffect() {},
    useLayoutEffect() {},
    useSyncExternalStore(_, getSnapshot) { return getSnapshot(); }
  };
  const sandbox = {
    window: {
      __ModuleLoader__: { load(d) { def = d; } },
      innerWidth: viewport.width,
      innerHeight: viewport.height
    },
    setInterval, clearInterval, setTimeout, clearTimeout, queueMicrotask,
    fetch: async () => ({ ok: true, json: async () => ({ ok: true }) })
  };
  vm.runInNewContext(SRC, sandbox);
  const mod = def.factory((name) => {
    if (name === 'react') return ReactStub;
    if (name === 'react-dom') return { createPortal: (node) => node };
    if (name === '@deepseek-ai/dsh-client-ui-primitives') return primitives;
    return {};
  });
  const zh = mod.__test.zh;
  const t = (key, params) => (zh[key] || key)
    .replace(/\{(\w+)\}/g, (_, k) => (params && params[k] != null ? String(params[k]) : '{' + k + '}'));
  const ctx = { locale: { subscribe: () => () => {}, bind: () => t } };
  return { mod, t, ctx, ReactStub };
}

function flatten(node, out = []) {
  if (node == null || node === false || typeof node === 'string' || typeof node === 'number') return out;
  if (Array.isArray(node)) { node.forEach((n) => flatten(n, out)); return out; }
  out.push(node);
  flatten(node.children, out);
  if (node.props && node.props.children && node.props.children !== node.children) flatten(node.props.children, out);
  return out;
}

const find = (nodes, pred) => nodes.find(pred);
const byClass = (nodes, cls) => find(nodes, (n) => n && typeof n.props?.className === 'string'
  && n.props.className.split(/\s+/).includes(cls));

function fixtureState() {
  return {
    schema: 1, updatedAt: 1, trash: [],
    devices: [{ id: 'dev1', name: '本机', projects: [
      { id: 'p1', name: 'coderko-todo', roots: [
        { id: 'r1', title: '重构待办浮窗的拖拽手柄', done: false, sessionId: 's1', prio: 3,
          remindAt: 1800000000000, subs: [
            { id: 'r1a', title: '梳理拖拽状态机', done: true },
            { id: 'r1b', title: '窄窗口边界回归', done: false }
          ] },
        { id: 'r2', title: '工作台自定义图标上传', done: false, sessionId: 's2', prio: 2, subs: [] },
        { id: 'r3', title: '整理插件市场介绍文案', done: false, subs: [] },
        { id: 'r4', title: '已完成的旧任务', done: true, sessionId: 's4', subs: [] },
        { id: 'r5', title: '共享同一会话的重复根任务', done: false, sessionId: 's1', subs: [] }
      ] },
      { id: 'p2', name: '默认工作区', roots: [
        { id: 'r6', title: '生成季度复盘演示文稿', done: false, sessionId: 's6', subs: [] }
      ] }
    ] }],
    activeDeviceId: 'dev1', activeProjectId: 'p1'
  };
}

function seedState(harness) {
  harness.mod.__test._store.snap = { state: fixtureState(), meta: null, error: '', saveError: '', loaded: true };
}

test('islandTasksOf / onIslandTaskRowsOf: status present, done excluded, ordinary tasks excluded, per-workspace isolation', () => {
  const h = makeHarness();
  const { islandTasksOf, onIslandTaskRowsOf, islandSummaryOf, setDshStatuses } = h.mod.__test;
  const st = fixtureState();
  setDshStatuses({
    s1: { running: true }, s2: { pendingInteraction: { kind: 'approval', key: 'a' } },
    s4: { completionUnread: true }, s6: { completionFailed: true }
  });
  try {
    const sum = islandSummaryOf(st, h.t);
    assert.deepEqual(plain(sum.workspaces.map((w) => [w.key, w.count])), [['dev1/p1', 2], ['dev1/p2', 1]]);
    const p1 = islandTasksOf(st, 'dev1/p1');
    assert.deepEqual(plain(p1.map((r) => r.id)), ['r1', 'r2'], 'deduped by sessionId, excludes done r4 and ordinary r3');
    assert.equal(p1.length, sum.workspaces[0].count, 'exact set islandSummaryOf counts, unfinished only');
    assert.deepEqual(plain(islandTasksOf(st, 'dev1/p2').map((r) => r.id)), ['r6']);
    assert.deepEqual(plain(islandTasksOf(st, 'dev1/nope')), []);
    assert.deepEqual(plain(onIslandTaskRowsOf(st, 'dev1/p1', {}).active.map((r) => r.id)), ['r1', 'r2']);
    assert.deepEqual(plain(onIslandTaskRowsOf(st, 'dev1/p1', {}).done), []);
    assert.deepEqual(plain(onIslandTaskRowsOf(st, 'dev1/p1', new Set(['r3'])).done), [],
      'ordinary tasks are not in the "completed this session" group');
    assert.deepEqual(plain(onIslandTaskRowsOf(st, 'dev1/p1', new Set(['r4'])).done.map((r) => r.id)), ['r4'],
      'a status-bearing task checked off this session appears in the done group');
    const doneState = plain(st);
    doneState.devices[0].projects[0].roots[0].done = true;
    assert.deepEqual(plain(onIslandTaskRowsOf(doneState, 'dev1/p1', { r1: true }).done.map((r) => r.id)), ['r1'],
      'justDone splits off checked-off roots');
    assert.deepEqual(plain(onIslandTaskRowsOf(doneState, 'dev1/p1', {}).done), [],
      'without justDone a completed root is not shown');
  } finally {
    setDshStatuses({});
  }
  assert.deepEqual(plain(islandTasksOf(st, 'dev1/p1')), [], 'no DSH status → no on-island tasks');
});

test('checkbox done toggle persists through mutateStore and updates the island count', () => {
  const h = makeHarness();
  const { toggleIslandTaskDone, islandTasksOf, islandSummaryOf, getJustDoneIsland, setDshStatuses } = h.mod.__test;
  seedState(h);
  setDshStatuses({ s1: { running: true }, s2: { completionUnread: true }, s6: { completionFailed: true } });
  try {
    assert.equal(islandSummaryOf(h.mod.__test._store.snap.state, h.t).workspaces[0].count, 2);
    assert.equal(toggleIslandTaskDone('r1', true).node.done, true);
    assert.equal(h.mod.__test._store.snap.state.devices[0].projects[0].roots[0].done, true,
      'the state snapshot (and save chain) receives the new done flag');
    assert.equal(getJustDoneIsland().r1, true);
    assert.deepEqual(plain(islandTasksOf(h.mod.__test._store.snap.state, 'dev1/p1').map((r) => r.id)), ['r2']);
    assert.equal(islandSummaryOf(h.mod.__test._store.snap.state, h.t).workspaces[0].count, 1,
      'island count drops immediately on check-off');

    assert.equal(toggleIslandTaskDone('r2', true).node.done, true);
    assert.equal(islandSummaryOf(h.mod.__test._store.snap.state, h.t).workspaces.some((w) => w.key === 'dev1/p1'), false,
      'workspace leaves the island when its last on-island task is done');

    assert.equal(toggleIslandTaskDone('r1', false).node.done, false);
    assert.equal(getJustDoneIsland().r1, undefined);
    assert.equal(islandSummaryOf(h.mod.__test._store.snap.state, h.t).workspaces[0].count, 1,
      'unchecking restores the island count');
  } finally {
    setDshStatuses({});
  }
});

test('islandHoverPlacementOf: follows pointer, flips above, and clamps to viewport edges', () => {
  const { islandHoverPlacementOf, ISLAND_HOVER_MAX_HEIGHT } = makeHarness().mod.__test;
  const viewport = { width: 1400, height: 860 };
  // Pointer 24px to the left of the card, 8px above it.
  assert.deepEqual(plain(islandHoverPlacementOf({ x: 900, y: 200 }, viewport, 330, 420)),
    { left: 876, top: 208, width: 330, height: 420 });
  // Measured short card keeps its real height rather than 420.
  assert.deepEqual(plain(islandHoverPlacementOf({ x: 900, y: 200 }, viewport, 330, 180)),
    { left: 876, top: 208, width: 330, height: 180 });
  assert.equal(ISLAND_HOVER_MAX_HEIGHT, 420);
  // Too close to the bottom → flips above the pointer.
  assert.deepEqual(plain(islandHoverPlacementOf({ x: 900, y: 830 }, viewport, 330, 420)),
    { left: 876, top: 402, width: 330, height: 420 });
  // Too close to the right edge → sticks to the viewport's right edge.
  assert.deepEqual(plain(islandHoverPlacementOf({ x: 1390, y: 200 }, viewport, 330, 420)),
    { left: 1062, top: 208, width: 330, height: 420 });
  // Too close to the left / top edge → sticks at margin 8.
  assert.deepEqual(plain(islandHoverPlacementOf({ x: 0, y: 0 }, viewport, 330, 420)),
    { left: 8, top: 8, width: 330, height: 420 });
  // Neither below nor above fits → sticks to the viewport's top edge.
  assert.deepEqual(plain(islandHoverPlacementOf({ x: 500, y: 200 }, { width: 1400, height: 300 }, 330, 420)),
    { left: 476, top: 8, width: 330, height: 420 });
  // Narrow viewport: maxLeft < 8 still yields left >= 8.
  const narrow = islandHoverPlacementOf({ x: 400, y: 200 }, { width: 300, height: 860 }, 330, 420);
  assert.equal(narrow.left, 8, 'never goes off the left edge');
});

test('hover timing: 500ms dwell, 180ms pointer grace, focus opens immediately', async () => {
  const h = makeHarness();
  const { getIslandHover, scheduleIslandHover, cancelIslandHover, keepIslandHover,
    ISLAND_HOVER_OPEN_DELAY_MS, ISLAND_HOVER_GRACE_MS } = h.mod.__test;
  assert.equal(ISLAND_HOVER_OPEN_DELAY_MS, 500);
  assert.equal(ISLAND_HOVER_GRACE_MS, 180);
  const anchor = { fake: 'anchor' };
  scheduleIslandHover('dev1/p1', anchor, 20);
  assert.equal(getIslandHover().key, '', 'not open before dwell elapses');
  await new Promise((r) => setTimeout(r, 45));
  assert.equal(getIslandHover().key, 'dev1/p1');
  cancelIslandHover();
  keepIslandHover();
  assert.equal(getIslandHover().key, 'dev1/p1', 'pointer re-entry cancels the grace close');
  scheduleIslandHover('dev1/p2', anchor, 0);
  assert.equal(getIslandHover().key, 'dev1/p2', 'keyboard focus opens immediately');
  cancelIslandHover();
  await new Promise((r) => setTimeout(r, ISLAND_HOVER_GRACE_MS + 40));
  assert.equal(getIslandHover().key, '', 'grace elapsed → dismissed');
});

test('TodoHeaderButton island segments expose keyboard/a11y attributes, track pointer and drive hover', () => {
  const h = makeHarness(officialPrimitives());
  const { TodoHeaderButton, setDshStatuses, dismissIslandHover, getIslandHover } = h.mod.__test;
  seedState(h);
  setDshStatuses({ s1: { running: true }, s2: { completionUnread: true }, s6: { completionFailed: true } });
  try {
    const nodes = flatten(TodoHeaderButton({ ctx: h.ctx }));
    const parts = nodes.filter((n) => n && typeof n.props?.className === 'string'
      && n.props.className.includes('dsh-todo-tgl-part') && n.props.className.includes('dsh-todo-tgl-ws'));
    assert.equal(parts.length, 2, 'one segment per on-island workspace');
    assert.deepEqual(plain(parts.map((p) => p.props['data-island-key'])), ['dev1/p1', 'dev1/p2']);
    for (const part of parts) {
      assert.equal(part.props.tabIndex, 0, 'keyboard focusable');
      assert.equal(part.props.role, 'button');
      assert.equal(part.props['aria-label'], h.t('hoverIslandLabel', { name: part.props['data-island-key'] === 'dev1/p1' ? 'coderko-todo' : '默认工作区', count: part.props['data-island-key'] === 'dev1/p1' ? 2 : 1 }));
      assert.equal(typeof part.props.onPointerEnter, 'function');
      assert.equal(typeof part.props.onPointerMove, 'function');
      assert.equal(typeof part.props.onFocus, 'function');
    }
    parts[0].props.onPointerEnter({ pointerType: 'mouse', clientX: 900, clientY: 200, currentTarget: { rect: 1 } });
    assert.equal(getIslandHover().key, '', '500ms dwell before opening');
    parts[0].props.onPointerEnter({ pointerType: 'touch', currentTarget: { rect: 1 } });
    assert.equal(getIslandHover().key, '', 'touch does not open the hover card');
    parts[1].props.onFocus({ currentTarget: { getBoundingClientRect: () => ({ right: 1000, bottom: 38 }) } });
    assert.equal(getIslandHover().key, 'dev1/p2', 'focus opens the segment workspace immediately');
    assert.deepEqual(plain(getIslandHover().pointer), { x: 1000, y: 38 }, 'keyboard focus anchors near the segment');
    const toggle = byClass(nodes, 'dsh-todo-tgl-button');
    assert.ok(toggle, 'the island button itself is unchanged');
    assert.equal(toggle.props['data-dsh-todo-toggle'], '1');
    dismissIslandHover();
  } finally {
    setDshStatuses({});
  }
});

test('pointer tracking: onPointerMove updates coordinates, entering the card freezes them', () => {
  const h = makeHarness(officialPrimitives());
  const { trackIslandHoverPointer, resumeIslandHoverPointer, scheduleIslandHover,
    keepIslandHover, getIslandHover, dismissIslandHover } = h.mod.__test;
  try {
    trackIslandHoverPointer(900, 200, true);
    scheduleIslandHover('dev1/p1', null, 0);
    assert.deepEqual(plain(getIslandHover().pointer), { x: 900, y: 200 });
    assert.equal(getIslandHover().frozen, false);
    trackIslandHoverPointer(920, 230);
    assert.deepEqual(plain(getIslandHover().pointer), { x: 920, y: 230 }, 'moves follow the pointer');
    keepIslandHover(); // card onPointerEnter
    assert.equal(getIslandHover().frozen, true);
    trackIslandHoverPointer(1100, 400);
    assert.deepEqual(plain(getIslandHover().pointer), { x: 920, y: 230 }, 'card coordinates stay frozen so rows are clickable');
    resumeIslandHoverPointer('dev1/p1', null); // pointer returns to the island segment
    assert.equal(getIslandHover().frozen, false);
    trackIslandHoverPointer(960, 260);
    assert.deepEqual(plain(getIslandHover().pointer), { x: 960, y: 260 }, 'following resumes on the segment');
    trackIslandHoverPointer(1, 2, true);
    assert.equal(getIslandHover().pointer.x, 1);
  } finally {
    dismissIslandHover();
  }
});

test('hover card: pointer-following placement, official tokens, rows, Checkbox/StateDot, title opens the shared AI conversation', () => {
  const ui = officialPrimitives();
  const h = makeHarness(ui);
  const { IslandHoverOverlay, setDshStatuses, dismissIslandHover,
    scheduleIslandHover, trackIslandHoverPointer, getIslandHover, getAiConvRequest,
    ISLAND_HOVER_CSS, ISLAND_HOVER_CARD_WIDTH } = h.mod.__test;
  seedState(h);
  setDshStatuses({ s1: { running: true }, s2: { pendingInteraction: { kind: 'approval', key: 'a' } }, s6: { completionFailed: true } });
  try {
    assert.ok(ISLAND_HOVER_CSS.includes('border-radius:var(--dsw-radius-lg)'));
    assert.ok(ISLAND_HOVER_CSS.includes('box-shadow:var(--dsw-elevation-panel)'));
    assert.ok(ISLAND_HOVER_CSS.includes('background:var(--dsw-alias-bg-layer-1)'));
    assert.ok(ISLAND_HOVER_CSS.includes('max-height:420px'));
    assert.ok(ISLAND_HOVER_CSS.includes('transition:opacity var(--dsh-hover-preview-fade,100ms)'));
    assert.ok(ISLAND_HOVER_CSS.includes('var(--dsw-alias-state-warn-primary)'));
    assert.equal(ISLAND_HOVER_CARD_WIDTH, 330);

    trackIslandHoverPointer(900, 200, true);
    scheduleIslandHover('dev1/p1', null, 0);
    const nodes = flatten(IslandHoverOverlay({ ctx: h.ctx }));
    const card = byClass(nodes, 'dsh-todo-hc');
    assert.ok(card, 'hover card renders at the pointer-following placement');
    assert.equal(card.props.role, 'region');
    assert.equal(card.props['aria-label'], h.t('hoverCardLabel'));
    assert.equal(card.props['data-dsh-todo-hover-card'], 'dev1/p1');
    assert.equal(card.props.style.left, '876px', '24px to the right of the pointer');
    assert.equal(card.props.style.top, '208px', '8px below the pointer');
    assert.equal(card.props.style.width, '330px');
    assert.equal(card.props.style['--dsh-hover-preview-fade'], '100ms');
    assert.equal(typeof card.props.onPointerEnter, 'function');
    assert.equal(typeof card.props.onPointerLeave, 'function');
    assert.equal(byClass(nodes, 'dsh-todo-hc-count').children[0], h.t('hoverIslandCount', { active: 2, total: 2 }));

    const titles = nodes.filter((n) => typeof n.props?.className === 'string' && n.props.className.includes('dsh-todo-hc-title'));
    assert.deepEqual(plain(titles.map((b) => b.children[0])), ['重构待办浮窗的拖拽手柄', '工作台自定义图标上传'],
      'only on-island, unfinished tasks of this workspace are listed');
    assert.equal(titles[0].props.type, 'button');
    assert.equal(titles[0].props.title, h.t('hoverTitleHint'));

    assert.deepEqual(plain(nodes.filter((n) => n.type === ui.StateDot).map((d) => d.props.state)), ['ongoing', 'warning']);
    const checkboxes = nodes.filter((n) => n.type === ui.Checkbox);
    assert.equal(checkboxes.length, 2, 'official Checkbox used per row');
    assert.deepEqual(plain(checkboxes.map((c) => c.props.checked)), [false, false]);
    assert.ok(checkboxes[0].props.label.includes('重构待办浮窗的拖拽手柄'));

    // Clicking the title uses the exact same openAiConv entry point as the Todo float window.
    titles[0].props.onClick();
    assert.deepEqual(plain(getAiConvRequest()), {
      nodeId: 'r1', title: '重构待办浮窗的拖拽手柄', sessionId: 's1', dshWorkspaceId: '', dshCwd: ''
    }, 'opens the shared AI conversation dialog for this task');
    assert.equal(getIslandHover().key, '', 'hover card closes when opening the conversation');
    h.mod.__test.closeAiConv();

    trackIslandHoverPointer(900, 200, true);
    scheduleIslandHover('dev1/p1', null, 0);
    checkboxes[0].props.onChange(true);
    assert.equal(h.mod.__test._store.snap.state.devices[0].projects[0].roots[0].done, true);
    const after = flatten(IslandHoverOverlay({ ctx: h.ctx }));
    const doneHead = byClass(after, 'dsh-todo-hc-donehead');
    assert.ok(doneHead, 'completed group appears at the bottom');
    assert.equal(doneHead.children[0], h.t('hoverJustDone', { count: 1 }));
    const doneRow = find(after, (n) => n.props?.className === 'dsh-todo-hc-row done');
    assert.equal(doneRow.props['data-task-id'], 'r1');
    assert.equal(byClass(after, 'dsh-todo-hc-empty'), undefined, 'completed group replaces the empty state');
    assert.equal(byClass(after, 'dsh-todo-hc-count').children[0], h.t('hoverIslandCount', { active: 1, total: 2 }));
    const doneChk = after.filter((n) => n.type === ui.Checkbox).find((c) => c.props.checked);
    doneChk.props.onChange(false);
    assert.equal(h.mod.__test._store.snap.state.devices[0].projects[0].roots[0].done, false);
  } finally {
    setDshStatuses({});
    dismissIslandHover();
    h.mod.__test.closeAiConv();
  }
});

test('hover card keeps its open state and empty/completed group when all on-island tasks are done', () => {
  const ui = officialPrimitives();
  const h = makeHarness(ui);
  const { IslandHoverOverlay, setDshStatuses, dismissIslandHover, scheduleIslandHover,
    trackIslandHoverPointer, toggleIslandTaskDone } = h.mod.__test;
  seedState(h);
  setDshStatuses({ s1: { running: true }, s2: { completionUnread: true }, s6: { completionFailed: true } });
  try {
    trackIslandHoverPointer(900, 200, true);
    scheduleIslandHover('dev1/p1', null, 0);
    toggleIslandTaskDone('r1', true);
    toggleIslandTaskDone('r2', true);
    const nodes = flatten(IslandHoverOverlay({ ctx: h.ctx }));
    assert.ok(byClass(nodes, 'dsh-todo-hc'), 'card stays mounted while the pointer is over it');
    assert.ok(byClass(nodes, 'dsh-todo-hc-empty'), 'empty state shown');
    assert.equal(byClass(nodes, 'dsh-todo-hc-count').children[0], h.t('hoverIslandCount', { active: 0, total: 2 }));
    assert.equal(byClass(nodes, 'dsh-todo-hc-donehead').children[0], h.t('hoverJustDone', { count: 2 }));
  } finally {
    setDshStatuses({});
    dismissIslandHover();
  }
});

test('all new locale keys exist in both inline dictionaries and locale/*.json with identical parity', () => {
  const { zh, en } = makeHarness().mod.__test;
  const zhFile = JSON.parse(readFileSync(new URL('../locale/zh.json', import.meta.url), 'utf8'));
  const enFile = JSON.parse(readFileSync(new URL('../locale/en.json', import.meta.url), 'utf8'));
  const newKeys = [...SRC.matchAll(/\bt\(\s*'(hover[A-Za-z0-9_]+)'/g)].map((m) => m[1]);
  assert.ok(newKeys.length >= 10, 'new hover UI strings use t(...) keys');
  for (const key of new Set(newKeys)) {
    assert.ok(key in zh, 'zh inline dict missing ' + key);
    assert.ok(key in en, 'en inline dict missing ' + key);
    assert.equal(zhFile.ui[key], zh[key], 'locale/zh.json parity for ' + key);
    assert.equal(enFile.ui[key], en[key], 'locale/en.json parity for ' + key);
  }
  assert.deepEqual(Object.keys(zhFile.ui).sort(), Object.keys(enFile.ui).sort());
});

test('native-first: official HoverCard checked, Checkbox/StateDot used, no invented status colors', () => {
  const ui = officialPrimitives();
  assert.ok(ui.HoverCard && ui.Modal && ui.Checkbox && ui.StateDot, 'official primitives are present in DSH 0.3.0-rc.4');
  const prd = readFileSync(new URL('../PRD.md', import.meta.url), 'utf8');
  assert.doesNotMatch(SRC, /const UIHoverCard =/, 'no unused UIHoverCard constant');
  assert.match(prd, /官方 HoverCard 的偏差与原因[\s\S]*?variant="preview"[\s\S]*?inline/,
    'PRD §39.1 documents the official HoverCard capability check and placement deviation');
  assert.match(SRC, /const UIModal = __ui\.Modal \|\| null/);
  assert.match(SRC, /const UICheckbox = __ui\.Checkbox \|\| null/);
  assert.match(SRC, /const UIStateDot = __ui\.StateDot \|\| null/);
  assert.match(SRC, /HoverCard` cannot satisfy/, 'deviation from official HoverCard is documented in client.js');
  assert.match(SRC, /card that follows the pointer/, 'client.js documents the pointer-following placement');
  assert.match(SRC, /dismissIslandHover\(\); openAiConv\(root\)/, 'title click goes through the shared openAiConv entry point');
  assert.match(SRC, /--dsw-alias-state-warn-primary/);
  assert.match(SRC, /--dsw-alias-state-error-primary/);
  assert.match(SRC, /--dsw-alias-state-success-primary/);
  assert.match(SRC, /--dsw-alias-state-idle-primary/);
  assert.doesNotMatch(SRC, /--st-running:/, 'no prototype-only invented status colors in the plugin');
  assert.doesNotMatch(SRC, /dsh-todo-hd-/, 'no separate task-detail modal markup remains');
});
