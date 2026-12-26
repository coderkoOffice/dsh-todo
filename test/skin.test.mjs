// PRD §21 — skin switching, DSH follow, dark mode.
// Uses only Node built-ins (node:test / vm / assert), like the rest of the suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
const KEY = 'dsh.todo.skin.mode';

function memStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  const calls = [];
  return {
    calls,
    getItem(k) { calls.push(['get', k]); return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { calls.push(['set', k, String(v)]); map.set(k, String(v)); },
    removeItem(k) { calls.push(['remove', k]); map.delete(k); },
    dump() { return Object.fromEntries(map); }
  };
}

const passthroughReact = {
  createElement(type, props, ...children) { return { type, props: props || {}, children: children.flat(Infinity) }; },
  Fragment: 'Fragment',
  useState() {}, useReducer() {}, useRef() {}, useCallback() {}, useEffect() {}, useSyncExternalStore() {}
};

function loadFresh(opts = {}) {
  let loaded = null;
  const timers = { setTimeout: 0, setInterval: 0, clearTimeout: 0, clearInterval: 0 };
  const win = {
    __ModuleLoader__: { load(d) { loaded = d; } },
    innerWidth: 1280, innerHeight: 800,
    addEventListener() {}, removeEventListener() {}
  };
  const sandbox = {
    window: win,
    setInterval(fn, ms) { timers.setInterval++; return setInterval(fn, ms); },
    clearInterval(id) { timers.clearInterval++; clearInterval(id); },
    setTimeout(fn, ms) { timers.setTimeout++; return setTimeout(fn, ms); },
    clearTimeout(id) { timers.clearTimeout++; clearTimeout(id); },
    queueMicrotask,
    fetch() { throw new Error('skin store must not fetch'); }
  };
  if (opts.storage !== undefined) sandbox.localStorage = opts.storage;
  if (opts.document) sandbox.document = opts.document;
  vm.runInNewContext(SRC, sandbox);
  const mod = loaded.factory((name) => (name === 'react' ? (opts.react || passthroughReact)
    : (name === '@deepseek-ai/dsh-client-ui-primitives' ? (opts.ui || {}) : {})));
  return { mod, sandbox, win, timers };
}

let zhDict = {};
let enDict = {};
{
  const { mod } = loadFresh();
  zhDict = mod.__test.zh;
  enDict = mod.__test.en;
}
const fillParams = (dict, k, vars) => String(dict[k]).replace(/\{(\w+)\}/g, (m, name) => (
  vars && Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : m
));
const zh = (k, vars) => fillParams(zhDict, k, vars);
const en = (k, vars) => fillParams(enDict, k, vars);

// ------------------------------------------------------------------ store

test('skin store defaults to follow without storage; persisted values hydrate on a fresh load', () => {
  const a = loadFresh();
  assert.equal(a.mod.__test.getSkinMode(), 'follow');
  for (const value of ['light', 'dark', 'follow']) {
    const s = memStorage({ [KEY]: value });
    const b = loadFresh({ storage: s });
    assert.equal(b.mod.__test.getSkinMode(), value);
  }
  assert.equal(loadFresh({ storage: memStorage() }).mod.__test.getSkinMode(), 'follow');
});

test('skin store: invalid or unavailable storage degrades to follow without throwing', () => {
  for (const bad of ['blue', '', 'DARK', '0', 'auto']) {
    const m = loadFresh({ storage: memStorage({ [KEY]: bad }) }).mod;
    assert.equal(m.__test.getSkinMode(), 'follow', bad);
  }
  const throwingRead = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  let m;
  assert.doesNotThrow(() => { m = loadFresh({ storage: throwingRead }).mod; });
  assert.equal(m.__test.getSkinMode(), 'follow');
  // A failing setItem still lets the in-session choice apply, and never throws.
  assert.doesNotThrow(() => m.__test.setSkinMode('dark'));
  assert.equal(m.__test.getSkinMode(), 'dark');
  assert.equal(loadFresh({ storage: memStorage() }).mod.__test.getSkinMode(), 'follow');
  // localStorage global missing entirely.
  assert.equal(loadFresh().mod.__test.getSkinMode(), 'follow');
});

test('skin store: setMode persists only the skin key, notifies once, keeps a stable snapshot and ignores no-op writes', () => {
  const storage = memStorage();
  const { mod, sandbox, timers } = loadFresh({ storage });
  const s = mod.__test;
  const taskSnapBefore = s._store.snap;
  assert.equal(s.getSkinMode(), s.getSkinMode());
  let calls = 0;
  const unsub = s.subscribeSkinMode(() => { calls++; });
  assert.equal(s.setSkinMode('dark'), 'dark');
  assert.equal(s.getSkinMode(), 'dark');
  assert.equal(storage.getItem(KEY), 'dark');
  assert.equal(calls, 1);
  assert.equal(s.setSkinMode('dark'), 'dark');
  assert.equal(calls, 1, 'same value does not notify again');
  assert.equal(storage.calls.filter((c) => c[0] === 'set').length, 1, 'no-op re-selection does not write again');
  s.setSkinMode('light');
  assert.equal(calls, 2);
  assert.equal(storage.getItem(KEY), 'light');
  unsub();
  s.setSkinMode('follow');
  assert.equal(calls, 2, 'unsubscribed listener is not called');
  assert.equal(storage.dump()[KEY], 'follow');
  assert.equal(Object.keys(storage.dump()).join(','), KEY, 'only the dedicated skin key is written');
  assert.equal(timers.setTimeout + timers.setInterval, 0, 'switching schedules no timer');
  // setMode does not touch task state/store or issue requests.
  assert.equal(s._store.snap, taskSnapBefore, 'task store snapshot identity is untouched');
});

test('skin store: unsubscribing and throwing listeners are isolated; localStorage clear/fresh profile resets to follow', () => {
  const storage = memStorage({ [KEY]: 'dark' });
  const { mod } = loadFresh({ storage });
  const s = mod.__test;
  const seen = [];
  const offA = s.subscribeSkinMode(() => { seen.push('a'); });
  const offBad = s.subscribeSkinMode(() => { throw new Error('listener bug'); });
  const offB = s.subscribeSkinMode(() => { seen.push('b'); });
  s.setSkinMode('light');
  assert.deepEqual(seen, ['a', 'b']);
  offA();
  s.setSkinMode('dark');
  assert.deepEqual(seen, ['a', 'b', 'b']);
  offB(); offBad();
  storage.removeItem(KEY);
  assert.equal(loadFresh({ storage }).mod.__test.getSkinMode(), 'follow', 'cleared key = follow on next load');
  assert.equal(loadFresh({ storage: memStorage({ [KEY]: 'dark' }) }).mod.__test.getSkinMode(), 'dark');
});

