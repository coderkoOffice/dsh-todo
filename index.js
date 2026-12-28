/**
 * dsh-todo-coderko — Host half.
 *
 * Owns the todo state file and a small HTTP API the Client half uses:
 *   GET  /api/dsh-todo/state             → { ok, state, meta }
 *   POST /api/dsh-todo/state             → { ok, savedAt }      body: { state }
 *   GET  /api/dsh-todo/update/check      → { ok, bundle, result }
 *   POST /api/dsh-todo/update            → { ok, result }       body: { version, registry?, requestId? }
 *   GET  /api/dsh-todo/update/progress   → { ok, steps }        ?requestId=...
 *
 * Agent tool: `todo_manage` on ctx.tools (list / add / update / delete / clear /
 * switch_workspace) over the same store — see the `todo_manage` section below.
 *
 * The update endpoints delegate to the Host `pluginManager` service; this
 * plugin never queries npm / GitHub on its own.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8'));

export const PACKAGE_NAME = PKG.name;
export const VERSION = PKG.version;
export const API_PREFIX = '/api/dsh-todo';

// Cordis plugin-level dependencies: every service the Host half reads through
// ctx.get / ctx.<service> must be declared, or the fiber fails on first access
// ("cannot get property ... without inject"). Kept in sync with cordis.patch.yml.
// The boot sync uses plain host setTimeout, so the plugin does not depend on
// DSH's timer service (renamed `timer` → `std:timer` in DSH 0.4) at all.
export const inject = ['webServer', 'sessions', 'workspaceRegistry', 'llm', 'agentDefaultModel', 'tools'];

const MAX_DEPTH = 16;
const MAX_NODES = 5000;
const MAX_BODY_BYTES = 4 * 1024 * 1024;

function newId() {
  return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function newProjectId() {
  return 'p' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
}

/**
 * Directory of a DSH workspace registration.
 *
 * DSH 0.4 moved the directory from `Workspace.path` into the workspace's
 * default environment (`workspaceRegistry.environments.mainDirectory`).
 * Older DSH still exposes `path` directly, so read that first and fall back
 * to the environment when the property is gone.
 */
export function workspaceDirectory(registry, workspace) {
  if (!workspace || typeof workspace !== 'object') return '';
  if (typeof workspace.path === 'string' && workspace.path) return workspace.path;
  const environments = registry && registry.environments;
  const environmentId = workspace.defaultEnvironmentId;
  if (!environmentId || !environments || typeof environments.mainDirectory !== 'function') return '';
  try {
    const directory = environments.mainDirectory(environmentId);
    return typeof directory === 'string' ? directory : '';
  } catch {
    return '';
  }
}

/**
 * Current DSH workspace registrations in the shape this plugin uses
 * (`{ id, title, path }`), or null when the service is unavailable.
 */
function listWorkspaces(ctx) {
  try {
    const registry = ctx && typeof ctx.get === 'function' ? ctx.get('workspaceRegistry') : undefined;
    if (!registry || typeof registry.list !== 'function') return null;
    const list = registry.list();
    if (!Array.isArray(list)) return null;
    return list.map((workspace) => {
      if (!workspace || typeof workspace !== 'object') return workspace;
      const directory = workspaceDirectory(registry, workspace);
      if (!directory || directory === workspace.path) return workspace;
      // DSH 0.4's Workspace is an entity with getter fields; project only the
      // fields consumed below so its getters are not lost by a spread.
      return { id: workspace.id, title: workspace.title, path: directory };
    });
  } catch {
    return null;
  }
}

/** Authoritative DSH workspace title for a directory / registration id, if any. */
function dshWorkspaceTitleFor(workspaces, id, cwd) {
  if (!Array.isArray(workspaces)) return '';
  const byId = id ? workspaces.find((w) => w && String(w.id) === String(id)) : null;
  const entry = byId || (cwd ? workspaces.find((w) => w && w.path === cwd) : null);
  const title = entry && typeof entry.title === 'string' ? entry.title.trim() : '';
  return title;
}

// Ids shipped by earlier builds as demo devices / workspaces / tasks. They are
// stripped once from persisted state so the UI shows only real DSH workspaces
// and workspaces the user actually added. A demo workspace is removed only when
// its whole tree is still demo data — anything the user added there is kept.
const DEMO_DEVICE_IDS = new Set(['office', 'home', 'server']);
const DEMO_PROJECT_IDS = new Set(['p-default', 'p-web', 'p-app', 'p-design', 'o-crm', 'h-blog', 's-ops']);
const DEMO_TASK_IDS = new Set([
  'seed-drag', 'seed-drag-1', 'seed-drag-2', 'seed-drag-3', 'seed-try', 'seed-try-1', 'seed-try-2', 'seed-next',
  'w1', 'w1-1', 'w1-2', 'w1-3', 'w2', 'w2-1', 'w2-2',
  'm1', 'm1-1', 'm1-2', 'd1', 'd1-1', 'd1-2',
  'c1', 'c1-1', 'c1-2', 'c2', 'c2-1', 'c2-2',
  'b1', 'b1-1', 'b1-2', 'sv1', 'sv1-1', 'sv1-2'
]);

function demoTreeOnly(nodes) {
  if (!Array.isArray(nodes)) return true;
  return nodes.every((n) => n && DEMO_TASK_IDS.has(String(n.id)) && demoTreeOnly(n.subs));
}

/** One-time migration: drop demo devices/workspaces older builds seeded. */
export function stripDemoData(raw) {
  if (!raw || typeof raw !== 'object' || raw.demoStripped === true || !Array.isArray(raw.devices)) return raw;
  const devices = raw.devices
    .filter((d) => d && !DEMO_DEVICE_IDS.has(String(d.id)))
    .map((d) => Object.assign({}, d, {
      projects: (Array.isArray(d.projects) ? d.projects : []).filter((p) =>
        !(p && DEMO_PROJECT_IDS.has(String(p.id)) && demoTreeOnly(p.roots) && demoTreeOnly(p.trash)))
    }));
  return Object.assign({}, raw, { devices, demoStripped: true });
}

/** First run: the only real device is this machine (real hostname). Real DSH
 *  workspaces are discovered from workspaceRegistry on boot; the user can add
 *  their own workspaces from the UI. No fabricated devices/workspaces/tasks. */
export function seedState() {
  return {
    schema: 2,
    updatedAt: Date.now(),
    devices: [{
      id: 'local',
      name: '本机' + (os.hostname() ? ' · ' + os.hostname() : ''),
      kind: 'local', online: true, projects: []
    }],
    activeDeviceId: 'local',
    activeProjectId: null
  };
}

function asString(value, max) {
  return String(value == null ? '' : value).slice(0, max);
}

const NODE_STATUS = ['running', 'attention', 'failed', 'done'];
const REPEAT = ['none', 'daily', 'weekly', 'monthly'];

/**
 * One user message becomes one task, with its line breaks preserved in the
 * title. Multiline prompts are never split into separate tasks or subtasks.
 * Returns null when there is nothing worth turning into a task.
 */
export function splitUserMessage(text) {
  const raw = String(text == null ? '' : text).replace(/\r/g, '');
  const lines = raw.split('\n').map((line) => line.trim());
  while (lines.length && !lines[0]) lines.shift();
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  const title = lines.join('\n').slice(0, 500);
  return title ? { title, subs: [] } : null;
}

/** Pull the readable text out of a UserMessage's content blocks. */
export function messageText(message) {
  if (!message || typeof message !== 'object') return '';
  if (typeof message.text === 'string') return message.text;
  const content = message.content;
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((b) => b && b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text).join('\n');
}

/** DSH injects system notices as user-role messages (approval policy, time context, window activity...). */
function isSystemInjectedText(text) {
  const s = String(text == null ? '' : text).trimStart();
  return s.startsWith('<system-reminder>')
    || s.startsWith('[model changed:')
    || s.startsWith('The user changed the approval policy from')
    || s.startsWith('A user or an automated program interacted with window');
}

const ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/g;
const EDGE_PUNCT_SPACE_RE = /^[\p{P}\p{Z}\s\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD~～]+|[\p{P}\p{Z}\s\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD~～]+$/gu;
const ONLY_PUNCT_SYMBOLS_SPACE_CONTROL_RE = /^[\p{P}\p{S}\p{Z}\p{C}\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0F\u200D]*$/u;
const MEANINGLESS_REPLIES = new Set([
  '好', '好的', '好嘞', '行', '可以', '嗯', '嗯嗯', '收到', '明白', '知道了',
  '谢谢', '感谢', '多谢', '辛苦了', 'ok', 'okay', 'yes', 'yep', 'thanks',
  'thank you', 'got it', 'sure', '+1'
]);

/**
 * Conservative filter for user messages that carry no actionable task.
 * Only blank / zero-width, pure punctuation-symbol-emoji, or an exact
 * acknowledgement word (ignoring edge punctuation and case) is skipped;
 * short instructions like "修一下" or "继续" still create tasks.
 */
export function isMeaninglessUserMessage(text) {
  const s = String(text == null ? '' : text).replace(ZERO_WIDTH_RE, '');
  if (!s.trim()) return true;
  if (ONLY_PUNCT_SYMBOLS_SPACE_CONTROL_RE.test(s)) return true;
  const lower = s.toLowerCase();
  if (MEANINGLESS_REPLIES.has(lower)) return true;
  return MEANINGLESS_REPLIES.has(s.replace(EDGE_PUNCT_SPACE_RE, '').toLowerCase());
}

// ---------------------------------------------------------------------------
// AI-assisted title / subtask refinement.
//
// Title ownership: `titleSource` records who last set a node's title.
//   - 'user' — the user typed/edited it; no automatic path (rules or model)
//     may ever rewrite it again, though subtasks may still be added.
//   - 'auto' — the rule-based auto-link path wrote it (first line of a user
//     message); the model may refine it.
//   - 'ai'   — the model wrote it; the model may refine it again.
// A missing/unknown source is treated as user-owned (conservative: legacy data
// is never silently renamed by the model).
// ---------------------------------------------------------------------------
const TITLE_SOURCE_VALUES = ['user', 'auto', 'ai'];
const AI_MAX_TITLE_CHARS = 120;
const AI_MAX_SUBTASK_CHARS = 120;
const AI_MAX_SUBTASKS = 8;
const AI_TIMEOUT_MS = 20000;
const AI_MAX_OUTPUT_TOKENS = 320;
const TODO_AI_PURPOSE = 'dsh-todo-auto';
const AI_ROUTE_RETRY_MS = 400;
const AI_FAILURES_MAX = 50;

/** Bounded in-memory log of skipped AI title refinements, keyed by sessionId. */
export const aiFailures = new Map();

