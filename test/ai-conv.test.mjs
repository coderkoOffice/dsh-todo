import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Load client.js with an official Modal stub and a minimal React hook runtime so we
// can verify the real dialog wiring: official Modal + retained Session + native
// conversation.content factory + task title pre-filled into the native draft.
function loadClient() {
  let def = null;
  const store = new Map();
  const sandbox = {
    window: {
      __ModuleLoader__: { load(d) { def = d; } },
      __localStorage: store,
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => { store.set(k, String(v)); },
        removeItem: (k) => { store.delete(k); }
      }
    },
    setInterval, clearInterval, setTimeout, clearTimeout, queueMicrotask, Promise, Date, Math, JSON
  };
  vm.runInNewContext(readFileSync(new URL('../client.js', import.meta.url), 'utf8'), sandbox);
  const rt = {
    hooks: [], hookIndex: 0, effectKeys: [], effects: [], cleanups: [], dirty: false, snapshot: () => null,
    useState(initial) {
      const i = this.hookIndex++;
      if (!(i in this.hooks)) this.hooks[i] = typeof initial === 'function' ? initial() : initial;
      return [this.hooks[i], (v) => {
        const next = typeof v === 'function' ? v(this.hooks[i]) : v;
        if (!Object.is(next, this.hooks[i])) { this.hooks[i] = next; this.dirty = true; }
      }];
    },
    useReducer(reducer, initial) {
      const i = this.hookIndex++;
      if (!(i in this.hooks)) this.hooks[i] = initial;
      return [this.hooks[i], (v) => { this.hooks[i] = v; this.dirty = true; }];
    },
    useRef(initial) { const i = this.hookIndex++; if (!(i in this.hooks)) this.hooks[i] = { current: initial }; return this.hooks[i]; },
    useCallback(fn) { this.hookIndex++; return fn; },
    useEffect(fn, deps) {
      const i = this.hookIndex++;
      const key = deps ? JSON.stringify(deps) : 'always';
      const prev = this.effectKeys[i];
      if (prev === key) return;
      this.effectKeys[i] = key;
      this.effects.push(fn);
    },
    useSyncExternalStore(subscribe, getSnapshot) { this.hookIndex++; return getSnapshot(); },
    render(fn) {
      this.hookIndex = 0; this.effects = []; this.dirty = false;
      let out = null;
      for (let pass = 0; pass < 6; pass++) {
        this.hookIndex = 0; this.effects = []; this.dirty = false;
        out = fn();
        const effects = this.effects.splice(0);
        for (const eff of effects) {
          const cleanup = eff();
          if (typeof cleanup === 'function') this.cleanups.push(cleanup);
        }
        if (!this.dirty) break;
      }
      return out;
    },
    dispose() {
      const cleanups = this.cleanups.splice(0);
      for (const cleanup of cleanups) cleanup();
      this.effectKeys = [];
    }
  };
  const React = {
    createElement(type, props, ...children) { return { type, props: props || {}, children: children.flat(Infinity) }; },
  };
  const fakeModal = function OfficialModal() { return null; };
  const hmod = def.factory((name) => {
    if (name === 'react') {
      return {
        createElement: React.createElement.bind(React),
        useState: rt.useState.bind(rt),
        useReducer: rt.useReducer.bind(rt),
        useRef: rt.useRef.bind(rt),
        useCallback: rt.useCallback.bind(rt),
        useEffect: rt.useEffect.bind(rt),
        useSyncExternalStore: rt.useSyncExternalStore.bind(rt)
      };
    }
    if (name === '@deepseek-ai/dsh-client-ui-primitives') return { Modal: fakeModal, Button: null, Tooltip: null };
    return {};
  });
  return { hmod, fakeModal, React, rt, window: sandbox.window };
}

function makeRuntime(rt, snapshot) {
  rt.hooks = []; rt.hookIndex = 0; rt.effectKeys = []; rt.effects = []; rt.dirty = false;
  rt.cleanups = [];
  rt.snapshot = snapshot;
  return rt;
}