test('skin store: switching does not POST/fetch or mutate task state', () => {
  let posts = 0;
  const win = { __ModuleLoader__: { load: null }, fetch() { posts++; }, addEventListener() {}, removeEventListener() {} };
  // custom loader because loadFresh wires its own window: mimic by patching before factory run
  let loaded;
  const sandbox = {
    window: { __ModuleLoader__: { load(d) { loaded = d; } }, fetch() { posts++; } },
    fetch() { posts++; }, XMLHttpRequest: function () { posts++; },
    setInterval, clearInterval, setTimeout, clearTimeout, queueMicrotask
  };
  vm.runInNewContext(SRC, sandbox);
  const mod = loaded.factory((n) => (n === 'react' ? passthroughReact : {}));
  const s = mod.__test;
  const before = s._store.snap;
  s.setSkinMode('dark'); s.setSkinMode('light'); s.setSkinMode('follow');
  assert.equal(posts, 0);
  assert.equal(s._store.snap, before, 'task snapshot identity is untouched');
});

test('resolveSkinColor: follow uses only active.colorScheme; explicit modes ignore DSH; unknown falls back to light', () => {
  const s = loadFresh().mod.__test;
  assert.equal(s.resolveSkinColor('follow', 'light'), 'light');
  assert.equal(s.resolveSkinColor('follow', 'dark'), 'dark');
  assert.equal(s.resolveSkinColor('light', 'dark'), 'light');
  assert.equal(s.resolveSkinColor('dark', 'light'), 'dark');
  assert.equal(s.resolveSkinColor('follow', 'weird'), 'light');
  assert.equal(s.resolveSkinColor('follow', undefined), 'light');
  assert.equal(s.normalizeSkinMode('x'), 'follow');
  assert.deepEqual(Array.from(s.SKIN_MODES), ['follow', 'light', 'dark']);
  // useTheme contract: selector reads only active.colorScheme and tolerates invalid snapshots.
  const pick = (snap) => s.useDshSkinScheme((selector) => selector(snap));
  assert.equal(pick({ preference: 'dark', active: { colorScheme: 'light' } }), 'light');
  assert.equal(pick({ preference: 'light', active: { colorScheme: 'dark' } }), 'dark');
  assert.equal(pick({ id: 'custom-theme', active: { colorScheme: 'dark' } }), 'dark');
  assert.equal(pick({ active: { colorScheme: 'sepia' } }), 'light');
  assert.equal(pick(null), 'light');
  assert.equal(pick(undefined), 'light');
  assert.equal(s.useDshSkinScheme(undefined), 'light');
  assert.equal(s.useDshSkinScheme(() => { throw new Error('theme unavailable'); }), 'light');
  let calls = 0;
  assert.equal(s.useDshSkinScheme((selector) => { calls++; return selector({ active: { colorScheme: 'dark' } }); }), 'dark');
  assert.equal(calls, 1);
});

test('labels match PRD §21.6 verbatim in Chinese and English for every mode/scheme combination', () => {
  const s = loadFresh().mod.__test;
  assert.equal(s.skinLabelText(zh, 'follow', 'light'), '皮肤：跟随 DSH（当前浅色）');
  assert.equal(s.skinLabelText(zh, 'follow', 'dark'), '皮肤：跟随 DSH（当前深色）');
  assert.equal(s.skinLabelText(zh, 'light', 'dark'), '皮肤：浅色');
  assert.equal(s.skinLabelText(zh, 'dark', 'light'), '皮肤：深色');
  assert.equal(s.skinLabelText(en, 'follow', 'light'), 'Skin: Follow DSH (currently light)');
  assert.equal(s.skinLabelText(en, 'follow', 'dark'), 'Skin: Follow DSH (currently dark)');
  assert.equal(s.skinLabelText(en, 'light', 'dark'), 'Skin: Light');
  assert.equal(s.skinLabelText(en, 'dark', 'light'), 'Skin: Dark');
  assert.deepEqual(['follow', 'light', 'dark'].map((m) => s.skinModeText(zh, m)), ['跟随 DSH', '浅色', '深色']);
  assert.deepEqual(['follow', 'light', 'dark'].map((m) => s.skinModeText(en, m)), ['Follow DSH', 'Light', 'Dark']);
  assert.equal(zhDict.skin, '皮肤'); assert.equal(enDict.skin, 'Skin');
  // The direct-switch name is "current state + what the next click will do".
  assert.equal(s.skinSwitchName(zh, 'follow', 'light', 'light'), '皮肤：跟随 DSH（当前浅色），点击切换到深色');
  assert.equal(s.skinSwitchName(zh, 'follow', 'dark', 'dark'), '皮肤：跟随 DSH（当前深色），点击切换到浅色');
  assert.equal(s.skinSwitchName(zh, 'dark', 'dark', 'light'), '皮肤：深色，点击切换到浅色');
  assert.equal(s.skinSwitchName(zh, 'light', 'light', 'light'), '皮肤：浅色，点击切换到跟随 DSH');
  assert.equal(s.skinSwitchName(en, 'follow', 'light', 'light'), 'Skin: Follow DSH (currently light) · Click to switch to Dark');
  assert.equal(s.skinSwitchName(en, 'dark', 'dark', 'dark'), 'Skin: Dark · Click to switch to Follow DSH');
});

test('nextSkinMode: a click from follow flips the visible skin, visits all three modes and returns to the start', () => {
  const s = loadFresh().mod.__test;
  // DSH light: follow -> dark -> light -> follow (the first click visibly darkens).
  assert.equal(s.nextSkinMode('follow', 'light'), 'dark');
  assert.equal(s.nextSkinMode('dark', 'light'), 'light');
  assert.equal(s.nextSkinMode('light', 'light'), 'follow');
  // DSH dark: follow -> light -> dark -> follow (the first click visibly lightens).
  assert.equal(s.nextSkinMode('follow', 'dark'), 'light');
  assert.equal(s.nextSkinMode('light', 'dark'), 'dark');
  assert.equal(s.nextSkinMode('dark', 'dark'), 'follow');
  for (const dsh of ['light', 'dark']) {
    for (const start of ['follow', 'light', 'dark']) {
      let m = start;
      const seen = [m];
      for (let i = 0; i < 3; i++) {
        m = s.nextSkinMode(m, dsh);
        seen.push(m);
      }
      assert.equal(m, start, `three clicks from ${start} return to the start (${dsh} DSH)`);
      if (start === 'follow') {
        assert.notEqual(s.resolveSkinColor(s.nextSkinMode(start, dsh), dsh), s.resolveSkinColor(start, dsh),
          'the first click from follow always changes the visible skin');
      }
      assert.deepEqual(seen.slice(0, 3).sort(), ['dark', 'follow', 'light'], 'all three modes are reachable');
      assert.notEqual(seen[0], seen[1]);
      assert.equal(new Set(seen.slice(0, 3)).size, 3);
    }
  }
  assert.equal(s.nextSkinMode('bogus', 'light'), 'dark', 'unknown stored modes normalize to follow');
  assert.equal(s.nextSkinMode('follow', 'bogus'), 'dark', 'unknown DSH scheme falls back to light');
});

