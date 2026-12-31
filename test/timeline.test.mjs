import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  apply, seedState, normalizeState, applyChatMessage,
  isTitleLocked, collectSubtaskTitles,
  selectTimelineTree, timelineTaskForest, applyTimelineTree,
  isMeaninglessUserMessage
} from '../index.js';

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-todo-timeline-test-'));
}

function linkedState() {
  const state = seedState();
  applyChatMessage(state, { sessionId: 's1', text: '发布页改版', cwd: '/tmp/timeline-workspace' });
  applyChatMessage(state, { sessionId: 's1', text: '对齐文案', cwd: '/tmp/timeline-workspace' });
  return { state, root: rootOf(state, 's1') };
}

function rootOf(state, sessionId) {
  for (const dev of state.devices || []) {
    for (const proj of dev.projects || []) {
      for (const root of proj.roots || []) {
        if (root && root.sessionId === sessionId) return root;
      }
    }
  }
  return null;
}

function makeTree(overrides = {}) {
  return {
    id: 'tree-1',
    title: '发布页改版上线',
    tasks: [
      { id: 't1', parent: null, title: '对齐文案', status: 'active' },
      { id: 't2', parent: null, title: '回归测试', status: 'pending' },
      { id: 't3', parent: 't2', title: '检查移动端', status: 'pending' },
      { id: 't4', parent: 't3', title: '检查深色模式', status: 'pending' },
      { id: 't5', parent: null, title: '废弃项', status: 'retired' }
    ],
    ...overrides
  };
}

test('rule-created session task titles are auto-owned; legacy/unknown titles are locked', () => {
  const { root } = linkedState();
  assert.equal(root.title, '发布页改版');
  assert.equal(root.titleSource, 'auto');
  assert.equal(isTitleLocked(root), false);
  assert.deepEqual(root.subs.map((s) => s.titleSource), ['auto']);

  assert.equal(isTitleLocked({ id: 'x', title: '旧任务' }), true);
  assert.equal(isTitleLocked({ id: 'x', title: '旧的', titleSource: 'auto' }), false);
  assert.equal(isTitleLocked({ id: 'x', title: 'AI 的', titleSource: 'ai' }), false);
  assert.equal(isTitleLocked({ id: 'x', title: '时间线', titleSource: 'timeline' }), false);
  assert.equal(isTitleLocked({ id: 'x', title: '我的', titleSource: 'user' }), true);
});

test('normalizeState preserves titleSource and rejects unknown values', () => {
  const n = normalizeState({
    devices: [{ id: 'local', name: 'L', kind: 'local', projects: [{ id: 'p', name: 'P', roots: [
      { id: 'u', title: '我的', titleSource: 'user', subs: [] },
      { id: 'a', title: '模型', titleSource: 'ai', subs: [] },
      { id: 'o', title: '规则', titleSource: 'auto', subs: [] },
      { id: 'tl', title: '时间线', titleSource: 'timeline', subs: [] },
      { id: 'bogus', title: '随便', titleSource: 'bogus', subs: [] }
    ], trash: [] }] }]
  });
  const roots = n.devices[0].projects[0].roots;
  assert.deepEqual(roots.map((r) => r.titleSource), ['user', 'ai', 'auto', 'timeline', undefined]);
  assert.equal(isTitleLocked(roots[3]), false);
  assert.equal(isTitleLocked(roots[4]), true);
});

test('selectTimelineTree picks the active tree, falls back to newest, and ignores empty views', () => {
  const a = { id: 'a', title: 'A', tasks: [] };
  const b = { id: 'b', title: 'B', tasks: [] };
  assert.equal(selectTimelineTree(null), null);
  assert.equal(selectTimelineTree({ trees: [] }), null);
  assert.equal(selectTimelineTree({ trees: [a, b], activeTreeId: 'b' }), b);
  assert.equal(selectTimelineTree({ trees: [a, b], activeTreeId: 'missing' }), b);
  assert.equal(selectTimelineTree({ trees: [a, { id: 'c', title: '  ', tasks: [] }] }), a);
});

