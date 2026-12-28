import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeState, seedState, stripDemoData, createStore, dataDirectory, splitUserMessage, messageText, applyChatMessage, reconcileWorkspaceTodos, sanitizeWorkspaceIcon, workspaceDirectory } from '../index.js';

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-todo-test-'));
}

test('seed state has only the real local machine, no fabricated demo data', () => {
  const s = seedState();
  const n = normalizeState(s);
  assert.equal(n.schema, 2);
  assert.equal(n.devices.length, 1, 'only the real local device');
  const dev = n.devices[0];
  assert.equal(dev.id, 'local');
  assert.equal(dev.kind, 'local');
  assert.equal(dev.online, true);
  assert.ok(dev.name.includes(os.hostname()), 'real hostname, not a made-up machine name');
  assert.deepEqual(dev.projects, [], 'no demo workspaces');
  assert.equal(n.activeProjectId, null);
  assert.equal(typeof n.updatedAt, 'number');
  const json = JSON.stringify(s);
  assert.ok(!json.includes('MacBook Pro') && !json.includes('seed-drag') && !json.includes('办公室台式机'));
});

test('persisted demo devices/workspaces are stripped once; real and user data kept', () => {
  const raw = {
    schema: 2,
    devices: [
      { id: 'local', name: '本机 · Mac.lan', kind: 'local', online: true, projects: [
        { id: 'p-default', name: '默认工作区', roots: [{ id: 'seed-drag', title: 'demo', subs: [] }], trash: [] },
        { id: 'p-web', name: '官网改版', roots: [{ id: 'w1', subs: [] }], trash: [] },
        { id: 'mine', name: '我的工作区', roots: [{ id: 'u1', title: '我的任务', subs: [] }], trash: [] },
        { id: 'real-ws', name: 'coderko-todo', dshCwd: '/tmp/real', roots: [], trash: [] }
      ] },
      { id: 'office', name: '办公室台式机', kind: 'remote', online: true, projects: [{ id: 'o-crm', roots: [{ id: 'c1' }], trash: [] }] },
      { id: 'home', name: '家里笔记本', kind: 'remote', online: false, projects: [] }
    ],
    activeDeviceId: 'local', activeProjectId: 'p-default'
  };
  const n = normalizeState(raw);
  assert.equal(n.devices.length, 1, 'demo devices removed');
  assert.deepEqual(n.devices[0].projects.map((p) => p.id), ['mine', 'real-ws']);
  assert.equal(n.activeProjectId, 'mine');
  assert.equal(n.demoStripped, true);
  assert.equal(stripDemoData(n), n, 'second pass is a no-op');
  const again = normalizeState(n);
  assert.equal(again.devices[0].projects.length, 2);

  // A demo workspace the user actually edited is kept, not thrown away.
  const edited = normalizeState({ schema: 2, devices: [{ id: 'local', name: 'L', kind: 'local', projects: [
    { id: 'p-default', name: '默认工作区', roots: [{ id: 'seed-drag', subs: [] }, { id: 'my-task', title: '我加的', subs: [] }], trash: [] }
  ] }], activeDeviceId: 'local', activeProjectId: 'p-default' });
  assert.equal(edited.devices[0].projects.length, 1, 'user-added task keeps its workspace');
});

test('normalizeState rejects malformed input', () => {
  assert.throws(() => normalizeState(null));
  assert.throws(() => normalizeState({ roots: [{ id: 'a' }, { id: 'a' }] }), /duplicate/);
  assert.throws(() => normalizeState({ roots: [{ id: 'a', title: 'x', subs: [{ id: 'b' }, { id: 'b' }] }] }), /duplicate/);
  assert.throws(() => normalizeState({ roots: [{ title: 'no id' }] }), /id is missing/);
});