// ------------------------------------------------- interactive hook harness
// A tiny React runtime (state, effects with deps/cleanup, external-store subscription)
// plus fake DOM refs. It renders the real SkinSwitch and dispatches the real handlers.

const evt = (extra = {}) => ({
  detail: 1, nativeEvent: { detail: 1 }, preventDefault() {}, stopPropagation() {}, ...extra
});
const fmt = (dict, key, vars) => String(dict[key]).replace(/\{(\w+)\}/g, (m, name) => (
  vars && Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : m
));

function makeUiHarness(opts = {}) {
  let loaded = null;
  const docListeners = [];
  const winListeners = [];
  const plainEl = (tag) => ({
    tagName: String(tag || 'div').toUpperCase(), nodeType: 1, style: {}, focusCalls: 0,
    focus() { this.focusCalls++; this._doc.activeElement = this; },
    blur() { if (this._doc.activeElement === this) this._doc.activeElement = null; },
    getBoundingClientRect() { return this.rect || { left: 600, top: 100, right: 626, bottom: 126, width: 26, height: 26 }; },
    addEventListener() {}, removeEventListener() {}, appendChild() {}, remove() {},
    querySelector() { return null; }, querySelectorAll() { return []; },
    classList: { add() {}, remove() {}, contains() { return false; } }
  });
  const capOf = (capture) => !!(capture === true || (capture && capture.capture));
  const doc = {
    activeElement: null,
    addEventListener(type, fn, capture) { docListeners.push({ type, fn, cap: capOf(capture) }); },
    removeEventListener(type, fn, capture) {
      const cap = capOf(capture);
      const i = docListeners.findIndex((l) => l.type === type && l.fn === fn && l.cap === cap);
      if (i >= 0) docListeners.splice(i, 1);
    },
    querySelector() { return null; }, querySelectorAll() { return []; }, getElementById() { return null; },
    createElement(tag) { const el = plainEl(tag); el._doc = doc; return el; },
    createRange() { return { setStart() {}, setEnd() {}, collapse() {}, getBoundingClientRect() { return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }; } }; },
    body: { classList: { add() {}, remove() {} } }
  };
  const win = {
    __ModuleLoader__: { load(d) { loaded = d; } }, innerWidth: 1280, innerHeight: 800,
    addEventListener(type, fn, capture) { winListeners.push({ type, fn, cap: capOf(capture) }); },
    removeEventListener(type, fn, capture) {
      const cap = capOf(capture);
      const i = winListeners.findIndex((l) => l.type === type && l.fn === fn && l.cap === cap);
      if (i >= 0) winListeners.splice(i, 1);
    },
    getSelection() { return null; },
    matchMedia() { return { matches: false, addEventListener() {}, removeEventListener() {} }; }
  };

  const hooks = [];
  const unsubs = [];
  let hookIndex = 0;
  let pendingEffects = [];
  let flushing = false;
  let dirty = false;
  let tree = null;
  let props = {};
  let component = null;
  const schedule = () => {
    if (flushing) { dirty = true; return; }
    flushing = true;
    let guard = 0;
    try {
      do { dirty = false; renderNow(); } while (dirty && ++guard < 30);
    } finally { flushing = false; }
  };
  const React = {
    Fragment: 'Fragment',
    createElement(type, p, ...children) { return { type, props: p || {}, children: children.flat(Infinity) }; },
    useReducer(reducer, initial) {
      const i = hookIndex++;
      if (!(i in hooks)) hooks[i] = { value: initial };
      const slot = hooks[i];
      const dispatch = (action) => {
        const next = reducer(slot.value, action);
        if (Object.is(next, slot.value)) return;
        slot.value = next; schedule();
      };
      return [slot.value, dispatch];
    },
    useState(initial) {
      const i = hookIndex++;
      if (!(i in hooks)) hooks[i] = { value: typeof initial === 'function' ? initial() : initial };
      const slot = hooks[i];
      const set = (v) => {
        const next = typeof v === 'function' ? v(slot.value) : v;
        if (Object.is(next, slot.value)) return;
        slot.value = next; schedule();
      };
      return [slot.value, set];
    },
    useRef(initial) { const i = hookIndex++; if (!(i in hooks)) hooks[i] = { current: initial }; return hooks[i]; },
    useCallback(fn) { hookIndex++; return fn; },
    useEffect(fn, deps) { const i = hookIndex++; pendingEffects.push({ i, fn, deps }); },
    useSyncExternalStore(subscribe, getSnapshot) {
      const i = hookIndex++;
      if (!(i in hooks)) {
        const slot = hooks[i] = { value: getSnapshot() };
        const onChange = () => {
          const next = getSnapshot();
          if (Object.is(next, slot.value)) return;
          slot.value = next; schedule();
        };
        const off = subscribe(onChange);
        unsubs.push(typeof off === 'function' ? off : () => {});
      } else hooks[i].value = getSnapshot();
      return hooks[i].value;
    }
  };

  const sandbox = {
    window: win, document: doc, setInterval, clearInterval, setTimeout, clearTimeout, queueMicrotask,
    requestAnimationFrame() { return 0; }, cancelAnimationFrame() {}
  };
  if (opts.storage) sandbox.localStorage = opts.storage;
  vm.runInNewContext(SRC, sandbox);
  const mod = loaded.factory((name) => (name === 'react' ? React
    : (name === '@deepseek-ai/dsh-client-ui-primitives' ? (opts.ui || {}) : {})));
  const s = mod.__test;
  const lang = opts.lang === 'en' ? enDict : zhDict;
  const t = (key, vars) => fmt(lang, key, vars);

  const elCache = new Map();
  const attach = (node, key) => {
    if (node == null || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach((n, i) => attach(n, `${key}.${i}`)); return; }
    if (typeof node.type !== 'string') return;
    let el = elCache.get(key);
    if (!el) { el = plainEl(node.type); el._doc = doc; elCache.set(key, el); }
    node.__el = el;
    (node.children || []).forEach((c, i) => attach(c, `${key}.${i}`));
    if (node.props && node.props.ref) {
      if (typeof node.props.ref === 'function') node.props.ref(el);
      else node.props.ref.current = el;
    }
  };
  function renderNow() {
    hookIndex = 0; pendingEffects = [];
    tree = component(props);
    attach(tree, '0');
    for (const e of pendingEffects) {
      const slot = hooks[e.i] || (hooks[e.i] = {});
      const deps = e.deps;
      const changed = !('effectDeps' in slot) || !deps || !slot.effectDeps
        || deps.length !== slot.effectDeps.length
        || deps.some((d, j) => !Object.is(d, slot.effectDeps[j]));
      if (!changed) continue;
      if (typeof slot.cleanup === 'function') { try { slot.cleanup(); } catch (_) { /* ignore */ } }
      slot.effectDeps = deps;
      slot.cleanup = e.fn();
    }
  }

  const twoEntries = !!opts.two;
  component = (p) => {
    const mode = React.useSyncExternalStore(s.subscribeSkinMode, s.getSkinMode);
    const effective = s.resolveSkinColor(mode, p.scheme);
    const sprops = { t, mode, effective, dsh: p.scheme };
    if (twoEntries) {
      // Two independent SkinSwitch instances (two hook ranges) sharing one module store.
      return React.createElement('div', { className: 'two-entries' }, s.SkinSwitch(sprops), s.SkinSwitch(sprops));
    }
    return s.SkinSwitch(sprops);
  };
  props = { scheme: opts.scheme || 'light' };
  schedule();

  const all = () => {
    const out = [];
    (function walk(n) {
      if (n == null) return;
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if (typeof n !== 'object') return;
      out.push(n); (n.children || []).forEach(walk);
    })(tree);
    return out;
  };
  const triggers = () => all().filter((n) => n.props && n.props['data-dsh-todo-skin-switch'] !== undefined);
  const clickTrigger = (index = 0) => {
    triggers()[index].props.onClick(evt());
  };
  const countWin = (type, cap = true) => winListeners.filter((l) => l.type === type && l.cap === cap).length;
  const countDoc = (type, cap = true) => docListeners.filter((l) => l.type === type && l.cap === cap).length;
  return {
    mod, s, doc, win, React, lang, all, triggers, clickTrigger, countWin, countDoc,
    get tree() { return tree; },
    setProps(next) { props = Object.assign({}, props, next); schedule(); },
    unmount() {
      for (const slot of hooks) if (slot && typeof slot.cleanup === 'function') slot.cleanup();
      for (const u of unsubs) u();
      hooks.length = 0; tree = null;
    }
  };
}