test('timelineTaskForest preserves parent hierarchy, skips retired tasks and guards cycles', () => {
  const forest = timelineTaskForest([
    { id: '1', parent: null, title: '一', status: 'active' },
    { id: '2', parent: '1', title: '二', status: 'pending' },
    { id: '3', parent: '2', title: '三', status: 'pending' },
    { id: 'ghost', parent: 'missing', title: '孤立', status: 'pending' },
    { id: 'r', parent: null, title: '废弃', status: 'retired' },
    { id: 'blank', parent: null, title: '   ', status: 'active' }
  ]);
  assert.equal(forest.length, 1);
  assert.equal(forest[0].title, '一');
  assert.equal(forest[0].subs[0].title, '二');
  assert.equal(forest[0].subs[0].subs[0].title, '三');

  const cyclic = timelineTaskForest([
    { id: 'a', parent: 'b', title: 'A', status: 'active' },
    { id: 'b', parent: 'a', title: 'B', status: 'active' }
  ]);
  assert.deepEqual(cyclic, []);
});

test('applyTimelineTree uses tree title for the root and nests task titles as subtasks', () => {
  const { state, root } = linkedState();
  assert.equal(applyTimelineTree(state, { sessionId: 's1', tree: makeTree() }), true);
  assert.equal(root.title, '发布页改版上线');
  assert.equal(root.titleSource, 'timeline');
  assert.deepEqual(root.subs.map((s) => s.title), ['对齐文案', '回归测试']);
  assert.equal(root.subs[0].titleSource, 'auto', 'existing subtasks are never rewritten');
  assert.deepEqual(root.subs[1].subs.map((s) => s.title), ['检查移动端']);
  assert.equal(root.subs[1].subs[0].titleSource, 'timeline');
  assert.deepEqual(root.subs[1].subs[0].subs.map((s) => s.title), ['检查深色模式']);
  assert.equal(root.conv.length, 2, 'conversation is untouched');
  assert.ok(!collectSubtaskTitles(root).includes('废弃项'));

  // Repeat sync with the same tree is a no-op (deduplicated by title).
  assert.equal(applyTimelineTree(state, { sessionId: 's1', tree: makeTree() }), false);
  assert.deepEqual(root.subs.map((s) => s.title), ['对齐文案', '回归测试']);
});

test('applyTimelineTree updates the root title when Timeline changes, and appends new subtasks', () => {
  const { state, root } = linkedState();
  applyTimelineTree(state, { sessionId: 's1', tree: makeTree() });
  root.subs[1].done = true;
  root.subs[1].prio = 3;
  const changed = applyTimelineTree(state, { sessionId: 's1', tree: makeTree({
    title: '发布页改版上线（二期）',
    tasks: makeTree().tasks.concat({ id: 't6', parent: null, title: '灰度发布', status: 'active' })
  }) });
  assert.equal(changed, true);
  assert.equal(root.title, '发布页改版上线（二期）');
  assert.equal(root.titleSource, 'timeline');
  assert.equal(root.subs[1].done, true, 'existing completion is preserved');
  assert.equal(root.subs[1].prio, 3, 'existing priority is preserved');
  assert.equal(root.subs.at(-1).title, '灰度发布');
});

test('applyTimelineTree never overwrites a user-locked title but still appends subtasks', () => {
  const { state, root } = linkedState();
  root.title = '我自己定的标题';
  root.titleSource = 'user';
  const changed = applyTimelineTree(state, { sessionId: 's1', tree: makeTree() });
  assert.equal(changed, true);
  assert.equal(root.title, '我自己定的标题');
  assert.equal(root.titleSource, 'user');
  assert.deepEqual(root.subs.map((s) => s.title), ['对齐文案', '回归测试']);

  root.titleSource = undefined;
  assert.equal(applyTimelineTree(state, { sessionId: 's1', tree: makeTree({ title: '再改一次' }) }), false);
  assert.equal(root.title, '我自己定的标题');
});

test('applyTimelineTree drops results for a deleted root and caps appended subtasks', () => {
  const { state, root } = linkedState();
  const dev = state.devices.find((d) => d.id === state.activeDeviceId);
  const proj = dev.projects.find((p) => p.dshCwd === '/tmp/timeline-workspace');
  proj.roots = proj.roots.filter((r) => r.id !== root.id);
  const before = JSON.stringify(state);
  assert.equal(applyTimelineTree(state, { sessionId: 's1', tree: makeTree() }), false);
  assert.equal(JSON.stringify(state), before);

  const { state: s2, root: r2 } = linkedState();
  applyTimelineTree(s2, { sessionId: 's1', tree: makeTree({
    tasks: Array.from({ length: 150 }, (_, i) => ({ id: 'x' + i, parent: null, title: '任务' + i, status: 'pending' }))
  }) });
  assert.equal(r2.subs.filter((s) => s.titleSource === 'timeline').length, 100, 'appended subtasks are bounded');
});

// --- Host integration harness ----------------------------------------------