export const TODO_AI_SYSTEM_PROMPT = [
  'You maintain a todo list for an AI coding-assistant session. You receive one JSON object:',
  'currentTitle, titleLocked, existingSubtasks, newMessage and recentUserMessages.',
  'Return ONLY one JSON object: {"title": string|null, "subtasks": string[]}. No prose, no Markdown fences.',
  'Rules:',
  '- If titleLocked is true you MUST NOT rename the task: title must be null.',
  '- Otherwise you MUST ALWAYS output a concise title summarizing the task from currentTitle and newMessage.',
  '  Aim for about 8 words or 16 CJK characters, plain text, in the language of the messages, with no quotes or punctuation decoration.',
  '  NEVER reproduce a long currentTitle or multi-line original user text verbatim: condense it into a short phrase.',
  '- subtasks: only concrete new actionable items explicitly requested in newMessage that are not already in existingSubtasks.',
  '  Return 0-5 short plain-text items; if there are none, use [].',
  '- Never change existing subtasks, completion, priority, ordering or anything else, and do not invent work.'
].join('\n');

/** True when a node's title is protected from automatic (AI / rule) rewrites. */
export function isTitleLocked(node) {
  if (!node || typeof node !== 'object') return true;
  return node.titleSource !== 'auto' && node.titleSource !== 'ai';
}

/** All subtask titles in a root's subtree, in reading order (direct children first). */
export function collectSubtaskTitles(node) {
  const out = [];
  const walk = (n) => {
    if (!n || !Array.isArray(n.subs)) return;
    for (const sub of n.subs) {
      if (!sub || typeof sub !== 'object') continue;
      if (typeof sub.title === 'string' && sub.title.trim()) out.push(sub.title);
      walk(sub);
    }
  };
  walk(node);
  return out;
}

function findSessionRoot(state, sessionId, rootId) {
  if (!state || !Array.isArray(state.devices) || !sessionId) return null;
  for (const dev of state.devices) {
    for (const proj of (dev && Array.isArray(dev.projects) ? dev.projects : [])) {
      for (const root of (proj && Array.isArray(proj.roots) ? proj.roots : [])) {
        if (!root || root.sessionId !== sessionId) continue;
        if (rootId && root.id !== rootId) continue;
        return { dev, proj, root };
      }
    }
  }
  return null;
}