// Expand a function component element down to a plain element (test-side only).
const expandIcon = (node) => {
  let n = node;
  for (let i = 0; i < 4 && n && typeof n.type === 'function'; i++) n = n.type(n.props || {});
  return n;
};

test('skin switch trigger is a plain button (no popup semantics); follow shows DSH followsystem glyph; click cycles follow -> dark -> light -> follow', () => {
  const h = makeUiHarness({ scheme: 'light' });
  let tr = h.triggers()[0];
  assert.ok(tr, 'trigger rendered');
  assert.equal(tr.props.type, 'button');
  assert.equal(tr.props['data-dsh-todo-skin-switch'], '');
  assert.equal(tr.props['aria-haspopup'], undefined, 'no menu-button semantics');
  assert.equal(tr.props['aria-expanded'], undefined);
  assert.equal(tr.props.role, undefined);
  assert.equal(tr.props.tabIndex, undefined, 'button stays in the normal tab order');
  assert.equal(tr.props['aria-label'], '皮肤：跟随 DSH（当前浅色），点击切换到深色');
  assert.equal(tr.props.title, tr.props['aria-label']);
  const iconFn = tr.children.find((c) => c && typeof c.type === 'function');
  assert.ok(iconFn, 'icon rendered');
  assert.equal(iconFn.type.name, 'SkinFollowIcon', 'follow uses the DSH followsystem icon even while DSH is light');
  const icon = expandIcon(iconFn);
  assert.equal(icon.props['aria-hidden'], true);
  assert.equal(icon.props.focusable, 'false');
  assert.equal(icon.props['data-icon'], 'dsw-icon-followsystem-outline-medium', 'same symbol id as DSH ui-primitives');
  assert.equal(icon.props.viewBox, '0 0 16 16');
  assert.equal(icon.props.strokeWidth, 1.3, 'DSH medium weight');
  assert.equal(icon.children.length, 2, 'monitor body + stand from DSH followsystem-outline artwork');
  assert.ok(icon.children.every((c) => c.type === 'path' && c.props.stroke === 'currentColor' && c.props.vectorEffect === 'non-scaling-stroke'));
  assert.ok(icon.children.some((c) => c.props.d === 'M5 14.5H11'), 'exact DSH followsystem path data');
  assert.ok(icon.children.every((c) => !c.props.d.includes('M12 8a2.83')), 'the hand-drawn sun-moon glyph is gone');
  assert.equal(h.all().filter((n) => n.props && (n.props.role === 'menu' || n.props.role === 'menuitemradio' || n.props['data-dsh-todo-skin-option'])).length, 0,
    'no menu/option DOM exists');

  h.clickTrigger(0);
  assert.equal(h.s.getSkinMode(), 'dark', 'first click from follow switches visibly to dark');
  tr = h.triggers()[0];
  assert.equal(tr.props['aria-label'], '皮肤：深色，点击切换到浅色');
  assert.equal(tr.props.title, tr.props['aria-label']);
  assert.equal(tr.children[0].type.name, 'SkinMoonIcon', 'dark uses the moon icon');
  assert.equal(h.all().filter((n) => n.props && (n.props.role === 'menu' || n.props.role === 'menuitemradio')).length, 0);

  h.clickTrigger(0);
  assert.equal(h.s.getSkinMode(), 'light');
  tr = h.triggers()[0];
  assert.equal(tr.props['aria-label'], '皮肤：浅色，点击切换到跟随 DSH');
  assert.equal(tr.children[0].type.name, 'SkinSunIcon');

  h.clickTrigger(0);
  assert.equal(h.s.getSkinMode(), 'follow');
  tr = h.triggers()[0];
  assert.equal(tr.props['aria-label'], '皮肤：跟随 DSH（当前浅色），点击切换到深色');
  assert.equal(tr.children[0].type.name, 'SkinFollowIcon', 'returning to follow restores the DSH followsystem icon');
  assert.equal(tr.props['aria-expanded'], undefined);
  assert.match(tr.props['aria-label'], /皮肤：跟随 DSH/);
});

