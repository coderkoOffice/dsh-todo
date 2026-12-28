import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { apply } from '../index.js';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

function fakeCtx(pluginManager, extra = {}) {
  let route = null;
  const listeners = {};
  const ctx = {
    get(name) {
      if (Object.prototype.hasOwnProperty.call(extra, name)) return extra[name];
      if (name === 'webServer') return { register(r) { route = r; return () => { route = null; }; } };
      if (name === 'pluginManager') return pluginManager;
      return undefined;
    },
    on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); return () => {}; },
    effect(fn) { const d = fn(); return d; },
    inject() {},
    emit(ev, payload) { (listeners[ev] || []).forEach((fn) => fn(payload)); },
    route: () => route
  };
  return ctx;
}

async function withServer(ctx, fn) {
  const server = http.createServer((req, res) => {
    const route = ctx.route();
    if (!route || !req.url.startsWith(route.path)) { res.writeHead(404); res.end(); return; }
    route.handler(req, res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try { return await fn('http://127.0.0.1:' + port); }
  finally { await new Promise((r) => server.close(r)); }
}

function makePm() {
  return {
    async listBundles() { return [{ name: 'dsh-todo-coderko', version: '0.1.0', update: 'registry', installed: true, enabled: true }]; },
    async listVersions(name) {
      assert.equal(name, 'dsh-todo-coderko');
      return {
        status: 'listed', installed: '0.1.0', registry: null, attempts: [], omitted: 0,
        versions: [
          { version: '0.2.0', publishedAt: '2026-12-20T00:00:00.000Z', tags: ['latest'], prerelease: false, bundle: true },
          { version: '0.3.0-beta.1', tags: ['next'], prerelease: true, bundle: true }
        ]
      };
    },
    async updateBundle(name, version, options) {
      assert.equal(name, 'dsh-todo-coderko');
      return { from: '0.1.0', to: version, step: 'install', result: { changed: true, application: 'applied', stage: 'install', target: name } };
    }
  };
}

test('state API: seed → read → save → read back', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-todo-http-'));
  const ctx = fakeCtx(makePm());
  apply(ctx, { dataDir: dir });
  await withServer(ctx, async (base) => {
    const r1 = await fetch(base + '/api/dsh-todo/state');
    assert.equal(r1.status, 200);
    const d1 = await r1.json();
    assert.equal(d1.ok, true);
    assert.equal(d1.state.devices.length, 1, 'only the real local device');
    assert.equal(d1.state.devices[0].projects.length, 0, 'no fabricated workspaces');
    assert.equal(d1.meta.version, pkg.version);

    const next = d1.state;
    next.devices[0].projects = [{ id: 'p1', name: '我的工作区', roots: [{ id: 'only', title: '只此一条', done: false, open: true, prio: 0, subs: [] }], trash: [] }];
    next.activeProjectId = 'p1';
    const r2 = await fetch(base + '/api/dsh-todo/state', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ state: next }) });
    assert.equal(r2.status, 200);

    const projectOf = (st) => st.devices.find((d) => d.id === st.activeDeviceId).projects.find((p) => p.id === st.activeProjectId);
    const d3 = await (await fetch(base + '/api/dsh-todo/state')).json();
    assert.equal(projectOf(d3.state).roots.length, 1);
    assert.equal(projectOf(d3.state).roots[0].title, '只此一条');

    const bad = await fetch(base + '/api/dsh-todo/state', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ state: { roots: [{ id: 'x' }, { id: 'x' }] } }) });
    assert.equal(bad.status, 400);
    const d4 = await (await fetch(base + '/api/dsh-todo/state')).json();
    assert.equal(projectOf(d4.state).roots[0].title, '只此一条', 'invalid save did not corrupt state');
  });
});