function cleanAiText(raw, max) {
  return String(raw == null ? '' : raw)
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'`“”‘’]+|["'`“”‘’]+$/g, '')
    .trim()
    .slice(0, max);
}

function cleanAiSubtask(raw) {
  return cleanAiText(
    String(raw == null ? '' : raw).trim().replace(/^[-*•·]\s*/, '').replace(/^\d+[.)、]\s*/, ''),
    AI_MAX_SUBTASK_CHARS
  );
}

/**
 * Parse the model's single-JSON-object answer. Tolerates a Markdown fence or
 * extra prose around the object; rejects anything that is not a valid JSON
 * object. Returns null when unusable.
 */
export function parseTodoAiOutput(text) {
  let body = String(text == null ? '' : text).trim();
  if (!body) return null;
  const fence = body.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) body = fence[1].trim();
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let raw;
  try { raw = JSON.parse(body.slice(start, end + 1)); } catch { return null; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const title = typeof raw.title === 'string' ? cleanAiText(raw.title, AI_MAX_TITLE_CHARS) : null;
  const subtasks = [];
  if (Array.isArray(raw.subtasks)) {
    for (const item of raw.subtasks) {
      if (typeof item !== 'string') continue;
      const t = cleanAiSubtask(item);
      if (t) subtasks.push(t);
      if (subtasks.length >= AI_MAX_SUBTASKS) break;
    }
  }
  return { title: title || null, subtasks };
}

/** The bounded JSON input handed to the model for one session task. */
export function buildTodoAiInput(root, message) {
  const conv = root && Array.isArray(root.conv) ? root.conv : [];
  const recent = conv
    .filter((m) => m && m.role === 'user' && typeof m.text === 'string')
    .slice(-6)
    .map((m) => asString(m.text, 600));
  return JSON.stringify({
    currentTitle: asString(root && root.title, 500),
    titleLocked: isTitleLocked(root),
    existingSubtasks: collectSubtaskTitles(root).slice(0, 60).map((t) => asString(t, AI_MAX_SUBTASK_CHARS)),
    newMessage: asString(message, 4000),
    recentUserMessages: recent
  });
}

/**
 * Apply one model answer to the latest todo state. The title is written only
 * when its source is auto/ai (never when the user owns it); subtasks are only
 * appended — never removed, renamed or re-flagged. Returns whether state changed.
 */
export function applyTodoAiResult(state, result) {
  const r = result && typeof result === 'object' ? result : {};
  const found = findSessionRoot(state, asString(r.sessionId, 120), asString(r.rootId, 80));
  if (!found) return false;
  const root = found.root;
  let changed = false;
  const title = cleanAiText(r.title, AI_MAX_TITLE_CHARS);
  if (title && !isTitleLocked(root) && title !== root.title) {
    root.title = title;
    root.titleSource = 'ai';
    changed = true;
  }
  if (Array.isArray(r.subtasks)) {
    if (!Array.isArray(root.subs)) root.subs = [];
    const seen = new Set(collectSubtaskTitles(root).map((t) => t.trim().toLowerCase()));
    let added = 0;
    for (const raw of r.subtasks) {
      if (added >= AI_MAX_SUBTASKS) break;
      if (typeof raw !== 'string') continue;
      const t = cleanAiSubtask(raw);
      if (!t) continue;
      const key = t.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      root.subs.push({ id: newId(), title: t, done: false, open: true, prio: 0, subs: [], titleSource: 'ai' });
      added += 1;
      changed = true;
    }
  }
  if (changed) state.updatedAt = Date.now();
  return changed;
}

/**
 * Apply one user chat message to the todo state.
 * - Creates/uses a workspace linked to the DSH workspace by cwd/path.
 * - Reuses a session-linked root task so later messages refine it instead of
 *   creating duplicates. A new session's root is titled by the full message
 *   (line breaks preserved, no splitting); every later user message reopens
 *   the root (`done = false`) and appends one subtask titled by the full
 *   message (line breaks preserved).
 * - Stores the original message in the root's conv and the session id on it.
 * Returns a boolean indicating whether the state changed.
 */
export function applyChatMessage(state, input) {
  const sessionId = asString(input && input.sessionId, 120);
  const text = String(input && input.text == null ? '' : input.text);
  if (!sessionId || !text.trim()) return false;
  if (isSystemInjectedText(text) || isMeaninglessUserMessage(text)) return false;
  if (!state || !Array.isArray(state.devices)) return false;
  const parsed = splitUserMessage(text);
  if (!parsed) return false;
  const dev = state.devices.find((d) => d && d.id === state.activeDeviceId) || state.devices[0];
  if (!dev || !Array.isArray(dev.projects)) return false;
  const cwd = asString(input && input.cwd, 400);
  const workspaceId = asString(input && input.workspaceId, 120);
  let proj = cwd ? dev.projects.find((p) => p && p.dshCwd === cwd) : null;
  if (!proj && !cwd) proj = dev.projects.find((p) => p && p.id === state.activeProjectId);
  if (!proj) {
    proj = {
      id: newProjectId(),
      name: asString(input && input.workspaceTitle, 120) || cwd.split('/').filter(Boolean).pop() || '会话工作区',
      dshCwd: cwd,
      ...(workspaceId ? { dshWorkspaceId: workspaceId } : {}),
      roots: [], trash: []
    };
    dev.projects.push(proj);
  } else if (workspaceId && proj.dshWorkspaceId !== workspaceId) {
    proj.dshWorkspaceId = workspaceId;
  }
  // A dialog-owned blank session is only linked to its task when the first
  // user message is actually sent. Before that, the unsent session has no
  // association at all, so DSH's official New-Session page can never inherit
  // the last opened task's conversation.
  const pending = state.pendingDialogSession;
  let fromPending = false;
  if (pending && pending.sessionId === sessionId) {
    delete state.pendingDialogSession;
    let target = null;
    for (const d of state.devices || []) {
      for (const p of d.projects || []) {
        const found = (p.roots || []).find((r) => r && r.id === pending.nodeId);
        if (found) { target = found; proj = p; break; }
      }
      if (target) break;
    }
    if (target) {
      target.sessionId = sessionId;
      delete target.dialogLinked;
      fromPending = true;
    }
  }
  if (!Array.isArray(proj.roots)) proj.roots = [];
  let root = proj.roots.find((r) => r && r.sessionId === sessionId);
  if (!fromPending && root && root.dialogLinked !== true && (!Array.isArray(root.conv) || root.conv.length === 0)) {
    // A blank session linked to a task without an active AI dialog (e.g. the
    // dialog was closed, or DSH's official New-Session composer reused that
    // blank) must never append a subtask to the previously opened task. Drop
    // the stale link so this first message creates its own parent task.
    delete root.sessionId;
    root = null;
  }
  if (root && root.dialogLinked === true) delete root.dialogLinked;
  const isNewRoot = !root;
  if (!root) {
    root = {
      id: newId(), title: parsed.title, done: false, open: true, prio: 0,
      titleSource: 'auto',
      sessionId, sourceText: text.slice(0, 8000),
      conv: [{ role: 'user', text: text.slice(0, 8000) }],
      subs: []
    };
    proj.roots.push(root);
  } else {
    if (!Array.isArray(root.conv)) root.conv = [];
    // Refine in place: record every message, reopen the root; the new message
    // itself becomes exactly one new subtask below.
    root.conv.push({ role: 'user', text: text.slice(0, 8000) });
    if (root.conv.length > 300) root.conv = root.conv.slice(-300);
    root.done = false;
    if (!isTitleLocked(root) && (root.title === '新任务' || !root.title)) {
      root.title = parsed.title;
      root.titleSource = 'auto';
    }
  }
  if (!Array.isArray(root.subs)) root.subs = [];
  if (isNewRoot) {
    for (const sub of parsed.subs) {
      const exists = root.subs.some((s) => s && s.title === sub.title);
      if (exists) continue;
      const node = { id: newId(), title: sub.title, done: false, open: true, prio: 0, subs: [], titleSource: 'auto' };
      for (const kid of sub.subs) {
        node.subs.push({ id: newId(), title: kid.title, done: false, open: true, prio: 0, subs: [], titleSource: 'auto' });
      }
      root.subs.push(node);
    }
  } else {
    // Every later user message: restore the original conversation (root) to
    // unfinished, then add exactly one subtask titled by the message's first line.
    root.subs.push({ id: newId(), title: parsed.title, done: false, open: true, prio: 0, subs: [], titleSource: 'auto' });
  }
  state.activeProjectId = proj.id;
  if (dev.id) state.activeDeviceId = dev.id;
  state.updatedAt = Date.now();
  return true;
}

function normalizeConv(list) {
  if (!Array.isArray(list)) return undefined;
  const out = [];
  for (const m of list.slice(0, 300)) {
    if (!m || typeof m !== 'object') continue;
    out.push({ role: m.role === 'user' ? 'user' : 'assistant', text: asString(m.text, 8000) });
  }
  return out;
}

function normalizeNode(raw, depth, seen, counter) {
  if (!raw || typeof raw !== 'object') throw new Error('task must be an object');
  if (depth > MAX_DEPTH) throw new Error('task nesting is too deep');
  counter.n += 1;
  if (counter.n > MAX_NODES) throw new Error('too many tasks');
  const id = asString(raw.id, 80);
  if (!id) throw new Error('task id is missing');
  if (seen.has(id)) throw new Error('duplicate task id: ' + id);
  seen.add(id);
  const node = {
    id,
    title: asString(raw.title, 500),
    done: raw.done === true,
    open: raw.open !== false,
    prio: [0, 1, 2, 3].includes(raw.prio) ? raw.prio : 0,
    subs: []
  };
  if (raw.unread === true) node.unread = true;
  if (NODE_STATUS.includes(raw.status)) node.status = raw.status;
  if (raw.shared === true) node.shared = true;
  if (TITLE_SOURCE_VALUES.includes(raw.titleSource)) node.titleSource = raw.titleSource;
  if (typeof raw.convId === 'string' && raw.convId) node.convId = asString(raw.convId, 120);
  if (typeof raw.sessionId === 'string' && raw.sessionId) node.sessionId = asString(raw.sessionId, 120);
  // Dialog-owned blank session: a first user message sent while the task's AI
  // dialog is open refines this root; otherwise a blank session reused by DSH's
  // official New-Session composer starts a fresh parent task.
  if (raw.dialogLinked === true) node.dialogLinked = true;
  if (typeof raw.sourceText === 'string' && raw.sourceText) node.sourceText = asString(raw.sourceText, 8000);
  if (raw.remindFired === true) node.remindFired = true;
  if (typeof raw.remindAt === 'number' && raw.remindAt > 0) node.remindAt = raw.remindAt;
  if (REPEAT.includes(raw.remindRepeat)) node.remindRepeat = raw.remindRepeat;
  if (Array.isArray(raw.remindDays)) {
    const days = Array.from(new Set(raw.remindDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)));
    if (days.length) node.remindDays = days;
  }
  const conv = normalizeConv(raw.conv);
  if (conv && conv.length) node.conv = conv;
  if (typeof raw.draft === 'string' && raw.draft) node.draft = asString(raw.draft, 8000);
  if (Array.isArray(raw.subs)) node.subs = raw.subs.map((s) => normalizeNode(s, depth + 1, seen, counter));
  return node;
}

function normalizeTrash(list) {
  const trash = [];
  if (!Array.isArray(list)) return trash;
  for (const entry of list.slice(0, 500)) {
    if (!entry || typeof entry !== 'object' || !entry.node) continue;
    try {
      trash.push({
        label: asString(entry.label, 200),
        at: Number.isFinite(entry.at) ? entry.at : Date.now(),
        parentId: entry.parentId == null ? null : asString(entry.parentId, 80),
        index: Number.isFinite(entry.index) ? Math.max(0, Math.floor(entry.index)) : 0,
        node: normalizeNode(entry.node, 0, new Set(), { n: 0 })
      });
    } catch {
      /* skip malformed trash entries */
    }
  }
  return trash;
}

// A workspace icon is a tiny raster data URL produced by the client's
// 64×64 canvas resizer. Keep the host validation just as strict: only PNG /
// JPEG / WebP base64 payloads within a bounded size may be persisted (an SVG
// data URL could carry markup, and the client always rasterizes SVG first).
const WS_ICON_MAX_CHARS = 96 * 1024;
const WS_ICON_DATA_URL = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function sanitizeWorkspaceIcon(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > WS_ICON_MAX_CHARS) return '';
  return WS_ICON_DATA_URL.test(value) ? value : '';
}

function normalizeProject(raw, n) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const icon = sanitizeWorkspaceIcon(p.icon);
  const counter = { n: 0 };
  const seen = new Set();
  return {
    id: asString(p.id, 80) || 'project-' + n,
    name: asString(p.name, 120) || '工作区 ' + (n + 1),
    ...(typeof p.dshCwd === 'string' && p.dshCwd ? { dshCwd: asString(p.dshCwd, 400) } : {}),
    ...(typeof p.dshWorkspaceId === 'string' && p.dshWorkspaceId
      ? { dshWorkspaceId: asString(p.dshWorkspaceId, 120) } : {}),
    // Optional custom island icon: a small raster data URL uploaded from the
    // workspace-tab dialog. Only well-formed image data survives a round-trip
    // through state.json; anything else falls back to the initial letter.
    ...(icon ? { icon } : {}),
    roots: Array.isArray(p.roots) ? p.roots.map((x) => normalizeNode(x, 0, seen, counter)) : [],
    trash: normalizeTrash(p.trash)
  };
}

function normalizeDevices(list) {
  const devices = [];
  const seen = new Set();
  (Array.isArray(list) ? list : []).slice(0, 50).forEach((raw, i) => {
    const d = raw && typeof raw === 'object' ? raw : {};
    let id = asString(d.id, 80) || 'device-' + i;
    if (seen.has(id)) id = id + '-' + i;
    seen.add(id);
    const projects = (Array.isArray(d.projects) ? d.projects : []).slice(0, 100).map((p, j) => normalizeProject(p, j));
    devices.push({
      id,
      name: asString(d.name, 120) || '设备 ' + (i + 1),
      kind: ['local', 'remote', 'server'].includes(d.kind) ? d.kind : 'remote',
      online: d.online !== false,
      ...(typeof d.lastSync === 'string' && d.lastSync ? { lastSync: asString(d.lastSync, 20) } : {}),
      projects
    });
  });
  return devices;
}

/** Keep activeProjectId pointing at an existing project after removals. */
function ensureActiveProject(state) {
  if (!state || !Array.isArray(state.devices) || !state.devices.length) return;
  const dev = state.devices.find((d) => d && d.id === state.activeDeviceId) || state.devices[0];
  if (!dev || !Array.isArray(dev.projects)) return;
  if (!dev.projects.some((p) => p && p.id === state.activeProjectId)) {
    state.activeProjectId = dev.projects[0] ? dev.projects[0].id : null;
  }
}

/**
 * Align the todo state with the authoritative DSH workspace registry snapshot:
 *  - attach `dshWorkspaceId` to legacy projects matched by cwd;
 *  - remove a project (roots + trash) when its linked DSH workspace no longer
 *    exists — deleting a DSH workspace deletes its todos too;
 *  - add a fresh empty project for every newly registered DSH workspace.
 * Todo-only workspaces and session-only workspaces (no dshWorkspaceId) are
 * left alone.
 */
export function reconcileWorkspaceTodos(state, workspaces) {
  const result = { changed: false, removed: 0, added: 0, linked: 0, retitled: 0 };
  if (!state || typeof state !== 'object' || !Array.isArray(state.devices) || !Array.isArray(workspaces)) return result;
  const dev = state.devices.find((d) => d && d.kind === 'local') || state.devices[0];
  if (!dev || !Array.isArray(dev.projects)) return result;

  const byId = new Map();
  const byPath = new Map();
  for (const w of workspaces) {
    if (!w || typeof w !== 'object') continue;
    const id = asString(w.id, 120);
    const cwd = asString(w.path, 400);
    if (!id || !cwd) continue;
    const entry = { id, path: cwd, title: asString(w.title, 120) };
    byId.set(id, entry);
    byPath.set(cwd, entry);
  }

  // One-time upgrade from builds that never stored dshWorkspaceId: an empty
  // project whose dshCwd is not a registered workspace is a leftover mirror of
  // a DSH workspace deleted before this sync existed (e.g. the user deleted it
  // just before updating). Data-bearing projects are left alone because they
  // may be intentional session-directory workspaces.
  if (state.workspaceLinksMigrated !== true) {
    state.workspaceLinksMigrated = true;
    result.changed = true;
    dev.projects = dev.projects.filter((p) => {
      const orphan = p && p.dshCwd && !p.dshWorkspaceId && !byPath.has(p.dshCwd)
        && !(Array.isArray(p.roots) && p.roots.length)
        && !(Array.isArray(p.trash) && p.trash.length);
      if (orphan) result.removed += 1;
      return !orphan;
    });
  }

  // 1. DSH deletion → drop the whole todo workspace, including its trash.
  dev.projects = dev.projects.filter((p) => {
    if (p && p.dshWorkspaceId && !byId.has(String(p.dshWorkspaceId))) {
      result.removed += 1;
      result.changed = true;
      return false;
    }
    return true;
  });

  // 2. Link existing cwd-matched projects (created before the id was stored).
  const coveredIds = new Set();
  for (const p of dev.projects) {
    if (!p) continue;
    // Prefer the explicit workspace id: DSH 0.4 allows several workspaces to
    // share one main directory, so a directory alone no longer identifies one.
    const byStoredId = p.dshWorkspaceId ? byId.get(String(p.dshWorkspaceId)) : null;
    const match = byStoredId || (p.dshCwd ? byPath.get(p.dshCwd) : null);
    const official = match;
    if (match) {
      if (p.dshWorkspaceId !== match.id) {
        p.dshWorkspaceId = match.id;
        result.linked += 1;
        result.changed = true;
      }
    }
    if (official) {
      coveredIds.add(official.id);
      // DSH owns the display title of a registered workspace: a project first
      // created from a session cwd (or renamed inside DSH) must follow the
      // authoritative workspace title, never the folder path segment.
      if (official.title && p.name !== official.title) {
        p.name = official.title;
        result.retitled += 1;
        result.changed = true;
      }
    }
  }

  // 3. Newly registered DSH workspace → new empty todo workspace.
  for (const w of byId.values()) {
    if (coveredIds.has(w.id)) continue;
    dev.projects.push({
      id: newProjectId(),
      name: w.title || w.path.split('/').filter(Boolean).pop() || '工作区',
      dshCwd: w.path,
      dshWorkspaceId: w.id,
      roots: [], trash: []
    });
    coveredIds.add(w.id);
    result.added += 1;
    result.changed = true;
  }

  if (result.changed) {
    ensureActiveProject(state);
    state.updatedAt = Date.now();
  }
  return result;
}

/**
 * Validate and canonicalise the whole state document.
 * Throws on malformed input; never returns partial data.
 * schema 1 (roots/trash at top level) is migrated into the local device's
 * workspace so existing users keep their real tasks. Fabricated demo data is
 * stripped once so only real DSH workspaces / user-added workspaces remain.
 */
/** Transient dialog→task handshake: only a sent first message turns it into a durable sessionId. */
function normalizePendingDialogSession(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const sessionId = asString(raw.sessionId, 120);
  const nodeId = asString(raw.nodeId, 80);
  return sessionId && nodeId ? { pendingDialogSession: { sessionId, nodeId } } : {};
}

export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('state must be an object');
  const cleaned = stripDemoData(raw);
  if (Array.isArray(cleaned.devices) && cleaned.devices.length) {
    const devices = normalizeDevices(cleaned.devices);
    const activeDeviceId = devices.some((d) => d.id === cleaned.activeDeviceId) ? cleaned.activeDeviceId : devices[0].id;
    const device = devices.find((d) => d.id === activeDeviceId);
    const activeProjectId = device && device.projects.some((p) => p.id === cleaned.activeProjectId)
      ? cleaned.activeProjectId : (device && device.projects[0] ? device.projects[0].id : null);
    return {
      schema: 2, updatedAt: Date.now(), devices, activeDeviceId, activeProjectId,
      autoLink: cleaned.autoLink !== false,
      ...(cleaned.demoStripped === true ? { demoStripped: true } : {}),
      ...(cleaned.workspacesSynced === true ? { workspacesSynced: true } : {}),
      ...(cleaned.workspaceLinksMigrated === true ? { workspaceLinksMigrated: true } : {}),
      ...(typeof cleaned.activeSessionId === 'string' && cleaned.activeSessionId ? { activeSessionId: cleaned.activeSessionId } : {}),
      ...normalizePendingDialogSession(cleaned.pendingDialogSession)
    };
  }
  const counter = { n: 0 };
  const seen = new Set();
  const roots = Array.isArray(cleaned.roots) ? cleaned.roots.map((n) => normalizeNode(n, 0, seen, counter)) : [];
  const trash = normalizeTrash(cleaned.trash);
  // Legacy schema-1 tasks are the user's own data: keep them in one workspace
  // on the local device; real DSH workspaces are added on boot.
  const seeded = normalizeDevices(seedState().devices);
  const local = seeded[0];
  if (roots.length || trash.length) local.projects = [{ id: 'p-legacy', name: '默认工作区', roots, trash }];
  return {
    schema: 2, updatedAt: Date.now(), devices: seeded, activeDeviceId: local.id,
    activeProjectId: local.projects[0] ? local.projects[0].id : null,
    autoLink: cleaned.autoLink !== false,
    ...(cleaned.demoStripped === true ? { demoStripped: true } : {}),
    ...(cleaned.workspacesSynced === true ? { workspacesSynced: true } : {}),
    ...(cleaned.workspaceLinksMigrated === true ? { workspaceLinksMigrated: true } : {}),
    ...(typeof cleaned.activeSessionId === 'string' && cleaned.activeSessionId ? { activeSessionId: cleaned.activeSessionId } : {}),
    ...normalizePendingDialogSession(cleaned.pendingDialogSession)
  };
}

export function dataDirectory(config) {
  if (config && typeof config.dataDir === 'string' && config.dataDir.trim()) return path.resolve(config.dataDir);
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  return path.join(home, 'dsh-todo');
}

function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp-' + process.pid + '-' + Math.random().toString(36).slice(2, 8);
  fs.writeFileSync(tmp, text, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, file);
}

/** Load / save the JSON state document, seeding the sample tree on first run. */
export function createStore(config = {}) {
  const dir = dataDirectory(config);
  const file = path.join(dir, 'state.json');
  let state;
  let loadError = null;
  try {
    const text = fs.readFileSync(file, 'utf8');
    state = normalizeState(JSON.parse(text));
  } catch (err) {
    if (err && err.code !== 'ENOENT') loadError = err;
    state = seedState();
    try { writeAtomic(file, JSON.stringify(state, null, 2)); } catch { /* read-only disk: stay in memory */ }
  }
  let lastUpdatedAt = Number.isFinite(state && state.updatedAt) ? state.updatedAt : 0;
  return {
    file,
    get() { return state; },
    loadError() { return loadError ? String(loadError.message || loadError) : null; },
    save(raw) {
      const next = normalizeState(raw);
      // The Client only adopts a host snapshot when updatedAt changes, so two
      // saves within the same millisecond must still produce a newer value.
      const floor = Math.max(
        lastUpdatedAt,
        Number.isFinite(state && state.updatedAt) ? state.updatedAt : 0
      );
      if (next.updatedAt <= floor) next.updatedAt = floor + 1;
      lastUpdatedAt = next.updatedAt;
      state = next;
      try { writeAtomic(file, JSON.stringify(next, null, 2)); } catch (err) { throw new Error('无法写入待办数据：' + (err.message || err)); }
      return state;
    }
  };
}

// ---------------------------------------------------------------------------
// Native Agent tool: `todo_manage` (registered on DSH's `tools` service).
//
// One model-visible tool over the same createStore state the Client polls:
// action = list / add / update / delete / clear / switch_workspace.
// Every argument and target is validated before a structured clone of the
// state is mutated and saved; a failed request never reaches the disk and the
// in-memory state is only replaced by createStore.save on success.
// ---------------------------------------------------------------------------

const TODO_TOOL_NAME = 'todo_manage';
const TODO_ACTIONS = ['list', 'add', 'update', 'delete', 'clear', 'switch_workspace'];
const TODO_PRIO_NAMES = ['none', 'low', 'medium', 'high'];
const TODO_PRIO_TO_VALUE = { none: 0, low: 1, medium: 2, high: 3 };
const TODO_TITLE_MAX = 500;
const TODO_LIST_MAX_TASKS = 200;
const TODO_LIST_MAX_CHARS = 16000;

const TODO_ACTION_PARAMS = {
  list: ['action', 'workspace'],
  add: ['action', 'workspace', 'title', 'parentId'],
  update: ['action', 'id', 'workspace', 'title', 'parentId', 'prio', 'done', 'open'],
  delete: ['action', 'id', 'workspace'],
  clear: ['action', 'workspace', 'allWorkspaces'],
  switch_workspace: ['action', 'workspace']
};

const TODO_TOOL_DESCRIPTION = [
  'Manage the user\'s tasks in the DSH "待办" (Todo) panel — the user-facing task tree, NOT the agent\'s own plan list (todo_write).',
  'Call list first to discover workspace names/ids and task ids. Workspaces are the Todo tabs of the active device; switch_workspace only selects a Todo tab and never changes the DSH session cwd.',
  'add requires title and appends a root task in the active/given workspace, or as the last child of parentId; with parentId the parent\'s workspace is used and a workspace argument, if any, must match it. add always creates prio=none, done=false, titleSource=user.',
  'update requires id and at least one of title, done, prio, open, parentId, workspace. title sets titleSource=user. parentId re-parents the task (null = move to root; self/descendant targets are rejected). workspace moves the task to that workspace (to its root unless parentId is also given).',
  'delete moves the task and its whole subtree into the workspace trash; clear moves every root of the current/selected workspace (or every workspace of the active device when allWorkspaces=true) into trash. Both are recoverable, keep existing trash, and are not permanent deletes.',
  'list is read-only and bounded (at most 200 tasks and about 16000 characters; truncated=true means more exist). Errors are readable messages and never change the stored todo state. Examples: "把 xx 加到待办" → add; "xxx 做完了" → update done:true; "切到 工作区A" → list then switch_workspace.'
].join(' ');

function todoParametersSchema() {
  const nullableString = () => ({ oneOf: [{ type: 'string' }, { type: 'null' }] });
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      action: {
        type: 'string',
        enum: TODO_ACTIONS.slice(),
        description: 'Required. list = read workspaces + the task tree (never changes state); add; update; delete; clear; switch_workspace.'
      },
      workspace: {
        type: 'string',
        description: 'Workspace name (case-insensitive) or id on the active device. list/clear: which workspace to target (default: the active one). add: destination unless parentId is given (then it must match the parent\'s workspace). update: destination workspace to move the task to (default: keep its workspace). delete: if given, the task must live in this workspace. switch_workspace: required target. Omit to use the active workspace.'
      },
      id: {
        type: 'string',
        description: 'Task id from list. Required for update and delete.'
      },
      title: {
        type: 'string',
        description: 'Required for add; optional for update. Trimmed, must be non-empty and at most 500 characters; internal line breaks are kept. On update this sets titleSource="user".'
      },
      parentId: {
        ...nullableString(),
        description: 'Task id of the parent (add/update). add: append as the parent\'s last subtask. update: re-parent the task, null moves it to the workspace root. With update + workspace, parentId is looked up in the destination workspace. A task cannot be its own parent or moved under its descendants. Omit on update to keep the current parent.'
      },
      prio: {
        type: 'string',
        enum: TODO_PRIO_NAMES.slice(),
        description: 'Priority: none (0), low (1), medium (2), high (3). update only; add always creates prio=none.'
      },
      done: {
        type: 'boolean',
        description: 'true marks the task done, false reopens it. update only.'
      },
      open: {
        type: 'boolean',
        description: 'true expands the task, false collapses it. update only.'
      },
      allWorkspaces: {
        type: 'boolean',
        description: 'clear only. true moves every root of every workspace on the active device into each workspace\'s own trash. Do not combine with workspace.'
      }
    },
    required: ['action']
  };
}

function todoObjectSchema(properties) {
  return { type: 'object', additionalProperties: false, properties, required: Object.keys(properties) };
}

function todoNullableStringSchema() {
  return { oneOf: [{ type: 'string' }, { type: 'null' }] };
}

function todoOutputSchema() {
  const string = () => ({ type: 'string' });
  const integer = () => ({ type: 'integer' });
  const boolean = () => ({ type: 'boolean' });
  const prio = () => ({ type: 'string', enum: TODO_PRIO_NAMES.slice() });
  const workspaceRef = () => todoObjectSchema({ id: string(), name: string() });
  const workspaceCount = () => todoObjectSchema({
    id: string(), name: string(), taskCount: integer(), trashCount: integer()
  });
  const listWorkspace = () => todoObjectSchema({
    id: string(), name: string(), active: boolean(), taskCount: integer(), trashCount: integer()
  });
  const listTask = () => todoObjectSchema({
    id: string(), title: string(), done: boolean(), prio: prio(), depth: integer(), parentId: todoNullableStringSchema()
  });
  return {
    oneOf: [
      todoObjectSchema({
        action: { type: 'string', const: 'list' },
        device: workspaceRef(),
        workspaces: { type: 'array', items: listWorkspace() },
        current: { oneOf: [workspaceCount(), { type: 'null' }] },
        tasks: { type: 'array', items: listTask() },
        totalTasks: integer(),
        truncated: boolean()
      }),
      todoObjectSchema({
        action: { type: 'string', const: 'add' },
        id: string(),
        workspaceId: string(),
        workspaceName: string(),
        parentId: todoNullableStringSchema(),
        title: string()
      }),
      todoObjectSchema({
        action: { type: 'string', const: 'update' },
        id: string(),
        workspaceId: string(),
        workspaceName: string(),
        title: string(),
        done: boolean(),
        open: boolean(),
        prio: prio(),
        parentId: todoNullableStringSchema(),
        changed: {
          type: 'array',
          items: { type: 'string', enum: ['title', 'done', 'prio', 'open', 'parentId', 'workspace'] }
        }
      }),
      todoObjectSchema({
        action: { type: 'string', const: 'delete' },
        id: string(),
        workspaceId: string(),
        workspaceName: string(),
        deleted: integer()
      }),
      todoObjectSchema({
        action: { type: 'string', const: 'clear' },
        clearedWorkspaces: integer(),
        clearedRoots: integer(),
        clearedTasks: integer(),
        workspaces: {
          type: 'array',
          items: todoObjectSchema({
            id: string(), name: string(), clearedRoots: integer(), clearedTasks: integer()
          })
        }
      }),
      todoObjectSchema({
        action: { type: 'string', const: 'switch_workspace' },
        workspaceId: string(),
        workspaceName: string()
      })
    ]
  };
}

function todoValidateArgs(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('todo_manage arguments must be an object.');
  }
  const action = raw.action;
  if (typeof action !== 'string' || !TODO_ACTIONS.includes(action)) {
    throw new Error(`Unknown action ${JSON.stringify(action)}. Expected one of: ${TODO_ACTIONS.join(', ')}.`);
  }
  const allowed = TODO_ACTION_PARAMS[action];
  const unsupported = Object.keys(raw).filter((key) => !allowed.includes(key));
  if (unsupported.length) {
    throw new Error(`Unsupported parameter(s) for action "${action}": ${unsupported.join(', ')}. Allowed: ${allowed.join(', ')}.`);
  }

  const args = { action };

  if (raw.workspace !== undefined) {
    if (typeof raw.workspace !== 'string') throw new Error('workspace must be a string (a workspace name or id).');
    args.workspace = raw.workspace.trim();
    if (!args.workspace) throw new Error('workspace must not be empty. Omit it to use the active workspace.');
  }

  if (raw.id !== undefined) {
    if (typeof raw.id !== 'string') throw new Error('id must be a task id string.');
    args.id = raw.id.trim();
    if (!args.id) throw new Error('id must not be empty. Use list to get task ids.');
  }

  if (raw.title !== undefined) {
    if (typeof raw.title !== 'string') throw new Error('title must be a string.');
    const title = raw.title.trim();
    if (!title) throw new Error('title must not be empty after trimming whitespace.');
    if (title.length > TODO_TITLE_MAX) {
      throw new Error(`title is too long (${title.length} characters after trimming); the limit is ${TODO_TITLE_MAX}.`);
    }
    args.title = title;
  }

  if (raw.parentId !== undefined) {
    if (raw.parentId === null) args.parentId = null;
    else if (typeof raw.parentId === 'string') {
      args.parentId = raw.parentId.trim();
      if (!args.parentId) throw new Error('parentId must be a non-empty task id or null.');
    } else {
      throw new Error('parentId must be a task id string or null.');
    }
  }

  if (raw.prio !== undefined) {
    if (typeof raw.prio !== 'string' || !TODO_PRIO_NAMES.includes(raw.prio)) {
      throw new Error(`prio must be one of: ${TODO_PRIO_NAMES.join(', ')}.`);
    }
    args.prio = raw.prio;
  }

  for (const key of ['done', 'open', 'allWorkspaces']) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') throw new Error(`${key} must be a boolean.`);
    if (raw[key] !== undefined) args[key] = raw[key];
  }

  if (action === 'add' && args.title === undefined) throw new Error('add requires title.');
  if ((action === 'update' || action === 'delete') && args.id === undefined) {
    throw new Error(`${action} requires id. Use list to find the task id.`);
  }
  if (action === 'update'
    && args.title === undefined && args.parentId === undefined && args.prio === undefined
    && args.done === undefined && args.open === undefined && args.workspace === undefined) {
    throw new Error('update requires at least one field to change: title, done, prio, open, parentId, or workspace.');
  }
  if (action === 'switch_workspace' && args.workspace === undefined) {
    throw new Error('switch_workspace requires workspace (a workspace name or id). Use list to see the workspaces.');
  }
  if (action === 'clear' && args.allWorkspaces === true && args.workspace !== undefined) {
    throw new Error('clear with allWorkspaces: true cannot also take workspace; pass one or the other.');
  }
  return args;
}

function todoActiveDevice(state) {
  const devices = state && Array.isArray(state.devices) ? state.devices : [];
  return devices.find((d) => d && d.id === state.activeDeviceId) || devices[0] || null;
}

function todoResolveWorkspace(dev, query) {
  const q = String(query == null ? '' : query).trim();
  const projects = dev && Array.isArray(dev.projects) ? dev.projects : [];
  const byId = projects.find((p) => p && p.id === q);
  if (byId) return byId;
  const lower = q.toLowerCase();
  const matches = projects.filter((p) => p && String(p.name || '').trim().toLowerCase() === lower);
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) {
    throw new Error(`Workspace "${q}" is ambiguous. Use one of these ids: ${matches.map((p) => p.id).join(', ')}.`);
  }
  const available = projects.length
    ? projects.map((p) => `"${p.name}" (${p.id})`).join(', ')
    : 'none';
  throw new Error(`Workspace "${q}" was not found on the active device. Available workspaces: ${available}.`);
}

function todoFindTaskInProject(project, id) {
  const roots = project && Array.isArray(project.roots) ? project.roots : [];
  const stack = [];
  for (let i = roots.length - 1; i >= 0; i--) stack.push({ node: roots[i], parent: null, siblings: roots, index: i });
  while (stack.length) {
    const cur = stack.pop();
    if (!cur.node || typeof cur.node !== 'object') continue;
    if (cur.node.id === id) {
      return { project, node: cur.node, parent: cur.parent, siblings: cur.siblings, index: cur.index };
    }
    const subs = Array.isArray(cur.node.subs) ? cur.node.subs : [];
    for (let i = subs.length - 1; i >= 0; i--) {
      stack.push({ node: subs[i], parent: cur.node, siblings: subs, index: i });
    }
  }
  return null;
}

function todoFindTask(dev, id) {
  for (const project of dev && Array.isArray(dev.projects) ? dev.projects : []) {
    const hit = todoFindTaskInProject(project, id);
    if (hit) return hit;
  }
  return null;
}

function todoIsDescendant(node, id) {
  const stack = Array.isArray(node && node.subs) ? node.subs.slice() : [];
  while (stack.length) {
    const cur = stack.pop();
    if (!cur || typeof cur !== 'object') continue;
    if (cur.id === id) return true;
    if (Array.isArray(cur.subs)) for (const sub of cur.subs) stack.push(sub);
  }
  return false;
}

function todoCountNodes(root) {
  let count = 0;
  const stack = [root];
  while (stack.length) {
    const cur = stack.pop();
    if (!cur || typeof cur !== 'object') continue;
    count += 1;
    if (Array.isArray(cur.subs)) for (const sub of cur.subs) stack.push(sub);
  }
  return count;
}

function todoCountProject(project) {
  let count = 0;
  for (const root of project && Array.isArray(project.roots) ? project.roots : []) count += todoCountNodes(root);
  return count;
}

function todoIdExists(state, id) {
  for (const dev of state && Array.isArray(state.devices) ? state.devices : []) {
    for (const project of dev && Array.isArray(dev.projects) ? dev.projects : []) {
      if (todoFindTaskInProject(project, id)) return true;
    }
  }
  return false;
}

function todoNewTaskId(state) {
  let id = newId();
  while (todoIdExists(state, id)) id = newId();
  return id;
}

function todoPrioNameOf(value) {
  return Number.isInteger(value) && TODO_PRIO_NAMES[value] ? TODO_PRIO_NAMES[value] : 'none';
}

function todoTaskLine(row) {
  return `- [${row.done ? 'x' : ' '}] depth=${row.depth} prio=${row.prio} id=${row.id}`
    + (row.parentId ? ` parent=${row.parentId}` : '')
    + ` title=${JSON.stringify(row.title)}`;
}

function renderTodoListText(value) {
  const active = value.workspaces.find((w) => w.active) || null;
  const lines = [];
  lines.push('Todo workspaces on device ' + JSON.stringify(value.device.name) + ' [' + value.device.id + ']'
    + ' — active workspace: ' + (active ? JSON.stringify(active.name) + ' [' + active.id + ']' : 'none') + '.');
  for (const w of value.workspaces) {
    lines.push(`- ${w.active ? '*' : '-'} ${JSON.stringify(w.name)} [${w.id}] tasks=${w.taskCount} trash=${w.trashCount}${w.active ? ' (active)' : ''}`);
  }
  if (value.current) {
    lines.push('Workspace shown: ' + JSON.stringify(value.current.name) + ' [' + value.current.id + '] — '
      + value.current.taskCount + ' tasks, ' + value.current.trashCount + ' in trash'
      + (active && active.id === value.current.id ? '' : ' (temporary view; active workspace not changed)') + '.');
  } else {
    lines.push('Workspace shown: none.');
  }
  lines.push(`Tasks (pre-order; depth=0 is root; showing ${value.tasks.length} of ${value.totalTasks}; truncated=${value.truncated}):`);
  if (!value.tasks.length) {
    lines.push(value.totalTasks > 0 ? '(no task fits the output budget)' : '(no tasks)');
  }
  for (const row of value.tasks) lines.push(todoTaskLine(row));
  if (value.truncated) {
    lines.push(`Truncated: showing only ${value.tasks.length} of ${value.totalTasks} tasks (limit: ${TODO_LIST_MAX_TASKS} tasks / ~${TODO_LIST_MAX_CHARS} characters). Use list with a workspace to inspect another workspace.`);
  }
  return lines.join('\n');
}

function renderTodoResult(args, value) {
  const v = value || {};
  switch (v.action) {
    case 'list':
      return [{ type: 'text', text: renderTodoListText(v) }];
    case 'add':
      return [{
        type: 'text',
        text: `Added todo task ${JSON.stringify(v.title)} (id: ${v.id}) in workspace ${JSON.stringify(v.workspaceName)} [${v.workspaceId}]`
          + (v.parentId ? ` as the last subtask of ${v.parentId}` : ' at the root end') + '.'
      }];
    case 'update': {
      const what = Array.isArray(v.changed) && v.changed.length
        ? `Changed: ${v.changed.join(', ')}.`
        : 'No values changed.';
      return [{
        type: 'text',
        text: `Updated task ${v.id} in workspace ${JSON.stringify(v.workspaceName)} [${v.workspaceId}]. ${what} `
          + `Current: title=${JSON.stringify(v.title)} done=${v.done} prio=${v.prio} open=${v.open} parentId=${v.parentId === null ? 'null' : v.parentId}.`
      }];
    }
    case 'delete':
      return [{
        type: 'text',
        text: `Deleted task ${v.id} and its subtree (${v.deleted} task${v.deleted === 1 ? '' : 's'} total) from workspace `
          + `${JSON.stringify(v.workspaceName)} [${v.workspaceId}]; it is now in that workspace's trash and can be recovered from the Todo panel.`
      }];
    case 'clear': {
      const lines = [`Cleared ${v.clearedRoots} root task(s) / ${v.clearedTasks} task(s) total from ${v.clearedWorkspaces} workspace(s) into their trash `
        + '(existing trash kept; nothing was permanently deleted).'];
      if (!v.clearedWorkspaces) lines.push('Nothing was cleared.');
      for (const w of v.workspaces) {
        lines.push(`- ${JSON.stringify(w.name)} [${w.id}]: clearedRoots=${w.clearedRoots} clearedTasks=${w.clearedTasks}`);
      }
      return [{ type: 'text', text: lines.join('\n') }];
    }
    case 'switch_workspace':
      return [{
        type: 'text',
        text: `Switched the Todo panel to workspace ${JSON.stringify(v.workspaceName)} [${v.workspaceId}]. `
          + 'Only the Todo panel tab changed; the DSH session cwd is unchanged.'
      }];
    default:
      return [{ type: 'text', text: JSON.stringify(v) }];
  }
}