test('direct switch under DSH dark cycles follow -> light -> dark -> follow; follow keeps the DSH followsystem icon and English labels carry the next mode', () => {
  const h = makeUiHarness({ scheme: 'dark', lang: 'en' });
  assert.equal(h.triggers()[0].props['aria-label'], 'Skin: Follow DSH (currently dark) · Click to switch to Light');
  assert.equal(h.triggers()[0].children[0].type.name, 'SkinFollowIcon', 'follow keeps the DSH followsystem icon under DSH dark');

  h.clickTrigger(0);
  assert.equal(h.s.getSkinMode(), 'light');
  assert.equal(h.triggers()[0].props['aria-label'], 'Skin: Light · Click to switch to Dark');
  assert.equal(h.triggers()[0].children[0].type.name, 'SkinSunIcon');

  h.clickTrigger(0);
  assert.equal(h.s.getSkinMode(), 'dark');
  assert.equal(h.triggers()[0].props['aria-label'], 'Skin: Dark · Click to switch to Follow DSH');
  assert.equal(h.triggers()[0].children[0].type.name, 'SkinMoonIcon');

  h.clickTrigger(0);
  assert.equal(h.s.getSkinMode(), 'follow');
  assert.equal(h.triggers()[0].props['aria-label'], 'Skin: Follow DSH (currently dark) · Click to switch to Light');
  assert.equal(h.triggers()[0].children[0].type.name, 'SkinFollowIcon');

  // Explicit modes ignore DSH changes in what the next click promises.
  h.setProps({ scheme: 'light' });
  h.s.setSkinMode('dark');
  assert.equal(h.triggers()[0].props['aria-label'], 'Skin: Dark · Click to switch to Light');
  assert.equal(h.triggers()[0].children[0].type.name, 'SkinMoonIcon');
  h.setProps({ scheme: 'dark' });
  h.s.setSkinMode('light');
  assert.equal(h.triggers()[0].props['aria-label'], 'Skin: Light · Click to switch to Dark');
  assert.equal(h.triggers()[0].children[0].type.name, 'SkinSunIcon');
});

test('direct switch persists the click, updates every mounted entry in one notification, and registers no global listeners or timers', () => {
  const storage = memStorage();
  const h = makeUiHarness({ scheme: 'light', storage, two: true });
  assert.equal(h.triggers().length, 2);
  assert.deepEqual(h.triggers().map((tr) => tr.props['aria-label']), [
    '皮肤：跟随 DSH（当前浅色），点击切换到深色', '皮肤：跟随 DSH（当前浅色），点击切换到深色'
  ]);
  assert.equal(storage.calls.filter((c) => c[0] === 'set').length, 0, 'mounting does not write storage');
  assert.equal(h.countWin('keydown', true), 0);
  assert.equal(h.countDoc('click', true), 0);

  let notify = 0;
  const off = h.s.subscribeSkinMode(() => { notify++; });
  h.clickTrigger(0);
  assert.equal(notify, 1, 'one store notification per click');
  assert.equal(h.s.getSkinMode(), 'dark');
  assert.equal(storage.dump()[KEY], 'dark', 'click persists the new mode');
  assert.deepEqual(h.triggers().map((tr) => tr.props['aria-label']), ['皮肤：深色，点击切换到浅色', '皮肤：深色，点击切换到浅色'],
    'both mounted entries update synchronously from the shared store');

  h.clickTrigger(1);
  assert.equal(notify, 2);
  assert.equal(h.s.getSkinMode(), 'light');
  assert.equal(storage.dump()[KEY], 'light');
  assert.deepEqual(h.triggers().map((tr) => tr.props['aria-label']), ['皮肤：浅色，点击切换到跟随 DSH', '皮肤：浅色，点击切换到跟随 DSH']);
  assert.equal(h.all().filter((n) => n.props && n.props.role === 'alert').length, 0, 'no toast is rendered');
  assert.deepEqual(Object.keys(storage.dump()), [KEY], 'only the dedicated skin key is written');
  assert.equal(h.countWin('keydown', true), 0, 'no window-level key listener is installed');
  assert.equal(h.countDoc('click', true), 0, 'no document-level click listener is installed');
  h.unmount();
  assert.equal(h.countWin('keydown', true), 0);
  assert.equal(h.countDoc('click', true), 0);
  off();
});

test('direct switch: repeated activation uses the latest stored mode (rapid clicks advance instead of repeating stale state)', () => {
  const h = makeUiHarness({ scheme: 'light' });
  const onClick = h.triggers()[0].props.onClick;
  onClick(evt());
  assert.equal(h.s.getSkinMode(), 'dark');
  onClick(evt());
  assert.equal(h.s.getSkinMode(), 'light');
  onClick(evt());
  assert.equal(h.s.getSkinMode(), 'follow');
  onClick(evt());
  assert.equal(h.s.getSkinMode(), 'dark');
});

test('direct switch keyboard/focus: keyboard-generated click cycles, focus stays on the button, a focused input is not stolen', () => {
  const h = makeUiHarness({ scheme: 'light' });
  const btnEl = h.triggers()[0].__el;
  h.doc.activeElement = btnEl;
  assert.equal(h.countWin('keydown', true), 0, 'no global key handler exists (Enter/Space use the native button click)');
  // Native button activation from Enter/Space arrives as a click with detail 0.
  h.triggers()[0].props.onClick(evt({ detail: 0, nativeEvent: { detail: 0 } }));
  assert.equal(h.s.getSkinMode(), 'dark');
  assert.equal(h.triggers()[0].props.type, 'button');
  assert.equal(h.triggers()[0].__el, btnEl, 'the same button element is kept');
  assert.equal(h.doc.activeElement, btnEl, 'focus stays on the trigger after switching');
  assert.equal(h.triggers()[0].props['aria-label'], '皮肤：深色，点击切换到浅色');

  // A mouse click while another control is focused must not steal that focus.
  const other = h.doc.createElement('input');
  h.doc.activeElement = other;
  h.clickTrigger(0);
  assert.equal(h.s.getSkinMode(), 'light');
  assert.equal(h.doc.activeElement, other, 'focus is not moved or restored by the switch');
  assert.equal(other.focusCalls, 0);
  h.clickTrigger(0);
  assert.equal(h.s.getSkinMode(), 'follow');
});