test('workspace icons survive normalize/save only as bounded raster data URLs', () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  assert.equal(sanitizeWorkspaceIcon(png), png);
  assert.equal(sanitizeWorkspaceIcon('data:image/svg+xml;base64,PHN2Zz4='), '', 'SVG markup is never persisted');
  assert.equal(sanitizeWorkspaceIcon('javascript:alert(1)'), '');
  assert.equal(sanitizeWorkspaceIcon('data:image/png;base64,' + 'A'.repeat(96 * 1024)), '', 'oversized icon rejected');

  const raw = { schema: 2, devices: [{ id: 'local', name: 'L', kind: 'local', projects: [
    { id: 'p1', name: 'A', icon: png, roots: [], trash: [] },
    { id: 'p2', name: 'B', icon: 'data:image/svg+xml;base64,PHN2Zz4=', roots: [], trash: [] },
    { id: 'p3', name: 'C', icon: 'not-an-icon', roots: [], trash: [] },
    { id: 'p4', name: 'D', roots: [], trash: [] }
  ] }], activeDeviceId: 'local', activeProjectId: 'p1' };
  const n = normalizeState(raw);
  assert.equal(n.devices[0].projects[0].icon, png, 'a valid icon round-trips through state normalization');
  for (const p of n.devices[0].projects.slice(1)) assert.equal('icon' in p, false, 'invalid/missing icons are dropped');

  const dir = tmpDir();
  const store = createStore({ dataDir: dir });
  store.save(n);
  const disk = JSON.parse(fs.readFileSync(store.file, 'utf8'));
  assert.equal(disk.devices[0].projects[0].icon, png, 'the icon is written to state.json');
  const reloaded = createStore({ dataDir: dir });
  assert.equal(reloaded.get().devices[0].projects[0].icon, png, 'the icon is kept after reload');
});

test('createStore seeds an empty real state, saves and reloads', () => {
  const dir = tmpDir();
  const store = createStore({ dataDir: dir });
  assert.equal(store.file, path.join(dir, 'state.json'));
  assert.ok(fs.existsSync(store.file));
  assert.equal(store.get().devices[0].projects.length, 0, 'no fabricated workspaces on first run');

  const next = normalizeState(store.get());
  next.devices[0].projects = [{ id: 'p1', name: '我的工作区', roots: [{ id: 'one', title: '唯一任务', done: false, open: true, prio: 0, subs: [] }], trash: [] }];
  next.activeProjectId = 'p1';
  store.save(next);
  assert.equal(store.get().devices[0].projects[0].roots[0].title, '唯一任务');

  const again = createStore({ dataDir: dir });
  assert.equal(again.get().devices[0].projects[0].roots.length, 1);
  assert.equal(again.get().devices[0].projects[0].roots[0].id, 'one');
});

test('save rejects bad state without corrupting the file', () => {
  const dir = tmpDir();
  const store = createStore({ dataDir: dir });
  const before = fs.readFileSync(store.file, 'utf8');
  assert.throws(() => store.save({ roots: [{ id: 'a' }, { id: 'a' }] }));
  assert.equal(fs.readFileSync(store.file, 'utf8'), before);
});