function makeCtx(services = {}) {
  const listeners = {};
  let route = null;
  const ctx = {
    get(name) {
      if (Object.prototype.hasOwnProperty.call(services, name)) return services[name];
      if (name === 'webServer') return { register(r) { route = r; return () => { route = null; }; } };
      return undefined;
    },
    on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); return () => {}; },
    effect(fn) { return fn(); },
    emit(ev, payload) { for (const fn of listeners[ev] || []) fn(payload); },
    route() { return route; }
  };
  return ctx;
}

const sessionsService = {
  get(id) {
    if (id !== 's1') return null;
    return { header: { cwd: '/tmp/timeline-workspace' } };
  }
};

function makeProjections(view) {
  const listeners = [];
  return {
    view,
    listeners,
    getProjections() { return { values: { timeline: this.view } }; },
    onChanged(fn) { listeners.push(fn); return () => {}; },
    emit(session, key, value) {
      if (value !== undefined) this.view = value;
      for (const fn of listeners) fn(session, key, value ?? this.view, 1);
    }
  };
}

function emitUser(ctx, sessionId, text) {
  ctx.emit('agent/inbox/inserted', {
    agent: { id: sessionId },
    message: { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] }
  });
}

async function apiGetState(ctx) {
  const route = ctx.route();
  const res = {
    headersSent: false,
    writeHead(status) { this.status = status; this.headersSent = true; },
    end(payload) { this.body = payload; }
  };
  await route.handler({ url: '/api/dsh-todo/state', method: 'GET' }, res);
  return JSON.parse(res.body);
}

async function waitForState(dir, predicate, timeoutMs = 1500) {
  const file = path.join(dir, 'state.json');
  const started = Date.now();
  for (;;) {
    let state = null;
    try { state = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* not written yet */ }
    if (state && predicate(state)) return state;
    if (Date.now() - started > timeoutMs) throw new Error('timed out waiting for state: ' + JSON.stringify(state).slice(0, 400));
    await new Promise((r) => setTimeout(r, 10));
  }
}

test('timeline projection changes sync tree title and subtasks into the linked todo root', async () => {
  const dir = tmpDir();
  const projections = makeProjections({ trees: [], activeTreeId: null });
  const llm = { prepareCall() { throw new Error('LLM must not be called for timeline titles'); } };
  const ctx = makeCtx({ sessions: sessionsService, sessionProjections: projections, llm });
  apply(ctx, { dataDir: dir });
  emitUser(ctx, 's1', '发布页改版');
  emitUser(ctx, 's1', '对齐文案');
  await waitForState(dir, (s) => rootOf(s, 's1') && rootOf(s, 's1').conv.length === 2);

  projections.emit({ id: 's1' }, 'timeline', { trees: [makeTree()], activeTreeId: 'tree-1' });
  const state = await waitForState(dir, (s) => rootOf(s, 's1') && rootOf(s, 's1').title === '发布页改版上线');
  const root = rootOf(state, 's1');
  assert.equal(root.titleSource, 'timeline');
  assert.deepEqual(root.subs.map((s) => s.title), ['对齐文案', '回归测试']);
  assert.equal(root.subs[1].subs[0].title, '检查移动端');
  assert.equal(root.subs[1].subs[0].subs[0].title, '检查深色模式');

  // Later Timeline updates only append new titles.
  projections.emit({ id: 's1' }, 'timeline', { trees: [makeTree({
    title: '发布页改版上线（二期）',
    tasks: makeTree().tasks.concat({ id: 't7', parent: null, title: '灰度发布', status: 'active' })
  })], activeTreeId: 'tree-1' });
  const updated = await waitForState(dir, (s) => rootOf(s, 's1').title === '发布页改版上线（二期）');
  assert.deepEqual(rootOf(updated, 's1').subs.map((s) => s.title), ['对齐文案', '回归测试', '灰度发布']);
});

test('an existing Timeline tree is applied on the first user message without any model call', async () => {
  const dir = tmpDir();
  const projections = makeProjections({ trees: [makeTree()], activeTreeId: 'tree-1' });
  const llm = { prepareCall() { throw new Error('LLM must not be called'); } };
  const ctx = makeCtx({ sessions: sessionsService, sessionProjections: projections, llm });
  apply(ctx, { dataDir: dir });
  emitUser(ctx, 's1', '发布页改版');
  const state = await waitForState(dir, (s) => rootOf(s, 's1') && rootOf(s, 's1').title === '发布页改版上线');
  assert.equal(rootOf(state, 's1').titleSource, 'timeline');
  assert.deepEqual(rootOf(state, 's1').subs.map((s) => s.title), ['对齐文案', '回归测试']);
});