// ------------------------------------------------------- entry render checks
// Static hook stub: runs each real entry component once with controllable props.
// Theme changes are applied by calling render again, mirroring a useTheme-triggered re-render.
const staticState = () => ({
  schema: 1, updatedAt: 0, activeDeviceId: 'd1', activeProjectId: 'p1',
  devices: [{ id: 'd1', name: '本机', kind: 'local', online: true, projects: [{
    id: 'p1', name: '产品工作区', trash: [],
    roots: [
      { id: 'p1r', title: '项目 A', done: false, open: true, prio: 0, subs: [
        { id: 'a1', title: '阶段一', done: false, open: true, prio: 0, subs: [] }
      ] },
      { id: 'p2r', title: '项目 B', done: true, open: true, prio: 0, subs: [] }
    ]
  }] }]
});

function makeStaticHarness(opts = {}) {
  let hookIndex = 0;
  let hookValues = [];
  const ReactStub = {
    Fragment: 'Fragment',
    createElement(type, props, ...children) { return { type, props: props || {}, children: children.flat(Infinity) }; },
    useReducer(reducer, initial) {
      const i = hookIndex++;
      if (!(i in hookValues)) hookValues[i] = typeof initial === 'function' ? initial() : initial;
      return [hookValues[i], () => {}];
    },
    useState(initial) {
      const i = hookIndex++;
      if (!(i in hookValues)) hookValues[i] = typeof initial === 'function' ? initial() : initial;
      return [hookValues[i], () => {}];
    },
    useRef(initial) { const i = hookIndex++; if (!(i in hookValues)) hookValues[i] = { current: initial }; return hookValues[i]; },
    useCallback(fn) { hookIndex++; return fn; },
    useEffect() { hookIndex++; },
    useSyncExternalStore(subscribe, getSnapshot) { hookIndex++; return getSnapshot(); }
  };
  const loaded = loadFresh({ react: ReactStub, storage: opts.storage, ui: opts.ui });
  const { mod } = loaded;
  const s = mod.__test;
  const dict = opts.lang === 'en' ? enDict : zhDict;
  const t = (key, vars) => fillParams(dict, key, vars);
  const ctx = { locale: { subscribe() { return () => {}; }, bind() { return t; } } };
  let theme = opts.theme || 'light';
  let themeCalls = 0;
  const useTheme = (selector) => { themeCalls++; return selector({ active: { colorScheme: theme } }); };
  const render = (Comp, props) => { hookIndex = 0; hookValues = []; return Comp(props); };
  const setLoaded = () => s._store.snap = { state: staticState(), meta: null, error: '', saveError: '', loaded: true };
  return { mod, s, ctx, useTheme, render, setLoaded, setTheme(v) { theme = v; }, get themeCalls() { return themeCalls; } };
}

const flatten = (node, out = []) => {
  if (node == null || node === false) return out;
  if (Array.isArray(node)) { node.forEach((n) => flatten(n, out)); return out; }
  if (typeof node === 'object') { out.push(node); flatten(node.children || [], out); }
  return out;
};
const byClass = (tree, name) => flatten(tree).filter((el) => el && el.props && typeof el.props.className === 'string'
  && el.props.className.split(/\s+/).includes(name));

test('TodoMasterDetail root follows useTheme and explicit modes; toolbar switch labels/icons match mode and effective skin; early roots keep attrs', () => {
  const H = makeStaticHarness({ theme: 'light' });
  const s = H.s;
  s.setSkinMode('follow');
  H.setLoaded();
  let root = H.render(s.TodoMasterDetail, { ctx: H.ctx, useTheme: H.useTheme });
  assert.equal(root.type, 'div');
  assert.equal(root.props.className, 'dsh-todo-master dsh-todo-proto');
  assert.equal(root.props['data-dsh-todo-skin-mode'], 'follow');
  assert.equal(root.props['data-dsh-todo-skin'], 'light');
  assert.equal(root.props.style.colorScheme, 'light');
  // The toolbar hosts a single SkinSwitch element. Expand it with the same static stub
  // to read its public button attributes and icon without relying on source regexes.
  const buttonOf = (rt, expectedMode, expectedEffective) => {
    const switches = flatten(rt).filter((n) => n.type === s.SkinSwitch);
    assert.equal(switches.length, 1, 'exactly one skin switch in the master toolbar');
    assert.equal(switches[0].props.mode, expectedMode);
    assert.equal(switches[0].props.effective, expectedEffective);
    assert.equal(typeof switches[0].props.t, 'function');
    return byClass(H.render(s.SkinSwitch, switches[0].props), 'skin-switch-btn')[0];
  };
  let btn = buttonOf(root, 'follow', 'light');
  assert.equal(btn.props['aria-label'], '皮肤：跟随 DSH（当前浅色），点击切换到深色');
  assert.equal(btn.props.title, '皮肤：跟随 DSH（当前浅色），点击切换到深色');
  assert.equal(btn.props['aria-haspopup'], undefined);
  assert.equal(btn.props['aria-expanded'], undefined);
  assert.equal(btn.props['data-dsh-todo-skin-switch'], '');
  assert.equal(btn.children[0].type.name, 'SkinFollowIcon');
  assert.ok(H.themeCalls >= 1);

  // DSH switches to dark: follow applies immediately to the same root and label.
  H.setTheme('dark');
  root = H.render(s.TodoMasterDetail, { ctx: H.ctx, useTheme: H.useTheme });
  assert.equal(root.props['data-dsh-todo-skin'], 'dark');
  assert.equal(root.props.style.colorScheme, 'dark');
  btn = buttonOf(root, 'follow', 'dark');
  assert.equal(btn.props['aria-label'], '皮肤：跟随 DSH（当前深色），点击切换到浅色');
  assert.equal(btn.children[0].type.name, 'SkinFollowIcon', 'follow keeps the DSH followsystem icon after DSH turns dark');

  // Explicit light ignores DSH dark; explicit dark ignores DSH light.
  s.setSkinMode('light');
  root = H.render(s.TodoMasterDetail, { ctx: H.ctx, useTheme: H.useTheme });
  assert.equal(root.props['data-dsh-todo-skin'], 'light');
  assert.equal(root.props['data-dsh-todo-skin-mode'], 'light');
  btn = buttonOf(root, 'light', 'light');
  assert.equal(btn.props['aria-label'], '皮肤：浅色，点击切换到深色');
  assert.equal(btn.children[0].type.name, 'SkinSunIcon');

  H.setTheme('light');
  s.setSkinMode('dark');
  root = H.render(s.TodoMasterDetail, { ctx: H.ctx, useTheme: H.useTheme });
  assert.equal(root.props['data-dsh-todo-skin'], 'dark');
  btn = buttonOf(root, 'dark', 'dark');
  assert.equal(btn.props['aria-label'], '皮肤：深色，点击切换到浅色');
  assert.equal(btn.children[0].type.name, 'SkinMoonIcon');

  // Following again picks the currently active DSH scheme without a reload.
  s.setSkinMode('follow');
  root = H.render(s.TodoMasterDetail, { ctx: H.ctx, useTheme: H.useTheme });
  assert.equal(root.props['data-dsh-todo-skin'], 'light');
  btn = buttonOf(root, 'follow', 'light');
  assert.equal(btn.props['aria-label'], '皮肤：跟随 DSH（当前浅色），点击切换到深色');
  assert.equal(btn.children[0].type.name, 'SkinFollowIcon');

  // Loading and error early returns still carry the skin attributes.
  for (const snap of [
    { state: null, meta: null, error: '', saveError: '', loaded: false },
    { state: null, meta: null, error: 'offline', saveError: '', loaded: false }
  ]) {
    s._store.snap = snap;
    root = H.render(s.TodoMasterDetail, { ctx: H.ctx, useTheme: H.useTheme });
    assert.equal(root.props.className, 'dsh-todo-master dsh-todo-proto');
    assert.equal(root.props['data-dsh-todo-skin'], 'light');
    assert.equal(root.props['data-dsh-todo-skin-mode'], 'follow');
    assert.equal(root.props.style.colorScheme, 'light');
  }

  const E = makeStaticHarness({ lang: 'en', theme: 'dark' });
  E.s.setSkinMode('follow');
  E.setLoaded();
  const enRoot = E.render(E.s.TodoMasterDetail, { ctx: E.ctx, useTheme: E.useTheme });
  assert.equal(enRoot.props['data-dsh-todo-skin'], 'dark');
  const enSwitch = flatten(enRoot).filter((n) => n.type === E.s.SkinSwitch)[0];
  const enBtn = byClass(E.render(E.s.SkinSwitch, enSwitch.props), 'skin-switch-btn')[0];
  assert.equal(enBtn.props['aria-label'], 'Skin: Follow DSH (currently dark) · Click to switch to Light');
  assert.equal(enBtn.children[0].type.name, 'SkinFollowIcon');
});