function seedState() {
  return {
    schema: 2, updatedAt: 1, activeDeviceId: 'local', activeProjectId: 'p1', autoLink: true,
    devices: [{
      id: 'local', name: '本机', kind: 'local', online: true, projects: [{
        id: 'p1', name: 'coderko-todo', dshWorkspaceId: 'ws-1', dshCwd: '/tmp/coderko-todo',
        roots: [
          { id: 't1', title: '把插件推送到远端', done: false, open: false, prio: 0, subs: [], sessionId: 'sess-existing' },
          { id: 't2', title: '修复浮窗宽度', done: false, open: true, prio: 0, subs: [] },
          { id: 't3', title: '整理待办皮肤', done: false, open: false, prio: 0, subs: [], sessionId: 'sess-blank' }
        ], trash: []
      }]
    }]
  };
}

function makeCtx(hooks) {
  const bindings = new Map();
  const sessionOf = (id) => {
    if (!bindings.has(id)) {
      let hasMore = id === 'sess-existing';
      let revision = 1;
      const state = { sent: hooks.sentIds.has(id) };
      const source = {
        getSnapshot: () => ({
          revision,
          entries: state.sent
            ? [{ type: 'event', event: { type: 'user/message', seq: 1, time: 1, data: { text: 'hello' } } }]
            : []
        })
      };
      bindings.set(id, {
        state,
        eventSource: source,
        session: {
          getSnapshot: () => ({
            hasMore, historyLoadStatus: 'idle', openState: 'open',
            blank: !state.sent, promptAttempted: false, awaitingFirstTurn: false
          }),
          async loadOlder() {
            hooks.loadOlderCalls.push(id);
            hasMore = false;
            revision += 1;
          },
          __setHasMore(v) { hasMore = v; },
          __markSent() { state.sent = true; },
          consumeOlder() {}
        }
      });
    }
    return bindings.get(id);
  };
  return {
    locale: { subscribe: () => () => {}, bind: () => (k, p) => k + (p ? ' ' + JSON.stringify(p) : '') },
    sessions: {
      retain(id, opts) {
        hooks.retains.push({ id, opts });
        const ref = { sessionId: id, binding: sessionOf(id), release() { hooks.releases.push(id); } };
        ref.ready = Promise.resolve(ref);
        return ref;
      },
      binding: sessionOf,
      scope(id) {
        return {
          get(key) {
            if (key !== 'conversation') return null;
            return {
              input: {
                for() {
                  return {
                    state: { getSnapshot: () => ({ draft: hooks.drafts[id] || '' }) },
                    setDraft(text) { hooks.drafts[id] = text; hooks.fillCalls.push({ id, text }); },
                    focus() { hooks.focusCalls.push(id); }
                  };
                }
              }
            };
          }
        };
      }
    },
    uiWorkspace: {
      connectWorkspace(workspaceId) {
        hooks.connects.push(workspaceId);
        return Promise.resolve('sess-new');
      },
      openSession(id) { hooks.opened.push(id); }
      ,
      archiveSession(id) { hooks.archives.push(id); return Promise.resolve(); }
    }
  };
}

function setup() {
  const { hmod, fakeModal, React, rt, window: win } = loadClient();
  const hooks = {
    retains: [], releases: [], connects: [], opened: [], archives: [], drafts: {}, fillCalls: [], focusCalls: [], loadOlderCalls: [],
    sentIds: new Set(['sess-existing'])
  };
  const ctx = makeCtx(hooks);
  const store = hmod.__test._store;
  store.snap = { state: seedState(), meta: null, error: '', saveError: '', loaded: true };
  store.saveChain = Promise.resolve();
  store.saveChainPending = 0;
  store.save = () => Promise.resolve();
  return { hmod, fakeModal, React, rt, hooks, ctx, store, window: win };
}

const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const plain = (x) => JSON.parse(JSON.stringify(x));
const nodeOf = (state, id) => {
  for (const d of state.devices || []) {
    for (const p of d.projects || []) {
      const loc = loadClientFindPath(p.roots, id);
      if (loc) return loc.node;
    }
  }
  return null;
};
let loadClientFindPath = () => null;

test('openAiConv switches to the task workspace, marks read, expands ancestors, and carries the task title', () => {
  const { hmod, store } = setup();
  loadClientFindPath = hmod.__test.findPath;
  const task = nodeOf(store.snap.state, 't2');
  task.unread = true;
  hmod.__test.openAiConv(task);
  const req = hmod.__test.getAiConvRequest();
  assert.deepEqual(plain(req), {
    nodeId: 't2', title: '修复浮窗宽度', sessionId: null, dshWorkspaceId: 'ws-1', dshCwd: '/tmp/coderko-todo'
  });
  assert.equal(store.snap.state.activeProjectId, 'p1');
  assert.equal(nodeOf(store.snap.state, 't2').unread, false);
  hmod.__test.closeAiConv();
  assert.equal(hmod.__test.getAiConvRequest(), null);
});

