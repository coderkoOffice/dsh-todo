import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  apply, seedState, normalizeState, applyChatMessage,
  applyTodoAiResult, parseTodoAiOutput, isTitleLocked, buildTodoAiInput,
  collectSubtaskTitles, TODO_AI_SYSTEM_PROMPT,
  isMeaninglessUserMessage, aiFailures
} from '../index.js';

function tmpDir() {
  aiFailures.clear();
  return fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-todo-ai-test-'));
}

function linkedState() {
  const state = seedState();
  applyChatMessage(state, { sessionId: 's1', text: '发布页改版', cwd: '/tmp/ai-workspace' });
  applyChatMessage(state, { sessionId: 's1', text: '对齐文案', cwd: '/tmp/ai-workspace' });
  const root = rootOf(state, 's1');
  return { state, root };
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

test('rule-created session task titles are auto-owned; legacy/unknown titles are locked', () => {
  const { root } = linkedState();
  assert.equal(root.title, '发布页改版');
  assert.equal(root.titleSource, 'auto');
  assert.equal(isTitleLocked(root), false);
  assert.deepEqual(root.subs.map((s) => s.titleSource), ['auto']);

  // Missing/unknown titleSource = legacy data: conservatively user-owned.
  assert.equal(isTitleLocked({ id: 'x', title: '旧任务' }), true);
  assert.equal(isTitleLocked({ id: 'x', title: '旧的', titleSource: 'auto' }), false);
  assert.equal(isTitleLocked({ id: 'x', title: 'AI 的', titleSource: 'ai' }), false);
  assert.equal(isTitleLocked({ id: 'x', title: '我的', titleSource: 'user' }), true);
});

test('normalizeState preserves titleSource and rejects unknown values', () => {
  const n = normalizeState({
    devices: [{ id: 'local', name: 'L', kind: 'local', projects: [{ id: 'p', name: 'P', roots: [
      { id: 'u', title: '我的', titleSource: 'user', subs: [] },
      { id: 'a', title: '模型', titleSource: 'ai', subs: [] },
      { id: 'o', title: '规则', titleSource: 'auto', subs: [] },
      { id: 'bogus', title: '随便', titleSource: 'bogus', subs: [] }
    ], trash: [] }] }]
  });
  const roots = n.devices[0].projects[0].roots;
  assert.deepEqual(roots.map((r) => r.titleSource), ['user', 'ai', 'auto', undefined]);
  assert.equal(isTitleLocked(roots[0]), true);
  assert.equal(isTitleLocked(roots[3]), true);
});

test('applyTodoAiResult updates an auto title, marks it ai, and only appends deduped subtasks', () => {
  const { state, root } = linkedState();
  const changed = applyTodoAiResult(state, {
    sessionId: 's1', rootId: root.id,
    title: '发布页改版与上线',
    subtasks: ['对齐文案', '回归测试', '回归测试', '  - 准备发布说明 ', 42, '']
  });
  assert.equal(changed, true);
  assert.equal(root.title, '发布页改版与上线');
  assert.equal(root.titleSource, 'ai');
  assert.deepEqual(root.subs.map((s) => s.title), ['对齐文案', '回归测试', '准备发布说明']);
  assert.equal(root.subs[1].titleSource, 'ai');
  assert.equal(root.subs[0].titleSource, 'auto', 'existing subtasks are never rewritten');
  assert.equal(root.subs[1].done, false);
  assert.equal(root.subs[1].open, true);
  assert.equal(root.subs[1].prio, 0);
  assert.equal(root.conv.length, 2, 'does not touch the conversation');
});

test('a user-owned title is never renamed by AI, but subtasks can still be added', () => {
  const { state, root } = linkedState();
  root.title = '我自己定的标题';
  root.titleSource = 'user';
  const changed = applyTodoAiResult(state, {
    sessionId: 's1', title: '模型想改成的标题', subtasks: ['补充验收标准']
  });
  assert.equal(changed, true);
  assert.equal(root.title, '我自己定的标题');
  assert.equal(root.titleSource, 'user');
  assert.deepEqual(root.subs.map((s) => s.title), ['对齐文案', '补充验收标准']);

  // Legacy node without titleSource is also protected.
  root.titleSource = undefined;
  assert.equal(applyTodoAiResult(state, { sessionId: 's1', title: '再改一次' }), false);
  assert.equal(root.title, '我自己定的标题');
});

test('AI result is dropped when the linked task was deleted meanwhile', () => {
  const { state, root } = linkedState();
  const dev = state.devices.find((d) => d.id === state.activeDeviceId);
  const proj = dev.projects.find((p) => p.dshCwd === '/tmp/ai-workspace');
  proj.roots = proj.roots.filter((r) => r.id !== root.id);
  const before = JSON.stringify(state);
  assert.equal(applyTodoAiResult(state, { sessionId: 's1', rootId: root.id, title: '不该复活', subtasks: ['x'] }), false);
  assert.equal(JSON.stringify(state), before);
});

test('applyTodoAiResult caps subtasks per call and never changes nested task titles', () => {
  const { state, root } = linkedState();
  root.subs.push({ id: 'deep', title: '已有分组', done: false, open: true, prio: 0, subs: [
    { id: 'deep1', title: '深层任务', done: true, open: true, prio: 2, subs: [] }
  ] });
  applyTodoAiResult(state, {
    sessionId: 's1', title: null,
    subtasks: Array.from({ length: 20 }, (_, i) => '新子任务' + i).concat(['深层任务'])
  });
  const added = root.subs.filter((s) => s.title.startsWith('新子任务'));
  assert.equal(added.length, 8);
  assert.equal(root.subs.length, 1 + 1 + 8);
  const deep = root.subs.find((s) => s.id === 'deep');
  assert.equal(deep.title, '已有分组');
  assert.equal(deep.subs[0].title, '深层任务');
  assert.equal(deep.subs[0].done, true);
  assert.deepEqual(collectSubtaskTitles(root).slice(0, 2), ['对齐文案', '已有分组']);
});

test('parseTodoAiOutput accepts plain JSON, a fenced object, and cleans/limits output', () => {
  const plain = parseTodoAiOutput('{"title":"发布页改版","subtasks":["回归测试"]}');
  assert.deepEqual(plain, { title: '发布页改版', subtasks: ['回归测试'] });

  const fenced = parseTodoAiOutput('Here you go:\n```json\n{"title":"  \\"上线\\"  ","subtasks":["- 写文档","1. 发送通知"]}\n```');
  assert.deepEqual(fenced, { title: '上线', subtasks: ['写文档', '发送通知'] });

  const locked = parseTodoAiOutput('{"title":null,"subtasks":[]}');
  assert.deepEqual(locked, { title: null, subtasks: [] });

  const many = parseTodoAiOutput(JSON.stringify({ title: 't', subtasks: Array.from({ length: 30 }, (_, i) => 's' + i) }));
  assert.equal(many.subtasks.length, 8);
  const long = parseTodoAiOutput(JSON.stringify({ title: 'x'.repeat(500), subtasks: ['y'.repeat(500)] }));
  assert.equal(long.title.length, 120);
  assert.equal(long.subtasks[0].length, 120);

  assert.equal(parseTodoAiOutput('not json at all'), null);
  assert.equal(parseTodoAiOutput('[1,2]'), null);
  assert.equal(parseTodoAiOutput(''), null);
  assert.equal(parseTodoAiOutput(null), null);
});

test('buildTodoAiInput carries title lock state, existing subtask titles and recent user messages', () => {
  const { state, root } = linkedState();
  applyChatMessage(state, { sessionId: 's1', text: '再补一条', cwd: '/tmp/ai-workspace' });
  const input = JSON.parse(buildTodoAiInput(root, '再补一条'));
  assert.equal(input.currentTitle, '发布页改版');
  assert.equal(input.titleLocked, false);
  assert.deepEqual(input.existingSubtasks, ['对齐文案', '再补一条']);
  assert.equal(input.newMessage, '再补一条');
  assert.equal(input.recentUserMessages.length, 3);
  root.titleSource = 'user';
  assert.equal(JSON.parse(buildTodoAiInput(root, 'x')).titleLocked, true);
  assert.ok(TODO_AI_SYSTEM_PROMPT.includes('titleLocked'));
  assert.ok(TODO_AI_SYSTEM_PROMPT.includes('title must be null'));
});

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

function makeLlm(reply) {
  const prepareCalls = [];
  const streamCalls = [];
  return {
    prepareCalls,
    streamCalls,
    async prepareCall(config, signal, configure) {
      prepareCalls.push({ config, hasSignal: !!signal });
      const controls = configure ? configure({ ...config }, { reasoning: { efforts: [{ id: 'low' }] } }) : config;
      return {
        config: { ...config, ...controls },
        async *stream(options) {
          streamCalls.push(options);
          const text = typeof reply === 'function' ? reply(options) : reply;
          yield { type: 'text-delta', index: 0, text };
          yield { type: 'finish', reason: { kind: 'stop' } };
        }
      };
    }
  };
}

function makeFailureLlm(behavior) {
  const prepareCalls = [];
  const streamCalls = [];
  return {
    prepareCalls,
    streamCalls,
    async prepareCall(config, signal) {
      prepareCalls.push({ config, hasSignal: !!signal });
      if (behavior.prepareError) throw behavior.prepareError;
      return {
        config,
        async *stream(options) {
          streamCalls.push(options);
          const step = behavior.calls
            ? behavior.calls[Math.min(prepareCalls.length - 1, behavior.calls.length - 1)]
            : behavior;
          if (step.streamError) throw step.streamError;
          if (step.awaitAbort) {
            if (options.signal.aborted) throw new Error('aborted');
            await new Promise((_, reject) => {
              options.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
            });
          }
          if (step.text) yield { type: 'text-delta', index: 0, text: step.text };
          yield { type: 'finish', reason: { kind: step.finish || 'stop' } };
        }
      };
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

function cjkCount(text) {
  return (String(text).match(/[\u3400-\u9FFF\uF900-\uFAFF]/g) || []).length;
}

async function waitForAiFailure(sessionId, expected, timeoutMs = 1200) {
  const started = Date.now();
  for (;;) {
    const rec = aiFailures.get(sessionId);
    if (rec && (!expected || rec.reason === expected)) return rec;
    if (Date.now() - started > timeoutMs) {
      throw new Error('timed out waiting for aiFailure ' + expected + ': ' + JSON.stringify(rec));
    }
    await new Promise((r) => setTimeout(r, 10));
  }
}

async function captureWarn(fn) {
  const orig = console.warn;
  const lines = [];
  console.warn = (...args) => { lines.push(args.join(' ')); };
  try { await fn(); } finally { console.warn = orig; }
  return lines;
}

const sessionsService = {
  get(id) {
    if (id !== 's1') return null;
    return {
      header: { cwd: '/tmp/ai-workspace' },
      requestHeader() { return { config: { provider: 'fake-provider', model: 'fake-model' } }; }
    };
  }
};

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

test('auto-link triggers an async model refinement through the session model route and persists it', async () => {
  const dir = tmpDir();
  const llm = makeLlm(JSON.stringify({ title: '发布页改版上线', subtasks: ['回归测试'] }));
  const ctx = makeCtx({ llm, sessions: sessionsService });
  apply(ctx, { dataDir: dir });
  ctx.emit('agent/inbox/inserted', {
    agent: { id: 's1' },
    message: { content: [{ type: 'text', text: '发布页改版' }] }
  });
  ctx.emit('agent/inbox/inserted', {
    agent: { id: 's1' },
    message: { content: [{ type: 'text', text: '对齐文案' }] }
  });
  const state = await waitForState(dir, (s) => {
    const r = rootOf(s, 's1');
    return r && r.title === '发布页改版上线';
  });
  const root = rootOf(state, 's1');
  assert.equal(root.titleSource, 'ai');
  assert.deepEqual(root.subs.map((s) => s.title), ['对齐文案', '回归测试']);
  assert.equal(root.subs[1].titleSource, 'ai');
  assert.equal(root.sessionId, 's1');

  assert.ok(llm.prepareCalls.length >= 1, 'auto-link triggered a model refinement');
  const lastPrepare = llm.prepareCalls[llm.prepareCalls.length - 1];
  assert.equal(lastPrepare.config.provider, 'fake-provider');
  assert.equal(lastPrepare.config.model, 'fake-model');
  assert.equal(lastPrepare.config.maxTokens, 320);
  assert.equal(lastPrepare.hasSignal, true);
  const options = llm.streamCalls[llm.streamCalls.length - 1];
  assert.equal(options.purpose, 'dsh-todo-auto');
  assert.equal(options.sessionId, 's1');
  assert.equal(options.system, TODO_AI_SYSTEM_PROMPT);
  assert.equal(options.reasoningEffort, 'low');
  assert.equal(options.signal.aborted, false);
  const modelInput = JSON.parse(options.messages[0].content[0].text);
  assert.equal(modelInput.titleLocked, false);
  assert.equal(modelInput.currentTitle, '发布页改版');
  assert.deepEqual(modelInput.existingSubtasks, ['对齐文案']);
});

test('user-locked title survives the next model refinement while the model still adds subtasks', async () => {
  const dir = tmpDir();
  const first = makeCtx({ llm: makeLlm(JSON.stringify({ title: '发布页改版上线', subtasks: [] })), sessions: sessionsService });
  apply(first, { dataDir: dir });
  first.emit('agent/inbox/inserted', {
    agent: { id: 's1' }, message: { content: [{ type: 'text', text: '发布页改版' }] }
  });
  first.emit('agent/inbox/inserted', {
    agent: { id: 's1' }, message: { content: [{ type: 'text', text: '对齐文案' }] }
  });
  await waitForState(dir, (s) => rootOf(s, 's1') && rootOf(s, 's1').title === '发布页改版上线');

  // The todo client marks a manual title edit as titleSource='user'; persist and reload.
  const file = path.join(dir, 'state.json');
  const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
  const storedRoot = rootOf(stored, 's1');
  storedRoot.title = '我自己改的标题';
  storedRoot.titleSource = 'user';
  fs.writeFileSync(file, JSON.stringify(stored));

  const llm2 = makeLlm(JSON.stringify({ title: 'AI 又想改标题', subtasks: ['补充验收标准'] }));
  const second = makeCtx({ llm: llm2, sessions: sessionsService });
  apply(second, { dataDir: dir });
  second.emit('agent/inbox/inserted', {
    agent: { id: 's1' }, message: { content: [{ type: 'text', text: '记得补充验收标准' }] }
  });
  const state = await waitForState(dir, (s) => {
    const r = rootOf(s, 's1');
    return r && r.subs.some((x) => x.title === '补充验收标准');
  });
  const root = rootOf(state, 's1');
  assert.equal(root.title, '我自己改的标题');
  assert.equal(root.titleSource, 'user');
  assert.deepEqual(root.subs.map((s) => s.title), ['对齐文案', '记得补充验收标准', '补充验收标准']);
  const modelInput = JSON.parse(llm2.streamCalls[0].messages[0].content[0].text);
  assert.equal(modelInput.titleLocked, true);
  assert.equal(modelInput.currentTitle, '我自己改的标题');
});

test('auto-link ignores system-injected user-role messages and only tracks real prompts', async () => {
  const dir = tmpDir();
  const llm = makeLlm(JSON.stringify({ title: null, subtasks: [] }));
  const ctx = makeCtx({ llm, sessions: sessionsService });
  apply(ctx, { dataDir: dir });
  ctx.emit('agent/inbox/inserted', {
    agent: { id: 's1' },
    message: {
      role: 'user',
      source: { kind: 'user-approval' },
      content: [{ type: 'text', text: 'The user changed the approval policy from "ask the user for approval" to "never ask the user for approval".' }]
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
  assert.equal(llm.streamCalls.length, 0, 'no AI refinement for system notices');
  assert.equal(rootOf(JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')), 's1'), null);
  ctx.emit('agent/inbox/inserted', {
    agent: { id: 's1' },
    message: {
      role: 'user',
      source: { kind: 'user' },
      content: [{ type: 'text', text: '真实的用户需求' }]
    }
  });
  const state = await waitForState(dir, (s) => !!rootOf(s, 's1'));
  assert.equal(rootOf(state, 's1').title, '真实的用户需求');
});

test('invalid model output leaves the rule-based title untouched and does not throw', async () => {
  const dir = tmpDir();
  const llm = makeLlm('this is not JSON');
  const ctx = makeCtx({ llm, sessions: sessionsService });
  apply(ctx, { dataDir: dir });
  ctx.emit('agent/inbox/inserted', {
    agent: { id: 's1' }, message: { content: [{ type: 'text', text: '稳定压倒一切' }] }
  });
  ctx.emit('agent/inbox/inserted', {
    agent: { id: 's1' }, message: { content: [{ type: 'text', text: '先把开关关掉' }] }
  });
  const state = await waitForState(dir, (s) => {
    const r = rootOf(s, 's1');
    return r && r.conv && r.conv.length === 2;
  });
  await new Promise((r) => setTimeout(r, 60));
  const root = rootOf(state, 's1');
  assert.equal(root.title, '稳定压倒一切');
  assert.equal(root.titleSource, 'auto');
  assert.deepEqual(root.subs.map((s) => s.title), ['先把开关关掉']);
  assert.ok(llm.streamCalls.length >= 1, 'invalid model output is handled without throwing');
});

// --- R-1: always condense auto/ai titles -----------------------------------

const LONG_USER_PROMPT = '安装插件报错ion to github.com timed out after 5000ms 宿主在开始安装前自己检查了 GitHub 的连通性，5 秒内没连上就放弃了这次安装，pnpm 还没有开始，profile 没有任何改动。如果手动 `git ls-remote` 能连上（例如已给 git 配好代理或换过 TLS 后端），把宿主 plugin-manager 的 `githubConnectionTimeoutMs` 调大再试（cordis.yml 里该插件的 config）。 dsh: connection to github.com timed out after 5000ms，我本地代理127.0.0.1的端口是1087帮我改到可以连上github.com';

test('R-1 prompt always requires a short condensed title and forbids verbatim long/multiline copies', () => {
  assert.ok(TODO_AI_SYSTEM_PROMPT.includes('titleLocked'));
  assert.ok(TODO_AI_SYSTEM_PROMPT.includes('title must be null'));
  assert.match(TODO_AI_SYSTEM_PROMPT, /ALWAYS output a concise title/i);
  assert.match(TODO_AI_SYSTEM_PROMPT, /NEVER reproduce a long currentTitle or multi-line original user text verbatim/i);
  assert.match(TODO_AI_SYSTEM_PROMPT, /16 CJK characters/);
});

test('T-1: 338-char original gets an AI-condensed title while sourceText and conv keep the full prompt', async () => {
  assert.equal(LONG_USER_PROMPT.length, 338);
  const dir = tmpDir();
  const llm = makeLlm(JSON.stringify({ title: '配置代理修复GitHub连接超时', subtasks: [] }));
  const ctx = makeCtx({ llm, sessions: sessionsService });
  apply(ctx, { dataDir: dir });
  emitUser(ctx, 's1', LONG_USER_PROMPT);
  const state = await waitForState(dir, (s) => rootOf(s, 's1') && rootOf(s, 's1').titleSource === 'ai');
  const roots = state.devices.flatMap((d) => d.projects.flatMap((p) => p.roots || []))
    .filter((r) => r.sessionId === 's1');
  assert.equal(roots.length, 1, 'no duplicate root');
  const root = roots[0];
  assert.equal(root.title, '配置代理修复GitHub连接超时');
  assert.ok(cjkCount(root.title) <= 24, 'title is ≤ 24 CJK chars');
  assert.equal(root.titleSource, 'ai');
  assert.equal(root.sourceText, LONG_USER_PROMPT, 'full original preserved in sourceText');
  assert.equal(root.conv[0].text, LONG_USER_PROMPT, 'full original preserved in conv');
  assert.deepEqual(root.subs, []);
  assert.equal(llm.prepareCalls.length, 1);
  assert.equal(llm.prepareCalls[0].config.maxTokens, 320);
  const modelInput = JSON.parse(llm.streamCalls[0].messages[0].content[0].text);
  assert.equal(modelInput.currentTitle, LONG_USER_PROMPT.slice(0, 500));
  assert.equal(modelInput.titleLocked, false);
});

test('T-2: legacy (missing titleSource) locked titles are never rewritten but subtasks are still appended', async () => {
  const dir = tmpDir();
  const first = makeCtx({ llm: makeLlm(JSON.stringify({ title: null, subtasks: [] })), sessions: sessionsService });
  apply(first, { dataDir: dir });
  emitUser(first, 's1', '旧任务原文');
  await waitForState(dir, (s) => !!rootOf(s, 's1'));
  const file = path.join(dir, 'state.json');
  const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete rootOf(stored, 's1').titleSource;
  fs.writeFileSync(file, JSON.stringify(stored));

  const llm = makeLlm(JSON.stringify({ title: '模型想改名', subtasks: ['补充验收标准'] }));
  const ctx = makeCtx({ llm, sessions: sessionsService });
  apply(ctx, { dataDir: dir });
  emitUser(ctx, 's1', '记得补充验收标准');
  const state = await waitForState(dir, (s) => {
    const r = rootOf(s, 's1');
    return r && r.subs.some((x) => x.title === '补充验收标准');
  });
  const root = rootOf(state, 's1');
  assert.equal(root.title, '旧任务原文');
  assert.equal(root.titleSource, undefined);
  assert.equal(JSON.parse(llm.streamCalls[llm.streamCalls.length - 1].messages[0].content[0].text).titleLocked, true);
});

// --- R-3: conservative meaningless-message filter -------------------------

test('R-3 pure filter: blanks, punctuation/symbols/emoji and exact acknowledgements are skipped, short instructions are not', () => {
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

test('T-3: meaningless messages do not change GET /api/dsh-todo/state or call llm; short instructions still create tasks', async () => {
  const dir = tmpDir();
  const llm = makeLlm(JSON.stringify({ title: '修一下', subtasks: [] }));
  const ctx = makeCtx({ llm, sessions: sessionsService });
  apply(ctx, { dataDir: dir });
  const before = await apiGetState(ctx);
  for (const text of ['', '   ', '😀', '...', '好的！', '「OK」', 'Thanks!', '嗯嗯', '收到。', '+1', 'thank you.']) {
    emitUser(ctx, 's1', text);
  }
  await new Promise((r) => setTimeout(r, 80));
  const after = await apiGetState(ctx);
  assert.deepEqual(after, before, 'state API is byte-for-byte identical after skipped messages');
  assert.equal(llm.prepareCalls.length, 0, 'no AI refinement for skipped messages');
  assert.equal(aiFailures.has('s1'), false, 'no failure record for skipped messages');

  emitUser(ctx, 's1', '修一下');
  const state = await waitForState(dir, (s) => !!rootOf(s, 's1'));
  assert.equal(rootOf(state, 's1').title, '修一下');
  assert.equal(llm.prepareCalls.length, 1, 'one real message → exactly one AI request');
  assert.equal(llm.prepareCalls[0].config.maxTokens, 320);
});

// --- R-2: failure observability, route retry and recovery ------------------

test('R-2 no-llm failure: rule task is saved and warn has no user text', async () => {
  const dir = tmpDir();
  const ctx = makeCtx({ sessions: sessionsService });
  apply(ctx, { dataDir: dir });
  const secret = 'PRIVATE_USER_CONTENT_不要出现在日志';
  const warns = await captureWarn(async () => {
    emitUser(ctx, 's1', secret);
    await waitForAiFailure('s1', 'no-llm');
  });
  const root = rootOf(JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')), 's1');
  assert.equal(root.title, secret);
  assert.equal(root.titleSource, 'auto');
  assert.equal(aiFailures.get('s1').reason, 'no-llm');
  assert.ok(warns.some((w) => w === '[dsh-todo] ai-title skipped: no-llm session=s1'));
  assert.ok(warns.every((w) => !w.includes(secret)), 'warn never includes user content');
});

test('T-4: no-route retries once after ~400ms, records no-route on give-up, and next message succeeds', async () => {
  const dir = tmpDir();
  let ready = false;
  const sessions = {
    get(id) {
      if (id !== 's1') return null;
      return {
        header: { cwd: '/tmp/ai-workspace' },
        requestHeader() { return ready ? { config: { provider: 'fake-provider', model: 'fake-model' } } : { config: {} }; }
      };
    }
  };
  const llm = makeFailureLlm({ text: '{"title":"精简后的标题","subtasks":[]}' });
  const ctx = makeCtx({ llm, sessions });
  apply(ctx, { dataDir: dir });
  const warns = await captureWarn(async () => {
    emitUser(ctx, 's1', '第一条完整需求原文');
    await waitForAiFailure('s1', 'no-route');
  });
  assert.equal(llm.prepareCalls.length, 0, 'no model call without a route');
  assert.ok(warns.some((w) => w === '[dsh-todo] ai-title skipped: no-route session=s1'));
  assert.equal(aiFailures.get('s1').attempts, 1);

  ready = true;
  aiFailures.delete('s1');
  emitUser(ctx, 's1', '继续完善');
  const state = await waitForState(dir, (s) => rootOf(s, 's1') && rootOf(s, 's1').titleSource === 'ai');
  assert.equal(rootOf(state, 's1').title, '精简后的标题');
  assert.equal(llm.prepareCalls.length, 1, 'the next real message retried the AI call once');
  assert.equal(aiFailures.has('s1'), false, 'success clears the failure record');
});

test('R-2 delayed route: first call finds requestHeader after ~400ms without recording a failure', async () => {
  const dir = tmpDir();
  let ready = false;
  setTimeout(() => { ready = true; }, 120);
  const sessions = {
    get(id) {
      if (id !== 's1') return null;
      return {
        header: { cwd: '/tmp/ai-workspace' },
        requestHeader() { return ready ? { config: { provider: 'p', model: 'm' } } : { config: {} }; }
      };
    }
  };
  const llm = makeLlm(JSON.stringify({ title: '延迟路由标题', subtasks: [] }));
  const ctx = makeCtx({ llm, sessions });
  apply(ctx, { dataDir: dir });
  const started = Date.now();
  emitUser(ctx, 's1', '等待路由的真实需求');
  const state = await waitForState(dir, (s) => rootOf(s, 's1') && rootOf(s, 's1').titleSource === 'ai');
  assert.equal(rootOf(state, 's1').title, '延迟路由标题');
  assert.equal(llm.prepareCalls.length, 1);
  assert.ok(Date.now() - started >= 300, 'AI request waited for the delayed route');
  assert.equal(aiFailures.has('s1'), false);
});

test('T-4 failure reason codes are observable, rule tasks stay on disk, and the next message can succeed', async () => {
  const cases = [
    { reason: 'finish-not-stop', llm: makeFailureLlm({ text: '{"title":"不该写入","subtasks":[]}', finish: 'max-tokens' }) },
    { reason: 'invalid-json', llm: makeFailureLlm({ text: 'not json' }) },
    { reason: 'empty-result', llm: makeFailureLlm({ text: '{"title":null,"subtasks":[]}' }) },
    { reason: 'request-error', llm: makeFailureLlm({ prepareError: new Error('network down') }) }
  ];
  for (const c of cases) {
    const dir = tmpDir();
    const sessionId = 's-' + c.reason;
    const sessions = {
      get: (id) => id === sessionId ? {
        header: { cwd: '/tmp/ai-workspace' },
        requestHeader: () => ({ config: { provider: 'fake-provider', model: 'fake-model' } })
      } : null
    };
    const ctx = makeCtx({ llm: c.llm, sessions });
    aiFailures.delete(sessionId);
    apply(ctx, { dataDir: dir });
    const warns = await captureWarn(async () => {
      emitUser(ctx, sessionId, '不能被改写的原话');
      await waitForAiFailure(sessionId, c.reason);
    });
    const root = rootOf(JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')), sessionId);
    assert.equal(root.title, '不能被改写的原话', c.reason + ' keeps rule title');
    assert.equal(root.titleSource, 'auto');
    assert.equal(aiFailures.get(sessionId).reason, c.reason);
    assert.ok(warns.some((w) => w === '[dsh-todo] ai-title skipped: ' + c.reason + ' session=' + sessionId));
    assert.equal(c.llm.prepareCalls.length, 1, c.reason + ' makes only one auxiliary request');
    assert.equal(c.llm.prepareCalls[0].config.maxTokens, 320);
  }

  // Recovery: same session fails once (empty-result), then succeeds on the next real message.
  const dir = tmpDir();
  const llm = makeFailureLlm({
    calls: [
      { text: '{"title":null,"subtasks":[]}' },
      { text: '{"title":"重试后精简标题","subtasks":[]}' }
    ]
  });
  const ctx = makeCtx({ llm, sessions: sessionsService });
  aiFailures.delete('s1');
  apply(ctx, { dataDir: dir });
  await captureWarn(async () => {
    emitUser(ctx, 's1', '第一条消息');
    await waitForAiFailure('s1', 'empty-result');
  });
  emitUser(ctx, 's1', '第二条消息');
  const state = await waitForState(dir, (s) => rootOf(s, 's1') && rootOf(s, 's1').titleSource === 'ai');
  assert.equal(rootOf(state, 's1').title, '重试后精简标题');
  assert.equal(llm.prepareCalls.length, 2, 'exactly one auxiliary request per real user message');
  assert.ok(llm.prepareCalls.every((c) => c.config.maxTokens === 320));
  assert.equal(aiFailures.has('s1'), false);
});

test('T-4 aborted and timeout reason codes are observable without leaking timers', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const dir = tmpDir();
  const llm = makeFailureLlm({ awaitAbort: true });
  const ctx = makeCtx({ llm, sessions: sessionsService });
  aiFailures.delete('s1');
  apply(ctx, { dataDir: dir });
  const warns = await captureWarn(async () => {
    emitUser(ctx, 's1', '超时第一条');
    emitUser(ctx, 's1', '超时第二条');
    await new Promise((r) => setImmediate(r));
    t.mock.timers.tick(20001);
    await new Promise((r) => setImmediate(r));
  });
  assert.ok(warns.some((w) => w === '[dsh-todo] ai-title skipped: aborted session=s1'), 'superseded request is aborted');
  assert.ok(warns.some((w) => w === '[dsh-todo] ai-title skipped: timeout session=s1'), 'timeout is classified');
  const root = rootOf(JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')), 's1');
  assert.equal(root.title, '超时第一条');
  assert.equal(root.titleSource, 'auto');
  assert.equal(llm.prepareCalls.length, 2, 'one auxiliary request per real message');
});