test('TodoPanel (page / right-sidebar panel / float proto) applies effective skin attrs and hosts the switch; loading/error roots carry attrs', () => {
  const H = makeStaticHarness({ theme: 'dark' });
  const s = H.s;
  s.setSkinMode('follow');
  H.setLoaded();
  const roots = {};
  for (const variant of ['page', 'panel', 'float']) {
    const tree = H.render(s.TodoPanel, { ctx: H.ctx, variant, useTheme: H.useTheme });
    roots[variant] = tree;
    assert.equal(tree.type, 'div');
    assert.ok(tree.props.className.split(/\s+/).includes('dsh-todo-proto'), variant + ' uses proto root');
    assert.equal(tree.props['data-dsh-todo-skin'], 'dark', variant + ' follows DSH dark');
    assert.equal(tree.props['data-dsh-todo-skin-mode'], 'follow');
    assert.equal(tree.props.style.colorScheme, 'dark');
    const switches = flatten(tree).filter((n) => n.type === s.SkinSwitch);
    assert.equal(switches.length, 1, variant + ' has one skin switch');
    assert.equal(switches[0].props.mode, 'follow');
    assert.equal(switches[0].props.effective, 'dark');
    // loaded proto roots explicitly opt into the semantic foreground/background (float inherits from the host otherwise)
    assert.equal(tree.props.style.colorScheme, 'dark');
  }
  assert.ok(roots.panel.props.className.split(/\s+/).includes('dsh-todo-proto-panel'));
  assert.ok(roots.page.props.className.split(/\s+/).includes('dsh-todo-proto-page'));
  assert.equal(roots.float.props.className, 'dsh-todo-proto');

  // Explicit dark under DSH light and explicit light under DSH dark both stay their own scheme.
  H.setTheme('light');
  s.setSkinMode('dark');
  let tree = H.render(s.TodoPanel, { ctx: H.ctx, variant: 'float', useTheme: H.useTheme });
  assert.equal(tree.props['data-dsh-todo-skin'], 'dark');
  assert.equal(flatten(tree).filter((n) => n.type === s.SkinSwitch)[0].props.effective, 'dark');
  H.setTheme('dark');
  s.setSkinMode('light');
  tree = H.render(s.TodoPanel, { ctx: H.ctx, variant: 'panel', useTheme: H.useTheme });
  assert.equal(tree.props['data-dsh-todo-skin'], 'light');
  assert.equal(tree.props.style.colorScheme, 'light');
  assert.equal(flatten(tree).filter((n) => n.type === s.SkinSwitch)[0].props.effective, 'light');

  // Early roots keep the same attributes (and still follow the current theme).
  s.setSkinMode('follow');
  H.setTheme('dark');
  for (const snap of [
    { state: null, meta: null, error: '', saveError: '', loaded: false },
    { state: null, meta: null, error: 'offline', saveError: '', loaded: false }
  ]) {
    s._store.snap = snap;
    tree = H.render(s.TodoPanel, { ctx: H.ctx, variant: 'panel', useTheme: H.useTheme });
    assert.ok(tree.props.className.split(/\s+/).includes('dsh-todo-root'));
    assert.equal(tree.props['data-dsh-todo-skin'], 'dark');
    assert.equal(tree.props['data-dsh-todo-skin-mode'], 'follow');
    assert.equal(tree.props.style.colorScheme, 'dark');
  }
});