function executeTodoList(state, dev, args) {
  const projects = Array.isArray(dev.projects) ? dev.projects : [];
  const workspaces = projects.map((p) => ({
    id: p.id,
    name: p.name,
    active: p.id === state.activeProjectId,
    taskCount: todoCountProject(p),
    trashCount: Array.isArray(p.trash) ? p.trash.length : 0
  }));
  let selected = null;
  if (args.workspace !== undefined) selected = todoResolveWorkspace(dev, args.workspace);
  else selected = projects.find((p) => p.id === state.activeProjectId) || null;

  const totalTasks = selected ? todoCountProject(selected) : 0;
  const current = selected ? {
    id: selected.id,
    name: selected.name,
    taskCount: totalTasks,
    trashCount: Array.isArray(selected.trash) ? selected.trash.length : 0
  } : null;
  const base = {
    action: 'list',
    device: { id: dev.id, name: dev.name },
    workspaces,
    current,
    tasks: [],
    totalTasks,
    truncated: false
  };

  // Reserve header/footer so the rendered text stays within the declared
  // bound. Task titles are included verbatim; we stop adding rows instead of
  // cutting a task in half.
  const baseLength = renderTodoListText(base).length;
  const lineBudget = Math.max(0, TODO_LIST_MAX_CHARS - baseLength - 260);
  const tasks = [];
  if (selected && totalTasks > 0) {
    let used = 0;
    const roots = Array.isArray(selected.roots) ? selected.roots : [];
    const stack = [];
    for (let i = roots.length - 1; i >= 0; i--) stack.push({ node: roots[i], depth: 0, parentId: null });
    while (stack.length) {
      const item = stack.pop();
      const node = item.node;
      if (!node || typeof node !== 'object') continue;
      const row = {
        id: node.id,
        title: typeof node.title === 'string' ? node.title : '',
        done: node.done === true,
        prio: todoPrioNameOf(node.prio),
        depth: item.depth,
        parentId: item.parentId
      };
      const lineLength = todoTaskLine(row).length + 1;
      if (tasks.length >= TODO_LIST_MAX_TASKS || used + lineLength > lineBudget) break;
      tasks.push(row);
      used += lineLength;
      const subs = Array.isArray(node.subs) ? node.subs : [];
      for (let i = subs.length - 1; i >= 0; i--) stack.push({ node: subs[i], depth: item.depth + 1, parentId: node.id });
    }
  }
  return { ...base, tasks, truncated: tasks.length < totalTasks };
}