test('update API delegates to pluginManager and records progress', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-todo-http-'));
  const ctx = fakeCtx(makePm());
  apply(ctx, { dataDir: dir });
  await withServer(ctx, async (base) => {
    const check = await (await fetch(base + '/api/dsh-todo/update/check')).json();
    assert.equal(check.ok, true);
    assert.equal(check.bundle.update, 'registry');
    assert.equal(check.result.status, 'listed');
    assert.equal(check.result.versions[0].version, '0.2.0');

    const up = await (await fetch(base + '/api/dsh-todo/update', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ version: '0.2.0', requestId: 'req-1' })
    })).json();
    assert.equal(up.ok, true);
    assert.equal(up.result.result.application, 'applied');

    ctx.emit('plugin-manager/update-state', { requestId: 'req-1', step: 'checking' });
    ctx.emit('plugin-manager/update-state', { requestId: 'req-1', step: 'removing' });
    ctx.emit('plugin-manager/update-state', { requestId: 'req-1', step: 'installing' });
    const progress = await (await fetch(base + '/api/dsh-todo/update/progress?requestId=req-1')).json();
    assert.deepEqual(progress.steps, ['checking', 'removing', 'installing']);
    const other = await (await fetch(base + '/api/dsh-todo/update/progress?requestId=nope')).json();
    assert.deepEqual(other.steps, []);
  });
});

test('update API reports a missing pluginManager as a failed check', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-todo-http-'));
  const ctx = fakeCtx(undefined);
  apply(ctx, { dataDir: dir });
  await withServer(ctx, async (base) => {
    const r = await fetch(base + '/api/dsh-todo/update/check');
    assert.equal(r.status, 503);
    const d = await r.json();
    assert.equal(d.ok, false);
  });
});

test('workspace deletion removes its todo workspace (tasks + trash) and cannot be resurrected by a stale save', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-todo-http-'));
  let workspaces = [
    { id: 'ws-1', path: '/tmp/ws-1', title: '一' },
    { id: 'ws-2', path: '/tmp/ws-2', title: '二' }
  ];
  const registry = { list: () => workspaces };
  const ctx = fakeCtx(makePm(), { workspaceRegistry: registry });
  apply(ctx, { dataDir: dir });
  ctx.emit('app-boot/config-reload');
  await withServer(ctx, async (base) => {
    const getState = async () => (await (await fetch(base + '/api/dsh-todo/state')).json()).state;
    const postState = (state) => fetch(base + '/api/dsh-todo/state', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ state })
    });

    let state = await getState();
    const dev = state.devices[0];
    assert.equal(dev.projects.length, 2, 'both DSH workspaces mirrored');
    const p1 = dev.projects.find((p) => p.dshWorkspaceId === 'ws-1');
    const p2 = dev.projects.find((p) => p.dshWorkspaceId === 'ws-2');
    assert.ok(p1 && p1.dshCwd === '/tmp/ws-1');
    assert.ok(p2 && p2.dshCwd === '/tmp/ws-2');
    p1.roots = [{ id: 't1', title: '旧任务', done: false, open: true, prio: 0, subs: [] }];
    p1.trash = [{ label: '旧回收站', at: 1, parentId: null, index: 0, node: { id: 't2', title: '删掉的', done: false, open: true, prio: 0, subs: [] } }];
    state.activeProjectId = p1.id;
    assert.equal((await postState(state)).status, 200);
    state = await getState();
    assert.equal(state.activeProjectId, p1.id);
    assert.equal(state.devices[0].projects.find((p) => p.id === p1.id).roots[0].title, '旧任务');

    // DSH deletes ws-1: the durable domain delete event fires with the new registry snapshot in place.
    workspaces = workspaces.filter((w) => w.id !== 'ws-1');
    ctx.emit('domain/changed', { domain: 'workspace', table: 'workspaces', key: 'ws-1', operation: 'deleted' });
    state = await getState();
    assert.deepEqual(state.devices[0].projects.map((p) => p.id), [p2.id]);
    assert.equal(state.devices[0].projects.some((p) => p.id === p1.id), false);
    assert.equal(state.activeProjectId, p2.id, 'active selection falls back to the surviving workspace');
    const disk = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
    assert.deepEqual(disk.devices[0].projects.map((p) => p.id), [p2.id], 'deletion is persisted');
    assert.equal(disk.activeProjectId, p2.id);

    // A client snapshot captured before the deletion still carries ws-1; saving it must not resurrect the project.
    const stale = structuredClone(state);
    stale.devices[0].projects.push({ id: p1.id, name: '一', dshCwd: '/tmp/ws-1', dshWorkspaceId: 'ws-1',
      roots: [{ id: 't1', title: '旧任务', done: false, open: true, prio: 0, subs: [] }], trash: [] });
    stale.activeProjectId = p1.id;
    assert.equal((await postState(stale)).status, 200);
    state = await getState();
    assert.deepEqual(state.devices[0].projects.map((p) => p.id), [p2.id], 'stale save did not resurrect the deleted workspace');
    assert.equal(state.activeProjectId, p2.id);

    // Unrelated workspace edits still save normally.
    state.devices[0].projects[0].roots.push({ id: 't9', title: '继续做事', done: false, open: true, prio: 0, subs: [] });
    assert.equal((await postState(state)).status, 200);
    state = await getState();
    assert.equal(state.devices[0].projects[0].roots[0].title, '继续做事');
  });
});

