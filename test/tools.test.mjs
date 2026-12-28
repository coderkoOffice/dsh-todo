import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { apply, createStore, normalizeState } from '../index.js';

function task(id, title, extra = {}) {
  return { id, title, done: false, open: true, prio: 0, subs: [], ...extra };
}

function baseState() {
  return {
    schema: 2,
    updatedAt: 1,
    devices: [
      {
        id: 'local', name: '本机', kind: 'local', online: true,
        projects: [
          {
            id: 'p1', name: '工作一',
            roots: [
              task('a', 'Alpha', {
                prio: 2,
                subs: [
                  task('a1', 'Alpha child'),
                  task('a2', 'Alpha second', { done: true, prio: 3, subs: [task('a2x', 'Grandchild')] })
                ]
              }),
              task('b', 'Beta'),
              task('c', 'Gamma', { done: true, prio: 1 })
            ],
            trash: [{ label: '旧回收', at: 1, parentId: null, index: 0, node: task('old', '旧任务') }]
          },
          {
            id: 'p2', name: 'Work Two',
            roots: [task('d', 'Delta', { subs: [task('d1', 'Delta child')] })],
            trash: []
          },
          { id: 'p3', name: 'Empty', roots: [], trash: [] }
        ]
      },
      {
        id: 'remote', name: '远程机', kind: 'remote', online: true,
        projects: [{ id: 'r1', name: 'Remote WS', roots: [task('r', 'Remote task')], trash: [] }]
      }
    ],
    activeDeviceId: 'local',
    activeProjectId: 'p1'
  };
}

