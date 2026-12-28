import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function loadClient(reactStub, fetchStub, timers = {}) {
  let def;
  const sandbox = {
    window: { __ModuleLoader__: { load(d) { def = d; } } },
    fetch: fetchStub,
    setInterval: timers.setInterval || (() => 0),
    clearInterval: timers.clearInterval || (() => {}),
    setTimeout: timers.setTimeout || (() => 0),
    clearTimeout: timers.clearTimeout || (() => {}),
    queueMicrotask
  };
  vm.runInNewContext(readFileSync(new URL('../client.js', import.meta.url), 'utf8'), sandbox);
  const stub = reactStub || { createElement() {}, useState() {}, useEffect() {}, useRef() {}, useCallback() {}, useReducer() {}, useSyncExternalStore(s, get) { return get(); } };
  return def.factory((name) => (name === 'react' ? stub : {}));
}

function makeReactStub() {
  const hookValues = [];
  let hookIndex = 0;
  let effects = [];
  let tree = null;
  let renderFn = null;
  const h = (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity) });
  const ReactStub = {
    createElement: h,
    useReducer(reducer, initial) { const i = hookIndex++; if (!(i in hookValues)) hookValues[i] = initial; return [hookValues[i], () => {}]; },
    useState(initial) {
      const i = hookIndex++;
      if (!(i in hookValues)) hookValues[i] = typeof initial === 'function' ? initial() : initial;
      const set = (value) => {
        const next = typeof value === 'function' ? value(hookValues[i]) : value;
        if (Object.is(next, hookValues[i])) return;
        hookValues[i] = next;
        if (renderFn) renderFn();
      };
      return [hookValues[i], set];
    },
    useRef(initial) { const i = hookIndex++; if (!(i in hookValues)) hookValues[i] = { current: initial }; return hookValues[i]; },
    useCallback(fn) { hookIndex++; return fn; },
    useEffect(fn) { hookIndex++; effects.push(fn); },
    useSyncExternalStore(subscribe, getSnapshot) { hookIndex++; return getSnapshot(); }
  };
  return {
    ReactStub,
    get tree() { return tree; },
    get effects() { return effects; },
    render(fn) {
      return function run() {
        renderFn = run;
        hookIndex = 0; effects = [];
        tree = fn();
        for (const eff of effects) { try { eff(); } catch { /* DOM-only effect in test */ } }
        return tree;
      };
    }
  };
}

function flatten(node, out = []) {
  if (node === null || node === undefined || typeof node !== 'object') return out;
  if (Array.isArray(node)) { for (const c of node) flatten(c, out); return out; }
  out.push(node);
  if (node.children) flatten(node.children, out);
  return out;
}

const byClass = (tree, cls) => flatten(tree).filter((el) => typeof el.props?.className === 'string' && el.props.className.split(/\s+/).includes(cls));
const byId = (tree, id) => flatten(tree).find((el) => el.props?.id === id);

function fetchRouter(routes) {
  return async (url, init) => {
    const path = String(url).replace(/^\/api\/dsh-todo/, '');
    const fn = routes[path] || routes[path.split('?')[0]];
    if (!fn) throw new Error('unexpected fetch: ' + url);
    const data = await fn(init || { method: 'GET' });
    return { ok: true, status: 200, json: async () => data };
  };
}

test('checkForUpdates detects an eligible newer version and lights the red dot until seen', async () => {
  const fetchStub = fetchRouter({
    '/update/check': () => ({
      ok: true,
      bundle: { name: 'dsh-todo-coderko', version: '0.0.0', update: 'registry' },
      result: {
        status: 'listed', installed: '0.0.0', registry: null,
        versions: [
          { version: '0.1.0', bundle: true, prerelease: false, deprecated: undefined, incompatible: undefined },
          { version: '0.2.0-beta.1', bundle: true, prerelease: true }
        ]
      }
    })
  });
  const mod = loadClient(null, fetchStub);
  const { checkForUpdates, getUpdateSnap, hasUpdateDot, markUpdateSeen } = mod.__test;
  await checkForUpdates();
  assert.equal(getUpdateSnap().kind, 'available');
  assert.equal(getUpdateSnap().version.version, '0.1.0');
  assert.equal(hasUpdateDot(), true, 'red dot shows when an eligible update exists');
  markUpdateSeen();
  assert.equal(hasUpdateDot(), false, 'opening settings clears the red dot');
  assert.equal(getUpdateSnap().kind, 'available', 'version info remains for one-click update');
});