function executeTodoAdd(store, state, dev, args) {
  let parentHit = null;
  let targetProject = null;
  if (args.parentId !== undefined && args.parentId !== null) {
    parentHit = todoFindTask(dev, args.parentId);
    if (!parentHit) {
      throw new Error(`Parent task "${args.parentId}" was not found on the active device. Use list to get valid task ids.`);
    }
    targetProject = parentHit.project;
    if (args.workspace !== undefined) {
      const ws = todoResolveWorkspace(dev, args.workspace);
      if (ws.id !== targetProject.id) {
        throw new Error(`Parent task "${args.parentId}" is in workspace "${targetProject.name}" (${targetProject.id}), not "${ws.name}" (${ws.id}). Omit workspace or pass the parent's workspace.`);
      }
    }
  } else if (args.workspace !== undefined) {
    targetProject = todoResolveWorkspace(dev, args.workspace);
  } else {
    const projects = Array.isArray(dev.projects) ? dev.projects : [];
    targetProject = projects.find((p) => p.id === state.activeProjectId) || null;
    if (!targetProject) {
      throw new Error('There is no active todo workspace to add a task to. Create a workspace in the Todo panel first or pass workspace.');
    }
  }
  if (!targetProject) throw new Error('The target todo workspace could not be resolved.');

  const id = todoNewTaskId(state);
  const title = args.title;
  const next = structuredClone(state);
  const nextDev = todoActiveDevice(next);
  const nextProject = nextDev && (nextDev.projects || []).find((p) => p.id === targetProject.id);
  if (!nextProject) throw new Error(`Workspace "${targetProject.name}" (${targetProject.id}) disappeared while adding a task.`);
  const child = () => ({ id, title, done: false, open: true, prio: 0, subs: [], titleSource: 'user' });
  let addedParentId = null;
  if (parentHit) {
    const nextParent = todoFindTaskInProject(nextProject, parentHit.node.id);
    if (!nextParent) throw new Error(`Parent task "${parentHit.node.id}" disappeared while adding a task.`);
    if (!Array.isArray(nextParent.node.subs)) nextParent.node.subs = [];
    nextParent.node.subs.push(child());
    addedParentId = nextParent.node.id;
  } else {
    if (!Array.isArray(nextProject.roots)) nextProject.roots = [];
    nextProject.roots.push(child());
  }
  store.save(next);
  return {
    action: 'add',
    id,
    workspaceId: targetProject.id,
    workspaceName: targetProject.name,
    parentId: addedParentId,
    title
  };
}