test('a workspace deleted while the plugin was not running is pruned on the next boot sync', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-todo-http-'));
  const stale = {
    schema: 2,
    devices: [{ id: 'local', name: 'L', kind: 'local', online: true, projects: [
      { id: 'p-gone', name: '被删', dshCwd: '/tmp/ws-gone', dshWorkspaceId: 'ws-gone',
        roots: [{ id: 't1', title: '旧任务', done: false, open: true, prio: 0, subs: [] }], trash: [] },
      { id: 'p-keep', name: '保留', dshCwd: '/tmp/ws-keep', dshWorkspaceId: 'ws-keep',
        roots: [{ id: 't2', title: '保留任务', done: false, open: true, prio: 0, subs: [] }], trash: [] }
    ] }],
    activeDeviceId: 'local', activeProjectId: 'p-gone', workspacesSynced: true
  };
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(stale));
  const ctx = fakeCtx(makePm(), { workspaceRegistry: { list: () => [{ id: 'ws-keep', path: '/tmp/ws-keep', title: '保留' }] } });
  apply(ctx, { dataDir: dir });
  ctx.emit('app-boot/config-reload');
  await withServer(ctx, async (base) => {
    const d = await (await fetch(base + '/api/dsh-todo/state')).json();
    assert.deepEqual(d.state.devices[0].projects.map((p) => p.id), ['p-keep']);
    assert.equal(d.state.activeProjectId, 'p-keep');
    assert.equal(d.state.devices[0].projects[0].roots[0].title, '保留任务');
  });
});

test('DSH 0.4 workspace entities expose directories through environments and resolve sessions by id', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-todo-http-'));
  class WorkspaceEntity {
    constructor(id, title, defaultEnvironmentId) {
      this.id = id;
      this._title = title;
      this.defaultEnvironmentId = defaultEnvironmentId;
    }
    get title() { return this._title; }
    // No own `path` property: DSH 0.4 removed Workspace.path.
  }
  const envDirs = { 'env-a': '/tmp/shared-dir', 'env-b': '/tmp/shared-dir' };
  const wsA = new WorkspaceEntity('ws-a', '工作区 A', 'env-a');
  const wsB = new WorkspaceEntity('ws-b', '工作区 B', 'env-b');
  const registry = {
    list: () => [wsA, wsB],
    environments: { mainDirectory: (id) => envDirs[id] },
    resolveBySession: (sessionId) => (sessionId === 'session-b' ? wsB : sessionId === 'session-a' ? wsA : undefined)
  };
  const ctx = fakeCtx(makePm(), { workspaceRegistry: registry });
  apply(ctx, { dataDir: dir });
  ctx.emit('app-boot/config-reload');
  await withServer(ctx, async (base) => {
    const state = await (await fetch(base + '/api/dsh-todo/state')).json();
    const projects = state.state.devices[0].projects;
    assert.equal(projects.length, 2, 'both workspaces mirrored via environment main directories');
    assert.ok(projects.every((p) => p.dshCwd === '/tmp/shared-dir'));
    assert.deepEqual(projects.map((p) => p.dshWorkspaceId).sort(), ['ws-a', 'ws-b']);

    // A session belongs to ws-b even though ws-b shares ws-a's directory.
    ctx.emit('api-session/added', { sessionId: 'session-b', cwd: '/tmp/shared-dir' });
    const after = (await (await fetch(base + '/api/dsh-todo/state')).json()).state;
    const active = after.devices[0].projects.find((p) => p.id === after.activeProjectId);
    assert.equal(active.dshWorkspaceId, 'ws-b');
  });
});