function applyWithState(state = baseState(), { withTools = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-todo-tools-'));
  const stateFile = path.join(dir, 'state.json');
  if (state) fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
  let definition = null;
  const effectLabels = [];
  let unregistered = 0;
  const tools = withTools ? {
    register(def) {
      definition = def;
      return () => { unregistered += 1; };
    }
  } : undefined;
  const ctx = {
    get(name) { return name === 'tools' ? tools : undefined; },
    on() { return () => {}; },
    effect(fn, label) { effectLabels.push(label); return fn(); },
    inject() {}
  };
  apply(ctx, { dataDir: dir });
  return { dir, stateFile, tool: definition, ctx, effectLabels, tools, unregisteredCount: () => unregistered };
}

function readState(dir) {
  return JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
}

function run(env, args) {
  return env.tool.execute(args, {});
}

function render(env, args, value) {
  const blocks = env.tool.output.render(args, value);
  assert.ok(Array.isArray(blocks), 'render returns blocks');
  assert.ok(blocks.length >= 1);
  for (const block of blocks) assert.equal(block.type, 'text');
  return blocks.map((b) => b.text).join('\n');
}

test('registers one global todo_manage ToolDefinition through ctx.effect', () => {
  const env = applyWithState();
  const tool = env.tool;
  assert.ok(tool, 'tools.register was called');
  assert.equal(tool.name, 'todo_manage');
  assert.equal(tool.parameters.type, 'object');
  assert.equal(tool.parameters.additionalProperties, false);
  assert.deepEqual(tool.parameters.required, ['action']);
  assert.deepEqual(tool.parameters.properties.action.enum, ['list', 'add', 'update', 'delete', 'clear', 'switch_workspace']);
  for (const key of ['workspace', 'id', 'title', 'parentId', 'prio', 'done', 'open', 'allWorkspaces']) {
    assert.ok(tool.parameters.properties[key], 'parameter ' + key);
  }
  assert.deepEqual(tool.parameters.properties.prio.enum, ['none', 'low', 'medium', 'high']);
  assert.match(tool.description, /待办/);
  assert.match(tool.description, /todo_write/);
  assert.match(tool.description, /trash/);
  assert.equal(typeof tool.execute, 'function');
  assert.ok(tool.output && tool.output.schema && typeof tool.output.render === 'function');
  assert.ok(Array.isArray(tool.output.schema.oneOf));
  assert.equal(tool.output.schema.oneOf.length, 6);
  assert.deepEqual(tool.presentCall({ action: 'list' }), {
    card: 'generic', title: 'Manage DSH todo list', kind: 'other', rawInput: { action: 'list' }
  });
  assert.ok(env.effectLabels.includes('dsh-todo: agent tool'));
  assert.ok(env.effectLabels.includes('dsh-todo: web routes'));
});

test('apply stays safe when the test context has no tools service', () => {
  const env = applyWithState(baseState(), { withTools: false });
  assert.equal(env.tool, null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-todo-tools-none-'));
  const ctx = { get() { return undefined; }, on() { return () => {}; }, effect(fn) { return fn(); }, inject() {} };
  assert.doesNotThrow(() => apply(ctx, { dataDir: dir }));
});

test('list is read-only and returns workspace summaries plus a pre-order task tree', async () => {
  const env = applyWithState();
  const before = fs.readFileSync(env.stateFile, 'utf8');
  const res = await run(env, { action: 'list' });
  assert.equal(res.action, 'list');
  assert.deepEqual(res.device, { id: 'local', name: '本机' });
  assert.deepEqual(res.workspaces.map((w) => w.id), ['p1', 'p2', 'p3']);
  assert.deepEqual(res.workspaces.map((w) => w.active), [true, false, false]);
  assert.deepEqual(res.workspaces.map((w) => w.taskCount), [6, 2, 0]);
  assert.deepEqual(res.workspaces.map((w) => w.trashCount), [1, 0, 0]);
  assert.deepEqual(res.current, { id: 'p1', name: '工作一', taskCount: 6, trashCount: 1 });
  assert.deepEqual(res.tasks.map((t) => t.id), ['a', 'a1', 'a2', 'a2x', 'b', 'c']);
  assert.deepEqual(res.tasks.map((t) => t.depth), [0, 1, 1, 2, 0, 0]);
  assert.deepEqual(res.tasks.map((t) => t.parentId), [null, 'a', 'a', 'a2', null, null]);
  assert.deepEqual(res.tasks.map((t) => t.done), [false, false, true, false, false, true]);
  assert.deepEqual(res.tasks.map((t) => t.prio), ['medium', 'none', 'high', 'none', 'none', 'low']);
  assert.equal(res.totalTasks, 6);
  assert.equal(res.truncated, false);
  const text = render(env, { action: 'list' }, res);
  for (const id of ['a', 'a1', 'a2', 'a2x', 'b', 'c']) assert.ok(text.includes('id=' + id), 'text lists ' + id);
  assert.match(text, /truncated=false/);
  assert.equal(fs.readFileSync(env.stateFile, 'utf8'), before, 'list never saves');

  // Looking at another workspace is a temporary view and does not switch tabs.
  const res2 = await run(env, { action: 'list', workspace: 'work two' });
  assert.equal(res2.current.id, 'p2');
  assert.deepEqual(res2.tasks.map((t) => t.id), ['d', 'd1']);
  assert.deepEqual(res2.workspaces.map((w) => w.active), [true, false, false]);
  assert.match(render(env, { action: 'list', workspace: 'work two' }, res2), /temporary view/);
  assert.equal(readState(env.dir).activeProjectId, 'p1');
  assert.equal(fs.readFileSync(env.stateFile, 'utf8'), before);

  await assert.rejects(
    () => env.tool.execute({ action: 'list', workspace: 'Nope' }, {}),
    /Workspace "Nope" was not found on the active device\. Available workspaces: "工作一" \(p1\), "Work Two" \(p2\)/
  );
});

test('add trims and preserves line breaks, appends a user-owned task, and persists it', async () => {
  const env = applyWithState();
  const before = readState(env.dir);
  const res = await run(env, { action: 'add', title: '  写周报\n并同步团队  ' });
  assert.equal(res.action, 'add');
  assert.match(res.id, /^t/);
  assert.equal(res.workspaceId, 'p1');
  assert.equal(res.workspaceName, '工作一');
  assert.equal(res.parentId, null);
  assert.equal(res.title, '写周报\n并同步团队');
  const after = readState(env.dir);
  assert.ok(after.updatedAt > before.updatedAt, 'updatedAt strictly increased');
  const roots = after.devices[0].projects[0].roots;
  assert.equal(roots.length, 4);
  assert.deepEqual(roots[3], {
    id: res.id, title: '写周报\n并同步团队', done: false, open: true, prio: 0, subs: [], titleSource: 'user'
  });
  assert.deepEqual(roots.slice(0, 3).map((n) => n.id), ['a', 'b', 'c']);
  const reopened = createStore({ dataDir: env.dir });
  assert.equal(reopened.get().devices[0].projects[0].roots[3].id, res.id, 'persisted for a fresh store');
  const text = render(env, { action: 'add', title: 'x' }, res);
  assert.ok(text.includes(res.id) && text.includes('工作一'));
});

test('add under parentId uses the parent workspace and rejects a conflicting workspace', async () => {
  const env = applyWithState();
  const r1 = await run(env, { action: 'add', title: 'A child', parentId: 'a' });
  assert.equal(r1.workspaceId, 'p1');
  assert.equal(r1.parentId, 'a');
  let st = readState(env.dir);
  const p1 = st.devices[0].projects[0];
  assert.deepEqual(p1.roots.map((n) => n.id), ['a', 'b', 'c']);
  assert.equal(p1.roots[0].subs.at(-1).id, r1.id);
  assert.equal(p1.roots[0].subs.at(-1).title, 'A child');
  assert.equal(p1.roots[0].subs.at(-1).titleSource, 'user');

  // Parent lives in another workspace than the active one: the parent's workspace wins.
  const r2 = await run(env, { action: 'add', title: 'D child', parentId: 'd' });
  assert.equal(r2.workspaceId, 'p2');
  assert.equal(r2.parentId, 'd');
  st = readState(env.dir);
  assert.equal(st.devices[0].projects[1].roots[0].subs.at(-1).id, r2.id);
  assert.equal(st.activeProjectId, 'p1');

  const before = fs.readFileSync(env.stateFile, 'utf8');
  await assert.rejects(
    () => env.tool.execute({ action: 'add', title: 'x', parentId: 'd', workspace: '工作一' }, {}),
    /Parent task "d" is in workspace "Work Two" \(p2\), not "工作一" \(p1\)/
  );
  await assert.rejects(
    () => env.tool.execute({ action: 'add', title: 'x', parentId: 'no-such' }, {}),
    /Parent task "no-such" was not found/
  );
  await assert.rejects(
    () => env.tool.execute({ action: 'add', title: 'x', parentId: 'd', workspace: 'nope' }, {}),
    /Workspace "nope" was not found/
  );
  assert.equal(fs.readFileSync(env.stateFile, 'utf8'), before, 'failed adds never write');

  const r3 = await run(env, { action: 'add', title: 'Root again', parentId: null });
  assert.equal(r3.parentId, null);
  st = readState(env.dir);
  assert.equal(st.devices[0].projects[0].roots.at(-1).id, r3.id);
});

test('add rejects empty, oversized, mistyped and unsupported arguments without writing', async () => {
  const env = applyWithState();
  const before = fs.readFileSync(env.stateFile, 'utf8');
  for (const title of ['', '   \n\t ', 'x'.repeat(501)]) {
    await assert.rejects(
      () => env.tool.execute({ action: 'add', title }, {}),
      /title must not be empty|title is too long/
    );
  }
  await assert.rejects(() => env.tool.execute({ action: 'add' }, {}), /add requires title/);
  await assert.rejects(() => env.tool.execute({ action: 'add', title: 'x', prio: 'high' }, {}), /Unsupported parameter.*prio/);
  await assert.rejects(() => env.tool.execute({ action: 'add', title: 'x', done: true }, {}), /Unsupported parameter.*done/);
  await assert.rejects(() => env.tool.execute({ action: 'add', title: 'x', extra: 'nope' }, {}), /Unsupported parameter.*extra/);
  await assert.rejects(() => env.tool.execute({ action: 'add', title: 42 }, {}), /title must be a string/);
  await assert.rejects(() => env.tool.execute({ action: 'add', title: 'x', workspace: '   ' }, {}), /workspace must not be empty/);
  await assert.rejects(() => env.tool.execute({ action: 'add', title: 'x', parentId: 3 }, {}), /parentId must be a task id string or null/);
  await assert.rejects(() => env.tool.execute({ action: 'bogus' }, {}), /Unknown action "bogus"/);
  await assert.rejects(() => env.tool.execute(null, {}), /arguments must be an object/);
  assert.equal(fs.readFileSync(env.stateFile, 'utf8'), before);

  // The 500-character limit applies after trimming.
  const title = ' ' + 'x'.repeat(500) + ' ';
  const res = await run(env, { action: 'add', title });
  assert.equal(res.title.length, 500);
  assert.equal(readState(env.dir).devices[0].projects[0].roots.at(-1).title, 'x'.repeat(500));

  // A state with workspaces removed: write actions report a readable error; list still works.
  const empty = applyWithState({
    ...baseState(), activeProjectId: null,
    devices: [{ id: 'local', name: '本机', kind: 'local', projects: [] }]
  });
  const emptyBefore = fs.readFileSync(empty.stateFile, 'utf8');
  await assert.rejects(() => empty.tool.execute({ action: 'add', title: 'orphan' }, {}), /no active todo workspace/i);
  await assert.rejects(() => empty.tool.execute({ action: 'clear' }, {}), /no active todo workspace/i);
  const listed = await run(empty, { action: 'list' });
  assert.equal(listed.current, null);
  assert.deepEqual(listed.workspaces, []);
  assert.deepEqual(listed.tasks, []);
  assert.equal(listed.totalTasks, 0);
  assert.equal(listed.truncated, false);
  assert.equal(fs.readFileSync(empty.stateFile, 'utf8'), emptyBefore);
});

test('update edits fields, trims titles, sets titleSource=user and persists', async () => {
  const env = applyWithState();
  const before = readState(env.dir);
  const res = await run(env, { action: 'update', id: 'a1', title: '  Renamed\nLine  ', done: true, prio: 'high', open: false });
  assert.equal(res.action, 'update');
  assert.equal(res.id, 'a1');
  assert.equal(res.workspaceId, 'p1');
  assert.equal(res.title, 'Renamed\nLine');
  assert.equal(res.done, true);
  assert.equal(res.open, false);
  assert.equal(res.prio, 'high');
  assert.equal(res.parentId, 'a');
  assert.deepEqual(res.changed, ['title', 'done', 'prio', 'open']);
  const after = readState(env.dir);
  assert.ok(after.updatedAt > before.updatedAt);
  const node = after.devices[0].projects[0].roots[0].subs[0];
  assert.equal(node.title, 'Renamed\nLine');
  assert.equal(node.titleSource, 'user');
  assert.equal(node.done, true);
  assert.equal(node.prio, 3);
  assert.equal(node.open, false);
  assert.equal(after.devices[0].projects[0].roots[1].title, 'Beta', 'unrelated nodes are untouched');
  const text = render(env, { action: 'update', id: 'a1' }, res);
  assert.match(text, /Changed: title, done, prio, open/);

  // prio none maps to 0 and done can be turned back off.
  const res2 = await run(env, { action: 'update', id: 'a', prio: 'none', done: false });
  assert.equal(res2.prio, 'none');
  assert.equal(res2.done, false);
  assert.deepEqual(res2.changed, ['prio']);
  assert.equal(readState(env.dir).devices[0].projects[0].roots[0].prio, 0);

  // Same values again: no save, no updatedAt bump.
  const noopBytes = fs.readFileSync(env.stateFile, 'utf8');
  const noopUpdatedAt = readState(env.dir).updatedAt;
  const res3 = await run(env, { action: 'update', id: 'a', prio: 'none', done: false });
  assert.deepEqual(res3.changed, []);
  assert.match(render(env, { action: 'update', id: 'a' }, res3), /No values changed/);
  assert.equal(fs.readFileSync(env.stateFile, 'utf8'), noopBytes);
  assert.equal(readState(env.dir).updatedAt, noopUpdatedAt);

  await assert.rejects(() => env.tool.execute({ action: 'update', id: 'a1' }, {}), /at least one field/);
  await assert.rejects(() => env.tool.execute({ action: 'update', id: 'a1', prio: 'urgent' }, {}), /prio must be one of/);
  await assert.rejects(() => env.tool.execute({ action: 'update', id: 'a1', done: 'yes' }, {}), /done must be a boolean/);
  await assert.rejects(() => env.tool.execute({ action: 'update', title: 'x' }, {}), /update requires id/);
  await assert.rejects(() => env.tool.execute({ action: 'update', id: 'missing', title: 'x' }, {}), /Task "missing" was not found/);
  await assert.rejects(
    () => env.tool.execute({ action: 'update', id: 'a1', title: 'x', workspace: 'no-such' }, {}),
    /Workspace "no-such" was not found/
  );
  assert.equal(fs.readFileSync(env.stateFile, 'utf8'), noopBytes, 'failed updates never write');
});

test('update re-parents, promotes to root, and moves across workspaces with the subtree', async () => {
  const env = applyWithState();
  // Re-parent b under a (appended as the last child).
  const r1 = await run(env, { action: 'update', id: 'b', parentId: 'a' });
  assert.equal(r1.parentId, 'a');
  assert.equal(r1.workspaceId, 'p1');
  assert.deepEqual(r1.changed, ['parentId']);
  let p1 = readState(env.dir).devices[0].projects[0];
  assert.deepEqual(p1.roots.map((n) => n.id), ['a', 'c']);
  assert.deepEqual(p1.roots[0].subs.map((n) => n.id), ['a1', 'a2', 'b']);

  // Promote a1 to the workspace root (appended at the end).
  const r2 = await run(env, { action: 'update', id: 'a1', parentId: null });
  assert.equal(r2.parentId, null);
  assert.deepEqual(r2.changed, ['parentId']);
  p1 = readState(env.dir).devices[0].projects[0];
  assert.deepEqual(p1.roots.map((n) => n.id), ['a', 'c', 'a1']);
  assert.deepEqual(p1.roots[0].subs.map((n) => n.id), ['a2', 'b']);

  // Move a2 (with its subtree a2x) to the end of Work Two's roots.
  const r3 = await run(env, { action: 'update', id: 'a2', workspace: 'Work Two' });
  assert.equal(r3.workspaceId, 'p2');
  assert.equal(r3.parentId, null);
  assert.equal(r3.title, 'Alpha second');
  assert.equal(r3.prio, 'high');
  assert.deepEqual(r3.changed, ['parentId', 'workspace']);
  let st = readState(env.dir);
  p1 = st.devices[0].projects[0];
  const p2 = st.devices[0].projects[1];
  assert.deepEqual(p1.roots[0].subs.map((n) => n.id), ['b']);
  assert.deepEqual(p2.roots.map((n) => n.id), ['d', 'a2']);
  assert.equal(p2.roots[1].subs[0].id, 'a2x');
  assert.equal(st.activeProjectId, 'p1', 'moving a task does not switch the active workspace');

  // Move c to Work Two under parent d.
  const r4 = await run(env, { action: 'update', id: 'c', workspace: 'p2', parentId: 'd' });
  assert.equal(r4.workspaceId, 'p2');
  assert.equal(r4.parentId, 'd');
  assert.deepEqual(r4.changed, ['parentId', 'workspace']);
  st = readState(env.dir);
  const p2b = st.devices[0].projects[1];
  assert.deepEqual(p2b.roots[0].subs.map((n) => n.id), ['d1', 'c']);

  // A parent that does not exist in the destination workspace rejects the whole update.
  const bytes = fs.readFileSync(env.stateFile, 'utf8');
  await assert.rejects(
    () => env.tool.execute({ action: 'update', id: 'b', workspace: 'Work Two', parentId: 'a' }, {}),
    /Parent task "a" was not found in workspace "Work Two" \(p2\)/
  );
  assert.equal(fs.readFileSync(env.stateFile, 'utf8'), bytes);
  assert.ok(readState(env.dir).devices[0].projects[1].roots[1].subs.some((n) => n.id === 'a2x'));
});

test('update rejects self/descendant parenting without partial writes', async () => {
  const env = applyWithState();
  const before = fs.readFileSync(env.stateFile, 'utf8');
  await assert.rejects(
    () => env.tool.execute({ action: 'update', id: 'a', parentId: 'a' }, {}),
    /cannot be its own parent/
  );
  await assert.rejects(
    () => env.tool.execute({ action: 'update', id: 'a', parentId: 'a2' }, {}),
    /own descendant "a2".*cycle/
  );
  await assert.rejects(
    () => env.tool.execute({ action: 'update', id: 'a', parentId: 'a2x', title: 'Should not be saved' }, {}),
    /own descendant "a2x".*cycle/
  );
  await assert.rejects(
    () => env.tool.execute({ action: 'update', id: 'a', parentId: 'a1', workspace: 'Work Two' }, {}),
    /own descendant "a1".*cycle/
  );
  assert.equal(fs.readFileSync(env.stateFile, 'utf8'), before);
  assert.equal(readState(env.dir).devices[0].projects[0].roots[0].title, 'Alpha');
});

test('delete moves the whole subtree into trash with correct parentId/index and can be restored', async () => {
  const env = applyWithState();
  const original = readState(env.dir);
  const before = original.updatedAt;
  const res = await run(env, { action: 'delete', id: 'a2' });
  assert.equal(res.action, 'delete');
  assert.equal(res.id, 'a2');
  assert.equal(res.workspaceId, 'p1');
  assert.equal(res.deleted, 2);
  const after = readState(env.dir);
  assert.ok(after.updatedAt > before);
  const p1 = after.devices[0].projects[0];
  assert.deepEqual(p1.roots[0].subs.map((n) => n.id), ['a1']);
  assert.equal(p1.trash.length, 2, 'existing trash kept + one appended entry');
  const entry = p1.trash[1];
  assert.equal(entry.label, 'Alpha second');
  assert.equal(entry.parentId, 'a');
  assert.equal(entry.index, 1);
  assert.equal(typeof entry.at, 'number');
  assert.ok(entry.at > 0);
  assert.equal(entry.node.id, 'a2');
  assert.equal(entry.node.subs[0].id, 'a2x');

  // Simulate the Client's trash restoration for this entry.
  const restored = structuredClone(after);
  const pr = restored.devices[0].projects[0];
  const e = pr.trash[1];
  pr.trash.splice(1, 1);
  const parent = pr.roots.find((n) => n.id === e.parentId);
  parent.subs.splice(e.index, 0, e.node);
  assert.deepEqual(pr.roots, original.devices[0].projects[0].roots);

  // Root deletion records its index in roots and parentId: null.
  const res2 = await run(env, { action: 'delete', id: 'b' });
  assert.equal(res2.deleted, 1);
  const p1b = readState(env.dir).devices[0].projects[0];
  assert.deepEqual(p1b.roots.map((n) => n.id), ['a', 'c']);
  const e2 = p1b.trash.at(-1);
  assert.equal(e2.parentId, null);
  assert.equal(e2.index, 1);
  assert.equal(e2.label, 'Beta');

  const bytes = fs.readFileSync(env.stateFile, 'utf8');
  await assert.rejects(
    () => env.tool.execute({ action: 'delete', id: 'c', workspace: 'Work Two' }, {}),
    /Task "c" is in workspace "工作一" \(p1\), not "Work Two"/
  );
  await assert.rejects(() => env.tool.execute({ action: 'delete', id: 'nope' }, {}), /Task "nope" was not found/);
  await assert.rejects(() => env.tool.execute({ action: 'delete' }, {}), /delete requires id/);
  assert.equal(fs.readFileSync(env.stateFile, 'utf8'), bytes);
});

test('clear moves roots into the workspace trash and keeps existing trash', async () => {
  const env = applyWithState();
  const original = readState(env.dir);
  const res = await run(env, { action: 'clear' });
  assert.equal(res.action, 'clear');
  assert.equal(res.clearedWorkspaces, 1);
  assert.equal(res.clearedRoots, 3);
  assert.equal(res.clearedTasks, 6);
  assert.deepEqual(res.workspaces, [{ id: 'p1', name: '工作一', clearedRoots: 3, clearedTasks: 6 }]);
  const after = readState(env.dir);
  const p1 = after.devices[0].projects[0];
  assert.deepEqual(p1.roots, []);
  assert.equal(p1.trash.length, 4);
  assert.equal(p1.trash[0].label, '旧回收');
  const added = p1.trash.slice(1);
  assert.deepEqual(added.map((e) => e.label), ['Alpha', 'Beta', 'Gamma']);
  assert.deepEqual(added.map((e) => e.index), [0, 1, 2]);
  assert.deepEqual(added.map((e) => e.parentId), [null, null, null]);
  assert.deepEqual(added.map((e) => e.node.id), ['a', 'b', 'c']);
  assert.ok(added.every((e) => typeof e.at === 'number' && e.at > 0));
  assert.deepEqual(after.devices[0].projects[1].roots.map((n) => n.id), ['d'], 'other workspace untouched');
  assert.deepEqual(after.devices[1].projects[0].roots.map((n) => n.id), ['r'], 'remote device untouched');
  assert.equal(after.activeProjectId, 'p1');

  // Restore all three entries at their original indexes → original roots.
  const restored = structuredClone(after);
  const pr = restored.devices[0].projects[0];
  const entries = pr.trash.splice(1).sort((a, b) => a.index - b.index);
  for (const e of entries) pr.roots.splice(e.index, 0, e.node);
  assert.deepEqual(pr.roots, original.devices[0].projects[0].roots);

  // Clearing again is a no-op.
  const before = fs.readFileSync(env.stateFile, 'utf8');
  const again = await run(env, { action: 'clear' });
  assert.deepEqual(again, { action: 'clear', clearedWorkspaces: 0, clearedRoots: 0, clearedTasks: 0, workspaces: [] });
  assert.equal(fs.readFileSync(env.stateFile, 'utf8'), before);
  assert.match(render(env, { action: 'clear' }, again), /Nothing was cleared/);
});

test('clear allWorkspaces covers every workspace on the active device only', async () => {
  const env = applyWithState();
  const before = readState(env.dir);
  await assert.rejects(
    () => env.tool.execute({ action: 'clear', allWorkspaces: true, workspace: '工作一' }, {}),
    /allWorkspaces: true cannot also take workspace/
  );
  assert.equal(readState(env.dir).updatedAt, before.updatedAt);

  const res = await run(env, { action: 'clear', allWorkspaces: true });
  assert.equal(res.clearedWorkspaces, 2);
  assert.equal(res.clearedRoots, 4);
  assert.equal(res.clearedTasks, 8);
  assert.deepEqual(res.workspaces, [
    { id: 'p1', name: '工作一', clearedRoots: 3, clearedTasks: 6 },
    { id: 'p2', name: 'Work Two', clearedRoots: 1, clearedTasks: 2 }
  ]);
  const after = readState(env.dir);
  for (const p of after.devices[0].projects) assert.deepEqual(p.roots, []);
  assert.equal(after.devices[0].projects[0].trash.length, 4);
  assert.equal(after.devices[0].projects[1].trash.length, 1);
  assert.equal(after.devices[0].projects[1].trash[0].node.id, 'd');
  assert.equal(after.devices[0].projects[1].trash[0].node.subs[0].id, 'd1');
  assert.deepEqual(after.devices[1].projects[0].roots.map((n) => n.id), ['r'], 'remote device is outside the active-device scope');
  assert.equal(after.activeProjectId, 'p1');

  // An explicit workspace selects just that one.
  const env2 = applyWithState();
  const res2 = await run(env2, { action: 'clear', workspace: 'Work Two' });
  assert.equal(res2.clearedWorkspaces, 1);
  assert.equal(res2.clearedRoots, 1);
  assert.equal(res2.clearedTasks, 2);
  assert.equal(readState(env2.dir).devices[0].projects[0].roots.length, 3);
  assert.deepEqual(readState(env2.dir).devices[0].projects[1].roots, []);
  await assert.rejects(() => env2.tool.execute({ action: 'clear', workspace: 'missing' }, {}), /Workspace "missing" was not found/);
});

test('switch_workspace resolves id or case-insensitive name on the active device and persists', async () => {
  const env = applyWithState();
  const before = readState(env.dir);
  const res = await run(env, { action: 'switch_workspace', workspace: ' work two ' });
  assert.deepEqual(res, { action: 'switch_workspace', workspaceId: 'p2', workspaceName: 'Work Two' });
  let st = readState(env.dir);
  assert.equal(st.activeDeviceId, 'local');
  assert.equal(st.activeProjectId, 'p2');
  assert.ok(st.updatedAt > before.updatedAt);
  assert.match(render(env, { action: 'switch_workspace', workspace: 'p2' }, res), /cwd is unchanged/);
  const res2 = await run(env, { action: 'switch_workspace', workspace: 'p2' });
  assert.equal(res2.workspaceId, 'p2');

  // Already active → no save.
  const bytes = fs.readFileSync(env.stateFile, 'utf8');
  await run(env, { action: 'switch_workspace', workspace: 'Work Two' });
  assert.equal(fs.readFileSync(env.stateFile, 'utf8'), bytes);

  // list now defaults to the new active workspace.
  const listed = await run(env, { action: 'list' });
  assert.equal(listed.current.id, 'p2');
  assert.deepEqual(listed.workspaces.map((w) => w.active), [false, true, false]);

  await assert.rejects(
    () => env.tool.execute({ action: 'switch_workspace', workspace: 'Remote WS' }, {}),
    /Workspace "Remote WS" was not found on the active device\. Available workspaces: "工作一" \(p1\)/
  );
  await assert.rejects(() => env.tool.execute({ action: 'switch_workspace' }, {}), /switch_workspace requires workspace/);
  assert.equal(fs.readFileSync(env.stateFile, 'utf8'), bytes);

  // Duplicate names are an error that lists the ids; an exact id still wins.
  const dup = baseState();
  dup.devices[0].projects.push({ id: 'p4', name: 'work two', roots: [], trash: [] });
  const envDup = applyWithState(dup);
  const dupBytes = fs.readFileSync(envDup.stateFile, 'utf8');
  await assert.rejects(
    () => envDup.tool.execute({ action: 'switch_workspace', workspace: 'WORK TWO' }, {}),
    /Workspace "WORK TWO" is ambiguous\. Use one of these ids: p2, p4\./
  );
  assert.equal(fs.readFileSync(envDup.stateFile, 'utf8'), dupBytes);
  const byId = await run(envDup, { action: 'switch_workspace', workspace: 'p4' });
  assert.equal(byId.workspaceId, 'p4');
  assert.equal(readState(envDup.dir).activeProjectId, 'p4');
});

test('list is bounded to 200 tasks and about 16000 characters and declares truncation', async () => {
  const roots = [];
  for (let i = 0; i < 120; i++) {
    roots.push(task('r' + i, ('Task ' + i + ' ').padEnd(500, 'x'), {
      subs: [task('r' + i + 'a', 'child a of ' + i), task('r' + i + 'b', 'child b of ' + i)]
    }));
  }
  const env = applyWithState({
    schema: 2,
    devices: [{ id: 'local', name: '本机', kind: 'local', projects: [{ id: 'big', name: 'Big', roots, trash: [] }] }],
    activeDeviceId: 'local', activeProjectId: 'big'
  });
  const res = await run(env, { action: 'list' });
  assert.equal(res.totalTasks, 360);
  assert.ok(res.tasks.length > 0);
  assert.ok(res.tasks.length <= 200, 'at most 200 task rows: ' + res.tasks.length);
  assert.ok(res.tasks.length < 360);
  assert.equal(res.truncated, true);
  assert.deepEqual(res.tasks.slice(0, 3).map((t) => t.id), ['r0', 'r0a', 'r0b']);
  const text = render(env, { action: 'list' }, res);
  assert.ok(text.length <= 16000, 'rendered list text is bounded: ' + text.length);
  assert.match(text, /truncated=true/);
  assert.match(text, /^Truncated: showing only \d+ of 360 tasks/m);

  const small = applyWithState();
  const smallRes = await run(small, { action: 'list' });
  assert.equal(smallRes.truncated, false);
  assert.equal(smallRes.tasks.length, 6);
});

test('createStore.save makes updatedAt strictly increasing even within one millisecond', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-todo-tools-clock-'));
  const store = createStore({ dataDir: dir });
  let prev = store.get().updatedAt;
  for (let i = 0; i < 25; i++) {
    const next = normalizeState(store.get());
    next.updatedAt = 0; // prove the store owns monotonicity, not the caller
    store.save(next);
    const now = store.get().updatedAt;
    assert.ok(now > prev, 'save ' + i + ': ' + now + ' > ' + prev);
    prev = now;
    assert.equal(JSON.parse(fs.readFileSync(store.file, 'utf8')).updatedAt, now);
  }
});