function todoUpdateResult(hit, changed) {
  return {
    action: 'update',
    id: hit.node.id,
    workspaceId: hit.project.id,
    workspaceName: hit.project.name,
    title: typeof hit.node.title === 'string' ? hit.node.title : '',
    done: hit.node.done === true,
    open: hit.node.open !== false,
    prio: todoPrioNameOf(hit.node.prio),
    parentId: hit.parent ? hit.parent.id : null,
    changed
  };
}

function executeTodoUpdate(store, dev, args) {
  const state = store.get();
  const hit = todoFindTask(dev, args.id);
  if (!hit) throw new Error(`Task "${args.id}" was not found on the active device. Use list to get valid task ids.`);

  let targetProject = hit.project;
  let movingWorkspace = false;
  if (args.workspace !== undefined) {
    const ws = todoResolveWorkspace(dev, args.workspace);
    if (ws.id !== hit.project.id) {
      targetProject = ws;
      movingWorkspace = true;
    }
  }

  let newParentId;
  if (args.parentId !== undefined) {
    if (args.parentId === null) {
      newParentId = null;
    } else {
      if (args.parentId === hit.node.id) throw new Error(`Task "${hit.node.id}" cannot be its own parent.`);
      if (todoIsDescendant(hit.node, args.parentId)) {
        throw new Error(`Cannot move task "${hit.node.id}" under its own descendant "${args.parentId}": that would create a cycle.`);
      }
      const parentHit = todoFindTaskInProject(targetProject, args.parentId);
      if (!parentHit) {
        throw new Error(`Parent task "${args.parentId}" was not found`
          + (movingWorkspace ? ` in workspace "${targetProject.name}" (${targetProject.id}).` : ' in the task\'s workspace.'));
      }
      newParentId = parentHit.node.id;
    }
  } else if (movingWorkspace) {
    newParentId = null;
  }

  const oldParentId = hit.parent ? hit.parent.id : null;
  const finalParentId = newParentId === undefined ? oldParentId : newParentId;
  const reparent = newParentId !== undefined && (movingWorkspace || newParentId !== oldParentId);

  const changed = [];
  if (args.title !== undefined && (args.title !== hit.node.title || hit.node.titleSource !== 'user')) changed.push('title');
  if (args.done !== undefined && args.done !== hit.node.done) changed.push('done');
  if (args.prio !== undefined && TODO_PRIO_TO_VALUE[args.prio] !== hit.node.prio) changed.push('prio');
  if (args.open !== undefined && args.open !== hit.node.open) changed.push('open');
  if (reparent && finalParentId !== oldParentId) changed.push('parentId');
  if (movingWorkspace) changed.push('workspace');

  if (!changed.length) return todoUpdateResult(hit, []);

  const next = structuredClone(state);
  const nextDev = todoActiveDevice(next);
  const nextHit = nextDev ? todoFindTask(nextDev, args.id) : null;
  if (!nextHit) throw new Error(`Task "${args.id}" disappeared while updating the todo state.`);
  const nextNode = nextHit.node;
  if (args.title !== undefined) {
    nextNode.title = args.title;
    nextNode.titleSource = 'user';
  }
  if (args.done !== undefined) nextNode.done = args.done;
  if (args.prio !== undefined) nextNode.prio = TODO_PRIO_TO_VALUE[args.prio];
  if (args.open !== undefined) nextNode.open = args.open;

  if (reparent) {
    const from = nextHit.siblings.indexOf(nextNode);
    if (from >= 0) nextHit.siblings.splice(from, 1);
    const destProject = nextHit.project.id === targetProject.id
      ? nextHit.project
      : (nextDev.projects || []).find((p) => p.id === targetProject.id);
    if (!destProject) throw new Error(`Workspace "${targetProject.name}" (${targetProject.id}) disappeared while updating the task.`);
    if (newParentId === null) {
      if (!Array.isArray(destProject.roots)) destProject.roots = [];
      destProject.roots.push(nextNode);
    } else {
      const destParent = todoFindTaskInProject(destProject, newParentId);
      if (!destParent) throw new Error(`Parent task "${newParentId}" disappeared while updating the task.`);
      if (!Array.isArray(destParent.node.subs)) destParent.node.subs = [];
      destParent.node.subs.push(nextNode);
    }
  }

  const saved = store.save(next);
  const savedHit = todoFindTask(todoActiveDevice(saved), args.id);
  if (!savedHit) throw new Error(`Task "${args.id}" is missing after saving the todo state.`);
  return todoUpdateResult(savedHit, changed);
}

function executeTodoDelete(store, dev, args) {
  const state = store.get();
  const hit = todoFindTask(dev, args.id);
  if (!hit) throw new Error(`Task "${args.id}" was not found on the active device. Use list to get valid task ids.`);
  if (args.workspace !== undefined) {
    const ws = todoResolveWorkspace(dev, args.workspace);
    if (ws.id !== hit.project.id) {
      throw new Error(`Task "${args.id}" is in workspace "${hit.project.name}" (${hit.project.id}), not "${ws.name}" (${ws.id}).`);
    }
  }
  const deleted = todoCountNodes(hit.node);
  const next = structuredClone(state);
  const nextDev = todoActiveDevice(next);
  const nextHit = nextDev ? todoFindTask(nextDev, args.id) : null;
  if (!nextHit) throw new Error(`Task "${args.id}" disappeared while deleting it.`);
  const removed = nextHit.siblings.splice(nextHit.index, 1)[0];
  if (!removed) throw new Error(`Task "${args.id}" could not be removed.`);
  if (!Array.isArray(nextHit.project.trash)) nextHit.project.trash = [];
  nextHit.project.trash.push({
    label: removed.title || '任务',
    at: Date.now(),
    parentId: nextHit.parent ? nextHit.parent.id : null,
    index: nextHit.index,
    node: removed
  });
  store.save(next);
  return {
    action: 'delete',
    id: removed.id,
    workspaceId: hit.project.id,
    workspaceName: hit.project.name,
    deleted
  };
}

