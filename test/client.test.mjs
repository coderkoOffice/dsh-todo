import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

let def;
const sandbox = {
  window: { __ModuleLoader__: { load(d) { def = d; } } },
  setInterval, clearInterval, setTimeout, clearTimeout, queueMicrotask
};
vm.runInNewContext(readFileSync(new URL('../client.js', import.meta.url), 'utf8'), sandbox);
const fakeReact = { createElement() {}, useState() {}, useEffect() {}, useRef() {}, useCallback() {}, useReducer() {} };
const mod = def.factory((name) => (name === 'react' ? fakeReact : {}));
const { applyDrop, findPath, subtreeHas, statsOf, cyclePrio, filterRoots, masterOverview, trashKindOf, trashTitleOf,
  trashParentTitleOf, clampRestoreIndex, restoreEntryInProject, isEditableEscTarget } = mod.__test;
const plain = (x) => JSON.parse(JSON.stringify(x));

function state() {
  return {
    schema: 1,
    updatedAt: 0,
    trash: [],
    roots: [
      { id: 'a', title: 'A', done: false, open: true, prio: 0, subs: [
        { id: 'a1', title: 'A1', done: false, open: true, prio: 0, subs: [] },
        { id: 'a2', title: 'A2', done: true, open: true, prio: 0, subs: [] }
      ] },
      { id: 'b', title: 'B', done: false, open: false, prio: 0, subs: [
        { id: 'b1', title: 'B1', done: false, open: true, prio: 0, subs: [] }
      ] }
    ]
  };
}

test('module shape', () => {
  assert.equal(def.id, 'dsh-todo-coderko');
  assert.deepEqual(plain(mod.inject), ['slots', 'locale', 'theme', 'sessions', 'workspaces', 'uiWorkspace', 'uiSession', 'uiSession.sessionStatus']);
  assert.equal(typeof mod.apply, 'function');
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-theme'),
    'the official DSH theme service is a declared client dependency');
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-session-status'),
    'the official DSH session-status service is a declared client dependency');
});