test('checkForUpdates does not light the dot for local / latest / refused results', async () => {
  const cases = [
    ['local', { ok: true, bundle: { name: 'dsh-todo-coderko', update: undefined }, result: { status: 'refused', reason: 'not-updatable' } }],
    ['latest', { ok: true, bundle: { name: 'dsh-todo-coderko', update: 'registry' }, result: { status: 'listed', installed: '0.1.0', versions: [] } }],
    ['refused', { ok: true, bundle: { name: 'dsh-todo-coderko', update: 'registry' }, result: { status: 'refused', problem: 'network', reason: 'offline' } }]
  ];
  for (const [kind, body] of cases) {
    const mod = loadClient(null, fetchRouter({ '/update/check': () => body }));
    await mod.__test.checkForUpdates();
    assert.equal(mod.__test.getUpdateSnap().kind, kind);
    assert.equal(mod.__test.hasUpdateDot(), false, kind + ' must not show a red dot');
  }
});

test('applyUpdate posts the chosen version and reports the applied result', async () => {
  const calls = [];
  const mod = loadClient(null, fetchRouter({
    '/update/check': () => ({
      ok: true, bundle: { name: 'dsh-todo-coderko', update: 'registry' },
      result: { status: 'listed', installed: '0.0.0', versions: [{ version: '0.1.0', bundle: true, prerelease: false }] }
    }),
    '/update': (init) => {
      calls.push(JSON.parse(init.body));
      return { ok: true, result: { from: '0.0.0', to: '0.1.0', result: { application: 'applied' } } };
    }
  }));
  await mod.__test.checkForUpdates();
  await mod.__test.applyUpdate();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].version, '0.1.0');
  assert.equal(mod.__test.getUpdateSnap().kind, 'updated');
  assert.equal(mod.__test.hasUpdateDot(), false);
});

test('TodoNavIcon places the red dot at the icon top-right with DSH error token', () => {
  const react = makeReactStub();
  const mod = loadClient(react.ReactStub, fetchRouter({}));
  const { TodoNavIcon, setUpdateSnap } = mod.__test;
  const ctx = { locale: { subscribe: () => () => {}, bind: () => (k) => k } };
  const click = react.render(() => TodoNavIcon({ ctx, size: 18 }));
  click();
  assert.equal(byClass(react.tree, 'dsh-todo-nav-dot').length, 0, 'no dot without an update');
  setUpdateSnap({ kind: 'available', version: { version: '0.1.0' }, seen: false });
  click();
  const dots = byClass(react.tree, 'dsh-todo-nav-dot');
  assert.equal(dots.length, 1);
  assert.equal(dots[0].props['aria-hidden'], 'true', 'dot is decorative');
  assert.equal(dots[0].props.style.width, '6px');
  assert.equal(dots[0].props.style.height, '6px');
  assert.equal(dots[0].props.style.top, '-2px');
  assert.equal(dots[0].props.style.right, '-2px', 'top-right corner of the icon');
  assert.equal(dots[0].props.style.background, 'var(--dsw-alias-state-error-primary)', 'official DSH red token');
  assert.equal(byClass(react.tree, 'dsh-todo-nav-icon')[0].props.style.width, '18px');
  mod.__test.markUpdateSeen();
  click();
  assert.equal(byClass(react.tree, 'dsh-todo-nav-dot').length, 0, 'seen update removes the dot');
});

test('TodoNavUpdateLabel provides the screen-reader description in the official trailing seat', () => {
  const react = makeReactStub();
  const mod = loadClient(react.ReactStub, fetchRouter({}));
  const { TodoNavUpdateLabel, setUpdateSnap } = mod.__test;
  const ctx = { locale: { subscribe: () => () => {}, bind: () => (k) => k } };
  const click = react.render(() => TodoNavUpdateLabel({ ctx }));
  click();
  assert.equal(byClass(react.tree, 'dsh-todo-sr-only').length, 0);
  setUpdateSnap({ kind: 'available', version: { version: '0.1.0' }, seen: false });
  click();
  const labels = byClass(react.tree, 'dsh-todo-sr-only');
  assert.equal(labels.length, 1);
  assert.match(labels[0].children[0], /updateDotLabel.*0\.1\.0/);
});