function executeTodoClear(store, state, dev, args) {
  let projects;
  if (args.allWorkspaces === true) {
    projects = Array.isArray(dev.projects) ? dev.projects.slice() : [];
  } else if (args.workspace !== undefined) {
    projects = [todoResolveWorkspace(dev, args.workspace)];
  } else {
    const active = (dev.projects || []).find((p) => p.id === state.activeProjectId) || null;
    if (!active) {
      throw new Error('There is no active todo workspace to clear. Pass workspace or allWorkspaces: true.');
    }
    projects = [active];
  }

  const plans = [];
  for (const p of projects) {
    const roots = Array.isArray(p.roots) ? p.roots : [];
    if (!roots.length) continue;
    let clearedTasks = 0;
    for (const root of roots) clearedTasks += todoCountNodes(root);
    plans.push({ id: p.id, name: p.name, clearedRoots: roots.length, clearedTasks });
  }
  const clearedRoots = plans.reduce((sum, p) => sum + p.clearedRoots, 0);
  const clearedTasks = plans.reduce((sum, p) => sum + p.clearedTasks, 0);
  if (!plans.length) {
    return { action: 'clear', clearedWorkspaces: 0, clearedRoots: 0, clearedTasks: 0, workspaces: [] };
  }

  const at = Date.now();
  const next = structuredClone(state);
  const nextDev = todoActiveDevice(next);
  for (const plan of plans) {
    const project = nextDev && (nextDev.projects || []).find((p) => p.id === plan.id);
    if (!project) throw new Error(`Workspace "${plan.name}" (${plan.id}) disappeared while clearing.`);
    const roots = Array.isArray(project.roots) ? project.roots : [];
    if (!Array.isArray(project.trash)) project.trash = [];
    roots.forEach((root, index) => {
      project.trash.push({
        label: root && root.title ? root.title : '任务',
        at,
        parentId: null,
        index,
        node: root
      });
    });
    project.roots = [];
  }
  store.save(next);
  return {
    action: 'clear',
    clearedWorkspaces: plans.length,
    clearedRoots,
    clearedTasks,
    workspaces: plans
  };
}

function executeTodoSwitchWorkspace(store, state, dev, args) {
  const ws = todoResolveWorkspace(dev, args.workspace);
  if (state.activeDeviceId !== dev.id || state.activeProjectId !== ws.id) {
    const next = structuredClone(state);
    next.activeDeviceId = dev.id;
    next.activeProjectId = ws.id;
    store.save(next);
  }
  return { action: 'switch_workspace', workspaceId: ws.id, workspaceName: ws.name };
}

function executeTodoAction(store, rawArgs) {
  const args = todoValidateArgs(rawArgs);
  const state = store.get();
  const dev = todoActiveDevice(state);
  if (!dev) throw new Error('No todo device is available in the stored todo state.');
  switch (args.action) {
    case 'list': return executeTodoList(state, dev, args);
    case 'add': return executeTodoAdd(store, state, dev, args);
    case 'update': return executeTodoUpdate(store, dev, args);
    case 'delete': return executeTodoDelete(store, dev, args);
    case 'clear': return executeTodoClear(store, state, dev, args);
    case 'switch_workspace': return executeTodoSwitchWorkspace(store, state, dev, args);
    default: throw new Error(`Unknown action ${JSON.stringify(args.action)}.`);
  }
}

function createTodoTool(store) {
  return {
    name: TODO_TOOL_NAME,
    description: TODO_TOOL_DESCRIPTION,
    parameters: todoParametersSchema(),
    output: {
      schema: todoOutputSchema(),
      render: renderTodoResult
    },
    presentCall(args) {
      return { card: 'generic', title: 'Manage DSH todo list', kind: 'other', rawInput: args };
    },
    async execute(args) {
      return executeTodoAction(store, args);
    }
  };
}