test('official Modal hosts the native conversation factory and seeds the title only for a blank session', async () => {
  const { hmod, fakeModal, rt, hooks, ctx } = setup();
  loadClientFindPath = hmod.__test.findPath;
  const task = nodeOf(hmod.__test._store.snap.state, 't3');
  hmod.__test.openAiConv(task);
  makeRuntime(rt, () => hmod.__test.getAiConvRequest());
  const slotCalls = [];
  const props = {
    ctx,
    SessionProvider: ({ session, children }) => ({ type: 'SessionProvider', props: { session }, children: [children] }),
    renderSlot(name, owner) { slotCalls.push({ name, owner }); return { type: 'ChildSlot', props: owner }; }
  };
  const tree = rt.render(() => hmod.__test.TodoAiConvDialog(props));
  await flush();
  rt.render(() => hmod.__test.TodoAiConvDialog(props));
  const modal = tree;
  assert.equal(modal.type, fakeModal, 'uses the official DSH Modal');
  assert.equal(modal.props.headless, true);
  assert.equal(modal.props.title, '整理待办皮肤');
  assert.equal(modal.props.className, 'dsh-todo-ai-conv');
  assert.equal(typeof modal.props.onClose, 'function');
  assert.deepEqual(plain(hooks.retains), [{
    id: 'sess-blank', opts: { source: 'controllerOperation', facets: { conversation: true } }
  }]);
  assert.deepEqual(plain(hooks.connects), [], 'reuses the existing session');
  assert.deepEqual(plain(hooks.fillCalls), [{ id: 'sess-blank', text: '整理待办皮肤' }], 'blank dialog composer gets the task title');
  assert.ok(hooks.focusCalls.includes('sess-blank'), 'dialog composer receives focus');
  assert.equal(hmod.__test._store.snap.state.pendingDialogSession, undefined, 'an already-linked task needs no pending handshake');
  assert.equal(modal.props.onClose && (modal.props.onClose(), hmod.__test.getAiConvRequest()), null);
});

test('closing the dialog on an unused blank session clears the seeded draft and pending handshake without writing sessionId', async () => {
  const { hmod, rt, hooks, ctx, store, window: win } = setup();
  loadClientFindPath = hmod.__test.findPath;
  const task = nodeOf(store.snap.state, 't2');
  hmod.__test.setAiConvWorkspaces([{ workspaceId: 'ws-1', path: '/tmp/coderko-todo' }]);
  hmod.__test.openAiConv(task);
  makeRuntime(rt, () => hmod.__test.getAiConvRequest());
  const props = {
    ctx,
    SessionProvider: ({ session, children }) => ({ type: 'SessionProvider', props: { session }, children: [children] }),
    renderSlot() { return null; }
  };
  const tree = rt.render(() => hmod.__test.TodoAiConvDialog(props));
  await flush();
  assert.deepEqual(plain(store.snap.state.pendingDialogSession), { sessionId: 'sess-new', nodeId: 't2' });
  assert.equal(nodeOf(store.snap.state, 't2').sessionId, undefined, 'unsent dialog session is never linked to the task');
  const ls = win.localStorage;
  ls.setItem('dsh.conversation.sess-new', JSON.stringify({ draft: '修复浮窗宽度', view: null }));
  tree.props.onClose();
  rt.dispose();
  assert.equal(nodeOf(store.snap.state, 't2').sessionId, undefined, 'blank session is no longer bound to the task');
  assert.equal(nodeOf(store.snap.state, 't2').dialogLinked, undefined);
  assert.equal(store.snap.state.pendingDialogSession, undefined, 'pending handshake is removed when dialog closes unsent');
  assert.deepEqual(plain(hooks.fillCalls), [
    { id: 'sess-new', text: '修复浮窗宽度' },
    { id: 'sess-new', text: '' }
  ], 'title is seeded in the dialog and cleared on unsent close so the official New-Session input stays empty');
  assert.equal(JSON.parse(ls.getItem('dsh.conversation.sess-new')).draft, '', 'official persisted draft is cleared too');
  assert.deepEqual(plain(hooks.archives), ['sess-new'], 'dialog blank session is retired so official New-Session cannot reuse it');
});