test('dataDirectory honours config.dataDir and DSH_HOME', () => {
  const old = process.env.DSH_HOME;
  try {
    process.env.DSH_HOME = '/tmp/example-dsh-home';
    assert.equal(dataDirectory({}), path.join('/tmp/example-dsh-home', 'dsh-todo'));
    assert.equal(dataDirectory({ dataDir: '/tmp/custom-todo' }), '/tmp/custom-todo');
  } finally {
    if (old === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = old;
  }
});

test('schema 1 state migrates its real tasks into a workspace of the local device', () => {
  const old = { schema: 1, roots: [{ id: 'a', title: '旧任务', done: false, open: true, prio: 0, subs: [] }], trash: [] };
  const n = normalizeState(old);
  assert.equal(n.schema, 2);
  assert.equal(n.activeDeviceId, 'local');
  assert.equal(n.activeProjectId, 'p-legacy');
  const proj = n.devices[0].projects[0];
  assert.equal(proj.roots.length, 1);
  assert.equal(proj.roots[0].title, '旧任务');
  assert.equal(n.devices.length, 1, 'no demo devices injected during migration');
});

test('normalizeNode keeps prototype fields: unread, status, conv, reminder, draft', () => {
  const n = normalizeState({ devices: [{ id: 'd', name: 'D', projects: [{ id: 'p', name: 'P', roots: [{
    id: 'a', title: 'T', unread: true, status: 'failed', remindAt: 123, remindRepeat: 'weekly', remindDays: [1, 3, 5],
    conv: [{ role: 'user', text: 'hi' }, { role: 'assistant', text: 'hello' }], draft: 'wip'
  }] }] }] });
  const node = n.devices[0].projects[0].roots[0];
  assert.equal(node.unread, true);
  assert.equal(node.status, 'failed');
  assert.equal(node.remindAt, 123);
  assert.equal(node.remindRepeat, 'weekly');
  assert.deepEqual(node.remindDays, [1, 3, 5]);
  assert.equal(node.conv.length, 2);
  assert.equal(node.draft, 'wip');
  assert.equal(normalizeState({ devices: [{ id: 'd', name: 'D', projects: [{ id: 'p', name: 'P', roots: [{ id: 'a', status: 'bogus', remindRepeat: 'yearly', remindDays: [9] }] }] }] }).devices[0].projects[0].roots[0].status, undefined);
});

test('splitUserMessage keeps one multiline message as one task title without splitting', () => {
  const flat = splitUserMessage('做一款记账 App');
  assert.equal(flat.title, '做一款记账 App');
  assert.deepEqual(flat.subs, []);

  const list = splitUserMessage('官网改版\n- 梳理信息架构\n- 重做首屏视觉\n1. 响应式布局');
  assert.equal(list.title, '官网改版\n- 梳理信息架构\n- 重做首屏视觉\n1. 响应式布局');
  assert.deepEqual(list.subs, []);

  const nested = splitUserMessage('迁移服务\n数据库\n  - 导出旧表\n  - 校验数据\n切流');
  assert.equal(nested.title, '迁移服务\n数据库\n- 导出旧表\n- 校验数据\n切流');
  assert.equal(nested.subs.length, 0);

  assert.equal(splitUserMessage('   \n\n'), null);
  assert.equal(splitUserMessage('\n  标题\n  第二行 \n\n').title, '标题\n第二行');
});

test('messageText reads text blocks from a user message', () => {
  assert.equal(messageText({ content: [{ type: 'text', text: '甲' }, { type: 'image' }, { type: 'text', text: '乙' }] }), '甲\n乙');
  assert.equal(messageText({ text: '直接文本' }), '直接文本');
  assert.equal(messageText(null), '');
});

test('applyChatMessage ignores system-injected user-role notices', () => {
  const state = seedState();
  const cwd = '/tmp/system-notices';
  const notices = [
    '<system-reminder>\nTime sampled while preparing turn 1\n</system-reminder>',
    'The user changed the approval policy from "ask the user for approval" to "never ask the user for approval".',
    '[model changed: assistant turns above this point were generated by deepseek-v4.1-flash]',
    'A user or an automated program interacted with window 378. Check its current state before acting on an earlier observation.'
  ];
  for (const text of notices) {
    assert.equal(applyChatMessage(state, { sessionId: 's-sys', text, cwd }), false, text.slice(0, 40));
  }
  const proj = state.devices[0].projects.find((p) => p.dshCwd === cwd);
  assert.equal(proj, undefined, 'no task or workspace is created for system notices');
});

test('applyChatMessage creates, links and refines session tasks', () => {
  const state = seedState();
  const cwd = '/tmp/demo-工作区';
  assert.equal(applyChatMessage(state, { sessionId: 's1', text: '', cwd }), false);
  assert.equal(applyChatMessage(state, { sessionId: 's1', text: '发货系统\n订单列表\n物流接口', cwd }), true);
  const dev = state.devices.find((d) => d.id === state.activeDeviceId);
  const proj = dev.projects.find((p) => p.dshCwd === cwd);
  assert.ok(proj, 'workspace linked to cwd');
  assert.equal(state.activeProjectId, proj.id);
  const root = proj.roots.find((r) => r.sessionId === 's1');
  assert.ok(root, 'root linked to session');
  assert.equal(root.title, '发货系统\n订单列表\n物流接口', 'multiline prompt stays one task with line breaks');
  assert.equal(root.subs.length, 0);
  assert.equal(root.sourceText, '发货系统\n订单列表\n物流接口');
  assert.equal(root.conv.length, 1);

  // A later message refines the same root instead of creating a duplicate.
  assert.equal(applyChatMessage(state, { sessionId: 's1', text: '增加退货流程\n并且回归测试', cwd }), true);
  const roots = proj.roots.filter((r) => r.sessionId === 's1');
  assert.equal(roots.length, 1);
  assert.equal(root.conv.length, 2);
  assert.equal(root.subs.length, 1);
  assert.equal(root.subs[0].title, '增加退货流程\n并且回归测试', 'later multiline message becomes one subtask');
  assert.equal(applyChatMessage(state, { sessionId: 's2', text: '独立任务', cwd }), true);
  assert.equal(proj.roots.filter((r) => r.sessionId).length, 2);
});

test('a later user message reopens the root and adds exactly one multiline subtask', () => {
  const state = seedState();
  const cwd = '/tmp/demo-工作区';
  applyChatMessage(state, { sessionId: 's1', text: '发货系统', cwd });
  const proj = state.devices[0].projects.find((p) => p.dshCwd === cwd);
  const root = proj.roots.find((r) => r.sessionId === 's1');
  assert.deepEqual(root.subs.map((s) => s.title), []);
  root.done = true;
  applyChatMessage(state, { sessionId: 's1', text: '# 再补一项\n- 子项A\n- 子项B', cwd });
  assert.equal(root.done, false, 'the conversation root is restored to not-done');
  assert.deepEqual(root.subs.map((s) => s.title), ['# 再补一项\n- 子项A\n- 子项B'],
    'only one subtask with the full multiline text is appended (no splitting)');
  assert.equal(root.subs[0].done, false);
  applyChatMessage(state, { sessionId: 's1', text: '修一下\n- x', cwd });
  assert.deepEqual(root.subs.map((s) => s.title), ['# 再补一项\n- 子项A\n- 子项B', '修一下\n- x']);
  assert.equal(root.conv.length, 3);
  // A brand-new session keeps its full multiline prompt as one root.
  applyChatMessage(state, { sessionId: 's2', text: '新任务\n- 子项1\n- 子项2', cwd });
  const root2 = proj.roots.find((r) => r.sessionId === 's2');
  assert.equal(root2.title, '新任务\n- 子项1\n- 子项2');
  assert.deepEqual(root2.subs, []);
});

test('normalizeState preserves auto-link fields', () => {
  const s = normalizeState({ devices: seedState().devices, autoLink: false, activeSessionId: 's9' });
  assert.equal(s.autoLink, false);
  assert.equal(s.activeSessionId, 's9');
  const n = normalizeState({ devices: seedState().devices });
  assert.equal(n.autoLink, true);
});

test('normalizeState preserves the DSH workspace link on todo projects', () => {
  const n = normalizeState({ devices: [{ id: 'local', name: 'L', kind: 'local', projects: [
    { id: 'p1', name: '一', dshCwd: '/tmp/one', dshWorkspaceId: 'ws-1', roots: [], trash: [] }
  ] }] });
  assert.equal(n.devices[0].projects[0].dshWorkspaceId, 'ws-1');
  assert.equal(n.devices[0].projects[0].dshCwd, '/tmp/one');
});

test('applyChatMessage links a new or existing session project to its DSH workspace id', () => {
  const state = seedState();
  const cwd = '/tmp/linked';
  applyChatMessage(state, { sessionId: 's1', text: '任务', cwd, workspaceId: 'ws-9' });
  const proj = state.devices[0].projects.find((p) => p.dshCwd === cwd);
  assert.equal(proj.dshWorkspaceId, 'ws-9');
  // A legacy project in the same cwd adopts the id when the next message arrives.
  delete proj.dshWorkspaceId;
  applyChatMessage(state, { sessionId: 's2', text: '另一个', cwd, workspaceId: 'ws-9' });
  assert.equal(proj.dshWorkspaceId, 'ws-9');
});

test('reconcileWorkspaceTodos deletes a removed DSH workspace with all its todos and keeps unrelated ones', () => {
  const state = normalizeState({ devices: [{ id: 'local', name: 'L', kind: 'local', projects: [
    { id: 'gone', name: '被删', dshCwd: '/tmp/gone', dshWorkspaceId: 'ws-gone',
      roots: [{ id: 't1', title: '根任务', subs: [{ id: 't2', title: '子任务' }] }],
      trash: [{ label: '已删任务', at: 1, parentId: null, index: 0, node: { id: 't3', title: '已删任务', subs: [] } }] },
    { id: 'legacy', name: '旧项目', dshCwd: '/tmp/keep', roots: [{ id: 't4', title: '保留', subs: [] }], trash: [] },
    { id: 'user', name: '我自建', roots: [{ id: 't5', title: '自建任务', subs: [] }], trash: [] },
    { id: 'session-only', name: '会话目录', dshCwd: '/tmp/unregistered', roots: [{ id: 't6', title: '会话任务', subs: [] }], trash: [] }
  ] }], activeDeviceId: 'local', activeProjectId: 'gone' });

  const workspaces = [
    { id: 'ws-keep', path: '/tmp/keep', title: '保留工作区' },
    { id: 'ws-new', path: '/tmp/new', title: '新工作区' }
  ];
  const result = reconcileWorkspaceTodos(state, workspaces);
  assert.equal(result.removed, 1);
  assert.equal(result.linked, 1);
  assert.equal(result.added, 1);
  assert.equal(result.changed, true);

  const projects = state.devices[0].projects;
  assert.deepEqual(projects.map((p) => p.id).filter((id) => ['legacy', 'user', 'session-only'].includes(id)), ['legacy', 'user', 'session-only']);
  assert.equal(projects.length, 4, 'removed one, linked legacy, kept user + session-only, added the new workspace');
  assert.equal(projects.some((p) => p.dshWorkspaceId === 'ws-gone'), false, 'deleted workspace + trash are gone');
  assert.equal(projects.some((p) => p.roots.some((r) => r.id === 't1' || r.id === 't2')), false);
  assert.equal(projects.some((p) => p.trash.some((t) => t.node.id === 't3')), false);
  assert.equal(projects.find((p) => p.id === 'legacy').dshWorkspaceId, 'ws-keep');
  assert.equal(projects.find((p) => p.id === 'legacy').roots[0].title, '保留');
  assert.equal(projects.find((p) => p.id === 'user').roots[0].title, '自建任务', 'todo-only workspace untouched');
  assert.equal(projects.find((p) => p.id === 'session-only').roots[0].title, '会话任务', 'unregistered session directory untouched');
  const created = projects.find((p) => p.dshWorkspaceId === 'ws-new');
  assert.ok(created, 'new DSH workspace gets a todo tab');
  assert.equal(created.dshCwd, '/tmp/new');
  assert.equal(created.roots.length, 0);
  assert.equal(state.activeProjectId, 'legacy', 'active project falls back to a surviving workspace');

  const again = reconcileWorkspaceTodos(state, workspaces);
  assert.equal(again.changed, false, 'reconcile is idempotent');
  assert.equal(state.devices[0].projects.length, projects.length);
});

test('reconcileWorkspaceTodos with an empty registry deletes linked workspaces but not local ones', () => {
  const state = normalizeState({ devices: [{ id: 'local', name: 'L', kind: 'local', projects: [
    { id: 'gone', name: '被删', dshCwd: '/tmp/gone', dshWorkspaceId: 'ws-gone', roots: [{ id: 't1', title: 'x' }], trash: [] },
    { id: 'user', name: '自建', roots: [{ id: 't2', title: 'y' }], trash: [] }
  ] }], activeDeviceId: 'local', activeProjectId: 'gone' });
  const result = reconcileWorkspaceTodos(state, []);
  assert.equal(result.removed, 1);
  assert.deepEqual(state.devices[0].projects.map((p) => p.id), ['user']);
  assert.equal(state.activeProjectId, 'user');
});

test('one-time migration removes an empty legacy mirror of an already-deleted DSH workspace', () => {
  const state = normalizeState({ devices: [{ id: 'local', name: 'L', kind: 'local', projects: [
    { id: 'orphan', name: 'DeepSeek', dshCwd: '/Users/x/Downloads/DeepSeek', roots: [], trash: [] },
    { id: 'session-project', name: '会话目录', dshCwd: '/tmp/unregistered-with-tasks',
      roots: [{ id: 't1', title: '用户任务', subs: [] }], trash: [] }
  ] }], activeDeviceId: 'local', activeProjectId: 'orphan' });
  const workspaces = [{ id: 'ws-keep', path: '/tmp/keep', title: '保留' }];
  const first = reconcileWorkspaceTodos(state, workspaces);
  assert.equal(first.removed, 1);
  assert.deepEqual(state.devices[0].projects.map((p) => p.id).filter((id) => id === 'orphan' || id === 'session-project'), ['session-project']);
  assert.equal(state.activeProjectId, 'session-project');
  assert.equal(state.workspaceLinksMigrated, true);

  // After the migration, a new empty session-directory project is not treated as an orphan again.
  state.devices[0].projects.push({ id: 'new-session', name: '未注册目录', dshCwd: '/tmp/new-session', roots: [], trash: [] });
  const second = reconcileWorkspaceTodos(state, workspaces);
  assert.equal(second.removed, 0);
  assert.ok(state.devices[0].projects.some((p) => p.id === 'new-session'));
  assert.equal(normalizeState(state).workspaceLinksMigrated, true, 'migration flag survives normalization');
});

test('normalizeNode preserves the dialogLinked flag for a blank dialog session', () => {
  const n = normalizeState({ devices: [{ id: 'd', name: 'D', kind: 'local', projects: [
    { id: 'p', name: 'P', dshCwd: '/tmp/w', roots: [
      { id: 'a', title: '旧任务', sessionId: 's1', dialogLinked: true, subs: [] },
      { id: 'b', title: '普通任务', dialogLinked: 'yes', subs: [] }
    ], trash: [] }
  ] }] });
  const roots = n.devices[0].projects[0].roots;
  assert.equal(roots[0].dialogLinked, true);
  assert.equal(roots[1].dialogLinked, undefined);
});

test('a blank session reused by the official New-Session composer creates a new parent task instead of a subtask', () => {
  const cwd = '/tmp/official-new-session';
  const state = normalizeState({ devices: [{ id: 'local', name: 'L', kind: 'local', projects: [
    { id: 'p', name: 'P', dshCwd: cwd, roots: [
      { id: 'last-opened', title: '上次打开的会话任务', sessionId: 's-blank', conv: [], subs: [] }
    ], trash: [] }
  ] }] });
  assert.equal(applyChatMessage(state, { sessionId: 's-blank', text: '新的独立需求\n- 子项A', cwd }), true);
  const roots = state.devices[0].projects[0].roots;
  const old = roots.find((r) => r.id === 'last-opened');
  const created = roots.find((r) => r.sessionId === 's-blank');
  assert.equal(old.sessionId, undefined, 'stale blank link is removed from the previous task');
  assert.equal(old.subs.length, 0, 'no subtask is appended under the previous task');
  assert.equal(old.conv, undefined, 'no user message is recorded on the previous task');
  assert.ok(created, 'the official New-Session prompt gets its own parent task');
  assert.notEqual(created.id, 'last-opened');
  assert.equal(created.title, '新的独立需求\n- 子项A', 'multiline prompt stays one parent task');
  assert.deepEqual(created.subs, []);
});

test('a dialog-owned blank session refines its task and clears dialogLinked', () => {
  const cwd = '/tmp/dialog-session';
  const state = normalizeState({ devices: [{ id: 'local', name: 'L', kind: 'local', projects: [
    { id: 'p', name: 'P', dshCwd: cwd, roots: [
      { id: 'clicked', title: '点击的任务', sessionId: 's-dialog', dialogLinked: true, conv: [], subs: [] }
    ], trash: [] }
  ] }] });
  assert.equal(applyChatMessage(state, { sessionId: 's-dialog', text: '从弹窗发送的需求', cwd }), true);
  const roots = state.devices[0].projects[0].roots;
  assert.equal(roots.length, 1);
  assert.equal(roots[0].id, 'clicked');
  assert.deepEqual(roots[0].subs.map((s) => s.title), ['从弹窗发送的需求']);
  assert.equal(roots[0].dialogLinked, undefined, 'dialog ownership is consumed on the first message');
  // Later messages in the same (non-blank) session still refine the same root.
  assert.equal(applyChatMessage(state, { sessionId: 's-dialog', text: '继续完善', cwd }), true);
  assert.equal(roots.length, 1);
  assert.deepEqual(roots[0].subs.map((s) => s.title), ['从弹窗发送的需求', '继续完善']);
});

test('normalizeState preserves the transient pendingDialogSession handshake', () => {
  const n = normalizeState({
    devices: seedState().devices,
    pendingDialogSession: { sessionId: 's-pending', nodeId: 't-7' }
  });
  assert.deepEqual(n.pendingDialogSession, { sessionId: 's-pending', nodeId: 't-7' });
  assert.equal(normalizeState({ devices: seedState().devices, pendingDialogSession: { sessionId: 's-only' } }).pendingDialogSession, undefined);
});

test('a dialog task is linked only when its first message is sent, not on dialog open', () => {
  const cwd = '/tmp/pending-dialog';
  const state = normalizeState({
    devices: [{ id: 'local', name: 'L', kind: 'local', projects: [
      { id: 'p', name: 'P', dshCwd: cwd, roots: [
        { id: 'clicked', title: '点击的任务', conv: [], subs: [] }
      ], trash: [] }
    ] }],
    pendingDialogSession: { sessionId: 's-new', nodeId: 'clicked' }
  });
  assert.equal(state.devices[0].projects[0].roots[0].sessionId, undefined, 'unsent dialog session has no link');
  assert.equal(applyChatMessage(state, { sessionId: 's-other', text: '官方新会话的需求', cwd }), true);
  assert.equal(state.devices[0].projects[0].roots.length, 2, 'official new session creates its own parent');
  assert.equal(state.pendingDialogSession.sessionId, 's-new', 'unrelated send does not consume the pending handshake');
  assert.equal(applyChatMessage(state, { sessionId: 's-new', text: '从弹窗发出的第一条', cwd }), true);
  const roots = state.devices[0].projects[0].roots;
  assert.equal(roots.length, 2, 'dialog send refines the clicked task without creating another root');
  const clicked = roots.find((r) => r.id === 'clicked');
  assert.equal(clicked.sessionId, 's-new', 'link is created only after the first sent message');
  assert.deepEqual(clicked.conv.map((m) => m.text), ['从弹窗发出的第一条']);
  assert.equal(state.pendingDialogSession, undefined, 'handshake is consumed');
});

test('reconcileWorkspaceTodos retitles linked projects to the authoritative DSH workspace title', () => {
  const state = normalizeState({ devices: [{ id: 'local', name: 'L', kind: 'local', projects: [
    { id: 'session-created', name: 'my-folder', dshCwd: '/Users/x/Projects/my-folder',
      dshWorkspaceId: 'ws-1', roots: [{ id: 't1', title: '任务', subs: [] }], trash: [] },
    { id: 'legacy', name: 'renamed-before', dshCwd: '/Users/x/Projects/other', roots: [], trash: [] },
    { id: 'todo-only', name: '我自建', roots: [], trash: [] }
  ] }], activeDeviceId: 'local', activeProjectId: 'session-created' });
  const workspaces = [
    { id: 'ws-1', path: '/Users/x/Projects/my-folder', title: '我的工作区' },
    { id: 'ws-2', path: '/Users/x/Projects/other', title: '新标题' }
  ];
  const first = reconcileWorkspaceTodos(state, workspaces);
  const projects = state.devices[0].projects;
  assert.equal(first.retitled, 2, 'both the cwd-derived project and the renamed one follow DSH');
  assert.equal(projects.find((p) => p.id === 'session-created').name, '我的工作区');
  assert.equal(projects.find((p) => p.id === 'session-created').roots[0].title, '任务');
  assert.equal(projects.find((p) => p.id === 'legacy').dshWorkspaceId, 'ws-2');
  assert.equal(projects.find((p) => p.id === 'legacy').name, '新标题');
  assert.equal(projects.find((p) => p.id === 'todo-only').name, '我自建', 'todo-only workspace keeps its own name');
  const again = reconcileWorkspaceTodos(state, workspaces);
  assert.equal(again.changed, false, 'retitling is idempotent');

  // A later DSH rename propagates on the next sync.
  workspaces[0] = { id: 'ws-1', path: '/Users/x/Projects/my-folder', title: '改名后的工作区' };
  const third = reconcileWorkspaceTodos(state, workspaces);
  assert.equal(third.retitled, 1);
  assert.equal(projects.find((p) => p.id === 'session-created').name, '改名后的工作区');
});

test('workspaceDirectory reads DSH 0.4 default-environment directory and keeps legacy path support', () => {
  const registry = { environments: { mainDirectory: (id) => (id === 'env-1' ? '/tmp/env-dir' : '') } };
  assert.equal(workspaceDirectory(registry, { id: 'ws-1', defaultEnvironmentId: 'env-1' }), '/tmp/env-dir');
  assert.equal(workspaceDirectory(registry, { id: 'ws-2', path: '/tmp/legacy', defaultEnvironmentId: 'env-missing' }), '/tmp/legacy',
    'legacy Workspace.path still wins when present');
  assert.equal(workspaceDirectory(registry, { id: 'ws-3', defaultEnvironmentId: 'env-missing' }), '');
  assert.equal(workspaceDirectory(null, { id: 'ws-4' }), '');
});

test('reconcileWorkspaceTodos keeps two DSH workspaces that share one main directory apart', () => {
  const state = normalizeState({ devices: [{ id: 'local', name: 'L', kind: 'local', projects: [
    { id: 'old-a', name: '旧 A', dshCwd: '/tmp/shared', dshWorkspaceId: 'ws-a',
      roots: [{ id: 't1', title: 'A 的任务', subs: [] }], trash: [] }
  ] }], activeDeviceId: 'local', activeProjectId: 'old-a' });
  const workspaces = [
    { id: 'ws-a', path: '/tmp/shared', title: 'A' },
    { id: 'ws-b', path: '/tmp/shared', title: 'B' }
  ];
  const result = reconcileWorkspaceTodos(state, workspaces);
  assert.equal(result.added, 1, 'B gets its own todo workspace despite sharing the directory');
  assert.equal(result.removed, 0);
  const projects = state.devices[0].projects;
  const a = projects.find((p) => p.dshWorkspaceId === 'ws-a');
  const b = projects.find((p) => p.dshWorkspaceId === 'ws-b');
  assert.ok(a && b);
  assert.equal(a.id, 'old-a');
  assert.equal(a.roots[0].title, 'A 的任务', 'A keeps its tasks');
  assert.equal(b.roots.length, 0);
  const again = reconcileWorkspaceTodos(state, workspaces);
  assert.equal(again.changed, false, 'duplicate-directory sync is idempotent');
});