test('TodoFloat shell wiring: bubble-level skin attrs/colorScheme, theme passthrough to the shared proto, semantic root colors in CSS', () => {
  // TodoFloat starts closed and needs browser layout measurement, so its shell is covered by
  // contract assertions here and by the real-browser acceptance run (view=float-shell).
  const start = SRC.indexOf('function TodoFloat(props)');
  assert.ok(start > 0);
  const end = SRC.indexOf('// ---------------------------------------------------- main page (PRD §19)', start);
  const body = SRC.slice(start, end);
  assert.match(body, /const skinMode = useSyncExternalStore\(subscribeSkinMode, getSkinMode\);/);
  assert.match(body, /const floatSkin = resolveSkinColor\(skinMode, useDshSkinScheme\(props\.useTheme\)\);/);
  assert.match(body, /colorScheme: floatSkin/);
  assert.match(body, /'data-dsh-todo-skin': floatSkin/);
  assert.match(body, /'data-dsh-todo-skin-mode': skinMode/);
  assert.match(body, /h\(TodoPanel, \{ ctx, variant: 'float', useTheme: props\.useTheme \}\)/,
    'the nested proto gets the official theme reader, not a copied colour');
  // Regression guards for the two browser-found white/black inheritance bugs:
  assert.match(SRC, /\.dsh-todo-proto\{background:var\(--bg\);color:var\(--fg\)\}/,
    'proto roots explicitly own semantic bg/fg (float inherits neither from DSH)');
  assert.match(SRC, /\.dsh-todo-proto\.dsh-todo-proto-panel\{[^}]*background:var\(--bg,#fff\)/,
    'the legacy panel rule no longer hard-codes white over the proto token');
  assert.match(SRC, /\.dsh-todo-float\[data-dsh-todo-skin="dark"\]\{--float-bg:#232324;/);
  assert.match(SRC, /\.dsh-todo-float\.is-overlay\{background:var\(--float-bg\)/);
  // Regression guard for the 1440px float header (head 270px, device wrap 152.83px,
  // name 108.33px, actions 110px incl. the 26px switch): the invisible .sp consumes the
  // header's inter-item gap first. A small gap keeps the 4.8px the old 6px gap lacked.
  const headRule = /\.dsh-todo-proto \.fc-head\{([^}]*)\}/.exec(SRC);
  assert.ok(headRule, 'proto header rule present');
  const gap = /(?:^|;)gap:(\d+(?:\.\d+)?)px/.exec(headRule[1]);
  assert.ok(gap, 'proto header has an explicit gap');
  assert.ok(Number(gap[1]) <= 2,
    'header gap must leave enough slack that the 26px switch does not shrink the device name');
  assert.match(SRC, /\.dsh-todo-proto \.fc-head-actions\{[^}]*margin-left:auto/);
});

test('useTheme failures and missing props degrade safely without breaking explicit modes; repeated toggles end on the latest scheme', () => {
  const H = makeStaticHarness({ theme: 'light' });
  const s = H.s;
  H.setLoaded();
  s.setSkinMode('follow');
  const boom = () => { throw new Error('theme service unavailable'); };
  let root;
  assert.doesNotThrow(() => { root = H.render(s.TodoMasterDetail, { ctx: H.ctx, useTheme: boom }); });
  assert.equal(root.props['data-dsh-todo-skin'], 'light', 'throwing theme reader falls back to light');
  assert.doesNotThrow(() => { root = H.render(s.TodoPanel, { ctx: H.ctx, variant: 'panel' }); });
  assert.equal(root.props['data-dsh-todo-skin'], 'light', 'missing useTheme prop falls back to light');
  root = H.render(s.TodoMasterDetail, { ctx: H.ctx }); // no useTheme at all
  assert.equal(root.props['data-dsh-todo-skin'], 'light');
  // An explicit choice survives a broken/missing theme service.
  s.setSkinMode('dark');
  root = H.render(s.TodoMasterDetail, { ctx: H.ctx, useTheme: boom });
  assert.equal(root.props['data-dsh-todo-skin'], 'dark');
  assert.equal(root.props['data-dsh-todo-skin-mode'], 'dark');
  // Follow is re-evaluated on every render, ending on the most recent DSH value.
  s.setSkinMode('follow');
  let last;
  for (let i = 0; i < 20; i++) {
    last = i % 2 === 0 ? 'light' : 'dark';
    H.setTheme(last);
    root = H.render(s.TodoMasterDetail, { ctx: H.ctx, useTheme: H.useTheme });
    assert.equal(root.props['data-dsh-todo-skin'], last, 'flip #' + i);
  }
  assert.equal(last, 'dark');
  assert.equal(root.props.style.colorScheme, last);
});

test('skin icons reuse the official DSH ui-primitives appearance components when present (light/dark/follow→followsystem)', () => {
  const calls = [];
  const mk = (id) => (props) => { calls.push([id, props]); return { type: 'svg', props: { 'data-icon': id } }; };
  const ui = {
    IconLightOutlineMedium: mk('dsw-icon-light-outline-medium'),
    IconDarkOutlineMedium: mk('dsw-icon-dark-outline-medium'),
    IconFollowsystemOutlineMedium: mk('dsw-icon-followsystem-outline-medium')
  };
  const h = makeUiHarness({ scheme: 'light', ui });
  const iconElement = () => {
    const node = h.triggers()[0].children[0];
    assert.equal(typeof node.type, 'function', 'icon wrapper rendered');
    return node;
  };
  const inner = () => {
    const el = iconElement();
    const out = el.type(el.props);
    return out;
  };

  // follow mode → DSH IconFollowsystemOutlineMedium, not our own fallback paths.
  let out = inner();
  assert.equal(out.type, ui.IconFollowsystemOutlineMedium, 'follow uses the DSH followsystem component');
  assert.equal(out.props.size, 16);
  assert.deepEqual(Object.keys(out.props), ['size']);
  assert.equal(expandIcon(iconElement()).props['data-icon'], 'dsw-icon-followsystem-outline-medium');

  h.clickTrigger(0); // follow -> dark
  assert.equal(h.s.getSkinMode(), 'dark');
  out = inner();
  assert.equal(out.type, ui.IconDarkOutlineMedium, 'explicit dark uses the DSH dark-outline component');
  assert.equal(out.props.size, 16);
  assert.deepEqual(Object.keys(out.props), ['size']);
  assert.equal(expandIcon(iconElement()).props['data-icon'], 'dsw-icon-dark-outline-medium');

  h.clickTrigger(0); // dark -> light
  assert.equal(h.s.getSkinMode(), 'light');
  out = inner();
  assert.equal(out.type, ui.IconLightOutlineMedium, 'explicit light uses the DSH light-outline component');
  assert.equal(out.props.size, 16);
  assert.deepEqual(Object.keys(out.props), ['size']);
  assert.equal(expandIcon(iconElement()).props['data-icon'], 'dsw-icon-light-outline-medium');

  h.clickTrigger(0); // light -> follow (DSH light)
  assert.equal(h.s.getSkinMode(), 'follow');
  assert.equal(inner().type, ui.IconFollowsystemOutlineMedium);
  // DSH dark doesn't change the follow icon (still followsystem) and doesn't switch to sun/moon.
  h.setProps({ scheme: 'dark' });
  assert.equal(inner().type, ui.IconFollowsystemOutlineMedium);

  assert.ok(calls.length >= 3, 'DSH icon components were actually invoked');
  assert.ok(calls.every(([, p]) => p && p.size === 16), 'rendered at the same 16px size as DSH settings');
});