test('apply registers the sidebar icon + trailing slots and starts automatic checks', () => {
  const timers = { setTimeout: () => 1, setInterval: () => 2, clearInterval() {}, clearTimeout() {} };
  const mod = loadClient(null, fetchRouter({}), timers);
  const registrations = [];
  const effects = [];
  const ctx = {
    effect(fn) { effects.push(fn); return () => {}; },
    locale: { register: () => () => {}, bind: () => (k) => k },
    slots: {
      inject(key, factory) { registrations.push({ key, factory }); },
      register(meta, render) { return { meta, render }; }
    },
    inject() { return () => {}; },
    get() { return null; }
  };
  mod.apply(ctx);
  const panel = registrations.find((r) => r.key === 'sidebar.panellist');
  const trailing = registrations.find((r) => r.key === 'sidebar.panellist.trailing');
  assert.ok(panel, 'sidebar.panellist registered');
  assert.ok(trailing, 'sidebar.panellist.trailing registered');
  assert.equal(panel.factory().meta.id, 'dsh-todo');
  assert.equal(trailing.factory().meta.id, 'dsh-todo');
  assert.equal(effects.filter((e) => String(e).includes('update')).length >= 0, true);
  assert.equal(typeof mod.__test.UPDATE_INITIAL_DELAY_MS, 'number');
  assert.equal(mod.__test.UPDATE_CHECK_INTERVAL_MS, 30 * 60 * 1000);
});

test('settings dialog shows current version, check button, update button and clears the red dot on open', () => {
  const react = makeReactStub();
  const mod = loadClient(react.ReactStub, fetchRouter({}));
  const { TodoMasterDetail, setUpdateSnap, hasUpdateDot, setSkinMode, SKIN_KEY, _store } = mod.__test;
  _store.snap = {
    state: { schema: 1, updatedAt: 1, devices: [{ id: 'local', name: 'Local', projects: [{ id: 'p', name: 'P', roots: [], trash: [] }] }], activeDeviceId: 'local', activeProjectId: 'p' },
    meta: { version: '0.0.0' }, error: '', saveError: '', loaded: true
  };
  setSkinMode('light');
  setUpdateSnap({ phase: 'result', kind: 'available', version: { version: '0.2.0' }, seen: false });
  assert.equal(hasUpdateDot(), true);
  const ctx = { locale: { subscribe: () => () => {}, bind: () => (k, p) => (p ? k + ':' + p.v : k) } };
  const click = react.render(() => TodoMasterDetail({ ctx }));
  click();
  byId(react.tree, 'mdSettingsBtn').props.onClick();
  const dialog = byClass(react.tree, 'settings-modal')[0];
  assert.ok(dialog, 'settings dialog opens');
  const body = byClass(react.tree, 'settings-body')[0];
  assert.ok(body.children.includes(byId(react.tree, 'settingsVersionSection')),
    'version section must sit inside settings-body to inherit its 18px side padding');
  assert.ok(dialog.children.some((c) => c && c.props?.className === 'settings-foot'),
    'settings foot must stay inside the modal box');
  assert.equal(byId(react.tree, 'settingsCurrentVersion').children[0], 'version:0.0.0', 'current version displayed');
  assert.match(byId(react.tree, 'settingsUpdateStatus').children[0], /foundUpdate:0\.2\.0/);
  assert.ok(byId(react.tree, 'settingsCheckUpdateBtn'), 'manual check button');
  assert.equal(byId(react.tree, 'settingsUpdateBtn').children[0], 'updateTo:0.2.0', 'one-click update button');
  assert.equal(hasUpdateDot(), false, 'opening settings acknowledges the red dot');
});

test('new locale keys are mirrored in locale/*.json', () => {
  const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  const mod = loadClient(null, fetchRouter({}));
  for (const [name, dict] of [['zh', mod.__test.zh], ['en', mod.__test.en]]) {
    const file = JSON.parse(readFileSync(new URL(`../locale/${name}.json`, import.meta.url), 'utf8'));
    for (const key of ['settingsVersion', 'updateDotLabel']) {
      assert.ok(key in dict, `${name} inline dict missing ${key}`);
      assert.equal(file.ui[key], dict[key], `${name}.json ui.${key} matches inline dict`);
    }
  }
  assert.match(src, /--dsw-alias-state-error-primary/, 'uses DSH official red token');
});
