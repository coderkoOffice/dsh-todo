import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// ---------------------------------------------------------------------------
// A minimal synchronous hook harness for the conversation dock component.
// ---------------------------------------------------------------------------
const hookValues = [];
let hookIndex = 0;
let tree;
let render;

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

let clientDef = null;
const sandbox = {
  window: { __ModuleLoader__: { load(d) { clientDef = d; } } },
  setInterval, clearInterval, setTimeout, clearTimeout, queueMicrotask
};
vm.runInNewContext(readFileSync(new URL('../client.js', import.meta.url), 'utf8'), sandbox);
const mod = clientDef.factory((name) => (name === 'react' ? ReactStub : {}));
const { TodoDock, findSessionTask, dockSubsOf, isNewSessionPage, zh } = mod.__test;

function fill(text, params) {
  return String(text).replace(/\{(\w+)\}/g, (m, k) => (params && k in params ? String(params[k]) : m));
}
const ctx = {
  locale: {
    subscribe: () => () => {},
    bind: () => (key, params) => fill(zh[key] ?? key, params)
  }
};

const store = mod.__test._store;
function freshState() {
  return {
    schema: 2,
    updatedAt: 1,
    activeDeviceId: 'local',
    activeProjectId: 'p1',
    autoLink: true,
    devices: [{
      id: 'local', name: '本机', kind: 'local', online: true,
      projects: [{
        id: 'p1', name: '工作区', dshCwd: '/tmp/work', dshWorkspaceId: 'ws-1',
        roots: [
          {
            id: 'r1', title: '根任务', done: false, open: true, prio: 0, sessionId: 's1', titleSource: 'user',
            subs: [
              { id: 'a1', title: '子任务一', done: false, open: true, prio: 0, subs: [
                { id: 'a1x', title: '嵌套子任务', done: false, open: true, prio: 0, subs: [] }
              ] },
              { id: 'a2', title: '子任务二', done: true, open: true, prio: 0, subs: [] }
            ]
          },
          { id: 'r2', title: '别的会话根任务', done: false, open: true, prio: 0, sessionId: 's2', titleSource: 'user', subs: [] }
        ],
        trash: []
      }]
    }]
  };
}

function flatten(node, out = []) {
  if (node == null || node === false) return out;
  if (Array.isArray(node)) { node.forEach((n) => flatten(n, out)); return out; }
  if (typeof node === 'object') { out.push(node); flatten(node.children || [], out); }
  return out;
}
const all = () => flatten(tree);
const byClass = (name) => all().filter((el) => el && el.props && typeof el.props.className === 'string'
  && el.props.className.split(/\s+/).includes(name));
const textOf = (el) => (el && el.children || []).map((c) => (typeof c === 'string' ? c
  : (Array.isArray(c) ? c.map(textOf).join('') : textOf(c)))).join('');