test('every literal t() key exists in both locales (dynamic prefixes must match real keys)', () => {
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  const calls = [...src.matchAll(/\bt\(\s*(['"])([A-Za-z0-9_]+)\1\s*(\+)?/g)]
    .map((m) => ({ key: m[2], dynamic: Boolean(m[3]) }));
  for (const { key, dynamic } of calls) {
    for (const [name, dict] of [['zh', mod.__test.zh], ['en', mod.__test.en]]) {
      if (dynamic) {
        assert.ok(Object.keys(dict).some((k) => k.startsWith(key)), `${name}: dynamic prefix ${key} matches no key`);
      } else {
        assert.ok(key in dict, `${name}: missing locale key ${key}`);
      }
    }
  }
  assert.deepEqual(Object.keys(mod.__test.zh).sort(), Object.keys(mod.__test.en).sort());
});

test('reorder siblings before / after', () => {
  const s = state();
  let n = applyDrop(s.roots, 'a2', 'a1', 'before');
  assert.deepEqual(plain(n[0].subs.map((x) => x.id)), ['a2', 'a1']);
  n = applyDrop(s.roots, 'a1', 'a2', 'after');
  assert.deepEqual(plain(n[0].subs.map((x) => x.id)), ['a2', 'a1']);
  assert.deepEqual(plain(s.roots[0].subs.map((x) => x.id)), ['a1', 'a2'], 'input is not mutated');
});

test('inside makes a subtask and opens the target', () => {
  const s = state();
  const n = applyDrop(s.roots, 'a2', 'b', 'inside');
  assert.equal(findPath(n, 'b').node.subs.some((x) => x.id === 'a2'), true);
  assert.equal(findPath(n, 'b').node.open, true);
  assert.equal(findPath(n, 'a').node.subs.length, 1);
});

test('cross-level: subtask before a root becomes a root', () => {
  const s = state();
  const n = applyDrop(s.roots, 'a1', 'b', 'before');
  assert.deepEqual(plain(n.map((x) => x.id)), ['a', 'a1', 'b']);
  assert.equal(n[1].subs.length, 0);
});

test('cross-level: root inside a subtask keeps its own subtree', () => {
  const s = state();
  const n = applyDrop(s.roots, 'a', 'b1', 'inside');
  const b1 = findPath(n, 'b1').node;
  assert.equal(b1.subs[0].id, 'a');
  assert.equal(b1.subs[0].subs.length, 2);
});

test('cannot drop a task into itself or its own subtree', () => {
  const s = state();
  assert.equal(applyDrop(s.roots, 'a', 'a', 'inside'), null);
  assert.equal(applyDrop(s.roots, 'a', 'a1', 'inside'), null);
  assert.equal(applyDrop(s.roots, 'a', 'a1', 'after'), null);
  assert.equal(applyDrop(s.roots, 'a1', 'a', 'inside') !== null, true, 'the other direction is allowed');
  assert.equal(subtreeHas(findPath(s.roots, 'a').node, 'a2'), true);
});

test('stats count nested subtasks', () => {
  const st = statsOf(state().roots);
  assert.deepEqual(plain(st), { total: 5, done: 1, tasks: 2, subs: 3 });
  assert.equal(cyclePrio(0), 3);
  assert.equal(cyclePrio(3), 2);
  assert.equal(cyclePrio(1), 0);
});

test('registers its own surfaces: top-right entry, float card, right sidebar tab — not the official session panel', () => {
  const registered = [];
  const disposers = [];
  const effect = (fn) => { const d = fn(); if (typeof d === 'function') disposers.push(d); return d; };
  const slots = {
    inject(name, fn) { return fn(); },
    register(opts) { registered.push(opts); return () => {}; }
  };
  const ctx = {
    effect,
    locale: { register: () => () => {}, bind: () => (k) => k, subscribe: () => () => {} },
    slots,
    inject(deps, cb) {
      cb({
        sidebarRightTabs: { register(def) { registered.push({ name: 'sidebarRightTabs.register', ...def }); return () => {}; } },
        sidebarRight: { isExpanded: () => false },
        slots,
        effect
      });
    }
  };
  mod.apply(ctx);
  try {
    const names = registered.map((r) => r.name);
    for (const n of ['sidebar.panellist', 'main', 'conversation.session.header.utilities', 'conversation.header.leading', 'shell.overlay', 'dsh-todo-ai-conv', 'sidebar.right.pane.tab', 'sidebarRightTabs.register']) {
      assert.ok(names.includes(n), 'missing ' + n);
    }
    assert.equal(names.includes('conversation.session.panel.section'), false, 'never adds a section to the official session panel');
    const header = registered.find((r) => r.name === 'conversation.session.header.utilities');
    assert.equal(header.order < -10, true, 'the entry sits left of the native session-panel toggle');
    assert.equal(registered.find((r) => r.name === 'sidebar.right.pane.tab').key, 'dsh-todo-coderko/todo');
    const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
    assert.match(src, /name: 'main', key: PANEL_ID[\s\S]{0,120}h\(TodoMasterDetail,/, 'main slot uses the new master/detail page');
    assert.match(src, /name: 'sidebar\.right\.pane\.tab'[\s\S]{0,180}h\(TodoPanel, Object\.assign\(\{ ctx, variant: 'panel' \}/,
      'right sidebar still renders TodoPanel with variant panel');
  } finally {
    for (const d of disposers) { try { d(); } catch { /* ignore */ } }
  }
});

test('todo float follows the PRD narrow rule: frame < 1108 overlays, otherwise docked', () => {
  const { floatDockMode } = mod.__test;
  assert.equal(floatDockMode(0, 1360), 'docked');
  assert.equal(floatDockMode(348, 1108), 'docked');
  assert.equal(floatDockMode(0, 1107), 'overlay');
  assert.equal(floatDockMode(78.5, 837), 'overlay');
  assert.equal(floatDockMode(707.5, 2295), 'docked');
});

// Minimal DOM for measureFloatLayout: the conversation body is always resident,
// while the official chat aside layer only mounts once a Chat View exists.
function installFloatDom({ withAside, gutterWidth, composerCardTop = 508, composerSeatHeight = 152, contentPhase = 'active' }) {
  const rect = { top: 60, right: 1400, width: 1300, height: 700 };
  let cardTop = composerCardTop;
  let seatHeight = composerSeatHeight;
  let phase = contentPhase;
  const scroller = {
    clientHeight: 600,
    clientWidth: 1300,
    style: { setProperty() {}, removeProperty() {} },
    querySelector(sel) {
      if (sel !== '[data-composer-card]' || cardTop === null) return null;
      return { getBoundingClientRect: () => ({ top: cardTop, width: 792, height: 96 }) };
    }
  };
  const makeProbe = () => ({ setAttribute() {}, style: { cssText: '' }, getBoundingClientRect: () => ({ width: gutterWidth }) });
  let asideProbe = withAside ? makeProbe() : null;
  let contentProbe = null;
  const aside = withAside
    ? {
      querySelector: (sel) => (sel === '[data-dsh-todo-gutter]' ? asideProbe : null),
      appendChild: (el) => { asideProbe = el; },
      getBoundingClientRect: () => rect
    }
    : null;
  const content = {
    style: { setProperty() {}, removeProperty() {} },
    getAttribute(name) { return name === 'data-content-phase' ? phase : null; },
    getBoundingClientRect: () => rect,
    querySelector(sel) {
      if (sel === '[data-chat-aside]') return aside;
      if (sel === '[data-conversation-scroll]') return scroller;
      if (sel === '[data-session-panel]') return null;
      if (sel === '[data-dsh-todo-gutter]') return contentProbe;
      return null;
    },
    appendChild(el) { contentProbe = el; }
  };
  const prev = { doc: sandbox.document, gcs: sandbox.getComputedStyle, h: sandbox.window.innerHeight };
  sandbox.document = {
    querySelector(sel) { return sel.includes('[data-conversation-content]') ? content : null; },
    createElement: makeProbe,
    documentElement: { clientWidth: 1480 }
  };
  sandbox.getComputedStyle = () => ({
    getPropertyValue: (name) => (name === '--dsh-composer-height' && seatHeight !== null ? seatHeight + 'px' : '')
  });
  sandbox.window.innerHeight = 900;
  return {
    content,
    setCardTop: (v) => { cardTop = v; },
    setSeatHeight: (v) => { seatHeight = v; },
    setPhase: (v) => { phase = v; },
    hasContentProbe: () => contentProbe !== null,
    hasAsideProbe: () => asideProbe !== null,
    restore: () => { sandbox.document = prev.doc; sandbox.getComputedStyle = prev.gcs; sandbox.window.innerHeight = prev.h; }
  };
}

test('float docks in a new/blank session even without the official chat aside layer', () => {
  const { measureFloatLayout } = mod.__test;
  const dom = installFloatDom({ withAside: false, gutterWidth: 0 });
  try {
    const layout = measureFloatLayout();
    assert.ok(layout, 'a layout is produced while the new-session hero is showing');
    assert.equal(layout.docked, true);
    assert.equal(layout.narrow, false);
    assert.equal(layout.width, 300, 'docks at the PRD minimum width');
    assert.equal(layout.right, 88);
    assert.equal(layout.top, 72);
    assert.equal(layout.maxHeight, 424);
    assert.equal(dom.hasContentProbe(), true, 'the gutter probe is attached to the resident conversation body');
  } finally { dom.restore(); }
});

test('float still uses the official chat aside geometry when it is mounted', () => {
  const { measureFloatLayout } = mod.__test;
  const dom = installFloatDom({ withAside: true, gutterWidth: 400 });
  try {
    const layout = measureFloatLayout();
    assert.ok(layout);
    assert.equal(layout.docked, true);
    assert.equal(layout.width, 352, 'a wider official aside gutter widens the docked card');
    assert.equal(dom.hasAsideProbe(), true, 'the gutter probe stays on the official aside');
    assert.equal(dom.hasContentProbe(), false, 'no probe is added to the conversation body');
  } finally { dom.restore(); }
});

test('float height follows the composer card, not dock rows stacked above it', () => {
  const { measureFloatLayout } = mod.__test;
  const dom = installFloatDom({ withAside: true, gutterWidth: 400 });
  try {
    assert.equal(measureFloatLayout().maxHeight, 424, 'bottom sits 12px above the composer card top (508 - 12 - 72)');
    dom.setSeatHeight(420);
    assert.equal(measureFloatLayout().maxHeight, 424,
      'a taller composer seat (todo dock above the composer) does not shrink the float');
    dom.setCardTop(430);
    assert.equal(measureFloatLayout().maxHeight, 346, 'the dialog card growing upward shrinks the float');
  } finally { dom.restore(); }
});

test('new-session hero: float height follows the conversation page, not the centered composer card', () => {
  const { measureFloatLayout } = mod.__test;
  const dom = installFloatDom({ withAside: false, gutterWidth: 0, contentPhase: 'hero' });
  try {
    assert.equal(measureFloatLayout().maxHeight, 576,
      'hero uses the conversation page height (top 72, bottom 60+12+600-24=648)');
    dom.setCardTop(430); // 草稿变高，Hero 输入框卡片顶边上移
    assert.equal(measureFloatLayout().maxHeight, 576,
      'hero float is unchanged when the centered composer grows upward');
    dom.setSeatHeight(420);
    assert.equal(measureFloatLayout().maxHeight, 576,
      'hero float ignores the composer seat height too');
    dom.setPhase('active');
    assert.equal(measureFloatLayout().maxHeight, 346,
      'active phase anchors to the composer card again (430-12-72)');
  } finally { dom.restore(); }
});

test('float falls back to the composer seat measurement when the composer card is absent', () => {
  const { measureFloatLayout } = mod.__test;
  const dom = installFloatDom({ withAside: true, gutterWidth: 400, composerCardTop: null, composerSeatHeight: 152 });
  try {
    assert.equal(measureFloatLayout().maxHeight, 424);
  } finally { dom.restore(); }
});

test('float frame stays fixed while the todo content scrolls inside it', () => {
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  const shell = src.match(/\.dsh-todo-float\{[^}]*position:fixed[^}]*\}/);
  assert.ok(shell && shell[0].includes('overflow:hidden'), 'the outer float frame clips (no scrolling border)');
  const scroller = src.match(/\.dsh-todo-float \.dsh-todo-proto\{[^}]*\}/);
  assert.ok(scroller && scroller[0].includes('overflow:hidden'), 'the float proto does not scroll as a whole');
  const list = src.match(/\.dsh-todo-float \.dsh-todo-proto \.float-list\{[^}]*\}/);
  assert.ok(list && list[0].includes('overflow-y:auto') && list[0].includes('min-height:0'),
    'only the dedicated .float-list scrolls with overflow');
  assert.ok(list[0].includes('padding-left:14px') && list[0].includes('margin-left:-14px'),
    'the scrollport keeps the 14px drag-handle gutter inside its clip (handle is at left:-14px)');
  assert.match(src, /\.dsh-todo-float\.is-overlay \.dsh-todo-proto \.rm-drag\{left:-8px\}/,
    'overlay floats place the drag handle inside their 8px inset');
  assert.match(src, /\.dsh-todo-float\.is-overlay \.dsh-todo-proto,\.dsh-todo-float\.is-overlay \.dsh-todo-proto \.float-card\{overflow:visible\}/,
    'overlay floats do not clip the handle their 8px inset exposes');
  const chrome = src.match(/\.dsh-todo-float \.dsh-todo-proto \.fc-head,[^}]*\}/);
  assert.ok(chrome && chrome[0].includes('flex:none') && !chrome[0].includes('.add-task'),
    'header, tabs and summary are fixed outside the scroll; the add input lives inside 待办');
  assert.match(src, /\.dsh-todo-float \.dsh-todo-proto \.add-task\{[^}]*position:sticky;top:0/,
    'the add input sticks to the top of the scrollable list while typing');
  assert.match(src, /\.dsh-todo-float\.is-docked\{[^}]*border:1px solid var\(--float-border\)/,
    'the docked frame owns the fixed border');
  assert.match(src, /\.dsh-todo-float\.is-docked \.float-card\{[^}]*border:0/,
    'the scrolling card no longer carries the border');
  assert.ok(src.includes("rootRef.current.closest('.dsh-todo-float')"), 'drag auto-scroll branches on float');
  assert.ok(src.includes("rootRef.current.querySelector('.float-list')"), 'drag auto-scroll targets the float list');
  assert.ok(src.includes("rootRef.current.querySelector('.rp-body')"), 'drag auto-scroll targets the right panel body');
});

test('float and right panel both put the add input at the top inside the 待办 section', () => {
  const flatten = (node, out = []) => {
    if (node == null || node === false) return out;
    if (Array.isArray(node)) { node.forEach((n) => flatten(n, out)); return out; }
    if (typeof node === 'object') { out.push(node); flatten(node.children || [], out); }
    return out;
  };
  const byClass = (nodes, name) => nodes.filter((el) => el && el.props && typeof el.props.className === 'string'
    && el.props.className.split(/\s+/).includes(name));
  const renderProto = (variant) => {
    let d = null;
    const sandbox = { window: { __ModuleLoader__: { load(x) { d = x; } } }, setInterval, clearInterval, setTimeout, clearTimeout, queueMicrotask };
    vm.runInNewContext(readFileSync(new URL('../client.js', import.meta.url), 'utf8'), sandbox);
    const values = [];
    let idx = 0;
    const ReactStub = {
      createElement(type, props, ...children) { return { type, props: props || {}, children: children.flat(Infinity) }; },
      useReducer(_, initial) { idx++; return [initial, () => {}]; },
      useState(initial) { const i = idx++; if (!(i in values)) values[i] = typeof initial === 'function' ? initial() : initial; return [values[i], () => {}]; },
      useRef(initial) { const i = idx++; if (!(i in values)) values[i] = { current: initial }; return values[i]; },
      useCallback(fn) { idx++; return fn; },
      useEffect() { idx++; },
      useSyncExternalStore(_, getSnapshot) { idx++; return getSnapshot(); }
    };
    const m = d.factory((name) => (name === 'react' ? ReactStub : {}));
    m.__test._store.snap = { state: productState(), meta: null, error: '', saveError: '', loaded: true };
    const tree = m.__test.TodoPanel({ ctx: { locale: { subscribe: () => () => {}, bind: () => (key) => key } }, variant });
    return flatten(tree);
  };

  const floatNodes = renderProto('float');
  const card = byClass(floatNodes, 'float-card')[0];
  assert.ok(card, 'float card rendered');
  const list = byClass(floatNodes, 'float-list')[0];
  assert.ok(list, 'float has a dedicated .float-list');
  assert.equal(byClass(card.children, 'add-task').length, 0, 'add input is not a direct child of .float-card');
  assert.equal(byClass(card.children, 'fc-head').length, 1, 'header is fixed above the list');
  assert.equal(byClass(card.children, 'ws-tabs-row').length, 1, 'workspace tabs are fixed above the list');
  assert.equal(byClass(card.children, 'ts-summary').length, 1, 'summary is fixed above the list');
  const listChildren = list.children || [];
  for (const cls of ['ft-active', 'ft-done', 'ft-trash']) {
    assert.equal(byClass(listChildren, cls).length, 1, cls + ' is inside the scrollable list');
  }
  const floatActive = byClass(listChildren, 'ft-active')[0];
  const floatActiveList = byClass(floatActive.children || [], 'ft-active-list')[0];
  assert.ok(floatActiveList, 'float 待办 section has its list');
  assert.equal(byClass(floatActiveList.children, 'add-task').length, 1, 'float add input is at the top inside 待办');
  assert.equal(floatActiveList.children.indexOf(byClass(floatActiveList.children, 'add-task')[0]), 0,
    'the add input precedes all tasks in 待办');
  assert.equal(byClass(card.children, 'undo-wrap').length, 1, 'undo bar stays pinned at the float bottom');

  const panelNodes = renderProto('panel');
  const panelAdd = byClass(panelNodes, 'add-task')[0];
  const panelActiveList = byClass(panelNodes, 'ft-active-list')[0];
  assert.ok(panelAdd && panelActiveList, 'right panel keeps the prototype add-task');
  assert.equal(byClass(panelActiveList.children, 'add-task').length, 1, 'right panel add input stays inside .ft-active-list');
  assert.equal(byClass(panelNodes, 'float-list').length, 0, 'right panel keeps .rp-body scrolling, not .float-list');
});

test('top-right 待办 toggle: island parts lead the glyph and the icon→label gap matches the official 5px', () => {
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  const toggleCss = src.match(/const TOGGLE_CSS = `([\s\S]*?)`;/);
  assert.ok(toggleCss, 'TOGGLE_CSS present');
  // Official SessionPanelToggle island title: icon box → label text = padding-inline-start 5px.
  assert.ok(toggleCss[1].includes('.dsh-todo-tgl-glyph>*{padding-inline:6px 0;'),
    'glyph keeps its 6px leading inset but loses the trailing padding that widened the gap');
  assert.ok(toggleCss[1].includes('.dsh-todo-tgl-name{padding-inline:5px 8px;'),
    '待办 starts 5px after the icon box, matching the official island title');

  const body = src.match(/function TodoHeaderButton[\s\S]*?const a11yParts =/);
  assert.ok(body, 'TodoHeaderButton source present');
  const block = body[0];
  const loop = block.indexOf('for (const part of parts)');
  const glyph = block.indexOf("key: 'glyph'");
  const name = block.indexOf("key: 'name'");
  assert.ok(loop >= 0 && glyph > loop && name > glyph, 'parts push first, then glyph, then label');
  assert.equal((block.match(/className: 'dsh-todo-tgl-part dsh-todo-tgl-ws'/g) || []).length, 1,
    'parts are mounted only in the leading loop, never between glyph and label');
});

test('the float card and right sidebar reuse the prototype DOM structure and CSS', () => {
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  for (const cls of ['float-card', 'fc-head', 'device-switch', 'ws-tabs-row', 'ws-tab', 'ts-summary', 'ts-ring', 'ts-seg', 'add-task', 'ft-active', 'ft-active-head', 'ft-group', 'ft-ghead', 'ft-subs', 'ft-sub', 'ft-subrow', 'rm-tools', 'rm-icons', 'rm-drag', 'rm-prio', 'rm-bell', 'pt-check', 'tick', 'ft-done', 'ft-trash']) {
    assert.ok(src.includes(cls), 'prototype class missing: ' + cls);
  }
  assert.ok(src.includes('const PROTO_CSS'), 'prototype CSS block present');
  assert.ok(src.includes('const PROTO_CSS = `\n.dsh-todo-proto{--dsw-radius-lg:12px;'), 'prototype variables scoped under .dsh-todo-proto');
});

test('workspace ‹/› arrows hide independently per scroll direction', () => {
  const { wsScrollFlags } = mod.__test;
  assert.deepEqual(plain(wsScrollFlags(null)), { left: false, right: false });
  // everything fits: both hidden
  assert.deepEqual(plain(wsScrollFlags({ scrollLeft: 0, scrollWidth: 300, clientWidth: 300 })), { left: false, right: false });
  // at far left with overflow: only › shown
  assert.deepEqual(plain(wsScrollFlags({ scrollLeft: 0, scrollWidth: 600, clientWidth: 300 })), { left: false, right: true });
  // in the middle: both shown
  assert.deepEqual(plain(wsScrollFlags({ scrollLeft: 150, scrollWidth: 600, clientWidth: 300 })), { left: true, right: true });
  // at far right: only ‹ shown
  assert.deepEqual(plain(wsScrollFlags({ scrollLeft: 300, scrollWidth: 600, clientWidth: 300 })), { left: true, right: false });
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  assert.ok(src.includes("'ws-nav' + (wsScroll.left ? '' : ' is-hidden')"), 'prev arrow hidden via wsScroll.left');
  assert.ok(src.includes("'ws-nav' + (wsScroll.right ? '' : ' is-hidden')"), 'next arrow hidden via wsScroll.right');
  assert.ok(src.includes('.dsh-todo-proto .ws-nav.is-hidden{display:none}'), 'hidden arrows take no space');
  assert.ok(src.includes('onScroll: (e) => measureWsTabs(e.currentTarget)'), 'arrow visibility re-measured on scroll');
  assert.ok(src.includes('new ResizeObserver(() => measureWsTabs(el))'), 'arrow visibility re-measured on resize');
});

test('summary follows PRD §2.3: subtask-only pct, explicit-status-only ring segments', () => {
  const { summaryOf, ringSegments } = mod.__test;
  const roots = [
    { id: 'r1', title: 'r1', done: false, status: 'attention', subs: [
      { id: 's1', title: 's1', done: true, status: 'done', subs: [{ id: 's2', title: 's2', done: false }] },
      { id: 's3', title: 's3', done: false, status: 'failed' }
    ] },
    { id: 'r2', title: 'r2', done: false, subs: [] }
  ];
  const sum = summaryOf(roots);
  assert.equal(sum.allTotal, 3);
  assert.equal(sum.allDone, 1);
  assert.equal(sum.pct, 33);
  assert.equal(sum.leftN, 2);
  assert.equal(sum.unreadN, 2);
  assert.equal(sum.waitingN, 1);
  assert.equal(sum.failedN, 1);
  assert.equal(sum.runningN, 0);
  assert.equal(sum.completedN, 0);
  assert.deepEqual(plain(sum.seg), { completed: 0, left: 2, done: 1, attention: 1, failed: 1, running: 0 });
  assert.equal(sum.tasks, 2);
  const segs = ringSegments(sum);
  assert.deepEqual(plain(segs.map((s) => s.key)), ['completed', 'running', 'done', 'attention', 'failed', 'left']);
  assert.deepEqual(plain(segs.map((s) => s.color)), ['var(--accent)', 'var(--ring-running)', 'var(--success)', 'var(--warn)', 'var(--danger)', 'var(--bg-active)']);
  assert.equal(Math.abs(segs.reduce((a, s) => a + s.dash, 0) - 2 * Math.PI * 20) < 1e-6, true);
});

test('a checked task without an explicit status is a blue 已完成 segment, not a done segment', () => {
  const { summaryOf } = mod.__test;
  const sum = summaryOf([{ id: 'r', title: 'r', done: true, subs: [{ id: 's', title: 's', done: true }] }]);
  assert.equal(sum.pct, 100);
  assert.equal(sum.leftN, 0);
  assert.equal(sum.completedN, 2);
  assert.deepEqual(plain(sum.seg), { completed: 2, left: 0, done: 0, attention: 0, failed: 0, running: 0 });
});

test('blue 已完成 excludes unread and status-bearing tasks, and is always the first ring segment', () => {
  const { summaryOf, ringSegments } = mod.__test;
  const sum = summaryOf([
    { id: 'plain', done: true },
    { id: 'unread', done: true, unread: true },
    { id: 'attention', done: true, status: 'attention' },
    { id: 'running', done: true, status: 'running' },
    { id: 'failed', done: true, status: 'failed' },
    { id: 'doneSt', done: true, status: 'done' },
    { id: 'left', done: false }
  ]);
  assert.equal(sum.completedN, 1);
  assert.equal(ringSegments(sum)[0].key, 'completed');
});

test('hasUnread aggregates unread+conv leaves only; badge counts roots with unread', () => {
  const { hasUnreadOf, leafUnread, leavesOf } = mod.__test;
  const a = { id: 'a', subs: [{ id: 'a1', unread: true, conv: [{ role: 'user', text: 'x' }] }] };
  const b = { id: 'b', subs: [{ id: 'b1', unread: true }] };
  assert.equal(hasUnreadOf(a), true);
  assert.equal(hasUnreadOf(b), false);
  assert.equal(leafUnread(a.subs[0]), true);
  assert.equal(leavesOf(a).length, 1);
});

test('parseDateText recognises 明天 9 点 and does not misread 本周三个', () => {
  const { parseDateText } = mod.__test;
  const p = parseDateText('明天 9 点开会');
  assert.ok(p);
  const d = new Date(p.at);
  const now = new Date();
  const tm = new Date(now); tm.setDate(now.getDate() + 1);
  assert.equal(d.toDateString(), tm.toDateString());
  assert.equal(d.getHours(), 9);
  assert.equal(p.repeat, 'none');
  assert.equal(parseDateText('本周三个关键进展'), null);
  const w = parseDateText('每周一、三、五 9点 站会');
  assert.equal(w.repeat, 'weekly');
  assert.deepEqual(plain(w.days), [1, 3, 5]);
});

test('shared sessions: their children are big tasks, only grandchildren count as subtasks', () => {
  const { summaryOf, subStatsOf } = mod.__test;
  const roots = [{ id: 's', title: 's', shared: true, subs: [
    { id: 'g', title: 'g', open: true, subs: [{ id: 'a', title: 'a', done: true }, { id: 'b', title: 'b' }] }
  ] }];
  const sum = summaryOf(roots);
  assert.equal(sum.allTotal, 2);
  assert.equal(sum.allDone, 1);
  assert.equal(sum.pct, 50);
  assert.equal(sum.tasks, 1);
  const st = subStatsOf(roots[0]);
  assert.deepEqual(plain(st), { total: 2, done: 1 });
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  for (const cls of ['ft-bgroup', 'ft-bhead', 'ft-bsubs', 'bn', 'bc']) assert.ok(src.includes(cls), 'big-task class missing: ' + cls);
});

test('master/detail: parent filtering is pure and preserves input', () => {
  const roots = state().roots;
  roots[0].done = true;
  assert.deepEqual(plain(filterRoots(roots, 'all').map((r) => r.id)), ['b', 'a'], 'completed parents move to the end');
  assert.deepEqual(plain(filterRoots(roots, 'open').map((r) => r.id)), ['b']);
  assert.deepEqual(plain(filterRoots(roots, 'done').map((r) => r.id)), ['a']);
  roots[1].done = true;
  assert.deepEqual(plain(filterRoots(roots, 'all').map((r) => r.id)), ['a', 'b'], 'completed order stays stable');
  assert.equal(filterRoots(roots, 'all') === roots, false);
  assert.deepEqual(plain(roots.map((r) => r.id)), ['a', 'b']);
});

test('master/detail: overview counts parents and recursively nested subtasks', () => {
  const roots = state().roots;
  roots[0].subs[0].subs = [{ id: 'a11', title: 'A11', done: true, subs: [] }];
  roots[0].done = true;
  assert.deepEqual(plain(masterOverview(roots)), { all: 2, open: 1, done: 1, subs: 4, subsDone: 2 });
});

test('master/detail: trash entries are classified and titled from the existing schema', () => {
  const roots = state().roots;
  const parent = { at: 1, parentId: null, index: 0, node: { id: 'x', title: 'X', subs: [] }, label: 'X' };
  const sub = { at: 2, parentId: 'a', parentTitle: 'A', index: 1, node: { id: 'y', title: 'Y' }, label: 'Y' };
  assert.equal(trashKindOf(parent), 'parent');
  assert.equal(trashKindOf(sub), 'sub');
  assert.equal(trashTitleOf(parent), 'X');
  assert.equal(trashTitleOf(sub), 'Y');
  assert.equal(trashParentTitleOf(sub, roots), 'A');
  assert.equal(trashParentTitleOf({ at: 3, parentId: 'a', node: {} }, roots), 'A');
  assert.equal(trashParentTitleOf(parent, roots), '');
  assert.deepEqual([clampRestoreIndex(-2, 3), clampRestoreIndex(99, 3), clampRestoreIndex(1.8, 3), clampRestoreIndex('x', 3)], [0, 3, 1, 3]);
});

test('master/detail: restoring a parent or subtask inserts it at its original index', () => {
  const s = state();
  const project = { id: 'p', name: 'p', roots: s.roots, trash: [] };
  const removedParent = project.roots.splice(1, 1)[0];
  const parentEntry = { at: 10, parentId: null, index: 1, node: removedParent, label: removedParent.title };
  project.trash.push(parentEntry);
  const parentResult = restoreEntryInProject(project, parentEntry);
  assert.equal(parentResult.ok, true);
  assert.equal(parentResult.kind, 'parent');
  assert.deepEqual(plain(project.roots.map((r) => r.id)), ['a', 'b']);
  assert.equal(project.trash.length, 0);

  const subs = project.roots[0].subs;
  const removedSub = subs.splice(1, 1)[0];
  const subEntry = { at: 11, parentId: 'a', parentTitle: 'A', index: 1, node: removedSub, label: removedSub.title };
  project.trash.push(subEntry);
  const subResult = restoreEntryInProject(project, subEntry);
  assert.equal(subResult.ok, true);
  assert.equal(subResult.kind, 'sub');
  assert.deepEqual(plain(subs.map((x) => x.id)), ['a1', 'a2']);
  assert.equal(project.roots[0].open, true);
});

test('master/detail: restoring an orphan subtask is rejected without mutating trash', () => {
  const s = state();
  const entry = { at: 12, parentId: 'gone', index: 0, node: { id: 'orphan', title: 'orphan' } };
  const project = { id: 'p', name: 'p', roots: s.roots, trash: [entry] };
  const result = restoreEntryInProject(project, entry);
  assert.equal(result.ok, false);
  assert.equal(result.orphan, true);
  assert.equal(project.trash.length, 1);
  assert.equal(restoreEntryInProject(project, { at: 99, node: { id: 'nope' } }).ok, false);
});

test('master/detail regressions: local filter, active tab centering and normalized devices', () => {
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  assert.match(src, /filterRoots\(roots, filter\)/, 'filter parents with local UI state, not store metadata');
  assert.doesNotMatch(src, /filterRoots\(roots, snap\.filter\)/, 'snap has no filter field');
  assert.match(src, /\.ws-tab\.is-active[\s\S]{0,140}\.ws-tab\.active/,
    'centerActiveTab supports both the new page and the legacy float tabs');
  assert.match(src, /className: 'ws-tab-name'/, 'workspace tab name is wrapped so it can truncate');
  assert.match(src, /\.ws-tab-name\{[^}]*text-overflow:ellipsis/, 'long workspace names ellipsize instead of overflowing');
  assert.match(src, /\.ws-tab\{[^}]*max-width:180px/, 'workspace tabs are capped so the count badge stays inside the row');
  assert.match(src, /\(Array\.isArray\(state\.devices\) \? state\.devices : \[\]\)\.map\(/,
    'device menu uses the withDevices-normalized state');
  assert.doesNotMatch(src, /snap\.state && Array\.isArray\(snap\.state\.devices\)/, 'no raw snapshot devices in the menu');
});

test('default workspace label mirrors DSH workspaceDisplayTitle instead of the raw folder name', () => {
  const { workspaceDisplayTitle, DEFAULT_WORKSPACE_DIRECTORY } = mod.__test;
  assert.equal(DEFAULT_WORKSPACE_DIRECTORY, 'default-workspace');
  const tZh = (key) => (key === 'workspace.defaultName' ? '默认工作区' : key);
  const tEn = (key) => (key === 'workspace.defaultName' ? 'Default workspace' : key);
  assert.equal(workspaceDisplayTitle('default-workspace', tZh), '默认工作区');
  assert.equal(workspaceDisplayTitle('default-workspace', tEn), 'Default workspace');
  assert.equal(workspaceDisplayTitle('coderko-todo', () => { throw new Error('ordinary titles must not be translated'); }),
    'coderko-todo');
  assert.equal(workspaceDisplayTitle('默认工作区', tZh), '默认工作区', 'only the stored automatic title is mapped');
  assert.equal(workspaceDisplayTitle('default-workspace', (key) => key), 'default-workspace',
    'without the DSH common dictionary the raw stored title is shown, never a locale key');
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  assert.match(src, /localized = t\('workspace\.defaultName'\)/,
    'reuses the DSH common locale key (same key WorkspaceBrowser reads)');
  assert.equal((src.match(/workspaceDisplayTitle\(/g) || []).length >= 8, true,
    'tabs, header label and switch toasts all go through the display helper');
});

test('master/detail tab + header show 默认工作区 for the DSH default workspace, stored title untouched', () => {
  const seed = productState();
  seed.devices[0].projects.unshift({
    id: 'pd', name: 'default-workspace', dshCwd: '/Users/x/Documents/deepseek-harness/default-workspace',
    roots: [], trash: []
  });
  const h = makeMasterHarness(seed);
  const tab = () => h.byClass('ws-tab').find((el) => el.props.title === '默认工作区');
  assert.ok(tab(), 'default-workspace tab is labelled with the DSH localized default name');
  assert.equal(tab().children[0].children[0], '默认工作区', 'visible tab text is localized');
  assert.equal(h.byClass('ws-tab').some((el) => h.textOf(el).includes('default-workspace')), false,
    'raw folder name is never rendered on a tab');
  tab().props.onClick(h.ev());
  h.render();
  assert.equal(h.textOf(h.byClass('workspace-label')[0]), '默认工作区', 'header workspace label follows the tab');
  assert.ok(h.textOf(h.byClass('toast')[0]).includes('默认工作区'), 'switch toast uses the display name');
  assert.equal(h.store.snap.state.devices[0].projects.find((p) => p.id === 'pd').name, 'default-workspace',
    'stored title stays raw so switching DSH language relabels it');
});

test('device dropdowns offer Add computer (coming soon) with no fabricated data', () => {
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  assert.match(src, /addDevice: '添加电脑'/, 'zh locale label');
  assert.match(src, /comingSoon: '敬请期待'/, 'zh locale toast');
  assert.match(src, /addDevice: 'Add computer'/, 'en locale label');
  assert.match(src, /comingSoon: 'Coming soon'/, 'en locale toast');
  assert.equal((src.match(/className: 'dm-add-device'/g) || []).length, 2, 'button in both device dropdowns');
  assert.match(src, /const UIModal = __ui\.Modal \|\| null/, 'official DSH Modal is preferred');
  assert.match(src, /h\(UIModal, \{[\s\S]{0,200}description: message/, 'confirmation uses the official Modal');
  assert.equal((src.match(/setAddDeviceOpen\(true\)/g) || []).length, 2, 'both buttons open the confirmation');
  assert.equal((src.match(/dialogList\.push\(comingSoonDialogEl/g) || []).length, 2, 'dialog rendered in both components');
  assert.match(src, /gotIt: '知道了'/);
  assert.doesNotMatch(src, /MacBook Pro|seed-drag|办公室台式机|官网改版/, 'no fabricated demo data in client');
});

test('master/detail renders without TDZ with a hook-compatible React stub', () => {
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  let smokeDef = null;
  const smokeSandbox = {
    window: { __ModuleLoader__: { load(d) { smokeDef = d; } } },
    setInterval, clearInterval, setTimeout, clearTimeout, queueMicrotask
  };
  vm.runInNewContext(src, smokeSandbox);
  let hookIndex = 0;
  const hookValues = [];
  const ReactStub = {
    createElement(type, props, ...children) { return { type, props: props || {}, children }; },
    useReducer(reducer, initial) { const i = hookIndex++; if (!(i in hookValues)) hookValues[i] = initial; return [hookValues[i], () => {}]; },
    useState(initial) { const i = hookIndex++; if (!(i in hookValues)) hookValues[i] = typeof initial === 'function' ? initial() : initial; return [hookValues[i], () => {}]; },
    useRef(initial) { const i = hookIndex++; if (!(i in hookValues)) hookValues[i] = { current: initial }; return hookValues[i]; },
    useCallback(fn) { hookIndex++; return fn; },
    useEffect() { hookIndex++; },
    useSyncExternalStore(subscribe, getSnapshot) { hookIndex++; return getSnapshot(); }
  };
  const smokeMod = smokeDef.factory((name) => (name === 'react' ? ReactStub : {}));
  const ctx = { locale: { subscribe: () => () => {}, bind: () => (key) => key } };
  let rendered;
  assert.doesNotThrow(() => { rendered = smokeMod.__test.TodoMasterDetail({ ctx }); });
  assert.ok(rendered && rendered.type === 'div');
  assert.equal(rendered.props.className, 'dsh-todo-master dsh-todo-proto');
});

test('master/detail loaded render builds prototype DOM, opens detail and trash empty state', () => {
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  let smokeDef = null;
  const smokeSandbox = {
    window: { __ModuleLoader__: { load(d) { smokeDef = d; } } },
    setInterval, clearInterval, setTimeout, clearTimeout, queueMicrotask
  };
  vm.runInNewContext(src, smokeSandbox);
  const hookValues = [];
  let hookIndex = 0;
  let tree;
  const ReactStub = {
    Fragment: 'Fragment',
    createElement(type, props, ...children) {
      return { type, props: props || {}, children: children.flat(Infinity) };
    },
    useReducer(reducer, initial) {
      const i = hookIndex++;
      if (!(i in hookValues)) hookValues[i] = initial;
      return [hookValues[i], () => {}];
    },
    useState(initial) {
      const i = hookIndex++;
      if (!(i in hookValues)) hookValues[i] = typeof initial === 'function' ? initial() : initial;
      const set = (value) => {
        const next = typeof value === 'function' ? value(hookValues[i]) : value;
        if (Object.is(next, hookValues[i])) return;
        hookValues[i] = next;
        render();
      };
      return [hookValues[i], set];
    },
    useRef(initial) {
      const i = hookIndex++;
      if (!(i in hookValues)) hookValues[i] = { current: initial };
      return hookValues[i];
    },
    useCallback(fn) { hookIndex++; return fn; },
    useEffect() { hookIndex++; },
    useSyncExternalStore(subscribe, getSnapshot) { hookIndex++; return getSnapshot(); }
  };
  const smokeMod = smokeDef.factory((name) => (name === 'react' ? ReactStub : {}));
  const ctx = { locale: { subscribe: () => () => {}, bind: () => (key) => key } };
  const store = smokeMod.__test._store;
  store.snap = { state: state(), meta: null, error: '', saveError: '', loaded: true };
  function render() {
    hookIndex = 0;
    tree = smokeMod.__test.TodoMasterDetail({ ctx });
  }
  const flatten = (node, out = []) => {
    if (node == null || node === false) return out;
    if (Array.isArray(node)) { node.forEach((n) => flatten(n, out)); return out; }
    if (typeof node === 'object') { out.push(node); flatten(node.children || [], out); }
    return out;
  };
  const byClass = (name) => flatten(tree).filter((el) => el && el.props && typeof el.props.className === 'string'
    && el.props.className.split(/\s+/).includes(name));
  const textOf = (el) => (el && el.children || []).map((c) => (typeof c === 'string' ? c
    : (Array.isArray(c) ? c.map(textOf).join('') : textOf(c)))).join('');

  render();
  assert.equal(byClass('main-head').length, 1);
  assert.equal(byClass('todo-page').length, 1);
  assert.equal(byClass('master-detail').length, 1);
  assert.equal(byClass('parent-pane').length, 1);
  assert.equal(byClass('child-pane').length, 1);
  assert.equal(byClass('parent-item').length, 2);
  assert.equal(byClass('filter-tab').length, 4);
  assert.equal(byClass('child-empty').length, 1);
  assert.equal(byClass('empty-art').length, 0, 'production empty states carry no tutorial illustration');
  assert.equal(byClass('tip-chip').length, 0, 'production empty states carry no keyboard/tutorial tips');
  assert.equal(textOf(byClass('empty-title')[0]), 'mdPickTask');
  assert.equal(byClass('toast').length, 1);
  assert.equal(byClass('toast')[0].props.className, 'toast');
  const parentPane = byClass('parent-pane')[0];
  const directPaneClasses = (parentPane.children || []).filter(Boolean)
    .map((el) => (el.props && el.props.className) || '');
  const filterPos = directPaneClasses.findIndex((name) => name.split(/\s+/).includes('filter-tabs'));
  const addPos = directPaneClasses.findIndex((name) => name.split(/\s+/).includes('add-form'));
  assert.ok(filterPos >= 0 && addPos > filterPos, 'filter tabs precede the parent add form');
  const parentAddForm = flatten(parentPane).find((el) => el && el.props && el.props.className === 'add-form');
  assert.ok(parentAddForm);
  const parentInput = flatten(parentAddForm).find((el) => el.type === 'input');
  assert.equal(parentInput.props.placeholder, 'mdNewParent');
  assert.equal(parentInput.props['aria-label'], 'mdNewParent');
  assert.equal(mod.__test.zh.mdNewParent, '新建任务');
  assert.equal(mod.__test.en.mdNewParent, 'New task');

  const parentMain = byClass('parent-main').find((el) => el.props['data-md-parent'] === 'a');
  assert.ok(parentMain);
  parentMain.props.onClick();
  assert.equal(byClass('child-empty').length, 0);
  assert.equal(byClass('child-detail').length, 1);
  assert.equal(textOf(byClass('detail-title')[0]), 'A');
  assert.equal(byClass('tag').length, 1);
  assert.ok(byClass('tag')[0].props.className.includes('status'));
  assert.equal(byClass('bar-track').length, 1);
  assert.equal(byClass('subtask-row').length, 2);
  assert.equal(byClass('subtask-row').filter((el) => el.props.className.includes('is-done')).length, 1);
  assert.equal(byClass('sub-empty').length, 0);
  assert.equal(byClass('detail-foot').length, 0, 'tutorial footer is removed from the product page');
  assert.equal(byClass('rm-chat').length, 4, 'parent and child rows expose an explicit conversation action');
  assert.equal(byClass('rm-drag').length, 4, 'parent and child rows expose a drag handle');

  const trashTab = byClass('filter-tab').find((el) => el.props['data-md-filter'] === 'trash');
  assert.ok(trashTab);
  trashTab.props.onClick();
  assert.equal(byClass('trash-tools').length, 1);
  assert.equal(byClass('add-form').length, 0, 'parent add form is hidden on the trash tab');
  const trashPane = byClass('parent-pane')[0];
  const trashDirectClasses = (trashPane.children || []).filter(Boolean)
    .map((el) => (el.props && el.props.className) || '');
  assert.ok(trashDirectClasses.findIndex((name) => name.split(/\s+/).includes('filter-tabs'))
    < trashDirectClasses.findIndex((name) => name.split(/\s+/).includes('trash-tools')), 'trash tools follow tabs');
  assert.equal(byClass('parent-empty').length, 1);
  assert.equal(byClass('parent-item').length, 0);
  assert.equal(byClass('child-detail').length, 0);
  assert.equal(byClass('child-empty').length, 1);
  assert.equal(textOf(byClass('empty-title')[0]), 'trash');
  assert.equal(byClass('tip-chip').length, 0);

  byClass('device-switch')[0].props.onClick();
  const addDeviceBtn = byClass('dm-add-device')[0];
  assert.ok(addDeviceBtn, 'device menu offers Add computer');
  addDeviceBtn.props.onClick();
  assert.equal(byClass('confirm-modal').length, 1, 'clicking opens a confirmation dialog, not a toast');
  assert.equal(textOf(byClass('confirm-title')[0]), 'comingSoon', 'dialog confirms 敬请期待');
  assert.ok(flatten(tree).some((el) => el && el.props && el.props['aria-label'] === 'addDevice'));
  const okBtn = byClass('confirm-foot')[0].children.find((c) => c && c.props && c.props.id === 'comingSoonOk');
  assert.ok(okBtn);
  okBtn.props.onClick();
  assert.equal(byClass('confirm-modal').length, 0, 'confirmation closes the dialog');
});

test('master/detail a11y and visual regressions are encoded', () => {
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  assert.match(src, /className: 'filter-tabs', role: 'group'/);
  assert.match(src, /'aria-pressed': filter === key \? 'true' : 'false'/);
  assert.match(src, /role: 'progressbar'/);
  assert.match(src, /\.parent-item\.is-complete \.mini-bar i/);
  assert.match(src, /@media \(max-height:840px\) and \(min-width:761px\)/);
  assert.match(src, /@media \(hover:none\)/);
  assert.match(src, /disabled: !wsFlags\.left/);
  assert.match(src, /el\.addEventListener\('wheel'/);
  assert.match(src, /function toggleDeviceMenu\(\)[\s\S]{0,160}setDevMenuIndex\(0\)/);
  assert.match(src, /t\('mdParentAdded'\)/);
  assert.match(src, /p\.roots\.unshift\(node\)/);
  assert.match(src, /t\('mdRestoreFailed'\)/);
});

test('master/detail visual 1:1: prototype-scoped CSS tokens, layout, empty state and responsive rules', () => {
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  // Prototype variables live under the master root; no legacy self-invented md-* visual classes remain in use.
  for (const token of ['--bg:#ffffff', '--fg:#1d1d1f', '--fg-caption:#626a77', '--border:#e6e7ea', '--accent:#4176e6',
    '--accent-strong:#3362c8', '--accent-soft:#edf3ff', '--success:#18a058', '--warn:#935900', '--danger:#dc2626',
    '--shadow-card:0 1px 2px rgba(15,23,42,.03),0 12px 28px rgba(15,23,42,.035)']) {
    assert.ok(src.includes(token), 'missing prototype token ' + token);
  }
  assert.match(src, /\.dsh-todo-master\{[\s\S]{0,1300}?font-size:16px;/,
    'master root inherits the prototype browser default 16px, not 13px');
  assert.doesNotMatch(src, /\.dsh-todo-master\{[\s\S]{0,1300}?font-size:13px;/,
    'root must not override inherited typography with 13px');
  assert.match(src, /\.dsh-todo-master \.main-head\{[\s\S]{0,180}height:56px/);
  assert.match(src, /\.dsh-todo-master \.todo-page\{[\s\S]{0,220}padding:20px 22px 22px/);
  assert.match(src, /radial-gradient\(720px 340px at 96% -10%, rgba\(65,118,230,\.075\)/);
  assert.match(src, /\.dsh-todo-master \.master-detail\{[\s\S]{0,200}max-width:1240px/);
  assert.match(src, /\.dsh-todo-master \.parent-pane\{flex:0 0 366px/);
  assert.match(src, /\.dsh-todo-master \.parent-pane,\.dsh-todo-master \.child-pane\{[\s\S]{0,220}border-radius:14px/);
  assert.match(src, /\.dsh-todo-master \.pane-head\{[\s\S]{0,120}padding:17px 17px 11px/);
  assert.match(src, /\.dsh-todo-master \.add-form\{[\s\S]{0,180}height:40px;[\s\S]{0,100}background:#f6f7fa/);
  assert.match(src, /\.dsh-todo-master \.filter-tabs\{[\s\S]{0,200}height:34px;[\s\S]{0,80}background:#f2f4f7/);
  assert.match(src, /\.dsh-todo-master \.parent-item\{[\s\S]{0,220}padding:9px 8px 9px 3px/);
  assert.match(src, /\.dsh-todo-master \.parent-item\.is-selected\{background:#f2f6ff;border-color:rgba\(65,118,230,\.22\)\}/);
  assert.match(src, /\.dsh-todo-master \.mini-bar\{width:58px;height:4px/);
  assert.match(src, /\.dsh-todo-master \.parent-item\.is-trash \.parent-check \.box\{/);
  assert.match(src, /\.dsh-todo-master \.child-empty::before\{[\s\S]{0,220}radial-gradient\(rgba\(23,32,51,\.085\)/);
  assert.match(src, /\.dsh-todo-master \.empty-art\{width:280px/);
  assert.match(src, /\.dsh-todo-master \.detail-body\{[\s\S]{0,180}padding:20px 24px 16px/);
  assert.match(src, /\.dsh-todo-master \.detail-title\{[\s\S]{0,140}font-size:19px/);
  assert.match(src, /\.dsh-todo-master \.ring-wrap\{[\s\S]{0,120}width:54px;height:54px/);
  assert.match(src, /\.dsh-todo-master \.toast\{[\s\S]{0,180}bottom:18px[\s\S]{0,260}background:#1e2127/);
  assert.match(src, /@media \(max-width:1180px\)[\s\S]{0,500}\.parent-pane\{flex-basis:326px\}/);
  assert.match(src, /@media \(max-width:980px\)[\s\S]{0,1000}\.dsh-todo-master \.head-divider,\.dsh-todo-master \.workspace-label\{display:none\}/);
  assert.match(src, /@media \(max-width:760px\)[\s\S]{0,1400}\.parent-pane\{flex:none;height:330px\}/);
  assert.match(src, /@media \(max-width:760px\)[\s\S]{0,1400}\.child-pane\{flex:none;height:430px\}/);
  assert.match(src, /@media \(prefers-reduced-motion:reduce\)\{\.dsh-todo-master/);
  // Prototype DOM hooks and decorative SVG are present.
  assert.match(src, /viewBox: '0 0 280 132'/);
  assert.match(src, /function MasterEmptyIllustration\(\)/);
  assert.doesNotMatch(src, /className: 'tip-chip'/);
  assert.doesNotMatch(src, /className: 'md-(?:head|page|master|pane|filter|parent|child|tag|toast)/,
    'legacy self-invented visual class names are gone');
});

test('master/detail: root Escape handling skips editable targets (M-12)', () => {
  const fakeTarget = (name) => ({ closest(selector) { return selector.includes(name) ? {} : null; } });
  assert.equal(isEditableEscTarget(fakeTarget('input')), true);
  assert.equal(isEditableEscTarget(fakeTarget('textarea')), true);
  assert.equal(isEditableEscTarget(fakeTarget('contenteditable=""')), true);
  assert.equal(isEditableEscTarget(fakeTarget('contenteditable="true"')), true);
  assert.equal(isEditableEscTarget(fakeTarget('contenteditable="plaintext-only"')), true);
  assert.equal(isEditableEscTarget(fakeTarget('contenteditable="false"')), false);
  assert.equal(isEditableEscTarget(fakeTarget('button')), false);
  assert.equal(isEditableEscTarget(null), false);
});

test('master/detail: document-level Escape listener and menu priority are wired', () => {
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  assert.match(src, /const onRootKeyDown = \(e\) => \{/);
  assert.match(src, /document\.addEventListener\('keydown', onRootKeyDown\)/);
  assert.match(src, /return \(\) => document\.removeEventListener\('keydown', onRootKeyDown\)/);
  assert.match(src, /if \(devMenu\) \{[\s\S]{0,80}closeDeviceMenu\(true\)/);
  assert.match(src, /if \(isEditableEscTarget\(e\.target\)\) return;/);
  assert.match(src, /if \(e\.defaultPrevented\) return;/);
  assert.match(src, /closest\('\[data-md-parent\]'\)/);
});

test('TodoPanel has no hooks after its loading / error early returns (React #310 regression)', () => {
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  const start = src.indexOf('    function TodoPanel(props) {');
  assert.ok(start > 0, 'TodoPanel exists');
  const end = src.indexOf('    // ---- official border-glow animation', start);
  assert.ok(end > start, 'TodoPanel body is delimited');
  const body = src.slice(start, end);
  const firstEarlyReturn = body.search(/\n {6}if \((?:loadError|!state)\) \{/);
  assert.ok(firstEarlyReturn > 0, 'TodoPanel still has its loading / error early returns');
  const lateHooks = [...body.matchAll(/\buse(?:State|Effect|Ref|Callback|Memo|Reducer|SyncExternalStore|Context|LayoutEffect)\(/g)]
    .filter((m) => m.index > firstEarlyReturn)
    .map((m) => body.slice(m.index, m.index + 36).split('\n')[0]);
  assert.deepEqual(lateHooks, [], 'every hook must run on both the loading render and the loaded render');
});

test('auto-link header button renders the supplied sparkle-A SVG instead of the ⌁ glyph', () => {
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  const m = src.match(/const ICON_AUTOLINK = '([^']+)';/);
  assert.ok(m, 'ICON_AUTOLINK path constant exists');
  assert.equal(m[1].length, 1793);
  assert.ok(m[1].startsWith('M326.183722 206.500257c19.568414'), 'path starts with the supplied A outline');
  assert.ok(m[1].endsWith('13.219551-6.609775z'), 'path ends with the supplied small sparkle');
  assert.match(src, /function ProtoAutoLink\(\) \{ return svg\(\{ className: 'autolink-ico', viewBox: '0 0 1218 1024', fill: 'currentColor', 'aria-hidden': true \}, h\('path', \{ d: ICON_AUTOLINK \}\)\); \}/);
  assert.match(src, /id: variant === 'float' \? 'autoLinkBtn' : 'autoLinkBtnRp',[\s\S]{0,260}onClick: toggleAutoLink \}, ProtoAutoLink\(\)\)/,
    'float and right-sidebar auto-link buttons both render the SVG');
  assert.doesNotMatch(src, /toggleAutoLink \}, '⌁'\)/, 'old ⌁ glyph is gone');
  assert.match(src, /\.dsh-todo-proto \.autolink-btn\{line-height:1;color:var\(--fg-caption\)\}/);
  assert.match(src, /\.dsh-todo-proto \.autolink-btn\.on\{color:var\(--accent\)\}/);
});

test('broom glyphs (trash clear icon and confirm dialog) use the full 1024 viewBox', () => {
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  assert.match(src, /function ProtoBroom\(\) \{ return svg\(\{ viewBox: '0 0 1024 1024', fill: 'currentColor' \}, h\('path', \{ d: ICON_BROOM \}\)\); \}/);
  // Every static viewBox in the client must be four finite numbers with positive width/height.
  // A three-number literal like '0 1024 1024' is not a valid SVG viewBox and makes the glyph render empty.
  const bad = [];
  for (const m of src.matchAll(/viewBox:\s*'([^']*)'/g)) {
    const parts = m[1].trim().split(/\s+/).map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n)) || parts[2] <= 0 || parts[3] <= 0) {
      bad.push(m[1]);
    }
  }
  assert.deepEqual(bad, [], 'viewBox must be "minX minY width height"');
});

// ---------------------------------------------------------------- loaded product interactions
// A small hook runtime with dependency-free effects and fake timers. It renders the real
// TodoMasterDetail, calls its real event handlers, and reads the real shared store. This
// catches wiring/feature regressions that source-regex assertions cannot see.
function makeMasterHarness(seed) {
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  let defH = null;
  const timers = new Map();
  let timerId = 1;
  const docListeners = new Map();
  const winListeners = new Map();
  const win = {
    __ModuleLoader__: { load(d) { defH = d; } }, innerWidth: 1280, innerHeight: 800,
    addEventListener(type, fn) { if (!winListeners.has(type)) winListeners.set(type, []); winListeners.get(type).push(fn); },
    removeEventListener(type, fn) { winListeners.set(type, (winListeners.get(type) || []).filter((f) => f !== fn)); },
    getSelection() { return null; }
  };
  const doc = {
    addEventListener(type, fn) { if (!docListeners.has(type)) docListeners.set(type, []); docListeners.get(type).push(fn); },
    removeEventListener(type, fn) { docListeners.set(type, (docListeners.get(type) || []).filter((f) => f !== fn)); },
    querySelector() { return null; }, createElement() { return {}; }, createRange() { return {}; },
    body: { classList: { add() {}, remove() {} } }
  };
  const sandbox = {
    window: win, document: doc, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, Promise,
    setInterval(fn, ms) { const id = timerId++; timers.set(id, { fn, ms, interval: true }); return id; },
    clearInterval(id) { timers.delete(id); },
    setTimeout(fn, ms) { const id = timerId++; timers.set(id, { fn, ms, interval: false }); return id; },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame() { return 1; }, cancelAnimationFrame() {}, queueMicrotask
  };
  vm.runInNewContext(src, sandbox);
  const ReactStub = {
    Fragment: 'Fragment',
    createElement(type, props, ...children) { return { type, props: props || {}, children: children.flat(Infinity) }; },
    useReducer(reducer, initial) { const i = hookIndex++; if (!(i in hookValues)) hookValues[i] = initial; return [hookValues[i], () => {}]; },
    useState(initial) {
      const i = hookIndex++;
      if (!(i in hookValues)) hookValues[i] = typeof initial === 'function' ? initial() : initial;
      const set = (value) => {
        const next = typeof value === 'function' ? value(hookValues[i]) : value;
        if (Object.is(next, hookValues[i])) return;
        hookValues[i] = next; render();
      };
      return [hookValues[i], set];
    },
    useRef(initial) { const i = hookIndex++; if (!(i in hookValues)) hookValues[i] = { current: initial }; return hookValues[i]; },
    useCallback(fn) { hookIndex++; return fn; },
    useEffect(fn) { hookIndex++; collectedEffects.push(fn); },
    useSyncExternalStore(subscribe, getSnapshot) { hookIndex++; return getSnapshot(); }
  };
  const hmod = defH.factory((name) => (name === 'react' ? ReactStub : {}));
  const hookValues = [];
  let hookIndex = 0;
  let tree = null;
  let collectedEffects = [];
  // Mirrors the common-namespace fallback of ctx.locale.bind(NS) for the one
  // DSH common key the display helper reads.
  const translate = (key, params) => {
    if (key === 'workspace.defaultName') return '默认工作区';
    return key + (params ? ' ' + JSON.stringify(params) : '');
  };
  function render() {
    hookIndex = 0; collectedEffects = [];
    tree = hmod.__test.TodoMasterDetail({ ctx: { locale: { subscribe: () => () => {}, bind: () => translate } } });
    if (tree && tree.props && tree.props.ref) tree.props.ref.current = fakeRoot;
  }
  const store = hmod.__test._store;
  store.snap = { state: seed, meta: null, error: '', saveError: '', loaded: true };
  const rects = {};
  const rowStubs = new Map();
  function rowStub(id) {
    if (!rowStubs.has(id)) rowStubs.set(id, {
      getAttribute(name) { return name === 'data-md-row' ? id : null; },
      getBoundingClientRect() { const r = rects[id] || { top: 0, height: 0 }; return { top: r.top, bottom: r.top + r.height, height: r.height, left: 0, right: 320, width: 320 }; }
    });
    return rowStubs.get(id);
  }
  const fakeRoot = {
    querySelectorAll(sel) { return sel === '[data-md-row]' ? Object.keys(rects).map(rowStub) : []; },
    querySelector() { return null; }, closest() { return null; }
  };
  render();
  const initialEffects = collectedEffects.slice(); collectedEffects = [];
  initialEffects.forEach((fn) => { fn(); });
  const flatten = (node, out = []) => {
    if (node == null || node === false) return out;
    if (Array.isArray(node)) { node.forEach((n) => flatten(n, out)); return out; }
    if (typeof node === 'object') { out.push(node); flatten(node.children || [], out); }
    return out;
  };
  const byClass = (name) => flatten(tree).filter((el) => el && el.props && typeof el.props.className === 'string' && el.props.className.split(/\s+/).includes(name));
  const textOf = (el) => (el && el.children || []).map((c) => (typeof c === 'string' ? c : (Array.isArray(c) ? c.map(textOf).join('') : textOf(c)))).join('');
  const ev = (extra) => Object.assign({ preventDefault() {}, stopPropagation() {}, target: {}, currentTarget: {} }, extra || {});
  return {
    hmod, store, get tree() { return tree; }, render, flatten, byClass, textOf, ev, rects,
    getRoots() { return store.snap.state.devices[0].projects[0].roots; }, getProject() { return store.snap.state.devices[0].projects[0]; },
    windowListeners: winListeners, documentListeners: docListeners, timers,
    fireWindow(type, event) { for (const fn of (winListeners.get(type) || []).slice()) fn(event); },
    reminderTick() { const e = [...timers.values()].find((x) => x.interval && x.ms === 1000); assert.ok(e, 'reminder interval was registered'); return e.fn(); }
  };
}

function productState() {
  return {
    schema: 1, updatedAt: 0, activeDeviceId: 'd1', activeProjectId: 'p1',
    devices: [{ id: 'd1', name: '本机', kind: 'local', online: true, projects: [{
      id: 'p1', name: '产品工作区', trash: [],
      roots: [
        { id: 'p1r', title: '项目 A', done: false, open: true, prio: 0, subs: [
          { id: 'a1', title: '阶段一', done: false, open: true, prio: 0, subs: [
            { id: 'a1a', title: '孙任务', done: false, open: true, prio: 0, status: 'attention', unread: true,
              conv: [{ role: 'user', text: '先做这一项' }],
              subs: [{ id: 'a1a1', title: '曾孙任务', done: true, open: true, prio: 0, subs: [] }] }
          ] }
        ] },
        { id: 'p2r', title: '项目 B', done: false, open: true, prio: 0, subs: [
          { id: 'b1', title: '阶段二', done: false, open: true, prio: 0, subs: [] }
        ] },
        { id: 'shared', title: '共享会话', shared: true, done: false, open: true, prio: 0, subs: [
          { id: 'g1', title: '大任务一', open: false, done: false, prio: 0, status: 'failed', subs: [
            { id: 's1', title: '子务 1', done: false, open: true, prio: 0, status: 'attention', unread: true,
              conv: [{ role: 'assistant', text: '等待确认' }],
              subs: [{ id: 's2', title: '子务 1.1', done: false, open: true, prio: 0, status: 'running', subs: [] }] }
          ] },
          { id: 'g2', title: '大任务二', open: true, done: false, prio: 0, status: 'done', subs: [] }
        ] }
      ]
    }] }]
  };
}

test('master product rows: priority cycle, drag handle/status, add-subtask plus and recursive shared view', () => {
  const h = makeMasterHarness(productState());
  const row = (id) => h.byClass(id === 'p1r' || id === 'p2r' || id === 'shared' ? 'parent-item' : 'subtask-row').find((el) => el.props['data-md-row'] === id || el.props['data-md-block'] === id);
  const p1 = row('p1r');
  assert.ok(p1);
  assert.equal(h.flatten(p1).filter((el) => (el.props?.className || '').includes('rm-drag')).length, 1);
  assert.equal(h.flatten(p1).filter((el) => (el.props?.className || '').includes('rm-prio')).length, 1);
  assert.equal(h.flatten(p1).filter((el) => (el.props?.className || '').includes('rm-bell')).length, 1);
  assert.equal(h.flatten(p1).filter((el) => (el.props?.className || '').includes('rm-add')).length, 1);
  assert.equal(h.flatten(p1).filter((el) => (el.props?.className || '').includes('rm-chat')).length, 1);
  // No priority -> high -> medium -> low -> none. Every step persists in the shared store.
  let prio = () => h.flatten(row('p1r')).find((el) => (el.props?.className || '').split(/\s+/).includes('rm-prio'));
  for (const expected of [3, 2, 1, 0]) {
    prio().props.onClick(h.ev());
    assert.equal(h.getRoots().find((n) => n.id === 'p1r').prio, expected);
  }
  // Selecting the first parent reveals its whole subtree, including grandchildren and great-grandchildren.
  h.byClass('parent-main').find((el) => el.props['data-md-parent'] === 'p1r').props.onClick(h.ev());
  assert.equal(h.byClass('subtask-row').some((el) => el.props['data-md-row'] === 'a1a1'), true, 'great-grandchild is rendered');
  assert.equal(h.byClass('md-task-kids').length >= 2, true, 'nested children are grouped recursively');
  assert.ok(h.flatten(h.tree).some((el) => el.props && el.props['data-st'] === 'attention' && (el.props.className || '').includes('st-icon')), 'DSH state icon is rendered');
  const a1aNode = h.byClass('unread').find((el) => h.textOf(el).includes('孙任务'));
  assert.ok(a1aNode, 'unread leaf state is carried to the row');
  // Normal subtask rows follow the float: hover tools but no add button; the parent row has the add button.
  const a1Row = h.byClass('subtask-row').find((el) => el.props['data-md-row'] === 'a1a');
  assert.equal(h.flatten(a1Row).some((el) => (el.props?.className || '').includes('rm-add')), false);
  // Selecting a shared session keeps big-task groups and renders their state counters.
  h.byClass('parent-main').find((el) => el.props['data-md-parent'] === 'shared').props.onClick(h.ev());
  assert.equal(h.byClass('md-shared-summary').length, 1);
  const sharedText = h.textOf(h.byClass('md-shared-summary')[0]);
  assert.ok(sharedText.includes('inConversation 1'), sharedText);
  assert.ok(sharedText.includes('unread 2'), sharedText);
  assert.ok(sharedText.includes('waitReply 1'), sharedText);
  assert.ok(sharedText.includes('failedLabel 1'), sharedText);
  assert.ok(sharedText.includes('leftCount 2'), sharedText);
  const groupRow = h.byClass('subtask-row').find((el) => el.props['data-md-row'] === 'g1');
  assert.ok(groupRow.props.className.includes('subtask-group'));
  assert.equal(h.byClass('subtask-row').some((el) => el.props['data-md-row'] === 's1'), false, 'closed big-task group hides nested leaves');
  const caret = h.flatten(groupRow).find((el) => (el.props?.className || '').includes('md-mini-caret'));
  caret.props.onClick(h.ev());
  h.render();
  assert.equal(h.hmod.__test.findPath(h.getRoots(), 'g1').node.open, true);
  assert.equal(h.byClass('subtask-row').some((el) => el.props['data-md-row'] === 's1'), true);
  assert.equal(h.byClass('subtask-row').some((el) => el.props['data-md-row'] === 's2'), true);
  // The plus action on a row creates a pending child and puts it in inline edit mode.
  const addBtn = h.flatten(row('p1r')).find((el) => (el.props?.className || '').includes('rm-add'));
  addBtn.props.onClick(h.ev());
  // The current selection is still the shared root; addSubtask targets p1r explicitly.
  const pendingNode = h.getRoots().find((n) => n.id === 'p1r').subs.slice(-1)[0];
  assert.equal(pendingNode.title, '');
  assert.equal(pendingNode.__pendingAdd, true);
  const editEl = h.byClass('editable').find((el) => el.props['data-edit-id'] === pendingNode.id);
  assert.equal(editEl.props.contentEditable, true);
  assert.equal(editEl.props['data-placeholder'], 'newTaskTitle');
  editEl.props.onKeyDown(h.ev({ key: 'Enter', currentTarget: { textContent: '新增子任务' } }));
  const addedSub = h.getRoots().find((n) => n.id === 'p1r').subs.slice(-1)[0];
  assert.equal(addedSub.title, '新增子任务');
  assert.equal(addedSub.titleSource, 'user', 'a title typed by the user is user-owned');
});

test('master product editing: double-click inline edit, smart date, Enter sibling, Esc cancels pending and blur commits', () => {
  const h = makeMasterHarness(productState());
  h.byClass('parent-main').find((el) => el.props['data-md-parent'] === 'p1r').props.onClick(h.ev());
  const findA1 = () => h.byClass('subtask-row').find((el) => el.props['data-md-row'] === 'a1');
  let title = h.flatten(findA1()).find((el) => (el.props?.className || '').includes('sub-title editable'));
  assert.equal(title.props.contentEditable, false);
  title.props.onDoubleClick(h.ev());
  title = h.flatten(findA1()).find((el) => (el.props?.className || '').includes('sub-title editable'));
  assert.equal(title.props.contentEditable, true, 'double-click switches the title into inline editing');
  title.props.onInput(h.ev({ currentTarget: { textContent: '明天 09:00 提交', classList: { toggle() {} }, getBoundingClientRect() { return { left: 0, bottom: 0 }; } } }));
  assert.equal(h.byClass('smart-hint').length, 1, 'typing a date shows the smart reminder hint');
  assert.ok(h.textOf(h.byClass('smart-hint')[0]).includes('mdSmartHint'));
  title.props.onKeyDown(h.ev({ key: 'Enter', currentTarget: { textContent: '明天 09:00 提交' } }));
  let a1 = h.hmod.__test.findPath(h.getRoots(), 'a1').node;
  assert.equal(a1.title, '明天 09:00 提交');
  assert.equal(a1.titleSource, 'user', 'renaming in the UI locks the title against automatic rewrites');
  assert.ok(a1.remindAt > Date.now(), 'Enter also commits the smart-parsed reminder');
  let p1 = h.hmod.__test.findPath(h.getRoots(), 'p1r').node;
  assert.equal(p1.subs.length, 2, 'Enter adds one sibling after the edited node');
  const pending = p1.subs[1];
  assert.equal(pending.__pendingAdd, true);
  const emptyEdit = h.byClass('editable').find((el) => el.props['data-edit-id'] === pending.id);
  assert.equal(emptyEdit.props.contentEditable, true);
  assert.ok(emptyEdit.props.className.includes('is-empty'), 'new row shows the empty-title placeholder');
  assert.equal(emptyEdit.props['data-placeholder'], 'newTaskTitle');
  emptyEdit.props.onKeyDown(h.ev({ key: 'Escape' }));
  h.render();
  p1 = h.hmod.__test.findPath(h.getRoots(), 'p1r').node;
  assert.equal(p1.subs.length, 1, 'Escape on a pending row removes it');
  assert.equal(h.byClass('editable').some((el) => el.props.contentEditable === true), false);
  // Blur commits a parent title edit.
  let pTitle = h.flatten(h.byClass('parent-item').find((el) => el.props['data-md-row'] === 'p1r')).find((el) => (el.props?.className || '').includes('parent-title editable'));
  pTitle.props.onDoubleClick(h.ev());
  pTitle = h.flatten(h.byClass('parent-item').find((el) => el.props['data-md-row'] === 'p1r')).find((el) => (el.props?.className || '').includes('parent-title editable'));
  assert.equal(pTitle.props.contentEditable, true);
  pTitle.props.onBlur(h.ev({ currentTarget: { textContent: '项目 A 改' } }));
  h.render();
  assert.equal(h.hmod.__test.findPath(h.getRoots(), 'p1r').node.title, '项目 A 改');
  assert.equal(h.hmod.__test.findPath(h.getRoots(), 'p1r').node.titleSource, 'user');
});

test('title ownership: an unchanged blur does not lock an auto title; a changed commit does', () => {
  const h = makeMasterHarness(productState());
  h.byClass('parent-main').find((el) => el.props['data-md-parent'] === 'p1r').props.onClick(h.ev());
  const node = () => h.hmod.__test.findPath(h.getRoots(), 'a1').node;
  node().titleSource = 'auto';
  const findTitle = () => h.flatten(h.byClass('subtask-row').find((el) => el.props['data-md-row'] === 'a1'))
    .find((el) => (el.props?.className || '').includes('sub-title editable'));
  findTitle().props.onDoubleClick(h.ev());
  let title = findTitle();
  title.props.onBlur(h.ev({ currentTarget: { textContent: '阶段一' } }));
  assert.equal(node().titleSource, 'auto', 'merely opening the editor must not claim ownership');
  h.render();
  findTitle().props.onDoubleClick(h.ev());
  title = findTitle();
  title.props.onBlur(h.ev({ currentTarget: { textContent: '阶段一（我改的）' } }));
  assert.equal(node().title, '阶段一（我改的）');
  assert.equal(node().titleSource, 'user');
});

test('master product chat icon opens the official AI conversation dialog instead of the legacy local modal', () => {
  const h = makeMasterHarness(productState());
  const p1 = () => h.byClass('parent-item').find((el) => el.props['data-md-row'] === 'p1r');
  h.flatten(p1()).find((el) => (el.props?.className || '').includes('rm-chat')).props.onClick(h.ev());
  const id = (name) => h.flatten(h.tree).find((el) => el.props && el.props.id === name);
  assert.equal(id('detailModal'), undefined, 'no legacy local conv modal');
  const req = h.hmod.__test.getAiConvRequest();
  assert.ok(req, 'official AI conversation request opened');
  assert.equal(req.nodeId, 'p1r');
  assert.equal(req.title, '项目 A');
  h.hmod.__test.closeAiConv();
  assert.equal(h.hmod.__test.getAiConvRequest(), null);
});

test('master product reminders: bell dialog presets/repeat/clear and due alert snooze/ack work on the page', () => {
  const h = makeMasterHarness(productState());
  const p1row = () => h.byClass('parent-item').find((el) => el.props['data-md-row'] === 'p1r');
  const bell = () => h.flatten(p1row()).find((el) => (el.props?.className || '').split(/\s+/).includes('rm-bell'));
  const id = (name) => h.flatten(h.tree).find((el) => el.props && el.props.id === name);
  bell().props.onClick(h.ev());
  assert.ok(id('remindDialog'));
  assert.ok(h.textOf(id('remindTaskTitle')).includes('项目 A'));
  h.flatten(h.tree).find((el) => el.props && String(el.props['data-min']) === '5').props.onClick(h.ev());
  let n = h.hmod.__test.findPath(h.getRoots(), 'p1r').node;
  assert.ok(n.remindAt > Date.now() + 4 * 60000 && n.remindAt <= Date.now() + 6 * 60000);
  assert.equal(id('remindDialog'), undefined);
  assert.ok(bell().props.className.split(/\s+/).includes('on'));
  assert.ok(h.flatten(p1row()).some((el) => (el.props?.className || '').includes('rm-when')));
  assert.ok(h.flatten(p1row()).some((el) => (el.props?.className || '').includes('rm-left')));
  bell().props.onClick(h.ev());
  h.flatten(h.tree).find((el) => el.props && el.props['data-rep'] === 'weekly').props.onClick(h.ev());
  n = h.hmod.__test.findPath(h.getRoots(), 'p1r').node;
  assert.equal(n.remindRepeat, 'weekly');
  assert.equal(n.remindDays.length, 1);
  assert.equal(h.byClass('remind-weekdays').length, 1);
  const beforeDays = n.remindDays.slice();
  const other = [1, 2, 3, 4, 5, 6, 0].find((d) => !beforeDays.includes(d));
  h.flatten(h.tree).find((el) => el.props && el.props['data-wd'] === other).props.onClick(h.ev());
  h.render();
  n = h.hmod.__test.findPath(h.getRoots(), 'p1r').node;
  assert.ok(n.remindDays.includes(other));
  h.flatten(h.tree).find((el) => el.props && el.props.id === 'remindClear').props.onClick(h.ev());
  n = h.hmod.__test.findPath(h.getRoots(), 'p1r').node;
  assert.equal(n.remindAt, 0); assert.equal(n.remindRepeat, 'none'); assert.equal(n.remindFired, false);
  assert.equal(id('remindDialog'), undefined);
  assert.equal(bell().props.className.split(/\s+/).includes('on'), false);

  // Due reminder fires from the one-second tick while the main page is mounted.
  const s = productState();
  const dueNode = s.devices[0].projects[0].roots[0];
  dueNode.remindAt = Date.now() - 1000; dueNode.remindFired = false;
  const d = makeMasterHarness(s);
  d.reminderTick();
  assert.ok(d.flatten(d.tree).find((el) => el.props && el.props.id === 'remindAlert'));
  assert.ok(d.textOf(d.flatten(d.tree).find((el) => el.props && el.props.id === 'raTask')).includes('项目 A'));
  assert.equal(d.hmod.__test.findPath(d.getRoots(), 'p1r').node.remindFired, true);
  d.flatten(d.tree).find((el) => el.props && el.props.id === 'raSnooze').props.onClick(d.ev());
  assert.equal(d.flatten(d.tree).find((el) => el.props && el.props.id === 'remindAlert'), undefined);
  assert.ok(d.hmod.__test.findPath(d.getRoots(), 'p1r').node.remindAt > Date.now() + 9 * 60000);
  // Fire again and acknowledge: a one-shot reminder is cleared.
  const due2 = d.hmod.__test.findPath(d.getRoots(), 'p1r').node;
  due2.remindAt = Date.now() - 1; due2.remindFired = false;
  d.reminderTick();
  assert.ok(d.flatten(d.tree).find((el) => el.props && el.props.id === 'remindAlert'));
  d.flatten(d.tree).find((el) => el.props && el.props.id === 'raOk').props.onClick(d.ev());
  assert.equal(d.flatten(d.tree).find((el) => el.props && el.props.id === 'remindAlert'), undefined);
  assert.equal(d.hmod.__test.findPath(d.getRoots(), 'p1r').node.remindAt, 0);
});

test('master product delete: five-second undo bar restores parents/subtasks and clear-trash requires confirmation', () => {
  const h = makeMasterHarness(productState());
  const root = (id) => h.byClass('parent-item').find((el) => el.props['data-md-row'] === id);
  root('p1r').props && h.flatten(root('p1r')).find((el) => (el.props?.className || '').split(/\s+/).includes('parent-del')).props.onClick(h.ev());
  assert.equal(h.getRoots().some((n) => n.id === 'p1r'), false);
  assert.equal(h.getProject().trash.length, 1);
  assert.ok(h.byClass('undo-wrap').length === 1 && !h.byClass('undo-wrap')[0].props.className.includes('hidden'));
  assert.ok(h.textOf(h.byClass('undo-txt')[0]).includes('taskDeleted'));
  assert.ok(h.textOf(h.byClass('undo-count')[0]).includes('5'));
  h.byClass('undo-btn')[0].props.onClick(h.ev());
  assert.equal(h.getRoots().some((n) => n.id === 'p1r'), true);
  assert.equal(h.getProject().trash.length, 0);
  assert.ok(h.byClass('undo-wrap')[0].props.className.includes('hidden'));
  // Subtask deletion uses the same undo channel and restores under its parent.
  h.byClass('parent-main').find((el) => el.props['data-md-parent'] === 'p1r').props.onClick(h.ev());
  let a1row = h.byClass('subtask-row').find((el) => el.props['data-md-row'] === 'a1');
  h.flatten(a1row).find((el) => (el.props?.className || '').split(/\s+/).includes('sub-del')).props.onClick(h.ev());
  assert.equal(h.hmod.__test.findPath(h.getRoots(), 'a1'), null);
  assert.ok(h.textOf(h.byClass('undo-txt')[0]).includes('阶段一'));
  h.byClass('undo-btn')[0].props.onClick(h.ev());
  assert.ok(h.hmod.__test.findPath(h.getRoots(), 'a1'));
  // Delete something else, then try emptying Trash: cancel leaves it intact, confirm permanently clears it.
  let p2row = root('p2r');
  h.flatten(p2row).find((el) => (el.props?.className || '').split(/\s+/).includes('parent-del')).props.onClick(h.ev());
  assert.equal(h.getProject().trash.length, 1);
  h.byClass('filter-tab').find((el) => el.props['data-md-filter'] === 'trash').props.onClick(h.ev());
  assert.equal(h.byClass('trash-tools').length, 1);
  h.byClass('trash-clear')[0].props.onClick(h.ev());
  assert.ok(h.flatten(h.tree).find((el) => el.props && el.props.id === 'clearTrashDialog'));
  assert.equal(h.getProject().trash.length, 1, 'opening the confirm dialog does not delete anything');
  h.flatten(h.tree).find((el) => el.props && el.props.id === 'clearTrashCancel').props.onClick(h.ev());
  assert.equal(h.flatten(h.tree).find((el) => el.props && el.props.id === 'clearTrashDialog'), undefined);
  assert.equal(h.getProject().trash.length, 1);
  h.byClass('trash-clear')[0].props.onClick(h.ev());
  h.flatten(h.tree).find((el) => el.props && el.props.id === 'clearTrashConfirm').props.onClick(h.ev());
  assert.equal(h.getProject().trash.length, 0);
  assert.equal(h.flatten(h.tree).find((el) => el.props && el.props.id === 'clearTrashDialog'), undefined);
});

test('master product drag: a subtask dragged from the right pane into a left-pane parent shows hint/placeholder and moves across panes', () => {
  const h = makeMasterHarness(productState());
  h.byClass('parent-main').find((el) => el.props['data-md-parent'] === 'p1r').props.onClick(h.ev());
  Object.assign(h.rects, {
    p1r: { top: 0, height: 30 }, p2r: { top: 36, height: 30 }, shared: { top: 72, height: 30 },
    a1: { top: 110, height: 24 }, b1: { top: 140, height: 24 }
  });
  const a1row = () => h.byClass('subtask-row').find((el) => el.props['data-md-row'] === 'a1');
  const handle = h.flatten(a1row()).find((el) => (el.props?.className || '').split(/\s+/).includes('rm-drag'));
  handle.props.onMouseDown(h.ev({ button: 0, clientX: 100, clientY: 115 }));
  h.fireWindow('mousemove', { clientX: 100, clientY: 116 });
  assert.equal(h.byClass('drag-hint').length, 0, 'movement under 4px does not start a drag');
  h.fireWindow('mousemove', { clientX: 120, clientY: 121 });
  h.fireWindow('mousemove', { clientX: 240, clientY: 51 });
  assert.equal(h.byClass('drag-hint').length, 1);
  assert.ok(h.textOf(h.byClass('drag-hint')[0]).includes('hintInside'));
  const p2target = h.byClass('parent-item').find((el) => el.props['data-md-row'] === 'p2r');
  assert.ok(p2target.props.className.includes('drop-inside'));
  h.fireWindow('mouseup', {});
  const p1 = h.hmod.__test.findPath(h.getRoots(), 'p1r').node;
  const p2 = h.hmod.__test.findPath(h.getRoots(), 'p2r').node;
  assert.equal(p1.subs.some((n) => n.id === 'a1'), false);
  assert.equal(p2.subs.some((n) => n.id === 'a1'), true, 'cross-pane drop nests the subtask under the target parent');
  assert.equal(h.byClass('drag-hint').length, 0);
  assert.equal(h.byClass('drag-ph').length, 0);
});

test('master header: auto-link and settings icons sit after the skin switch; settings dialog manages todo preferences', () => {
  const h = makeMasterHarness(productState());
  const head = h.byClass('main-head')[0];
  const flatHead = h.flatten(head);
  const idx = (cls) => flatHead.findIndex((el) => el.props && typeof el.props.className === 'string'
    && el.props.className.split(/\s+/).includes(cls));
  const skinIdx = flatHead.findIndex((el) => el.type === h.hmod.__test.SkinSwitch);
  const autoIdx = idx('autolink-btn');
  const settingsIdx = idx('settings-btn');
  assert.ok(skinIdx >= 0 && autoIdx > skinIdx && settingsIdx > autoIdx, 'header order: skin → auto-link → settings');

  const auto = h.byClass('autolink-btn')[0];
  assert.equal(auto.props.id, 'mdAutoLinkBtn');
  assert.equal(auto.props['aria-label'], 'autoLink');
  assert.equal(auto.props['aria-pressed'], true);
  assert.equal(h.flatten(auto).some((el) => el.type === 'svg'), true, 'the sparkle-A icon is rendered');
  const settings = h.byClass('settings-btn')[0];
  assert.equal(settings.props.id, 'mdSettingsBtn');
  assert.equal(settings.props['aria-label'], 'settings');
  assert.equal(settings.props['aria-haspopup'], 'dialog');
  assert.equal(settings.props['aria-expanded'], 'false');
  assert.equal(typeof settings.children[0].type, 'function', 'settings button renders the official/fallback gear glyph component');

  auto.props.onClick();
  assert.equal(h.store.snap.state.autoLink, false);
  assert.equal(h.byClass('autolink-btn')[0].props['aria-pressed'], false);
  assert.equal(h.textOf(h.byClass('toast')[0]), 'autoLinkOff');

  h.byClass('settings-btn')[0].props.onClick();
  const dialog = h.byClass('settings-modal')[0];
  assert.ok(dialog, 'settings button opens the todo settings dialog');
  assert.equal(dialog.props.role, 'dialog');
  assert.equal(dialog.props['aria-modal'], 'true');
  assert.equal(h.byClass('settings-skin-opt').length, 3, 'appearance offers follow / light / dark');
  assert.equal(h.byClass('settings-skin-opt').filter((el) => el.props['aria-pressed'] === 'true').length, 1);
  const sw = h.byClass('settings-switch')[0];
  assert.equal(sw.props.role, 'switch');
  assert.equal(sw.props['aria-checked'], 'false', 'the dialog reflects the shared auto-link state');
  sw.props.onClick();
  assert.equal(h.store.snap.state.autoLink, true);
  assert.equal(h.byClass('settings-switch')[0].props['aria-checked'], 'true');
  assert.equal(h.byClass('autolink-btn')[0].props['aria-pressed'], true, 'header icon stays in sync');

  const prevSkin = h.hmod.__test.getSkinMode();
  try {
    const light = h.byClass('settings-skin-opt').find((el) => el.props['data-skin-mode'] === 'light');
    light.props.onClick();
    assert.equal(h.hmod.__test.getSkinMode(), 'light');
    h.render();
    assert.equal(h.byClass('settings-skin-opt').find((el) => el.props['data-skin-mode'] === 'light').props['aria-pressed'], 'true');
  } finally {
    h.hmod.__test.setSkinMode(prevSkin);
    h.render();
  }

  h.flatten(h.tree).find((el) => el.props && el.props.id === 'settingsCloseBtn').props.onClick();
  assert.equal(h.byClass('settings-modal').length, 0, 'close button dismisses the dialog');
  assert.equal(h.byClass('settings-btn')[0].props['aria-expanded'], 'false');
});

test('DSH session status maps to the four todo status values', () => {
  const { deriveDshStatus } = mod.__test;
  assert.equal(deriveDshStatus(null), null);
  assert.equal(deriveDshStatus({}), null);
  assert.equal(deriveDshStatus({ running: true, pendingInteraction: { key: 'x' } }), 'running');
  assert.equal(deriveDshStatus({ running: false, pendingInteraction: { key: 'x' } }), 'attention');
  assert.equal(deriveDshStatus({ completionFailed: true, completionUnread: true }), 'failed');
  assert.equal(deriveDshStatus({ completionUnread: true }), 'done');
});

test('live DSH status overlays linked roots without writing to state.json and drives runningN', () => {
  const { setDshStatuses, withDshStatus, getDshStatusSnap, subscribeDshStatus, summaryOf } = mod.__test;
  const base = {
    devices: [{ id: 'local', projects: [{ id: 'p1', roots: [
      { id: 'r1', title: 'running task', sessionId: 's1', subs: [] },
      { id: 'r2', title: 'waiting task', sessionId: 's2', subs: [] },
      { id: 'r3', title: 'manual task', subs: [] }
    ] }] }], activeDeviceId: 'local', activeProjectId: 'p1'
  };
  let notified = 0;
  const off = subscribeDshStatus(() => { notified += 1; });
  try {
    setDshStatuses({
      s1: { running: true },
      s2: { pendingInteraction: { key: 'ask' } },
      s3: { completionFailed: true, completionUnread: true }
    });
    assert.equal(getDshStatusSnap().s1, 'running');
    assert.equal(getDshStatusSnap().s2, 'attention');
    assert.equal(getDshStatusSnap().s3, 'failed');
    assert.ok(notified >= 1, 'status change notifies subscribers');
    const overlaid = withDshStatus(base);
    assert.equal(overlaid.devices[0].projects[0].roots[0].status, 'running');
    assert.equal(overlaid.devices[0].projects[0].roots[1].status, 'attention');
    assert.equal(overlaid.devices[0].projects[0].roots[2].status, undefined);
    assert.equal(base.devices[0].projects[0].roots[0].status, undefined, 'original state is not mutated');
    assert.equal(withDshStatus(base), overlaid, 'overlay result is cached for identical inputs');
    assert.equal(summaryOf(overlaid.devices[0].projects[0].roots).runningN, 1);
    setDshStatuses({});
    assert.deepEqual(plain(getDshStatusSnap()), {});
    assert.equal(withDshStatus(base), base, 'cleared statuses restore the raw state');
  } finally {
    off();
    setDshStatuses({});
  }
});

test('top-right 待办 toggle shows an 进行中 island part when tasks are running', () => {
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  const body = src.match(/function TodoHeaderButton[\s\S]*?const hasPending = parts\.some\(\(p\) => p\.count > 0\);/);
  assert.ok(body, 'TodoHeaderButton source present');
  assert.match(body[0], /const hasPending = parts\.some\(\(p\) => p\.count > 0\);/,
    'running tasks also activate the official border glow');
  assert.match(src, /function BlankSessionTodoToggle[\s\S]*?data-conversation-header-corner/,
    'blank/new conversations reuse the official header corner seat');
  assert.match(body[0], /islandSummaryOf\(state, t\)/,
    'the island summarizes status-bearing workspaces');
  assert.match(src, /'ws-' \+ part\.name/, 'each island part is keyed by workspace name');
  assert.match(src, /parts\.map\(\(p\) => p\.name \+ ' ' \+ p\.count\)/,
    'accessible name lists 工作区名 + 总数 only');
});

test('island gives one total per status-bearing workspace, deduped by session', () => {
  const { deriveDshStatus, islandSummaryOf, setDshStatuses } = mod.__test;
  const st = {
    devices: [
      { id: 'local', projects: [
        { id: 'p1', name: 'coderko-todo', roots: [
          { id: 'r1', sessionId: 's1', subs: [] },
          { id: 'r1dup', sessionId: 's1', subs: [] },
          { id: 'r2', sessionId: 's2', subs: [] },
          { id: 'r3', sessionId: 's3', subs: [] },
          { id: 'r4', sessionId: 's4', subs: [] },
          { id: 'r5', sessionId: 's5', subs: [] }
        ] },
        { id: 'p2', name: '默认工作区', roots: [{ id: 'r6', sessionId: 's6', subs: [] }] },
        { id: 'p3', name: 'billd-desk', roots: [] }
      ] },
      { id: 'remote', projects: [{ id: 'p4', name: '远程项目', roots: [{ id: 'r7', sessionId: 's7', subs: [] }] }] }
    ], activeDeviceId: 'local', activeProjectId: 'p1'
  };
  try {
    assert.equal(deriveDshStatus({ running: true, completionUnread: true }), 'running', 'one primary status per task');
    assert.equal(deriveDshStatus({ pendingInteraction: { kind: 'approval', key: 'a' } }), 'attention');
    assert.equal(deriveDshStatus({ pendingInteraction: { kind: 'question', key: 'q' } }), 'attention');
    assert.equal(deriveDshStatus({ completionFailed: true, completionUnread: true }), 'failed');
    setDshStatuses({
      s1: { running: true },
      s2: { completionUnread: true, pendingInteraction: { kind: 'approval', key: 'a' } },
      s3: { pendingInteraction: { kind: 'question', key: 'q' } },
      s4: { completionFailed: true, completionUnread: true },
      s5: { completionUnread: true },
      s6: { running: true, completionUnread: true },
      s7: { pendingInteraction: { kind: 'approval', key: 'a2' } }
    });
    const sum = islandSummaryOf(st, (k) => (k === 'workspace.defaultName' ? '默认工作区' : k));
    assert.deepEqual(plain(sum.workspaces), [
      { name: 'coderko-todo', count: 5 },
      { name: '默认工作区', count: 1 },
      { name: '远程项目', count: 1 }
    ]);
    assert.equal(sum.workspaces.some((w) => w.name === 'billd-desk'), false, 'workspaces without status are omitted');
  } finally {
    setDshStatuses({});
  }
});