test('dialog opens a dedicated fresh session instead of reusing the official New-Session blank', async () => {
  const { hmod, rt, hooks, ctx, store } = setup();
  loadClientFindPath = hmod.__test.findPath;
  const creates = [];
  ctx.sessions.create = async (opts) => { creates.push(opts); return 'sess-fresh'; };
  const task = nodeOf(store.snap.state, 't2');
  hmod.__test.setAiConvWorkspaces([{ workspaceId: 'ws-1', path: '/tmp/coderko-todo' }]);
  hmod.__test.openAiConv(task);
  makeRuntime(rt, () => hmod.__test.getAiConvRequest());
  const props = {
    ctx,
    SessionProvider: ({ session, children }) => ({ type: 'SessionProvider', props: { session }, children: [children] }),
    renderSlot() { return null; }
  };
  rt.render(() => hmod.__test.TodoAiConvDialog(props));
  await flush();
  assert.deepEqual(plain(creates), [{ workspaceId: 'ws-1' }], 'fresh session minted in the task workspace');
  assert.deepEqual(plain(hooks.connects), [], 'connectWorkspace (blank reuse) is not used');
  assert.deepEqual(plain(hooks.retains.map((r) => r.id)), ['sess-fresh']);
  assert.deepEqual(plain(hooks.fillCalls), [{ id: 'sess-fresh', text: '修复浮窗宽度' }]);
  assert.deepEqual(plain(store.snap.state.pendingDialogSession), { sessionId: 'sess-fresh', nodeId: 't2' });
});

test('opening the dialog session in main keeps its draft and does not archive it', async () => {
  const { hmod, rt, hooks, ctx, store } = setup();
  loadClientFindPath = hmod.__test.findPath;
  const task = nodeOf(store.snap.state, 't2');
  hmod.__test.setAiConvWorkspaces([{ workspaceId: 'ws-1', path: '/tmp/coderko-todo' }]);
  hmod.__test.openAiConv(task);
  makeRuntime(rt, () => hmod.__test.getAiConvRequest());
  const props = {
    ctx,
    SessionProvider: ({ session, children }) => ({ type: 'SessionProvider', props: { session }, children: [children] }),
    renderSlot() { return null; }
  };
  rt.render(() => hmod.__test.TodoAiConvDialog(props));
  await flush();
  const tree = rt.render(() => hmod.__test.TodoAiConvDialog(props));
  const buttons = [];
  (function walk(el) {
    if (!el || typeof el !== 'object') return;
    if (Array.isArray(el)) { el.forEach(walk); return; }
    if (el.type === 'button') buttons.push(el);
    (el.children || []).forEach(walk);
  })(tree);
  const openMain = buttons.find((b) => (b.children || []).includes('aiConvOpenMain'));
  assert.ok(openMain, 'the 在主对话打开 button exists');
  openMain.props.onClick();
  rt.dispose();
  assert.deepEqual(plain(hooks.opened), ['sess-new']);
  assert.deepEqual(plain(hooks.archives), [], 'session opened in main is not archived');
  assert.deepEqual(plain(hooks.fillCalls), [{ id: 'sess-new', text: '修复浮窗宽度' }], 'seeded draft is kept');
});

test('closing the dialog after the session has sent a message keeps the task session link', async () => {
  const { hmod, rt, ctx, store, hooks } = setup();
  loadClientFindPath = hmod.__test.findPath;
  const task = nodeOf(store.snap.state, 't3');
  hmod.__test.openAiConv(task);
  makeRuntime(rt, () => hmod.__test.getAiConvRequest());
  const props = {
    ctx,
    SessionProvider: ({ session, children }) => ({ type: 'SessionProvider', props: { session }, children: [children] }),
    renderSlot() { return null; }
  };
  rt.render(() => hmod.__test.TodoAiConvDialog(props));
  await flush();
  ctx.sessions.binding('sess-blank').session.__markSent();
  hmod.__test.closeAiConv();
  rt.dispose();
  assert.equal(nodeOf(store.snap.state, 't3').sessionId, 'sess-blank', 'sent session stays linked');
  assert.equal(nodeOf(store.snap.state, 't3').dialogLinked, undefined);
  assert.deepEqual(plain(hooks.fillCalls), [{ id: 'sess-blank', text: '整理待办皮肤' }], 'no draft clear after a sent message');
});