test('auto-link disabled leaves both rule and Timeline titles untouched', async () => {
  const dir = tmpDir();
  const projections = makeProjections({ trees: [makeTree()], activeTreeId: 'tree-1' });
  const ctx = makeCtx({ sessions: sessionsService, sessionProjections: projections });
  apply(ctx, { dataDir: dir });
  const state = ctx.get('webServer');
  assert.ok(state);
  // Toggle autoLink off via the persisted state before any message.
  const file = path.join(dir, 'state.json');
  const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
  stored.autoLink = false;
  fs.writeFileSync(file, JSON.stringify(stored));

  const second = makeCtx({ sessions: sessionsService, sessionProjections: projections });
  apply(second, { dataDir: dir });
  emitUser(second, 's1', '发布页改版');
  projections.emit({ id: 's1' }, 'timeline', { trees: [makeTree()], activeTreeId: 'tree-1' });
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(rootOf(JSON.parse(fs.readFileSync(file, 'utf8')), 's1'), null);
});

test('auto-link ignores system-injected user-role messages and only tracks real prompts', async () => {
  const dir = tmpDir();
  const ctx = makeCtx({ sessions: sessionsService, sessionProjections: makeProjections({ trees: [], activeTreeId: null }) });
  apply(ctx, { dataDir: dir });
  ctx.emit('agent/inbox/inserted', {
    agent: { id: 's1' },
    message: {
      role: 'user',
      source: { kind: 'user-approval' },
      content: [{ type: 'text', text: 'The user changed the approval policy.' }]
    }
  });
  ctx.emit('agent/inbox/inserted', {
    agent: { id: 's1' },
    message: {
      role: 'user',
      source: { kind: 'time-context' },
      content: [{ type: 'text', text: '<system-reminder>\nTime sampled while preparing turn 1\n</system-reminder>' }]
    }
  });
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(rootOf(JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')), 's1'), null);
  emitUser(ctx, 's1', '真实的用户需求');
  const state = await waitForState(dir, (s) => !!rootOf(s, 's1'));
  assert.equal(rootOf(state, 's1').title, '真实的用户需求');
});

test('R-3 meaningless-message filter: blanks, punctuation/emoji and exact acknowledgements are skipped', () => {
  const skipped = [
    '', '   \n\t ', '\u200B\uFEFF\u200D',
    '...', '!!!', '???', '---', '👍', '😀😀', '🎉✨', '「……」', '＋＋＋',
    '好', '好的', '好嘞', '行', '可以', '嗯', '嗯嗯', '收到', '明白', '知道了',
    '谢谢', '感谢', '多谢', '辛苦了', 'ok', 'okay', 'yes', 'yep', 'thanks',
    'thank you', 'got it', 'sure', '+1',
    '好的！', '「OK」', 'Thanks!', 'THANK YOU.', '+1!', ' 嗯嗯~\n', '收到。'
  ];
  for (const text of skipped) {
    assert.equal(isMeaninglessUserMessage(text), true, 'should skip: ' + JSON.stringify(text));
  }
  const kept = [
    '修一下', '继续', '好的，帮我改一下', '好啊', '收到👍', 'ok let us start',
    '# 再补一项\n- 子项A', '配置代理修复GitHub连接超时', '1', '+1 顺便修一下'
  ];
  for (const text of kept) {
    assert.equal(isMeaninglessUserMessage(text), false, 'should keep: ' + JSON.stringify(text));
  }
});

test('meaningless messages do not change GET /api/dsh-todo/state; short instructions still create tasks', async () => {
  const dir = tmpDir();
  const ctx = makeCtx({ sessions: sessionsService, sessionProjections: makeProjections({ trees: [], activeTreeId: null }) });
  apply(ctx, { dataDir: dir });
  const before = await apiGetState(ctx);
  for (const text of ['', '   ', '😀', '...', '好的！', '「OK」', 'Thanks!', '嗯嗯', '收到。', '+1', 'thank you.']) {
    emitUser(ctx, 's1', text);
  }
  await new Promise((r) => setTimeout(r, 80));
  assert.deepEqual(await apiGetState(ctx), before, 'state API is byte-for-byte identical after skipped messages');
  emitUser(ctx, 's1', '修一下');
  const state = await waitForState(dir, (s) => !!rootOf(s, 's1'));
  assert.equal(rootOf(state, 's1').title, '修一下');
});
