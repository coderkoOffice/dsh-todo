import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../client.js', import.meta.url), 'utf8');

function makeHarness() {
  let def;
  const storage = new Map();
  const ReactStub = {
    Fragment: Symbol('Fragment'),
    createElement(type, props, ...children) { return { type, props: props || {}, children: children.flat(Infinity) }; },
    useReducer(_, initial) { return [initial, () => {}]; },
    useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}]; },
    useRef(initial) { return { current: initial }; },
    useCallback(fn) { return fn; },
    useMemo(fn) { return fn(); },
    useEffect() {},
    useSyncExternalStore(_, getSnapshot) { return getSnapshot(); }
  };
  const sandbox = {
    window: {
      __ModuleLoader__: { load(d) { def = d; } },
      localStorage: {
        getItem: (k) => (storage.has(k) ? storage.get(k) : null),
        setItem: (k, v) => storage.set(k, String(v)),
        removeItem: (k) => storage.delete(k)
      }
    },
    setInterval, clearInterval, setTimeout, clearTimeout, queueMicrotask
  };
  vm.runInNewContext(SRC, sandbox);
  const mod = def.factory((name) => (name === 'react' ? ReactStub : {}));
  const zh = mod.__test.zh;
  const t = (key, params) => (zh[key] || key)
    .replace(/\{(\w+)\}/g, (_, k) => (params && params[k] != null ? String(params[k]) : '{' + k + '}'));
  const ctx = { locale: { subscribe: () => () => {}, bind: () => t } };
  return { mod, ctx, storage };
}

function flatten(node, out = []) {
  if (node == null || typeof node !== 'object') return out;
  if (Array.isArray(node)) { node.forEach((n) => flatten(n, out)); return out; }
  out.push(node);
  if (node.children) flatten(node.children, out);
  return out;
}
const byId = (nodes, id) => nodes.find((n) => n && n.props && n.props.id === id);

const productState = () => ({
  schema: 2, updatedAt: 0, activeDeviceId: 'd1', activeProjectId: 'p1',
  devices: [{ id: 'd1', name: '本机', kind: 'local', online: true, projects: [
    { id: 'p1', name: '产品工作区', trash: [], roots: [
      { id: 'r1', title: '任务 A', done: false, open: true, prio: 0, subs: [] }
    ] }
  ] }]
});

test('top-right 待办 button only toggles the float, never the right sidebar', () => {
  const { mod, ctx, storage } = makeHarness();
  const nodes = flatten(mod.__test.TodoHeaderButton({ ctx }));
  const btn = byId(nodes, 'todoToggle');
  assert.ok(btn, 'the 待办 toggle renders');
  assert.equal(btn.props['aria-expanded'], true, 'active state follows float open');
  assert.equal(btn.props['aria-controls'], 'floatTasks');
  // A right sidebar expanded state never suppresses the button or its toggle.
  btn.props.onClick({ stopPropagation() {} });
  assert.equal(storage.get('dsh.todo.float.open'), '0', 'click closes the float');
  const nodes2 = flatten(mod.__test.TodoHeaderButton({ ctx }));
  const btn2 = byId(nodes2, 'todoToggle');
  assert.equal(btn2.props['aria-expanded'], false);
  assert.equal(btn2.props['aria-controls'], undefined);
  btn2.props.onClick({ stopPropagation() {} });
  assert.equal(storage.get('dsh.todo.float.open'), '1', 'next click reopens the float');
});

test('opening or collapsing the right sidebar never changes float visibility', () => {
  const { mod, ctx, storage } = makeHarness();
  mod.__test._store.snap = { state: productState(), meta: null, error: '', saveError: '', loaded: true };
  const calls = [];
  ctx.get = (key) => (key === 'sidebarRight' ? {
    openTab: (kind) => calls.push(['openTab', kind]),
    toggleExpanded: () => calls.push(['toggleExpanded'])
  } : null);

  const floatNodes = flatten(mod.__test.TodoPanel({ ctx, variant: 'float' }));
  const expand = byId(floatNodes, 'ftExpandAll');
  assert.ok(expand);
  expand.props.onClick();
  assert.deepEqual(calls[0], ['openTab', 'dsh-todo'], 'float sidebar button opens the todo tab');
  assert.equal(storage.get('dsh.todo.float.open'), undefined, 'float visibility state is untouched');

  const panelNodes = flatten(mod.__test.TodoPanel({ ctx, variant: 'panel' }));
  for (const id of ['rpCollapseBtn', 'panelClose']) {
    const el = byId(panelNodes, id);
    assert.ok(el, 'right sidebar has ' + id);
    el.props.onClick();
    assert.equal(calls.at(-1)[0], 'toggleExpanded', id + ' only collapses the right sidebar');
    assert.equal(storage.get('dsh.todo.float.open'), undefined, id + ' never changes the float state');
  }
});

test('TodoFloat stays mounted alongside the right sidebar and keeps an opened float on narrow transitions', () => {
  const floatBody = SRC.slice(SRC.indexOf('function TodoFloat(props)'), SRC.indexOf('// ---------------------------------------------------- main page (PRD §19)'));
  assert.doesNotMatch(floatBody, /rightOpen|subscribeRightExpanded|getRightExpanded/,
    'float visibility and overlay dismissal are not gated on the right sidebar');
  assert.match(floatBody, /if \(!open \|\| !conversation \|\| !layout\) return null;/,
    'the float renders whenever it is open, regardless of the right sidebar');
  assert.match(floatBody, /if \(next\.narrow && was === null\) setFloatOpen\(false\);/,
    'only the first narrow measurement collapses the default float; opening the sidebar never hides it');
  assert.match(floatBody, /data-sidebar-right-panel/,
    'overlay outside-click/Escape ignores DSH\'s right sidebar so sidebar actions never dismiss the float');

  const headerBody = SRC.slice(SRC.indexOf('function TodoHeaderButton(props)'), SRC.indexOf('function BlankSessionTodoToggle'));
  assert.doesNotMatch(headerBody, /rightOpen|subscribeRightExpanded|getRightExpanded/,
    'top-right button has no sidebar suppression branch');
});

test('right sidebar todo panel fills and tracks the DSH sidebar width', () => {
  const panelRoot = /\.dsh-todo-proto\.dsh-todo-proto-panel\{([^}]*)\}/.exec(SRC);
  assert.ok(panelRoot && /\bwidth:100%/.test(panelRoot[1]) && /\bmin-width:0/.test(panelRoot[1]),
    'the panel root fills the resizable DSH sidebar pane without a fixed width');
  const panelChild = /\.dsh-todo-proto\.dsh-todo-proto-panel > \.right-panel\{([^}]*)\}/.exec(SRC);
  assert.ok(panelChild && /\bwidth:100%/.test(panelChild[1]) && /\bmin-width:0/.test(panelChild[1]),
    'the right-sidebar .right-panel overrides the fixed 372px width and follows its container');
  assert.match(SRC, /\.dsh-todo-proto-page \.right-panel\{width:100%;max-width:640px/,
    'the left-sidebar main page keeps its own centered max-width layout');
});