test('an already-sent session is reused without filling the task title into the composer', async () => {
  const { hmod, rt, hooks, ctx } = setup();
  loadClientFindPath = hmod.__test.findPath;
  const task = nodeOf(hmod.__test._store.snap.state, 't1');
  hmod.__test.openAiConv(task);
  makeRuntime(rt, () => hmod.__test.getAiConvRequest());
  const props = {
    ctx,
    SessionProvider: ({ session, children }) => ({ type: 'SessionProvider', props: { session }, children: [children] }),
    renderSlot() { return null; }
  };
  rt.render(() => hmod.__test.TodoAiConvDialog(props));
  await flush();
  assert.deepEqual(plain(hooks.retains), [{ id: 'sess-existing', opts: { source: 'controllerOperation', facets: { conversation: true } } }]);
  assert.deepEqual(plain(hooks.connects), [], 'reuses the existing session instead of creating a new one');
  assert.deepEqual(plain(hooks.fillCalls), [], 'no title is written into a conversation that already has sent messages');
  assert.deepEqual(plain(hooks.focusCalls), []);
});

test('subtask opens its parent task conversation and prefills the subtask title even when the parent conversation has history', async () => {
  const { hmod, rt, hooks, ctx, store } = setup();
  loadClientFindPath = hmod.__test.findPath;
  const root = nodeOf(store.snap.state, 't1');
  root.subs = [{ id: 's1', title: '子任务甲', done: false, open: false, prio: 0, subs: [] }];
  hmod.__test.openAiConv(nodeOf(store.snap.state, 's1'));
  const req = hmod.__test.getAiConvRequest();
  assert.equal(req.title, '子任务甲');
  assert.equal(req.sessionId, 'sess-existing', 'subtask reuses the linked parent session');
  assert.equal(req.inheritedSession, true, 'marks the request as an inherited parent conversation');
  makeRuntime(rt, () => hmod.__test.getAiConvRequest());
  const props = {
    ctx,
    SessionProvider: ({ session, children }) => ({ type: 'SessionProvider', props: { session }, children: [children] }),
    renderSlot() { return null; }
  };
  rt.render(() => hmod.__test.TodoAiConvDialog(props));
  await flush();
  assert.deepEqual(plain(hooks.retains), [{ id: 'sess-existing', opts: { source: 'controllerOperation', facets: { conversation: true } } }]);
  assert.deepEqual(plain(hooks.connects), [], 'does not create a new session for the subtask');
  assert.deepEqual(plain(hooks.fillCalls), [{ id: 'sess-existing', text: '子任务甲' }],
    'the already-sent parent conversation still receives the subtask title');
  assert.ok(hooks.focusCalls.includes('sess-existing'));
  const tree = rt.render(() => hmod.__test.TodoAiConvDialog(props));
  tree.props.onClose();
  rt.dispose();
  await flush();
  assert.deepEqual(plain(hooks.fillCalls), [
    { id: 'sess-existing', text: '子任务甲' },
    { id: 'sess-existing', text: '' }
  ], 'an unsent close clears the seeded subtask title from the parent composer');
  assert.deepEqual(plain(hooks.archives), [], 'the parent task conversation is never archived');
  assert.equal(nodeOf(store.snap.state, 't1').sessionId, 'sess-existing');
});