const node = (id) => findSessionTask(store.snap.state, 's1')?.root && (function walk(n) {
  if (n.id === id) return n;
  for (const c of n.subs || []) { const hit = walk(c); if (hit) return hit; }
  return null;
})(findSessionTask(store.snap.state, 's1').root);
const click = (el) => el.props.onClick({ stopPropagation() {} });
const dblclick = (el) => el.props.onDoubleClick({ stopPropagation() {} });
const type = (el, value) => el.props.onChange({ target: { value } });
const enter = (el) => el.props.onKeyDown({ key: 'Enter', preventDefault() {}, stopPropagation() {} });
const escape = (el) => el.props.onKeyDown({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
const blur = (el) => el.props.onBlur();

function setup(sessionId = 's1', sessionSnap = null) {
  hookValues.length = 0;
  hookIndex = 0;
  store.snap = { state: freshState(), meta: null, error: '', loaded: true };
  const useSession = sessionSnap ? (selector) => selector(sessionSnap) : undefined;
  render = () => {
    hookIndex = 0;
    tree = TodoDock({ ctx, sessionId, useSession });
  };
  render();
}

test('dock helpers: session lookup and flattened subtask list match subStatsOf', () => {
  const s = freshState();
  assert.equal(findSessionTask(s, 's1').root.id, 'r1');
  assert.equal(findSessionTask(s, 's2').root.id, 'r2');
  assert.equal(findSessionTask(s, 'missing'), null);
  const root = findSessionTask(s, 's1').root;
  assert.deepEqual(Array.from(dockSubsOf(root), (x) => x.id), ['a1', 'a1x', 'a2']);
  assert.equal(dockSubsOf(root).length, mod.__test.subStatsOf(root).total);
});

test('dock: renders the linked root task with count, icons and a collapsed caret; hides without a root', () => {
  setup('s1');
  assert.equal(byClass('dsh-todo-dock').length, 1);
  assert.equal(textOf(byClass('dsh-todo-dock-title')[0]), '根任务');
  assert.equal(textOf(byClass('dsh-todo-dock-count')[0]), '1/3');
  const caret = byClass('dsh-todo-dock-caret')[0];
  assert.ok(caret);
  assert.equal(caret.props['aria-expanded'], 'false');
  assert.equal(byClass('dsh-todo-dock-list').length, 0);
  assert.equal(byClass('dsh-todo-dock-add').length, 1);
  assert.equal(byClass('dsh-todo-dock-prio').length, 1);
  assert.equal(byClass('dsh-todo-dock-bell').length, 1);
  assert.equal(byClass('dsh-todo-dock-del').length, 1);
  // A different session maps to its own root; an unknown session renders nothing.
  setup('s2');
  assert.equal(textOf(byClass('dsh-todo-dock-title')[0]), '别的会话根任务');
  assert.equal(byClass('dsh-todo-dock-caret').length, 0, 'no children: no caret');
  setup('nope');
  assert.equal(tree, null);
});

test('dock: caret expands and collapses the subtask list; list checkbox-only toggle', () => {
  setup('s1');
  click(byClass('dsh-todo-dock-caret')[0]);
  assert.equal(byClass('dsh-todo-dock-caret')[0].props['aria-expanded'], 'true');
  const list = byClass('dsh-todo-dock-list')[0];
  assert.ok(list);
  assert.deepEqual(byClass('dsh-todo-dock-subtitle').map(textOf), ['子任务一', '嵌套子任务', '子任务二']);
  assert.equal(byClass('dsh-todo-dock-sub').length, 3);
  assert.ok(byClass('dsh-todo-dock-sub')[2].props.className.includes('is-done'));

  // Clicking a subtask title does not toggle: it has no onClick, only onDoubleClick.
  const subTitle = byClass('dsh-todo-dock-subtitle')[0];
  assert.equal(subTitle.props.onClick, undefined);
  assert.equal(typeof subTitle.props.onDoubleClick, 'function');
  const subCheck = all().find((el) => el.props && el.props['data-dsh-todo-dock-check'] === 'a1');
  click(subCheck);
  render();
  assert.equal(node('a1').done, true);
  assert.equal(textOf(byClass('dsh-todo-dock-count')[0]), '2/3');

  // The root checkbox toggles the root (count stays).
  const rootCheck = all().find((el) => el.props && el.props['data-dsh-todo-dock-check'] === 'r1');
  click(rootCheck); render();
  assert.equal(node('r1').done, true);
  assert.ok(byClass('dsh-todo-dock-head')[0].props.className.includes('is-done'));
  click(byClass('dsh-todo-dock-caret')[0]);
  assert.equal(byClass('dsh-todo-dock-caret')[0].props['aria-expanded'], 'false');
  assert.equal(byClass('dsh-todo-dock-list').length, 0);
});

test('dock: double-click title editing; root Enter adds a child subtask; subtask Enter adds a sibling', () => {
  setup('s1');
  dblclick(byClass('dsh-todo-dock-title')[0]);
  let input = byClass('dsh-todo-dock-edit')[0];
  assert.ok(input);
  assert.equal(input.props.value, '根任务');
  type(input, '新的根标题');
  enter(byClass('dsh-todo-dock-edit')[0]);
  assert.equal(node('r1').title, '新的根标题');
  assert.equal(node('r1').titleSource, 'user');
  const appended = node('r1').subs[node('r1').subs.length - 1];
  assert.ok(appended && appended.id !== 'a1' && appended.id !== 'a2');
  assert.equal(appended.title, '');
  assert.equal(appended.__pendingAdd, true);
  assert.equal(byClass('dsh-todo-dock-caret')[0].props['aria-expanded'], 'true', 'list auto-expands');
  assert.equal(byClass('dsh-todo-dock-list')[0] != null, true);
  input = byClass('dsh-todo-dock-edit')[0];
  assert.equal(input.props.value, '');
  // Name the pending subtask and press Enter: commits it, no extra node.
  type(input, '新建子任务');
  enter(byClass('dsh-todo-dock-edit')[0]);
  assert.equal(node(appended.id).title, '新建子任务');
  assert.equal(node(appended.id).__pendingAdd, undefined);
  assert.equal(node('r1').subs.length, 3);
  assert.equal(byClass('dsh-todo-dock-edit').length, 0);

  // Editing an existing subtask and pressing Enter adds one sibling after it.
  const subtitles = byClass('dsh-todo-dock-subtitle');
  dblclick(subtitles.find((el) => textOf(el) === '子任务一'));
  input = byClass('dsh-todo-dock-edit')[0];
  assert.equal(input.props.value, '子任务一');
  type(input, '子任务一改');
  enter(byClass('dsh-todo-dock-edit')[0]);
  assert.equal(node('a1').title, '子任务一改');
  const subs = node('r1').subs;
  const a1Index = subs.findIndex((s) => s.id === 'a1');
  const sibling = subs[a1Index + 1];
  assert.ok(sibling && sibling.__pendingAdd === true && sibling.title === '');
  assert.equal(byClass('dsh-todo-dock-edit').length, 1);
  // Escape removes an untouched pending sibling.
  escape(byClass('dsh-todo-dock-edit')[0]);
  assert.equal(node('r1').subs.some((s) => s.id === sibling.id), false);
  assert.equal(byClass('dsh-todo-dock-edit').length, 0);
});

test('dock: Escape cancels edits, blur saves, add button appends a subtask, priority and delete work', () => {
  setup('s1');
  dblclick(byClass('dsh-todo-dock-title')[0]);
  type(byClass('dsh-todo-dock-edit')[0], '不该保存');
  escape(byClass('dsh-todo-dock-edit')[0]);
  assert.equal(node('r1').title, '根任务');
  // Blur saves an existing title.
  dblclick(byClass('dsh-todo-dock-title')[0]);
  type(byClass('dsh-todo-dock-edit')[0], '失焦保存');
  blur(byClass('dsh-todo-dock-edit')[0]);
  assert.equal(node('r1').title, '失焦保存');
  // Add button: expands, appends an empty pending subtask and edits it.
  const before = node('r1').subs.length;
  click(byClass('dsh-todo-dock-add')[0]);
  assert.equal(node('r1').subs.length, before + 1);
  assert.equal(byClass('dsh-todo-dock-caret')[0].props['aria-expanded'], 'true');
  let input = byClass('dsh-todo-dock-edit')[0];
  assert.ok(input);
  assert.equal(input.props.value, '');
  type(input, '加号新增');
  blur(byClass('dsh-todo-dock-edit')[0]);
  const added = node('r1').subs[before];
  assert.equal(added.title, '加号新增');
  assert.equal(added.__pendingAdd, undefined);
  // Empty pending blur removes the node instead of leaving a blank task.
  click(byClass('dsh-todo-dock-add')[0]);
  assert.equal(node('r1').subs.length, before + 2);
  blur(byClass('dsh-todo-dock-edit')[0]);
  assert.equal(node('r1').subs.length, before + 1);

  // Priority cycles 0 → 3 (high) and marks the state; delete moves the root
  // to trash, hides the dock and offers a 5-second undo prompt instead.
  click(byClass('dsh-todo-dock-prio')[0]); render();
  assert.equal(node('r1').prio, 3);
  click(byClass('dsh-todo-dock-del')[0]); render();
  const proj = store.snap.state.devices[0].projects[0];
  assert.ok(proj, 'state device/project survives the mutation');
  assert.equal(proj.roots.some((r) => r.id === 'r1'), false);
  assert.equal(proj.trash.length, 1);
  assert.equal(proj.trash[0].node.id, 'r1');
  assert.equal(byClass('dsh-todo-dock').length, 0);
  const undoPrompt = byClass('dsh-todo-dock-undo')[0];
  assert.ok(undoPrompt, 'the undo prompt survives the dock unmounting');
  assert.match(textOf(undoPrompt), /任务已被删除：失焦保存/);
  assert.ok(byClass('dsh-todo-dock-undo-btn')[0], 'the prompt offers an undo button');
  click(byClass('dsh-todo-dock-undo-btn')[0]); render();
  const restoredProj = store.snap.state.devices[0].projects[0];
  assert.equal(restoredProj.roots[0].id, 'r1', 'undo restores the root at its original index');
  assert.equal(restoredProj.trash.length, 0);
  assert.equal(byClass('dsh-todo-dock').length, 1, 'the dock returns after undo');
});

test('dock: CSS uses the DSH user-message bubble token, white-unfilled progress and no outer stroke', () => {
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  // Chromium cannot interpolate background gradients, so the fill is one solid DSH-bubble
  // layer whose background-size follows --p; unfilled remains transparent over the card.
  assert.match(src, /\.dsh-todo-dock-head\{[^}]*background-image:linear-gradient\(var\(--dsw-specific-bubble,#eef2ff\),var\(--dsw-specific-bubble,#eef2ff\)\)/,
    'progress fill uses the official DSH user-message bubble token');
  assert.match(src, /\.dsh-todo-dock-head\{[^}]*background-size:var\(--p,0%\) 100%/,
    'fill length is driven by --p as a background-size so it can tween');
  assert.match(src, /\.dsh-todo-dock-head\{[^}]*transition:background-size var\(--ds-transition-duration-slow,\.3s\)/,
    'fill length transitions on the DSH duration token');
  assert.match(src, /--dsw-elevation-stroke-color:transparent/);
  assert.match(src, /\.dsh-todo-dock-list\{[^}]*padding:5px 6px 6px 39px/,
    'subtask checkbox aligns with the parent title');
  assert.match(src, /\.dsh-todo-dock-head\{[^}]*padding:11px 14px 11px 6px;/, 'caret sits 6px from the left edge');
  assert.match(src, /\.dsh-todo-dock-caret\{[^}]*width:19px;height:19px;margin:-4px/, '11px layout footprint + 19px hit area');
  assert.match(src, /\.dsh-todo-dock-icons\{[^}]*display:inline-flex[^}]*flex-wrap:nowrap/,
    'dock action icons stay on one row');
  assert.match(src, /\.dsh-todo-dock-count\{[^}]*pointer-events:none/,
    'the overlapped count layer never intercepts clicks on the dock action icons');
  assert.doesNotMatch(src, /\.dsh-todo-dock-icons\{[^}]*pointer-events:none/,
    'dock action icons remain hit-testable without waiting for a hover style switch');
  assert.match(src, /\.dsh-todo-dock-icon\.dsh-todo-dock-prio\{[^}]*display:inline-flex[^}]*gap:1px/,
    'priority marks lay out horizontally instead of stacking into multiple grid rows');
  assert.match(src, /\.dsh-todo-dock-icon\.dsh-todo-dock-prio svg\{[^}]*flex:none/,
    'priority marks never shrink inside the horizontal row');
  assert.match(src, /\.dsh-todo-dock-undo\{[^}]*position:fixed[^}]*bottom:24px/,
    'the dock undo prompt is visible above the composer after the dock disappears');
  assert.match(src, /\.dsh-todo-dock-undo-btn\{[^}]*cursor:pointer/,
    'the undo prompt button is clickable');
});

test('new-session page: isNewSessionPage keys off blank + no prompt in flight', () => {
  assert.equal(isNewSessionPage(null), false, 'no snapshot leaves current behavior (fail safe)');
  assert.equal(isNewSessionPage({ blank: true }), true, 'blank session is a new-session page');
  assert.equal(isNewSessionPage({ blank: false }), false, 'session after first prompt is active');
  assert.equal(isNewSessionPage({ blank: true, promptAttempted: true }), false, 'prompt in flight is not a new page');
  assert.equal(isNewSessionPage({ blank: true, awaitingFirstTurn: true }), false, 'awaiting first turn is not a new page');
});

test('dock: hidden on a new-session (blank) page even when a root task is linked', () => {
  // A task with no session creates a blank DSH session and writes its id back
  // to the root. On that blank hero page the bar must not show above the input.
  setup('s1', { blank: true });
  assert.equal(tree, null, 'blank linked session renders no dock');
  // Sending the first message clears blank → the bar appears again.
  setup('s1', { blank: false });
  assert.equal(byClass('dsh-todo-dock').length, 1);
  assert.equal(textOf(byClass('dsh-todo-dock-title')[0]), '根任务');
  // A prompt already in flight also means it is no longer a new-session page.
  setup('s1', { blank: true, promptAttempted: true });
  assert.equal(byClass('dsh-todo-dock').length, 1);
});