function jsonResponse(res, status, body) {
  if (res.headersSent) return;
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload)
  });
  res.end(payload);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) { reject(new Error('request body too large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch { reject(new Error('invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

function bundleSummary(info) {
  if (!info) return null;
  return {
    name: info.name,
    version: info.version || null,
    update: info.update || null,
    source: info.source || null,
    installed: !!info.installed,
    enabled: !!info.enabled
  };
}

async function checkUpdates(ctx) {
  const pm = ctx.get?.('pluginManager');
  if (!pm) return { ok: false, error: 'pluginManager service unavailable' };
  let bundle = null;
  try {
    const list = await pm.listBundles();
    bundle = (list || []).find((b) => b && b.name === PACKAGE_NAME) || null;
  } catch { /* bundle info is best-effort */ }
  let result;
  try { result = await pm.listVersions(PACKAGE_NAME, {}); }
  catch (err) { result = { status: 'refused', problem: 'unknown', reason: String((err && err.message) || err), attempts: [] }; }
  return { ok: true, packageName: PACKAGE_NAME, version: VERSION, bundle: bundleSummary(bundle), result };
}

async function runUpdate(ctx, body) {
  const pm = ctx.get?.('pluginManager');
  if (!pm) return { ok: false, error: 'pluginManager service unavailable' };
  const version = asString(body && body.version, 60);
  if (!version) return { ok: false, error: 'missing target version' };
  const options = {};
  if (body.registry !== undefined && body.registry !== null) options.registry = body.registry;
  if (body.requestId) options.requestId = body.requestId;
  try {
    const result = await pm.updateBundle(PACKAGE_NAME, version, options);
    return { ok: true, result };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}

async function handleRequest(ctx, store, progress, req, res) {
  const url = new URL(req.url || '/', 'http://localhost');
  const sub = url.pathname.slice(API_PREFIX.length) || '/';
  const method = (req.method || 'GET').toUpperCase();

  if (sub === '/state' && method === 'GET') {
    return jsonResponse(res, 200, {
      ok: true,
      state: store.get(),
      meta: { version: VERSION, packageName: PACKAGE_NAME, loadError: store.loadError() }
    });
  }
  if (sub === '/state' && method === 'POST') {
    const body = await readJsonBody(req);
    const incoming = body && body.state;
    const workspaces = listWorkspaces(ctx);
    if (workspaces && incoming && typeof incoming === 'object' && !Array.isArray(incoming)) {
      // A client snapshot saved just before a DSH workspace deletion would
      // otherwise resurrect its todo project; reconcile before persisting.
      try { reconcileWorkspaceTodos(incoming, workspaces); } catch { /* validation below reports malformed state */ }
    }
    const saved = store.save(incoming);
    return jsonResponse(res, 200, { ok: true, savedAt: saved.updatedAt });
  }
  if (sub === '/update/check' && method === 'GET') {
    const out = await checkUpdates(ctx);
    return jsonResponse(res, out.ok ? 200 : 503, out);
  }
  if (sub === '/update' && method === 'POST') {
    const body = await readJsonBody(req);
    const out = await runUpdate(ctx, body);
    return jsonResponse(res, out.ok ? 200 : 400, out);
  }
  if (sub === '/update/progress' && method === 'GET') {
    const requestId = url.searchParams.get('requestId') || '';
    return jsonResponse(res, 200, { ok: true, steps: progress.get(requestId) || [] });
  }
  return jsonResponse(res, 404, { ok: false, error: 'not found' });
}

export function apply(ctx, config = {}) {
  const store = createStore(config);
  const progress = new Map();

  // Register the HTTP route FIRST, before any event/timer setup that could
  // throw and silently abort the rest of apply (which would leave the route
  // unregistered and make every client fetch 404). Reads the service inside
  // the effect so Cordis re-registers when webServer is replaced.
  const register = () => {
    const server = ctx.webServer ?? (typeof ctx.get === 'function' ? ctx.get('webServer') : undefined);
    if (!server || typeof server.register !== 'function') return undefined;
    return server.register({
      kind: 'prefix',
      path: API_PREFIX,
      auth: 'required',
      handler: (req, res) => {
        handleRequest(ctx, store, progress, req, res).catch((err) => {
          try { jsonResponse(res, 400, { ok: false, error: String((err && err.message) || err) }); } catch { /* ignore */ }
        });
      }
    });
  };
  if (typeof ctx.effect === 'function') ctx.effect(register, 'dsh-todo: web routes');
  else register();

  // Native Agent tool (DSH `tools` service). Registered right after the HTTP
  // route so a tools problem can never take the route down with it. `tools`
  // is declared in inject; the guard keeps test contexts without a tools
  // service working and lets Cordis re-register when the service is replaced.
  const registerAgentTool = () => {
    const tools = ctx.tools ?? (typeof ctx.get === 'function' ? ctx.get('tools') : undefined);
    if (!tools || typeof tools.register !== 'function') return undefined;
    return tools.register(createTodoTool(store));
  };
  if (typeof ctx.effect === 'function') ctx.effect(registerAgentTool, 'dsh-todo: agent tool');
  else registerAgentTool();

  const workspaceIdForCwd = (cwd) => {
    if (!cwd) return '';
    const list = listWorkspaces(ctx) || [];
    const match = list.find((w) => w && w.path === cwd);
    return match && match.id ? String(match.id) : '';
  };
  // DSH 0.4 no longer derives workspace membership from a Session's directory;
  // ask the registry which workspace accounts the Session before falling back
  // to the directory match used by older releases.
  const workspaceIdForSession = (sessionId, cwd) => {
    if (sessionId) {
      try {
        const registry = typeof ctx.get === 'function' ? ctx.get('workspaceRegistry') : undefined;
        const hit = registry && typeof registry.resolveBySession === 'function'
          ? registry.resolveBySession(sessionId) : null;
        if (hit && hit.id) return String(hit.id);
      } catch { /* fall back to the directory lookup */ }
    }
    return workspaceIdForCwd(cwd);
  };

  // Auto-link DSH conversations into the todo tree.
  // `agent/inbox/inserted` fires when a user message enters the live inbox,
  // scoped to that agent, with payload { agent, message }.
  // We only touch the store when the message actually yields a task tree.
  const autoEnabled = () => {
    const cfg = config && typeof config.autoLink === 'boolean' ? config.autoLink : true;
    if (cfg === false) return false;
    return store.get().autoLink !== false;
  };

  // One in-flight AI refinement per session. A newer message aborts the older
  // request and its late result is discarded (token check + AbortSignal).
  const aiJobs = new Map();
  const aiRouteTimers = new Map();
  let aiSeq = 0;
  let disposed = false;

  const recordAiFailure = (sessionId, reason) => {
    if (aiFailures.size >= AI_FAILURES_MAX && !aiFailures.has(sessionId)) {
      aiFailures.delete(aiFailures.keys().next().value);
    }
    const prev = aiFailures.get(sessionId);
    aiFailures.set(sessionId, { reason, at: Date.now(), attempts: (prev ? prev.attempts : 0) + 1 });
    console.warn('[dsh-todo] ai-title skipped: ' + reason + ' session=' + sessionId);
  };

  const clearRouteRetry = (sessionId) => {
    const timer = aiRouteTimers.get(sessionId);
    if (timer) {
      clearTimeout(timer);
      aiRouteTimers.delete(sessionId);
    }
  };

  const resolveAiRoute = (sessionId) => {
    let route = null;
    try {
      const sessions = typeof ctx.get === 'function' ? ctx.get('sessions') : undefined;
      const sess = sessions && typeof sessions.get === 'function' ? sessions.get(sessionId) : null;
      const header = sess && typeof sess.requestHeader === 'function' ? sess.requestHeader() : null;
      const cfg = header && header.config;
      if (cfg && cfg.provider && cfg.model) route = { provider: String(cfg.provider), model: String(cfg.model) };
      if (!route) {
        const fallback = typeof ctx.get === 'function' ? ctx.get('agentDefaultModel') : undefined;
        const selection = fallback && typeof fallback.currentSelection === 'function' ? fallback.currentSelection() : null;
        if (selection && selection.provider && selection.model) {
          route = { provider: String(selection.provider), model: String(selection.model) };
        }
      }
    } catch { route = null; }
    return route;
  };

  const runTodoAiWithRoute = async (sessionId, rootId, message, route) => {
    const llm = typeof ctx.get === 'function' ? ctx.get('llm') : undefined;
    if (!llm || typeof llm.prepareCall !== 'function') {
      recordAiFailure(sessionId, 'no-llm');
      return;
    }
    const found = findSessionRoot(store.get(), sessionId, rootId);
    if (!found) return;
    const userInput = buildTodoAiInput(found.root, message);

    const previous = aiJobs.get(sessionId);
    if (previous && previous.controller) previous.controller.abort();
    const controller = new AbortController();
    const token = ++aiSeq;
    aiJobs.set(sessionId, { token, controller });
    let timedOut = false;
    let failure = null;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, AI_TIMEOUT_MS);
    try {
      const prepared = await llm.prepareCall(
        { provider: route.provider, model: route.model, maxTokens: AI_MAX_OUTPUT_TOKENS },
        controller.signal,
        (controls, model) => {
          const effort = model && model.reasoning && Array.isArray(model.reasoning.efforts) && model.reasoning.efforts[0]
            ? model.reasoning.efforts[0].id : undefined;
          return effort === undefined ? controls : { ...controls, reasoningEffort: effort };
        }
      );
      if (controller.signal.aborted) {
        failure = timedOut ? 'timeout' : 'aborted';
        return;
      }
      let out = '';
      let blockOut = '';
      let finish = '';
      for await (const chunk of prepared.stream({
        ...prepared.config,
        messages: [{ role: 'user', content: [{ type: 'text', text: userInput }] }],
        system: TODO_AI_SYSTEM_PROMPT,
        sessionId,
        purpose: TODO_AI_PURPOSE,
        signal: controller.signal
      })) {
        if (!chunk || typeof chunk !== 'object') continue;
        if (chunk.type === 'text-delta' && typeof chunk.text === 'string') out += chunk.text;
        else if (chunk.type === 'block-end' && chunk.block && chunk.block.type === 'text' && typeof chunk.block.text === 'string') {
          blockOut += chunk.block.text;
        } else if (chunk.type === 'finish') {
          finish = chunk.reason && chunk.reason.kind ? String(chunk.reason.kind) : '';
        }
      }
      if (controller.signal.aborted) {
        failure = timedOut ? 'timeout' : 'aborted';
        return;
      }
      const current = aiJobs.get(sessionId);
      if (!current || current.token !== token) { failure = 'aborted'; return; }
      if (finish && finish !== 'stop') { failure = 'finish-not-stop'; return; }
      const parsed = parseTodoAiOutput(out.trim() ? out : blockOut);
      if (!parsed) { failure = 'invalid-json'; return; }
      if (!parsed.title && !parsed.subtasks.length) { failure = 'empty-result'; return; }
      const changedAi = applyTodoAiResult(store.get(), {
        sessionId, rootId, title: parsed.title, subtasks: parsed.subtasks
      });
      if (changedAi) store.save(store.get());
      aiFailures.delete(sessionId);
    } catch {
      failure = timedOut ? 'timeout' : (controller.signal.aborted ? 'aborted' : 'request-error');
    } finally {
      clearTimeout(timer);
      const current = aiJobs.get(sessionId);
      if (current && current.token === token) aiJobs.delete(sessionId);
      if (failure) recordAiFailure(sessionId, failure);
    }
  };

  const runTodoAiUpdate = async (sessionId, rootId, message) => {
    const llm = typeof ctx.get === 'function' ? ctx.get('llm') : undefined;
    if (!llm || typeof llm.prepareCall !== 'function') {
      recordAiFailure(sessionId, 'no-llm');
      return;
    }
    clearRouteRetry(sessionId);
    const route = resolveAiRoute(sessionId);
    if (route) {
      await runTodoAiWithRoute(sessionId, rootId, message, route);
      return;
    }
    // `agent/inbox/inserted` can fire before `request/header` is written;
    // retry once shortly, then give up (the next real message retries again).
    const timer = setTimeout(() => {
      aiRouteTimers.delete(sessionId);
      if (disposed) return;
      const retryRoute = resolveAiRoute(sessionId);
      if (!retryRoute) {
        recordAiFailure(sessionId, 'no-route');
        return;
      }
      const job = runTodoAiWithRoute(sessionId, rootId, message, retryRoute);
      if (job && typeof job.catch === 'function') job.catch(() => {});
    }, AI_ROUTE_RETRY_MS);
    aiRouteTimers.set(sessionId, timer);
  };

  if (typeof ctx.effect === 'function') {
    ctx.effect(() => () => {
      disposed = true;
      for (const timer of aiRouteTimers.values()) clearTimeout(timer);
      aiRouteTimers.clear();
      for (const job of aiJobs.values()) {
        if (job && job.controller) job.controller.abort();
      }
      aiJobs.clear();
    }, 'dsh-todo: pending AI work');
  }

  ctx.on('agent/inbox/inserted', (payload) => {
    try {
      if (!autoEnabled()) return;
      if (!payload || !payload.message || !payload.agent) return;
      // Only real user prompts carry source.kind === 'user'. DSH also injects
      // system notices as user-role messages (approval-policy changes, time
      // context, window activity, ...); those must never become tasks.
      if (payload.message.source && payload.message.source.kind !== 'user') return;
      const sessionId = String(payload.agent.id || '');
      if (!sessionId) return;
      const text = messageText(payload.message);
      if (!text.trim()) return;
      let cwd = '';
      try {
        const sessions = ctx.get && ctx.get('sessions');
        const sess = sessions && typeof sessions.get === 'function' ? sessions.get(sessionId) : null;
        if (sess && sess.header && sess.header.cwd) cwd = String(sess.header.cwd);
      } catch { /* cwd is best-effort */ }
      const changed = applyChatMessage(store.get(), {
        sessionId, text, cwd, workspaceId: workspaceIdForSession(sessionId, cwd),
        workspaceTitle: cwd.split('/').filter(Boolean).pop()
      });
      if (changed) {
        store.save(store.get());
        try {
          const found = findSessionRoot(store.get(), sessionId);
          if (found) {
            const job = runTodoAiUpdate(sessionId, found.root.id, text);
            if (job && typeof job.catch === 'function') job.catch(() => {});
          }
        } catch { /* AI refinement is optional; never break auto-link */ }
      }
    } catch { /* observation only: never break the agent loop */ }
  });

  // Track the current session id and activate/create the workspace it belongs to.
  const trackSession = (sessionId, cwd) => {
    if (!sessionId) return;
    const state = store.get();
    let changed = false;
    if (state.activeSessionId !== sessionId) { state.activeSessionId = sessionId; changed = true; }
    if (cwd) {
      const dev = state.devices.find((d) => d && d.id === state.activeDeviceId) || state.devices[0];
      if (dev && Array.isArray(dev.projects)) {
        const workspaceId = workspaceIdForSession(sessionId, cwd);
        let proj = (workspaceId && dev.projects.find((p) => p && p.dshWorkspaceId === workspaceId))
          || dev.projects.find((p) => p && p.dshCwd === cwd);
        const officialTitle = dshWorkspaceTitleFor(listWorkspaces(ctx), workspaceId, cwd);
        if (!proj) {
          proj = {
            id: newProjectId(),
            name: officialTitle || cwd.split('/').filter(Boolean).pop() || '会话工作区',
            dshCwd: cwd, ...(workspaceId ? { dshWorkspaceId: workspaceId } : {}), roots: [], trash: []
          };
          dev.projects.push(proj);
        } else if (workspaceId && proj.dshWorkspaceId !== workspaceId) {
          proj.dshWorkspaceId = workspaceId;
          changed = true;
        } else if (officialTitle && proj.name !== officialTitle) {
          proj.name = officialTitle;
          changed = true;
        }
        if (state.activeProjectId !== proj.id) { state.activeProjectId = proj.id; changed = true; }
      }
    }
    if (changed) { state.updatedAt = Date.now(); store.save(state); }
  };

  // When a session becomes visible, activate the workspace linked to its cwd.
  ctx.on('api-session/added', (summary) => {
    try {
      if (!summary || !summary.sessionId) return;
      const cwd = String(summary.cwd || '');
      trackSession(String(summary.sessionId), cwd);
    } catch { /* observation only */ }
  });

  // Workspace sync: mirror the DSH workspaces that currently exist into the
  // local device as real tabs. Runs on every boot and after DSH workspace
  // creates / renames / deletions: linked todo projects whose DSH workspace is
  // gone are removed together with their tasks and trash, newly added ones
  // appear as tabs, and existing tabs follow the authoritative DSH title.
  const syncWorkspaces = () => {
    try {
      const workspaces = listWorkspaces(ctx);
      if (!workspaces) return;
      const state = store.get();
      const result = reconcileWorkspaceTodos(state, workspaces);
      if (result.changed || state.workspacesSynced !== true) {
        state.workspacesSynced = true;
        state.updatedAt = Date.now();
        store.save(state);
      }
    } catch { /* best-effort sync */ }
  };
  // DSH workspace registrations are durable `workspace` domain records. Every
  // create / rename (`put`) and deletion emits `domain/changed` after the
  // registry cache is updated, so mirroring the new snapshot keeps todo tabs
  // and their titles in sync with DSH.
  ctx.on('domain/changed', (change) => {
    try {
      if (!change || change.domain !== 'workspace' || change.table !== 'workspaces') return;
      if (change.operation !== 'deleted' && change.operation !== 'put') return;
      syncWorkspaces();
    } catch { /* observation only: never break the workspace store */ }
  });
  ctx.on('app-boot/config-reload', syncWorkspaces);
  // Also try shortly after boot in case the reload event already passed.
  // Plain host setTimeout keeps this nudge independent of DSH's timer service,
  // whose Cordis key moved from `timer` to `std:timer` in DSH 0.4.
  const bootSyncTimer = setTimeout(syncWorkspaces, 1500);
  if (bootSyncTimer && typeof bootSyncTimer.unref === 'function') bootSyncTimer.unref();
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => () => clearTimeout(bootSyncTimer), 'dsh-todo: boot workspace sync');
  }

  // plugin-manager/update-state: remember each request's step history so the
  // client can show checking → removing → installing / restoring.
  ctx.on('plugin-manager/update-state', (p) => {
    try {
      if (!p || !p.requestId) return;
      const steps = progress.get(p.requestId) || [];
      steps.push(String(p.step || ''));
      if (steps.length > 30) steps.shift();
      progress.set(p.requestId, steps);
      if (progress.size > 50) progress.delete(progress.keys().next().value);
    } catch { /* observation only */ }
  });
}

// Cordis loads the default export as the plugin when present. Keep name/inject/
// apply together so the webServer dependency is honored and the HTTP route is
// registered on the same server the Desktop forwards dsh-app://app/* to.
const dshTodoDefault = { name: 'dsh-todo', inject, apply };
export default dshTodoDefault;