test('an edited draft in the inherited parent conversation is not wiped when the dialog closes', async () => {
  const { hmod, rt, hooks, ctx, store } = setup();
  loadClientFindPath = hmod.__test.findPath;
  const root = nodeOf(store.snap.state, 't1');
  root.subs = [{ id: 's1', title: '子任务甲', done: false, open: false, prio: 0, subs: [] }];
  hmod.__test.openAiConv(nodeOf(store.snap.state, 's1'));
  makeRuntime(rt, () => hmod.__test.getAiConvRequest());
  const props = {
    ctx,
    SessionProvider: ({ session, children }) => ({ type: 'SessionProvider', props: { session }, children: [children] }),
    renderSlot() { return null; }
  };
  rt.render(() => hmod.__test.TodoAiConvDialog(props));
  await flush();
  assert.deepEqual(plain(hooks.fillCalls), [{ id: 'sess-existing', text: '子任务甲' }]);
  hooks.drafts['sess-existing'] = '用户改写后的草稿';
  const tree = rt.render(() => hmod.__test.TodoAiConvDialog(props));
  tree.props.onClose();
  rt.dispose();
  await flush();
  assert.equal(hooks.drafts['sess-existing'], '用户改写后的草稿', 'user edits survive closing the inherited dialog');
  assert.deepEqual(plain(hooks.fillCalls), [{ id: 'sess-existing', text: '子任务甲' }], 'no clear is written over the edit');
});

test('nested subtask takes the nearest ancestor sessionId; own sessionId still wins', () => {
  const { hmod, store } = setup();
  const root = nodeOf(store.snap.state, 't1');
  root.subs = [{
    id: 's1', title: '中间任务', done: false, open: true, prio: 0, sessionId: 'sess-blank',
    subs: [{ id: 'g1', title: '孙任务', done: false, open: false, prio: 0, subs: [] }]
  }, {
    id: 's2', title: '自带会话的子任务', done: false, open: false, prio: 0, sessionId: 'sess-blank', subs: []
  }];
  hmod.__test.openAiConv(nodeOf(store.snap.state, 'g1'));
  const nested = hmod.__test.getAiConvRequest();
  assert.equal(nested.sessionId, 'sess-blank', 'nearest linked ancestor wins over the root');
  assert.equal(nested.inheritedSession, true);
  hmod.__test.closeAiConv();
  hmod.__test.openAiConv(nodeOf(store.snap.state, 's2'));
  const own = hmod.__test.getAiConvRequest();
  assert.equal(own.sessionId, 'sess-blank', 'a subtask with its own sessionId opens its own conversation');
  assert.equal(own.inheritedSession, undefined, 'own session is not treated as inherited');
  hmod.__test.closeAiConv();
});

test('subtask without any linked ancestor still opens a fresh dialog session with a pending handshake', async () => {
  const { hmod, rt, hooks, ctx, store } = setup();
  loadClientFindPath = hmod.__test.findPath;
  const root = nodeOf(store.snap.state, 't2');
  root.subs = [{ id: 's1', title: '无关联子任务', done: false, open: false, prio: 0, subs: [] }];
  hmod.__test.setAiConvWorkspaces([{ workspaceId: 'ws-1', path: '/tmp/coderko-todo' }]);
  hmod.__test.openAiConv(nodeOf(store.snap.state, 's1'));
  const req = hmod.__test.getAiConvRequest();
  assert.equal(req.sessionId, null);
  assert.equal(req.inheritedSession, undefined);
  makeRuntime(rt, () => hmod.__test.getAiConvRequest());
  const props = {
    ctx,
    SessionProvider: ({ session, children }) => ({ type: 'SessionProvider', props: { session }, children: [children] }),
    renderSlot() { return null; }
  };
  rt.render(() => hmod.__test.TodoAiConvDialog(props));
  await flush();
  assert.deepEqual(plain(hooks.connects), ['ws-1']);
  assert.deepEqual(plain(hooks.fillCalls), [{ id: 'sess-new', text: '无关联子任务' }]);
  assert.deepEqual(plain(store.snap.state.pendingDialogSession), { sessionId: 'sess-new', nodeId: 's1' });
});

test('dialog mounts the native conversation right after session ready, before older history finishes', async () => {
  const { hmod, rt, ctx } = setup();
  loadClientFindPath = hmod.__test.findPath;
  // Older-page fetch never resolves: the native conversation must already be mounted.
  ctx.sessions.binding('sess-existing').session.loadOlder = () => new Promise(() => {});
  const task = nodeOf(hmod.__test._store.snap.state, 't1');
  hmod.__test.openAiConv(task);
  makeRuntime(rt, () => hmod.__test.getAiConvRequest());
  const props = {
    ctx,
    SessionProvider: ({ session, children }) => ({ type: 'SessionProvider', props: { session }, children: [children] }),
    renderSlot() { return null; }
  };
  rt.render(() => hmod.__test.TodoAiConvDialog(props));
  await flush();
  const tree = rt.render(() => hmod.__test.TodoAiConvDialog(props));
  let providers = 0;
  (function walk(el) {
    if (!el || typeof el !== 'object') return;
    if (el.props && el.props.session && el.props.session.sessionId === 'sess-existing') providers += 1;
    (el.children || []).forEach(walk);
  })(tree);
  assert.equal(providers, 1, 'native conversation is mounted while older history is still loading');
});

test('background history load prefers the official loadThrough jump loader', async () => {
  const { hmod, rt, ctx, hooks } = setup();
  loadClientFindPath = hmod.__test.findPath;
  const session = ctx.sessions.binding('sess-existing').session;
  const through = [];
  session.loadThrough = async (seq) => { through.push(seq); session.__setHasMore(false); };
  const task = nodeOf(hmod.__test._store.snap.state, 't1');
  hmod.__test.openAiConv(task);
  makeRuntime(rt, () => hmod.__test.getAiConvRequest());
  const props = {
    ctx,
    SessionProvider: ({ session: s, children }) => ({ type: 'SessionProvider', props: { session: s }, children: [children] }),
    renderSlot() { return null; }
  };
  rt.render(() => hmod.__test.TodoAiConvDialog(props));
  await flush();
  rt.render(() => hmod.__test.TodoAiConvDialog(props));
  assert.deepEqual(plain(through), [0], 'loadThrough(0) pulls all older pages in one coalesced pass');
  assert.deepEqual(plain(hooks.loadOlderCalls), [], 'no per-page loadOlder loop when the jump loader finished');
});

test('task without a session opens a blank DSH session with a pending handshake, and seeds the dialog composer', async () => {
  const { hmod, rt, hooks, ctx, store } = setup();
  loadClientFindPath = hmod.__test.findPath;
  const task = nodeOf(store.snap.state, 't2');
  hmod.__test.setAiConvWorkspaces([{ workspaceId: 'ws-1', path: '/tmp/coderko-todo' }]);
  hmod.__test.openAiConv(task);
  makeRuntime(rt, () => hmod.__test.getAiConvRequest());
  const props = {
    ctx,
    SessionProvider: ({ session, children }) => ({ type: 'SessionProvider', props: { session }, children: [children] }),
    renderSlot() { return null; }
  };
  rt.render(() => hmod.__test.TodoAiConvDialog(props));
  await flush();
  rt.render(() => hmod.__test.TodoAiConvDialog(props));
  assert.deepEqual(plain(hooks.connects), ['ws-1'], 'uses the task workspace dshWorkspaceId');
  assert.deepEqual(plain(hooks.retains), [{
    id: 'sess-new', opts: { source: 'controllerOperation', facets: { conversation: true } }
  }]);
  assert.deepEqual(plain(hooks.fillCalls), [{ id: 'sess-new', text: '修复浮窗宽度' }]);
  assert.equal(nodeOf(store.snap.state, 't2').sessionId, undefined, 'no association before the first sent message');
  assert.deepEqual(plain(store.snap.state.pendingDialogSession), { sessionId: 'sess-new', nodeId: 't2' });
  assert.deepEqual(plain(hooks.loadOlderCalls), [], 'blank session has no older history to load');
  // Reopening the same unsent task still has no durable link; DSH's own
  // connectWorkspace reuses the blank session instead of creating another.
  hmod.__test.openAiConv(nodeOf(store.snap.state, 't2'));
  rt.render(() => hmod.__test.TodoAiConvDialog(props));
  await flush();
  assert.equal(nodeOf(store.snap.state, 't2').sessionId, undefined, 'still unlinked without a sent message');
  assert.equal(hooks.connects.length, 1, 'no duplicate connect on reopening the same unsent task');
});

test('AiConvEmbedded renders the official conversation.content factory with the task headline', () => {
  const { hmod, rt } = setup();
  makeRuntime(rt, () => null);
  let call = null;
  const out = rt.render(() => hmod.__test.AiConvEmbedded({
    sessionId: 'sess-existing',
    useSession: (sel) => sel({ blank: true, awaitingFirstTurn: false, running: false, promptAttempted: false, openState: 'open' }),
    useConversation: (sel) => sel({ activeTargets: new Set() }),
    useSessions: (sel) => sel({ byId: {} }),
    renderFactorySlot(name, input, options) { call = { name, input, options }; return { type: 'Factory' }; },
    headline: '把插件推送到远端',
    onWorkspaceSelected() {}
  }));
  assert.equal(out.type, 'Factory');
  assert.equal(call.name, 'conversation.content');
  assert.equal(call.input.variant, 'embedded', 'official embedded layout pins the composer to the bottom');
  assert.equal(call.input.phase, 'active', 'dialog always uses the active transcript + bottom-floating composer layout');
  assert.equal(call.input.hero, false, 'no centered New-Session hero inside the dialog');
  assert.equal(call.input.headline, '把插件推送到远端');
  assert.equal(typeof call.options.slots.views, 'function');
  assert.equal(typeof call.options.slots.widthControls, 'function');
});

test('aiConvWorkspaceIdFor matches by id then path, then falls back to the first workspace', () => {
  const { hmod } = setup();
  const workspaces = [
    { workspaceId: 'ws-a', path: '/a' },
    { workspaceId: 'ws-b', path: '/b' }
  ];
  assert.equal(hmod.__test.aiConvWorkspaceIdFor({ dshWorkspaceId: 'ws-b', dshCwd: '/a' }, workspaces), 'ws-b');
  assert.equal(hmod.__test.aiConvWorkspaceIdFor({ dshWorkspaceId: 'gone', dshCwd: '/a' }, workspaces), 'ws-a');
  assert.equal(hmod.__test.aiConvWorkspaceIdFor({ dshWorkspaceId: '', dshCwd: '' }, workspaces), 'ws-a');
  assert.equal(hmod.__test.aiConvWorkspaceIdFor({ dshWorkspaceId: '', dshCwd: '' }, []), '');
});

test('aiConvSessionHasSent follows DSH blank state and durable user events', () => {
  const { hmod, ctx } = setup();
  assert.equal(hmod.__test.aiConvSessionHasSent(ctx, 'sess-existing'), true, 'a sent session has blank=false and a user/message event');
  assert.equal(hmod.__test.aiConvSessionHasSent(ctx, 'sess-blank'), false, 'a blank session has no sent messages');
  // A list summary may not have synced the blank bit yet; the event window still tells us.
  ctx.sessions.binding('sess-blank').state.sent = true;
  assert.equal(hmod.__test.aiConvSessionHasSent(ctx, 'sess-blank'), true);
});

test('dialog todo sits at the top via a dialog-variant dock, and hides the official slot dock only inside the dialog', async () => {
  const { hmod, rt, ctx, store } = setup();
  loadClientFindPath = hmod.__test.findPath;
  const task = nodeOf(store.snap.state, 't3');
  hmod.__test.openAiConv(task);
  makeRuntime(rt, () => hmod.__test.getAiConvRequest());
  const props = {
    ctx,
    SessionProvider: ({ session, children }) => ({ type: 'SessionProvider', props: { session }, children: [children] }),
    renderSlot() { return { type: 'OfficialContent' }; }
  };
  const tree = rt.render(() => hmod.__test.TodoAiConvDialog(props));
  await flush();
  const rendered = rt.render(() => hmod.__test.TodoAiConvDialog(props));
  const kids = rendered.children || [];
  const topIdx = kids.findIndex((el) => el && el.type === hmod.__test.TodoDock && el.props.variant === 'dialog');
  const contentIdx = kids.findIndex((el) => el && typeof el === 'object' && el.props && el.props.className === 'dsh-todo-ai-body');
  assert.ok(topIdx >= 0, 'dialog renders its own TodoDock at the top');
  assert.equal(kids[topIdx].props.sessionId, 'sess-blank');
  assert.ok(contentIdx > topIdx, 'top todo precedes the official conversation body');
  const styleEl = kids.find((el) => el && el.type === 'style' && /dsh-todo-dock-dialog/.test(String((el.children || []).join(''))));
  const css = String((styleEl && (styleEl.children || []).join('')) || '');
  assert.match(css, /\.dsh-todo-ai-conv \.dsh-todo-ai-content \.dsh-todo-dock\{display:none!important\}/,
    'official conversation.input.dock is hidden only inside the dialog, leaving the main page untouched');
  assert.match(css, /white-space:pre-wrap/, 'multiline task titles keep their line breaks');
  assert.ok(tree, 'initial tree rendered');
});
