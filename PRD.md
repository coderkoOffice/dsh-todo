# Harness 待办插件 · PRD（按原型 1:1 实现）

> 版本 1.6 · 2026-12-20
> 依据：本次对话中的全部要求 + `prototype/index.html`（浮窗 / 右侧栏最终可运行原型）+ `prototype/prototype-*.png`（各状态原型图）+ `prototype/todo-master-detail.html`（左侧菜单「待办」主页面最终可运行原型，见 §19）+ `prototype/todo-master-detail-flow.gif` / `prototype/screens-master-detail/*.png`（该页面交互截图）
> v1.4 新增依据：用户要求「待办增加皮肤切换跟随 dsh 设置的模式，增加暗黑模式支持」；DSH 客户端主题服务通过 slot 注入的官方 `useTheme(s => s.active.colorScheme)` 提供已解析的明暗，并配套 DSH 深浅色设计令牌。皮肤切换与暗黑模式的规格见 §21。
> 读者：负责实现 / 对比验收的 AI 或工程师

---

## 0. 怎么用这份文档

### 0.1 验收基准（有冲突就按前面的）

1. **`prototype/index.html`** — 最终可运行原型，1:1 的最终事实来源（DOM 结构、class、文案、CSS 数值、图标 path、交互）。
2. **`prototype/prototype-*.png`** — 各状态截图（对照表见 §14）。**最终态看 `prototype-preview.png`（默认浮窗）与 `prototype-nested.png`（嵌套拖拽）。** 更早的截图只是迭代留档，有些已被后续要求覆盖（例：未读橙点 → DSH 原生状态图标；父级 icon → 勾选框；`.rm-dot` 已删）。**不能照旧截图回退已改掉的旧样式。**
3. 本 PRD 文字。
4. **`prototype/todo-master-detail.html`** — 左侧菜单「待办」主页面（父级列表 + 右侧子任务列表 + 回收站 tab + 工作区 tabs + DSH 电脑切换）的最终事实来源；截图见 §14.3 / §19.6，实现规格见 §19。它和上面的浮窗 / 右侧栏是**不同入口**，互不覆盖；不要拿它去改浮窗 / 右侧栏的既有样式。
5. **§21 皮肤切换与暗黑模式（v1.4 新增）** — 用户新要求优先于旧原型里「只有固定浅色」的配色。旧原型仍是浅色外观、布局、DOM 与交互的基准；新增的三档皮肤切换器、跟随 DSH 的实时联动与暗黑配色一律按 §21，不能以「旧原型没有」为由省略。

### 0.2 实现原则

- **一比一**：结构、文案、顺序、颜色、圆角、间距、字号、图标、出现/消失时机，全部与原型一致。实现技术可不同（React / 原生 DOM 等），但**渲染结果和交互结果要一致**；文案一个字都不能改。
- 原型是一张「整页复刻」（左栏、顶栏、对话区、输入框…）。真实实现里这些是 DSH 提供的，**插件只提供待办相关部分**：顶栏「待办」按钮 + 浮窗/overlay + 右侧栏面板 + 左侧菜单「待办」主页面（§19）+ 侧边栏内弹窗；不要重画 DSH 的整页。左侧菜单入口由插件注册，但页面里的会话列表、顶栏等外壳仍由 DSH 提供。
- **原型里给演示用的滑块、开关、演示按钮、示例数据一律不要带过去**（§13 有完整清单）。
- 所有文案简体中文，保持原文。1px 以下的细线按原型（0.5px 描边等）。
- **DSH 已有能力优先（全局规则，用户原话）**：如果是 DSH 已有的功能，必须优先参考 DSH 的实现、官方组件、图标、文案、交互与设置项，不要自己造。例如皮肤图标直接复用 `@deepseek-ai/dsh-client-ui-primitives` 的 `IconLightOutlineMedium` / `IconDarkOutlineMedium` / `IconFollowsystemOutlineMedium`（DSH 设置「外观」同款）；主题跟随用官方 `useTheme`，不猜 DOM、不手写第二套主题状态。先查运行中 DSH 源码再动手；这条规则同样写入用户全局规则（`~/.dsh/AGENTS.md` 与 `~/.dsh/skills/dsh-native-first/SKILL.md`），对以后所有项目生效。

---

## 1. 功能总览（全部必须实现）

| 编号 | 模块 | 一句话 |
|---|---|---|
| R-01 | 顶部「待办」按钮 | 顶栏右侧按钮区最左：文字「待办」+ 未读徽标；只开关浮窗 |
| R-02 | 浮窗（docked） | 停靠在对话 frame 右侧 end gutter 的待办卡片（宽 300、右 8、上 12、内部滚动） |
| R-03 | 浮窗 overlay | frame 不够宽（<1108）时默认收起；点「待办」浮在对话上方（280 宽整块面板） |
| R-04 | 右侧完整栏 | 372 宽；正文与浮窗同一棵树（同一渲染）；头部 = 浮窗头部同款 |
| R-05 | 设备切换器 | 头部的 DSH 电脑切换（4 台示例、在线/离线、图标类型、菜单切设备） |
| R-06 | 工作区 tabs | 单行横向滚动、‹ › 按钮（**按方向独立显隐：哪边不能滚就隐藏哪边**）、滚轮横滚、选中居中、切工作区切数据、新建工作区 |
| R-07 | 汇总统计 | **六段**多色圆环（r20/宽4、从 12 点起；**蓝色「已完成」必须固定第一段**）→ 对话中深灰 → 未读绿 → 待回答橙 → 失败红 → 未完成浅灰（收尾）+ 中心百分比 + 两行统计文案（第二行仍 5 项，不含「已完成」，全部不加粗） |
| R-08 | 待办区 | 所有当前任务的容器：时钟图标 + 「待办」+ 数量（最右，hover 让位＋）+ 添加任务输入框 |
| R-09 | 任务树 | 会话（ft-group）→ 大任务（ft-bgroup，仅 shared 会话）→ 子任务（ft-sub，可无限嵌套） |
| R-10 | 行内元素与顺序 | 拖拽手柄（行外左）· 状态图标（行外左）· caret · 勾选框 · 标题 · 尾部工具（＋/优先级/铃铛/删除/计数） |
| R-11 | hover 状态机 `.hov` | 图标平时隐藏；hover 才显示；数量与图标组互斥（同一格）；hover 前后宽度不变 |
| R-12 | 优先级 | 感叹号：无=1灰、低=1蓝、中=2橙、高=3红；点击循环 无→高→中→低→无；给父勾选框与子勾选框上色 |
| R-13 | 提醒 | 铃铛 → 设置弹窗（快捷/自定义/重复/每周几）→ 到点弹窗；智能识别标题里的日期；倒计时「还有 N 分钟」；hover 日期与浮动全文 |
| R-14 | 删除 → 撤销条 | 浮窗底部 5 秒倒计时条（背景进度）+ 独立撤销按钮（在右侧） |
| R-15 | 已完成区 | 回收站之前；默认收起；点击头部展开；点击父级勾选框进「已完成」 |
| R-16 | 回收站 | 固定最底部不可拖；头部（扫把/数量/caret）；展开后条目带「撤销」；清空弹确认框（不可恢复） |
| R-17 | 添加任务 | 顶部输入框「填写你的任务，回车添加」回车新建；「＋」新建空标题临时任务，回车确认，失焦/Esc 取消 |
| R-18 | 编辑标题 | 单击开对话、双击编辑、回车同级新增；空标题显示占位「新任务」；回车新增只创建单个空任务 |
| R-19 | 任务对话弹窗 | 标题 + 消息 + 输入框（保存草稿/发送）+ 子任务区；打开原会话按钮 |
| R-20 | 拖拽（任意 ↔ 任意） | 拖柄 hover 才显示且在行外左侧；落点分 before/inside/after；跨层级换形状；防环、自动展开、自动滚动、drag-hint、占位框 |
| R-21 | DSH 原生状态图标 | StateDot：running 转圈（8px 深灰、1.5s）/ done 绿点 / attention 橙点 / failed 红点 |
| R-22 | 侧边栏内操作 | 从侧边栏发起的操作留在侧边栏内（对话框、菜单、设备菜单…）；侧边栏与浮窗互不控制、可同时显示 |
| R-23 | 嵌套子任务 | 子任务可以有子任务；全递归渲染，统计递归 |
| R-24 | 左侧菜单「待办」主页面 | 点左侧菜单「待办」→ 父级任务单独一个列表；点父级 → 右侧单独增加子任务列表；勾选同步、筛选（含回收站 tab）、增删还原、工作区 tabs、DSH 电脑切换、键盘操作，见 §19 |
| R-25 | 皮肤切换 | 待办自有界面头部提供「跟随 DSH / 浅色 / 深色」三档；默认跟随 DSH，本地持久化；**点击皮肤图标直接循环切换，不弹菜单/选择框**，支持键盘，见 §21 |
| R-26 | 暗黑模式 | 浅色/深色两套完整语义配色；暗色覆盖主页面、浮窗（停靠/overlay）、右侧栏及全部弹窗、菜单、提示与状态色；跟随模式实时响应 DSH 主题，见 §21 |

**非目标 / 禁止**：原型里的演示用代码与数据（§13）、多余环境/代码统计卡片、窄屏浮动「待办」小胶囊。

---

## 2. 数据模型

### 2.1 对象

```ts
type Todo = {
  __uid: string            // 每次 renderAll 的 regAll() 会重建 uid 注册表（OBJ_BY_UID）
  // 三种角色由所在数组决定：
  //   running[] → 会话（"session"）：字段 title, shared?, id?, conv?, draft?
  //   TASKS[]   → 大任务（"big"）    ：字段 name
  //   subs[]    → 子任务（"sub"）    ：字段 t       （**子任务以 t 存在为标识**）
  title?: string
  name?: string
  t?: string

  open?: boolean           // 折叠状态（默认 true；新对象 true）
  done?: boolean           // 是否已完成（父级完成 → 进「已完成」区）
  unread?: boolean         // 未读（hasUnread 判定用）
  prio?: 0 | 1 | 2 | 3     // 0 无 / 1 低 / 2 中 / 3 高
  remindAt?: number        // 时间戳(ms)，0/缺省 = 无提醒
  remindRepeat?: 'none' | 'daily' | 'weekly' | 'monthly'
  remindDays?: number[]    // weekly 专用：0=周日 … 6=周六（可多选）
  remindFired?: boolean
  actStatus?: 'running' | 'attention' | 'done' | 'failed'  // DSH 原生状态（显式）
  conv?: {role:'user'|'assistant', text:string}[]  // 对话记录
  draft?: string           // 输入框草稿
  subs?: Todo[]            // 子级（子任务 / 大任务）
  shared?: boolean         // 会话 main：内嵌 TASKS 大任务（会话内嵌大任务分组）
  id?: string
}
```

**层级**：
- `running[]` 是顶层会话；`shared` 会话内嵌 `TASKS[]` 大任务；每个大任务 `subs[]` 子任务；子任务还可以 `subs[]` 无限嵌套。
- 非 shared 会话的 `subs[]` 直接是子任务。
- `TRASH`: `{arr, index, obj, kind, label}` 的数组（删除项，见 §7.4）。

### 2.2 状态推导

- `hasConv(o) = Array.isArray(o.conv) && o.conv.length > 0`
- `leafUnread(s) = !!s.unread && hasConv(s)`
- `hasUnread(t)`: 该会话的叶子（shared → TASKS 所有 subs；否则 t.subs）中有 leafUnread
- `groupHasUnread(g)`: g.subs 有 leafUnread
- `statusOf(o)`: **只认显式 `o.actStatus`**（`running` / `attention` / `done` / `failed`）；没有就是 ''（无状态图标）
- 递归统计：`subStatsOf(o)`、`leavesOf(o)` 等必须**递归**（嵌套子任务也算）；以 `seen` Set 去重
- `__uid`：`regAll()` 在 `renderAll()` 开头重建 `OBJ_BY_UID`（清空 → walk running/TASKS 递归 → `regObj(o)` 给缺 `__uid` 的对象 `u<seq>`）；所有交互解析对象 `OBJ_BY_UID.get(data-uid)`，**`data-uid` 是唯一解析依据**（不再依赖 data-g/data-s）。
- `findContainer(o)` 递归返回该对象所在数组与索引（以及 parent）。

### 2.3 统计口径（`renderSummary()` 一次递归 `walk`，必须动态）

- 遍历 `running` + `TASKS` 递归 `subs`，`seen` 去重；
- `allTotal` = 所有「子任务」（`o.t !== undefined`）数量；`allDone` = 其中 done 的；
- `pct = Math.round(allDone/allTotal*100)`（allTotal=0 → 0）
- `leftN = max(0, allTotal - allDone)` → 文案「未完成 N」
- 状态计数（对所有对象，非仅子任务）：
  - `st==='done'` → `unreadN++`
  - `st==='attention'` → `unreadN++` 且 `waitingN++`
  - `st==='failed'` → `failedN++`
  - 其他不变
- **对话中计数** `runningN = seg.running`（显式 `running` 状态的对象数），同时驱动第二行「对话中」与圆环「对话中」段
- **蓝色「已完成」计数** `completedN = seg.completed`：勾选完成（`done === true`）、且**没有任何显式状态**（未读 `unread` / 待回答 `attention` / 对话中 `running` / 失败 `failed` / `done` 等）、也不是未完成的普通已完成任务；它只进圆环，**不进第二行文案**
- 圆环分段（所有对象）：
  - `st in {running,done,attention,failed}` → `seg[st]++`
  - 否则若 `!o.done` → `seg.left++`（普通未完成 = 浅灰段）
  - 若 `o.done && !st && !o.unread` → `seg.completed++`（蓝色「已完成」段）
- 第一行：`l1 = running.length + ' 个任务 · ' + allTotal + ' 个子任务'`（`textContent`）
- 第二行（**5 段，顺序即圆环顺序；未完成放最后**）：`对话中 {runningN} · 未读 {unreadN} · 待回答 {waitingN} · 失败 {failedN} · 未完成 {leftN}`

---

## 3. 设计令牌（`:root` 原值）

| 变量 | 值 | 用途 |
|---|---|---|
| `--bg` | `#ffffff` | 主背景 |
| `--bg-sidebar` | `#f9f9fa` | 侧栏底 |
| `--bg-hover` | `#f0f1f3` | hover 底 |
| `--bg-active` | `#eceef1` | 计数底／未完成灰段 |
| `--ring-left-text` | `#b8bec7` | 第二行「未完成」文字（原「对话中」文字灰，比环的浅灰 `--bg-active` 深一点） |
| `--ring-running` | `#8b929b` | 「对话中」深灰环段／第二行「对话中」文字（比 `--ring-left-text` 再加深，文字与圆环同色） |
| `--bg-card` | `#f7f7f8` | 卡片底 |
| `--bg-bubble` | `#eef2ff` | 用户气泡 |
| `--fg` | `#1d1d1f` | 主文字 |
| `--fg-secondary` | `#6b6f76` | 次文字（「未完成」灰） |
| `--fg-caption` | `#9aa0a8` | 说明文字 / 占位 |
| `--border` | `#e6e7ea` | 边 |
| `--border-strong` | `#d8d9dd` | 勾选框边 |
| `--accent` | `#4176e6` | 主蓝 |
| `--accent-soft` | `#e8efff` | 浅蓝底 |
| `--success` | `#22c55e`（DSH `--dsw-static-green-500`） | 完成绿、未读绿 |
| `--warn` | `#f59e0b`（DSH `--dsw-static-amber-500`） | 待回答橙 |
| `--danger` | `#ec1313`（DSH `--dsw-static-red-600`） | 失败红 |
| `--status-spinner` | `#81858c`（DSH `--dsw-alias-label-tertiary`） | running 转圈（**深灰**，不是蓝） |
| `--success-soft` | `#e6f6ee` | |
| `--shadow` | `0 1px 2px rgba(0,0,0,.04),0 8px 30px rgba(0,0,0,.05)` | |

字体：`-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', Helvetica, Arial, sans-serif`。
`*{box-sizing:border-box}`。

**DSH 原生的颜色必须用 DSH 变量**（写插件时用 `--dsw-alias-state-success-primary` 等），不能用近似的蓝绿。

---

## 4. 入口与布局

### 4.1 顶栏「待办」按钮

- 位置：**顶栏右侧按钮区最左**，在 DSH 原生的 3 个图标（列表 / 更多 / 分栏）之前；**原生 3 图标保持原样**。
- 结构：`button.todo-toggle#todoToggle`：文字「待办」+  `span.todo-badge#todoBadge` 未读徽标（abs top -3 / right -4，min-width 16，高 16，padding 0 4，border-radius 10，`background:var(--bg-active)`，`color:var(--fg-secondary)`，`border:1.5px solid var(--bg)`, 9.5px/700）。
- 徽标数字 = `running.filter(hasUnread).length`；0 时加 `.hidden` 隐藏。点开任务后减少。
- 点击行为：**只开关浮窗**（窄屏时开关 overlay），不打开右面板。
- 「待办」按钮 hover `--bg-hover`；`.active` 时 `--accent-soft` 底 + accent 字。
- 侧边栏（完整右侧栏）已开时，点「待办」**照常开关浮窗**（`stopPropagation`），右侧栏保持不变；两者同时显示。

### 4.2 浮窗停靠态（docked）

- 浮窗只有一个卡片 `#floatTasks`；**不再有「环境」「代码统计」卡片**；也**没有**窄屏浮动的「待办」小胶囊（已删）。
- docking 门限（来自真实 DSH 会话面板）：end gutter ≥ 348 = 40 空隙 + 300 最小宽 + 8 边距。
  - `.workspace`：`--dsh-chat-aside-gutter:348px`；`--dsh-chat-aside-inset:8px`；`--dsh-composer-height` 由 JS 写（composer 实际高）。
  - 停靠时 `.chat-col.dock-open{margin-right:348px}` —— 对话列让出 348。
  - `.float-stack`：`position:absolute; top:12px; right:8px; width:clamp(300px, calc(gutter - 48px), 360px); max-height:calc(100% - composer - 24px); overflow-y:auto; overscroll-behavior:contain`。
  - `.chat-aside-layer`：绝对定位 top 0 right 0 width=gutter height 100%，pointer-events:none，z-index 10；`.float-stack` 的卡片各自 `pointer-events:auto`；`.float-stack.hidden` 及 hidden 时卡片 pointer-events:none（否则会挡住右侧栏）。
  - 容器测量：`.main` 客户端宽度 `< 1108` 即 `.narrow`（760 内容 + 348）。ResizeObserver 监听。
  - 卡片 `.float-card`：`background:var(--bg); border:1px solid var(--border); border-radius:12px; box-shadow:0 2px 10px rgba(0,0,0,.05),0 1px 2px rgba(0,0,0,.03); padding:13px 14px; flex:none`。
- 默认状态：打开即显示浮窗（浮层），右侧栏关闭；「待办」按钮高亮。

### 4.3 overlay 态（窄，`< 1108`）

- `.workspace.narrow`：gutter 0；对话列占满（不再挤压）；浮层 `display:none`，默认收起。
- 点顶栏「待办」：`.workspace.narrow-open`：
  - `.float-stack`：`position:absolute; top:12px; right:8px; width:min(280px, calc(100% - 16px)); max-height:calc(100% - composer - 24px); overflow-y:auto; pointer-events:auto; gap:0; padding:6px 8px; border-radius:12px; background:var(--bg); box-shadow:0 0 0 .5px rgba(0,0,0,.10),0 3px 8px rgba(0,0,0,.04),0 0 20px rgba(0,0,0,.05)`（prominent 阴影）。
  - **整块是一个面板**：浮窗里唯一那张待办卡去掉边框/圆角/阴影/背景（`.workspace.narrow.narrow-open .float-stack .float-card`）；tabs 行负边距贴合 8px 内边距（`margin-left/right:-8px;padding:0 4px`）；demo-switch 隐藏（演示元素见 §13）。
  - 关闭：点外部、Esc、再点「待办」、窗口变宽有 room（≥1108）时自动收起。用 `composedPath()` 判定浮层内点击不误关。
  - 输入区高度由 ResizeObserver 写 `--dsh-composer-height`，浮层不会盖住输入框。
- 窄屏**不再**有 `.narrow-fab` 胶囊按钮（已按用户要求删掉）。

### 4.4 右侧完整栏（`#rightPanel`）

- 宽度 372px（`flex:none`，`border-left:1px solid var(--border)`，`background:var(--bg)`，`display:flex; flex-direction:column`）；`.right-panel.hidden` → width 0 + opacity 0 + overflow hidden。
- 由顶栏原生「分栏」图标（`#sidebarToggle`）开关；浮窗 `#ftExpandAll`（DSH 侧边栏图标）也可展开。`sidebarToggle.active` 高亮。
- 面板头 = 浮窗头部同款（`.fc-head` 一套）：设备切换器（`#deviceSwitchRp` + `#deviceMenuRp`，菜单在头部内展开）→ 右侧 `fc-head-actions`：同步（远程才显示，`#syncBtnRp`）、新建工作区（`#addProjectBtnRp`）、收起侧边栏（`#rpCollapseBtn` → 只收起右侧栏）、× `#panelClose`。**不要**再画「插件图标 + 待办清单 标题 + 待办插件 徽标」。
- 面板正文与浮窗完全同款（同一套渲染 `treeHTML` / `bindTree`）：工作区 tabs→汇总→任务树→…（DOM 逐字节一致，除两处输入框 id `addTaskInput`/`addTaskInputRp`）。
- 面板底部保留 `重新解析` / `演示进度`——**属于演示元素，实现时不要**（§13）。真实实现里用不到。
- 右侧栏只显示这份完整待办页面，不接管、不隐藏浮窗；浮窗按自己的开关状态独立显示。

### 4.5 侧边栏内操作（用户明确要求）

- 右侧栏打开时，**从侧边栏发起的操作留在侧边栏里**；浮窗与右侧栏完全独立：
  - 顶栏「待办」只开关浮窗，不影响右侧栏；浮窗的显隐也不随右侧栏展开/收起变化（窄屏已打开的浮窗不会因打开右侧栏自动收起）。
  - 设备下拉菜单 `#deviceMenuRp` 在侧边栏头部内展开（不关闭侧边栏，不用浮窗的 `#deviceMenu`）。
  - 点标题 → 任务对话弹窗 `#detailModal` **移进 `#rightPanel`**（`.right-panel .modal-mask{position:absolute;inset:0}`），铺满 372×764；关侧边栏同时关闭它。
  - 提醒设置/提醒到点/清空确认三个弹窗同样 `mountDialog()` 到 panel；关侧边栏一并关闭。
  - 浮窗模式：弹窗仍是居中 640 宽。
- 关闭侧边栏（`right.toggleExpanded()`）→ 清掉 `deviceMenuRp`、panel 内的 detail/提醒/清空 confirm、以及 alert；浮窗状态保持原样。

### 4.6 窗口宽度与容器查询（来自官方标准）

- 官方 slot：`conversation.chat.aside`（chat frame 顶部零高层，pointer-events:none，占用者自己定位、限制在 end gutter 内）。
- 不要用视口定位把浮窗飘到窗口外。原型用 `.chat-aside-layer` + `--dsh-chat-aside-gutter` 实现；所有卡片都在 frame 边界内。
- 卡片不遮对话：停靠用 `margin-right`（对话列让出）、overlay 是窄屏用户主动点开才盖住。

---

## 5. 头部区（浮窗与侧边栏同款）

### 5.1 设备切换器

- 结构 `.fc-head-wrap`：`button.device-switch#deviceSwitch`（或 `#deviceSwitchRp`）：设备类型 icon `.dev-ico` + 名称 `.dev-name` + `▾` `.dev-caret`（9px 灰）。
- 图标（`DEVICE_ICONS`）：
  - local 本机 = 显示器/电脑 icon；
  - remote 远程电脑 = 电脑 + 右下角云朵；
  - server 服务器 = 完整云朵。
  - 在线 `--success`；离线 `--fg-caption`（`.dev-ico.offline`）。16px（panel 里 14px）。
- 4 台示例设备（演示数据，真实实现由 DSH 提供设备列表）：`本机 · MacBook Pro`(local, 7 工作区)、`办公室台式机`(remote online)、`家里笔记本`(remote offline)、`云端服务器`(server online, 1 工作区「服务器运维」)。
- 菜单 `.device-menu`（252 宽、`position:absolute`、`border-radius:11px`、`box-shadow:0 10px 30px rgba(0,0,0,.14)`、`padding:5px`、`z-index:40`）：标题「切换 DSH 电脑（远程管理对应电脑的本地会话）」+ 每项：设备 icon + 名称 + 副「在线/离线 · N 个工作区 · N 个会话 ·（已同步 HH:MM）」；当前 active。
- 点击菜单项：停用（`.hidden`）→ `switchDevice(d)`：
  - 离线 → toast「设备离线：<名>」并中止；
  - 否则切换设备 + 自动切到其第一个工作区 → `renderAll()` → toast「已连接远程 DSH：<名>」/「已切换到：<名>」。
- 点击外部 / 再点一次 / 切侧边栏 收起菜单；`stopPropagation`。

### 5.2 头部右侧动作

- **v1.4 新增**：头部动作区增加皮肤切换按钮（按 §21）；它只改待办自己的明暗皮肤，不改变原有动作的顺序、含义或停靠规则。
- `#syncBtn` / `#syncBtnRp`：仅 `dev.kind==='remote'` 显示（本机隐藏）；点击：本机 toast「本机无需同步」；远程：写 `lastSync` = 当前 HH:MM → toast「已从远程 DSH「<名>」同步 N 个子任务 · M 个会话」→ `renderDeviceChrome()`。
- `#addProjectBtn` / `#addProjectBtnRp`（DSH 官方 `project-add-outline` 图标，16 viewBox、stroke-width 1 的路径；float 在放大图标前面（头部间距见 §35.1））：`addProject()` → 新项目「新项目 N」+ 初始任务 → 自动切过去 → toast「已新增项目「…」」/ 远程「已在远程 DSH「…」创建工作区「…」」。
- 浮窗 `#ftMaximize`（放大/还原待办浮窗，DSH 右侧栏 PanelChrome 的 fullscreen / exit-fullscreen 图标；§35）：切换浮窗自身放大（盖住会话页面），**不打开右侧栏**。
- 浮窗 `#ftExpandAll`（DSH 侧边栏图标 `panel-left-outline` 镜像；§35）：`right.openTab(TAB_KIND)` 展开右侧栏「待办」标签页，不关闭浮窗。
- 侧边栏 `#rpCollapseBtn`（DSH 侧边栏图标 `panel-left-outline` 镜像、title「收起侧边栏」；§35）：`right.toggleExpanded()` 只收起右侧栏，不改变浮窗。
- `#panelClose` × 关闭：`right.toggleExpanded()`，同样只控制右侧栏。

### 5.3 工作区 tabs 行 `.ws-tabs-row`

- 结构：`‹` 按钮（`#wsPrev`/`#wsPrevRp`）· `.ws-tabs`（`#wsTabs`/`#wsTabsRp`）· `›` 按钮（`#wsNext`/`#wsNextRp`）；行贴卡片内边（负边距：float `margin:11px -14px 0; padding:0 3px`；panel `-16px, padding:0 4px`）；nav 按钮 13px 宽、20 高、字号 12。
- **箭头按方向独立显隐**：`left = scrollLeft > 1`，`right = scrollLeft + clientWidth < scrollWidth - 1`（1px 容差）。左边不能滚 → 隐藏 `‹`；右边不能滚 → 隐藏 `›`；两边都能滚 → 两个都显示；都放得下 → 两个都隐藏。
- 被隐藏的箭头用 `.ws-nav.is-hidden{display:none}` **完全不占位**（用户明确要求）。用 ref 测量 + `onScroll` + `ResizeObserver` 动态更新（滚动、浮窗/侧栏宽度变化、切项目、窗口 resize 都要重新判定）。
- **左边缘对齐**：`.ws-tabs-row` 靠负边距贴到卡片外沿，再用 `padding-left` 把内容推回内容区左边缘（float 14px / panel 16px / narrow overlay 8px），使**没有左箭头时 tabs 左边缘与圆环 `.ts-ring` 左边缘对齐**、有箭头时箭头本身落在该对齐线上。切换电脑按钮 `.device-switch` 与快速添加输入框 `.add-task` 本来就在内容区左边缘，必须保持与圆环最左侧对齐，不要额外缩进。
- tabs：`flex-wrap:nowrap; overflow-x:auto; white-space:nowrap; scrollbar 隐藏（scrollbar-width:none / ::-webkit-scrollbar display none）`；gap 4px；`.ws-tab` 3px 7px、10.5px、max-width 110、圆角 7、nowrap 省略；active 用 `--accent-soft` 底 + `--accent` 字 + 600。
- 滚轮上下 → 横滚（`|deltaY|>|deltaX|` 时 `scrollLeft += deltaY; preventDefault`）。
- 点 tab / `‹` `›` → 切项目；到头/到底 `disabled`（透明度 0.3）。
- 选中 tab **自动滚到居中**（`centerActiveWsTab`：用 rect 算 delta，滚到居中并 clamp 边界；panel 打开后 300ms 再居中一次）。
- 7 个示例工作区（默认工作区、官网改版、移动端 App、设计系统、数据看板、营销活动、内部工具）—— 演示数据。
- 切工作区：`TASKS`/`running` 换成该项目的数据；`recalcTotals()`；`renderAll()`；toast「已切换到工作区：<名>」。切设备同理；跨项目 task 点击（openConv）会自动切到它所属项目/设备并展开相关分组。


---

## 6. 汇总统计（两处：浮窗 `ts*`、面板 `ts*Rp`）

### 6.1 六段圆环

> **⚠️ 不可变约定（用户明确要求，后续任何修改都不得忘记）**：**蓝色「已完成」段必须固定在环形的第一位（12 点起的第一段）**。调整其它段顺序、颜色或增减段时都不要动它；修改前如果不确定是否会影响这个顺序，**必须先提问用户确认**，不要自行决定。

- `.ts-ring` 48×48；`svg width=48 height=48 viewBox="0 0 48 48"`（CSS `transform:rotate(-90deg)` → 0° 在 12 点）。
- 低半径 `r=20`，`stroke-width=4`，fill none；周长 `SIRC = 2π·20 = 125.66`。
- **6 条 `.ts-seg`**，`data-seg`：`completed` **蓝 `var(--accent)` = `#4176e6`（必须第一段）**、`running` **深灰 `var(--ring-running)` = `#8b929b`**、`done` 绿 `var(--success)`、`attention` 橙 `var(--warn)`、`failed` 红 `var(--danger)`、`left` 浅灰 `var(--bg-active)` = `#eceef1`（放最后）。
- 「已完成」蓝段的口径见 §2.3（`done` 且无未读/待回答/对话中/失败等状态、也不是未完成）；第二行文案**不含**这一段，仍是 5 项。
- 还有一条底圈 `<circle cx=24 cy=24 r=20 stroke=var(--bg-active) stroke-width=4>` 作为底；`.ts-seg` 都 `stroke-dasharray="0 125.66" stroke-dashoffset="0"` 初始。
- **顺序从 12 点起（固定）：`completed → running → done → attention → failed → left`**；蓝色「已完成」永远第一，未完成浅灰永远最后。后 5 段与第二行文案顺序一致（对话中深灰 → 未读绿 → 待回答橙 → 失败红 → 未完成浅灰）。
- 赋值：`segTotal = Σ seg`（>=1），对每段 `len = SIRC * seg[st]/segTotal`，`stroke-dasharray = len + ' ' + (SIRC-len)`，`stroke-dashoffset = -acc*SIRC`（acc 为之前段的占比累计）。transition `stroke-dasharray .5s ease, stroke-dashoffset .5s ease`。
- **中心 `.pct`**：`font-size:12px; font-weight:700; color:var(--accent); font-variant-numeric:tabular-nums`；内容 `pct + '%'`。**蓝色**（不是灰）。
- 两处（float/panel）都有：`#tsPct`/`#tsPctRp`。

### 6.2 两行统计文案

第一行 `.ts-meta .l1`（12px/600，line-height 1.4）：
```
6 个任务 · 18 个子任务
```
（`running.length + ' 个任务 · ' + allTotal + ' 个子任务'`）
> 注意：对话里一度出现过「待完成 10 · 失败 2」的改法，**已改回**「N 个任务 · M 个子任务」。最终态是第一行原文，不要再改。

第二行 `.ts-meta .l2`（11px，`--fg-secondary`，margin-top 3px），由 **5 个 span** 构成，**颜色各自不同、全部不加粗（`font-weight:400`）**：
```
对话中 3 · 未读 1 · 待回答 1 · 失败 1 · 未完成 4
```
- `span.left-count` 未完成 → **`var(--ring-left-text)` = `#b8bec7`**（原「对话中」文字灰；注意**不与**环的未完成段 `--bg-active` 同色）
- `span.running-count` 对话中 → **`var(--ring-running)` = `#8b929b`**（比未完成文字再加深，与环的对话中段**同色**）
- `span.unread-count` 未读 → **绿色 `var(--success)`**
- `span.wait-count` 待回答 → **橙色 `var(--warn)`**
- `span.fail-count` 失败 → **红色 `var(--danger)`**
- 5 个 span 一律 `.l2 span{font-weight:400}`（**全部不加粗**）；各自为 0 时加 `.zero` class → `color:var(--fg-caption)`
- 第一行 `.l1` 仍为 600（本次「全部不加粗」只针对第二行 5 个 span）。
- 分隔符统一是 ` · `（空格-中间点-空格）。
- 口径见 §2.3。**这些数字必须实时随数据（勾选、完成、拖拽嵌套、删除…）变化。**
- 第二行**保持 5 项**，不因为圆环新增蓝色「已完成」段而增加「已完成 N」文字（用户 2026-12-20 确认）。

### 6.3 顶部待办徽标

见 §4.1：数字= `running.filter(hasUnread).length`（原有 unread 语义）。0 隐藏。
注：当前状态可视化**用 DSH 状态图标**（§10.3），不再画「橙色未读圆点」，`.rm-dot` 已删除。

---

## 7. 三个分区（待办 → 已完成 → 回收站）

顺序固定：`activeHTML(tasksHTML) + doneHTML() + trashHTML()`。三个分区头部都：左图标 + 标题 + `sp` + 右侧数量/按钮 + 最右 caret（caret 为最后一个元素，13px 灰，展开时 rotate 90°）。`caretSvg` = stroke-width 1.5 的 `m9 6 6 6-6 6`。

### 7.1 待办区 `.ft-active`（默认展开 `activeOpen=true`）

- 头部 `.ft-active-head`（整行是 button）：
  - 时钟图标 `.ft-active-ico`（24 viewBox：圆 + `M12 7v5l3.5 2`），**颜色 `--fg-caption` 灰**；
  - `待办` `.ft-active-ttl`；`sp`；
  - `.ft-active-tools`（inline-grid，`> .ft-active-icons > .rm-add` 与 `> .ft-active-count` 都 `grid-area:1/1`）：
    - 数量 `.ft-active-count` = `running.filter(t=>!t.done).length`，**最右**（离行右缘 2px）；
    - 悬停头部：数量隐藏、显示 `＋` 添加按钮（`plusHTML('data-add="active"','添加任务')`）。槽位宽=较长者（16px）→ 宽度不变。
  - 最右 `caretSvg`（最后一个元素）。
- 内容 `.ft-active-list`：第一个子节点是输入框（见 7.2），后面是任务树。
- 点击头部切换 `activeOpen`；点击 `＋` 不折叠。

### 7.2 添加任务输入框（在待办区里面）

- `.add-task > input#addTaskInput`（侧栏 `#addTaskInputRp`）；`placeholder="填写你的任务，回车添加"`。
- 样式：`width:100%; border:0; border-radius:8px; padding:6px 9px; font-size:11.5px; font-family:inherit; color:var(--fg); background:color-mix(in srgb,var(--bg-active) 45%,#fff)`（≈ rgb(246,247,249) 浅灰，**无边框**，focus 同色不变）；placeholder 色 `--fg-caption`。`.add-task{margin:0 0 6px; padding:2px 0 4px}`。
- **放在 `.ts-summary` 之下，用 `insertBefore(slot.firstChild)` 插到 `.ft-active-list` 第一个子节点**。输入框是静态 DOM，不在 `treeHTML` 里；`renderRunning()` 每次重绘前先取出节点（`inputWrap`），重绘后插回，**并恢复焦点/光标位置**（未提交输入不丢）。
- 按 **Enter**：`addTaskFromInput(el)` → `running.unshift({ id:'nt'+Date.now(), title:v, open:true, subs:[] })`（新顶层会话，空标题任务）→ 清空输入框 → recalcTotals + renderAll → toast「已添加任务：<v>」。空输入不生效。

### 7.3 已完成区 `.ft-done`（在回收站前面，默认收起 `doneOpen=false`）

- 头部：✓ 图标 `.ft-done-ico`（`m5 12 4 4L19 6`，stroke-width 1.8；**灰色 `--fg-caption`**）+ `已完成` + `sp` + 数量 `.ft-done-count` + caret（最右，13px 灰）。
- 默认收起；**点击头部才展开**；`toggleDone` 时 `doneOpen=false`（不自动展开）。
- 展开内容 `.ft-done-list`：空 → `.ft-done-empty`「暂无已完成任务」；每项 `.ft-done-item`：`ptCheckHTML(attrs, true)`（已完成态勾选框）+ `.ft-done-label`（`text-decoration:line-through`）+ 任务名（`running` 中 `done` 的会话 + `TASKS` 中 `done` 的大任务）。
- 点击该项的勾选框 → `toggleDone` 取消完成 → 回到主列表。
- 已完成对象不再出现在待办树（`if(t.done) return ''`、`if(g.done) return ''`）。

### 7.4 回收站 `.ft-trash`（固定最底部，不可拖动）

- 头部 `.ft-trash-head`（button）：垃圾桶图标 `.ft-trash-ico`（24 viewBox 垃圾桶）、`回收站` 标题、`sp`、**扫把**.ft-trash-clear、数量 `.ft-trash-count`、最右 caret。**没有 caret 是展开按钮**（点击头部整行才切换）。
- 顺序：`icon → 回收站 → sp → [扫把] → 数量 → caret`（**扫把在数量前面**）。
- **扫把**（用户提供的 1024 viewBox path，`fill:currentColor`；18px 盒子图标 14px，`hover` 红 `var(--danger)`+bg-hover；**始终显示**）：
  - 空回收站：`.disabled`（opacity .4，cursor:default，hover 不变）；点击 no-op。
  - 非空：点击 → **确认弹窗** `#clearTrashDialog`（见 §7.6）。
- 数量 = TRASH.length，右对齐 (`sp` 之后)。
- **默认收起**（`trashOpen=false`）；**删除任务时 `trashOpen=false` 不自动展开**；点击头部才切换。
- 列表 `.ft-trash-list`：空 → `.ft-trash-empty`「暂无已删除任务」；每项 `.ft-trash-item`：`.ft-trash-label`（line-through，省略号）+ `撤销` 按钮 `.ft-trash-undo`（`data-ti=i`）→ `undoTrashEntry(TRASH[i])`。
- 不属于 `running`，没有 `.rm-drag` 手柄，不是拖拽候选/落点。

### 7.5 删除 → 撤销条

- 删除任意任务（会话/大任务/子任务）：`deleteTaskEl(el)` → 从所在 `arr` 里 splice 掉 → 记录 `{arr,index,obj,kind,label}` push 到 `TRASH` → `showUndoBar(entry)` → `renderAll()`；**不弹 toast**。
- 撤销条在**浮窗底部**：`.undo-wrap#undoWrap`（侧栏 `#undoWrapRp`）里并排：
  - `.undo-bar`（flex:1）：`.undo-row`（「任务已被删除：<label>」`.undo-txt` + `5 秒` `.undo-count`）+ `.undo-track`（**背景进度条**：`position:absolute; inset:0` 铺满整个撤销条，`.undo-track i` 宽 100%→0，`background:color-mix(in srgb, var(--warn) 16%, transparent)`；每 100ms 更新 `width`）
  - `.undo-btn` **独立按钮在右侧**（`width:34px; border:1px solid var(--border); border-radius:8px; background:var(--bg-card)`），内是**用户给的撤销 icon**（1024 viewBox `M396.8 200.533…`），**橙 `var(--warn)`**；按钮 34px 宽，svg 17×17。
  - `.undo-wrap{display:flex; align-items:stretch; gap:6px; margin-top:8px}`；`.undo-wrap.hidden{display:none}`。
  - 倒计时数字 `.undo-count`：13px / 700 / `--warn`，min-width 32，右对齐；文字「N 秒」（`Math.ceil(left/1000)`）。
  - **5 秒**（`undoDeadline = Date.now()+5000`），每 100ms `tickUndo()` 更新进度和秒数；`left<=0` → `hideUndoBar()`（撤销条消失，任务仍在回收站）。
  - 撤销：`undoTrashEntry` → `arr.splice(index,0,obj)` 复原（`recalcTotals()` + `renderAll()` + toast「已撤销删除：<label>」），从 TRASH 移除。
  - 再删除一条会重置为新的 5 秒。
- `hideUndoBar()`：清 interval，隐藏所有 `.undo-wrap`。

### 7.6 清空回收站确认弹窗（`#clearTrashDialog`）

- 点扫把（有内容时）→ `openClearTrashDialog()`：`mountDialog()` + `.open`。
- 内容：`.modal.confirm-modal`（宽 340）：
  - 头部 `.modal-head`：`清空回收站` + × `#clearTrashCancelX`
  - `.confirm-body`：红色扫把图标 `.confirm-ico`（42 方、圆 12、`#fdecec` 底、`--danger` 色）+ 标题「确定清空回收站吗？」+ 描述「回收站内的 **N** 个任务将被永久删除，**清空后无法恢复**。」（N=`#clearTrashCount`=TRASH.length；`b` 红）
  - 底部 `.confirm-foot`：`取消`（`#clearTrashCancel`，`.conv-btn`）+ `清空`（`#clearTrashConfirm`，`.conv-btn.danger` 红底白字）
- 取消 / × / 点遮罩 → 关闭，不清空。
- 「清空」→ `TRASH.length = 0` + `hideUndoBar()` + close + `renderAll()` + toast「回收站已清空，任务无法恢复」→ 之后无法恢复。
- 侧边栏打开时该弹窗在侧边栏内打开；关侧边栏一并关。

---

## 8. 任务树与行

### 8.1 层级与 DOM

```
.ft-active-list
  .add-task > input#addTaskInput
  .ft-group[data-id,data-uid]                ← 会话
    button.ft-ghead                           ← 行（button 整行）
      .rm-drag (absolute, 行外左) · .st-icon (absolute, 行外左) · .caret | empty(无子任务不渲染 caret，也不占位)
      · .pt-check (勾选框) · .gt.editable (标题)
      · .rm-tools (grid) > .rm-icons (rm-add, rm-prio, rm-bell, rm-del) + .gcount
    .ft-subs
      .ft-bgroup[data-b,data-uid]             ← 大任务（仅 shared 会话）
        button.ft-bhead (同构：drag, st-icon, caret, .pt-check, .bn.editable, rm-tools, .bc)
        .ft-bsubs > .ft-sub[data-uid]         ← 子任务块（见下）
      （非 shared 会话）t.subs.map(subRow) → .ft-sub
  .ft-done / .ft-trash
```

**子任务块**：`.ft-sub` 是整块（`.ft-subrow` 行 + `.ft-subkids` 嵌套子任务）：

```
.ft-sub[data-uid] (.done/.unread/.pN)
  .ft-subrow   ← 行：.rm-drag · .st-icon · .tick · .st.editable · .rm-tools(rm-icons: rm-prio, rm-bell, rm-del)
  .ft-subkids  ← 递归 subRow(...)；padding-left:22px; margin:2px 0 0
```

- 子任务没有 caret、没有 `.pt-check`、没有 count；勾选是 `.tick`（16px 圆角 4 勾选框）。**点 `.ft-subrow` 整行切换 done**（`click` → `sub.done=!sub.done`）。
- 点击 `.tick` 等不额外冒泡问题按原型既有 stopPropagation 处理。
- 父级（会话/大任务）的勾选框 `.pt-check`：16×16 方形，圆角 4，border 1.5 `--border-strong`，白底，tick 10px（opacity 0→1 / scale .6→1），`.pt-check.done` 灰填 `#e2e4e7`。点击 → `toggleDone()`。
- **没有子任务的父级不显示 caret、也不占位**（`caretHTML(hasChildren)` 返回空串）；.pt-check `margin-left:0`（最靠左）。有子任务的行：caret 11px(ghead)/10px(bhead)（见 §10.4 行顺序与间距）。
- **所有父级任务**（会话/大任务）的图标都是 `.pt-check` 勾选框（原来的父级图标 `pt-ico` 已删）。
- 子任务 `.tick`：border 色 = 有效优先级（见 §10.1）；done → 填充 `#e2e4e7`。
- `leafUnread` 等 class 仍加（用于 hasUnread 语义/徽标），但**视觉上已无加粗/橙点**，以状态图标为准。

### 8.2 行内顺序（从左到右）

| 位置 | 会话 `.ft-ghead` / 大任务 `.ft-bhead` | 子任务 `.ft-subrow` |
|---|---|---|
| 行外左（绝对定位） | `.rm-drag`（hover 时显示）/ `.st-icon`（有状态时） | 同 |
| 1 | caret（仅当有子任务；否则无） | — |
| 2 | `.pt-check` 勾选框 | `.tick` |
| 3 | 标题 `.gt` / `.bn`（editable，flex:1） | `.st` |
| 4 | `.rm-tools`：`.rm-add` → `.rm-prio` → `.rm-bell` → `.rm-del` + `.gcount`/`.bc` | `.rm-tools`：`.rm-prio` → `.rm-bell` → `.rm-del`（无 rm-add / 无计数） |

- `.rm-tools`：`display:inline-grid; align-items:center; justify-items:end; flex:none`；`> .rm-icons`（inline-flex，gap 0）和 `> .gcount/.bc` 都 `grid-area:1/1` —— **互斥显示**：右侧槽位宽度 = 两者中较长者（不是相加），hover 前后宽度一致。
- `.rm-icons` 顺序：**＋（add） → 优先级（prio） → 铃铛（bell） → 删除（del）**。
- 图标槽宽：16px（`.rm-bell` 16×16、`.rm-del` 16×16、`.rm-prio` 16×16、`.rm-add` 16×16）。
- `.ft-bhead .rm-bell` 等也有子任务专用；`.rm-del` 16px、svg 14px.
- **任务数量**（`.gcount`/`.bc`）一直位于最右（`.ft-*` 行的最后一个可见项）。
- 顶部/周围：`.ft-ghead` padding 8px 6px, radius 8, gap 8; `.ft-bhead` padding 4px 2px, radius 6, gap 6; `.ft-subrow` padding 5px 4px, radius 7, gap 9。

### 8.3 标题与编辑

- 所有标题 `.editable`：`contenteditable=false` 默认、cursor:pointer；`[contenteditable=true]{cursor:text}`、focus 时 `background:var(--bg); box-shadow:0 0 0 1.5px var(--accent)`。**已去掉 `.editable:hover` 背景**（避免闪烁）。
- **单击**标题（240ms 后）：`openConv(obj)` 打开发话弹窗；**双击**：`startEdit(el)`（contenteditable=true、focus、选区全选）；进入编辑后 click 不再开对话。
- **标题文字换行**：`.gt/.bn/.st` 一律 `white-space:normal`（无省略号），`line-height:1.35`（.st 1.45）。
- **回车**（编辑态）：commit 当前值 → 同级新增**单个空标题**对象（`subs:[]`，无子任务）→ renderAll → `startEdit` 新行并聚焦（占位「新任务」）。新增层级：
  - 子任务 → 同级新增子任务
  - 大任务 → 同级新增大任务
  - 会话 → 同级新增会话
- 空标题：`.is-empty` class + `data-placeholder="新任务"` → CSS `.editable.is-empty::before{content:attr(data-placeholder);color:var(--fg-caption);pointer-events:none}`。`input` 与 `commitOne` 都切 `.is-empty`（输入后占位消失）。**点「＋」新建时不预填文字（空标题+占位），不写默认文字。**
- 失焦：`commitOne(el)` 保存；`blur` 同时 `renderAll()`。
- 「＋」新增（待办头 / 行内）为**临时态** `__pendingAdd:true`：
  - 回车 → `confirmPending()`：清标记 + commit + renderAll + toast「已添加任务」
  - 失焦 / Esc → `cancelPending()` → `removePendingObj()` 从所在数组移除 → renderAll + toast「已取消添加」
  - 新加时 toast「输入任务名后回车确认」
- Esc（编辑中且非 pending）→ 只 blur。
- 编辑后标题里的日期会被智能识别（§10.2）。

### 8.4 折叠/展开

- 点击 `.ft-ghead`/`.ft-bhead` 的空白区域（不是 editable）→ 切换 `t.open` / `g.open` → renderAll。`.ft-group.open .ft-ghead .caret{transform:rotate(90deg)}`；`.ft-bgroup.open .ft-bhead .caret` 同理。
- 展开后：`.ft-subs{display:block; padding:2px 6px 8px 26px}` / `.ft-bsubs{display:block; padding-left:17px}`（见原型）。
- 大任务 / 会话行有**进度背景**：`.ft-bhead,.ft-ghead` 用两层纯色渐变叠加（已完成段 `color-mix(in srgb, var(--accent) 12%, var(--mix-base))`，未完成段 `color-mix(in srgb, var(--bg-active) 45%, var(--mix-base))`），`background-size: var(--p,0%) 100%, 100% 100%`；`--p` 由完成度动态设置（ghead = d/cnt；bhead = gd/subtotal，向下取整）。勾选进度时过渡 `background-size`（DSH `--ds-transition-duration-slow` 0.3s + `--ds-ease-in-out`），因为 Chromium 不插值 `linear-gradient` 的色标位置（原 `transition background-image` 在真浏览器中会瞬间跳变）。**不许有 hover 背景色**（已删）。
- 折叠状（`!open`）下有未读后代时该行加 `.unread`（可能只作语义；当前视觉未依赖）。**行不加粗/不变色**（用户取消过）。


---

## 9. Hover 状态机（`.hov`）——必须按原型做，不能退回 CSS `:hover`

- **默认（无 hover）**：行里只显示任务数量（`.gcount` / `.bc`）与折叠箭头/勾选/标题/状态图标；`.rm-add`/`.rm-prio`/`.rm-bell`/`.rm-del` 都 `visibility:hidden`（或如 done 子任务用 `display:none`，详见下）。**行没有任何 hover 底色**（`.ft-ghead:hover / .ft-bhead:hover / .ft-sub:hover` 的 background 规则已删）。
- 鼠标进入某一行（`mouseover` 事件委托）：给该行加 `.hov`（老的 `.hov` 去掉）。
  - 该行显示图标组（`.rm-add`/`.rm-prio`/`.rm-bell`/`.rm-del` 变 visible）
  - 该行的数量（`.gcount`/`.bc`）变 `visibility:hidden`
  - `.st-icon` 变 `display:none`（让位给拖拽手柄）
  - `.rm-when`（提醒日期）变可见（若有提醒）
  - `.rm-left`「还有 N 分钟」隐藏（由 hover 时改回）
  - `.rm-add` / 图标组：见 §8.2 的 grid 叠放
- 鼠标移出（`mouseout`，relatedTarget 不在行内）→ 移除 `.hov` → 恢复数量、隐藏图标。
- `.rm-drag`：平时 `display:none`，`.hov` 时 `display:flex`（绝对定位 left:-14px，top:0;bottom:0;width:14px）。状态图标 `.st-icon` 也绝对定位 left:-14px（top:50%，translateY(-50%)），不 hover 才显示 → **状态图标与拖拽手柄同一位置**，hover 时显示手柄。
  - 对子任务 `.ft-hov` 用 `.ft-sub.hov > .ft-subrow`（注意选择器结构：`.ft-sub.hov .rm-prio` 等）。
- `renderAll()` 之后必须 `syncHoverFromPointer()`：记录 `pointerX/Y`（全局 `mousemove` capture）+ `document.elementFromPoint` 找当前行 → 把 `.hov` 补回该行，避免重绘后 hover 图标闪没。
- hover 时图标**只变颜色**：`.rm-drag:hover{color:var(--accent);opacity:1}`（无背景）；`.rm-drag` 本身 `opacity:.6`、hover 时 1。
- `.rm-bell:hover`、`.rm-del:hover`（红 `--danger`）、`.rm-add:hover`（accent）、`.rm-prio:hover` 等按原型。
- 拖动中：`.dragging` 块半透明（行内内容 `opacity:.45`，手柄不淡）；不显示 hover 白底。

---

## 10. 优先级 / 提醒 / 状态图标

### 10.1 优先级（`.rm-prio`）

- 位于 `.rm-icons` 的第 2 位（`rm-add` 之后、`rm-bell` 之前），hover 才显示（visibility）。
- 图表：`prioMarkSvg` = `viewBox="0 0 4 24"`：`<path d="M2 4v9" stroke-width="2.4" stroke-linecap="round"/>` + `<circle cx="2" cy="18.5" r="1.5"/>`。
  - `prio` 值：0 = 无（1 个灰 `!`），1 = 低（1 个蓝），2 = 中（2 个橙），3 = 高（3 个红）。
  - 渲染 `.rm-prio`（`display:inline-flex; justify-content:center; gap:1px; width:16px; height:16px;`）+ `svg` 宽 3px（高 14）——1/2/3 个都水平居中，**中心距恒为 4px**。
  - 颜色 `.rm-prio.p3{var(--danger)}` `.p2{var(--warn)}` `.p1{var(--accent)}` 无=灰 `--fg-caption`（opacity .75 → hover 1）。
- 点击：`无 → 高 → 中 → 低 → 无` 循环（`cur==0 → 3; else cur-1`）；toast「优先级：高」（或「已清除优先级」）；`title` = 「优先级：高（点击修改）」/「设置优先级」。**点击 stopPropagation，不触发折叠/勾选/对话**。
- **优先级颜色**也要作用到：
  - 该行 `.pt-check` 的边框：`.ft-group.p3 > .ft-ghead .pt-check{border-color:var(--danger)}` 等（p1 accent / p2 warn）。
  - 该行下面**子任务的勾选框** `.tick`：由子任务**有效优先级**（`s.prio || g.prio || t.prio || 0`）决定的 `.ft-sub.pN` → `.ft-sub.pN:not(.done) > .ft-subrow .tick{border-color:…}`；**已完成 tick 仍灰**。
  - **caret 不再上色**（保持灰）。
- 优先级不显示任何「高/中/低」文字。

### 10.2 提醒 —— 铃铛 `.rm-bell` 与设置弹窗

- 铃铛在 `.rm-icons` 第 3 位（prio 后、del 前），hover 才显示，颜色 `--fg-caption`，hover accent。
- 未设提醒：无圆点；设了：`.rm-bell.on{color:var(--accent)}` + `::after` 5px 圆点（top 2 right 2，accent）。
- 点击 `.rm-bell`（stopPropagation）→ `openRemindDialog(obj)`：
  - `.modal.remind-modal`（宽 min(360,100%)）标题「设置任务提醒」+ × `#remindClose`
  - `.remind-task#remindTaskTitle` = `obj.title || obj.name || obj.t`
  - `.remind-label` 「提醒时间」
  - `.remind-presets` 4 个按钮：`5 分钟后`(data-min=5)、`30 分钟后`(30)、`1 小时后`(60)、`明天 9:00`(data-when=tomorrow9)
  - `.remind-custom`：`<input type="datetime-local" id="remindAtInput">` + `自定义` (`#remindSetBtn`) → 读值 → `applyRemind(new Date(v).getTime())`；无值则 state 文本「请选择时间」
  - `.remind-label`「重复提醒」+ `.remind-repeat`：`不重复`(none) `每天`(daily) `每周`(weekly) `每月`(monthly)（`.on` 表示选中）
  - **`.remind-weekdays#remindWeekdays`**（初始 hidden，只有 weekly 显示）：7 个圆钮 一(1) 二(2) 三(3) 四(4) 五(5) 六(6) 日(0)（`data-wd`），可多选；选中 `.on`（蓝底白字）。
  - `#remindDemo`「演示 · 5 秒后提醒」——**演示元素，不要实现**。
  - `.remind-state#remindState`（当前状态文案：设过提醒 → 「已设提醒：<whenText>」）
  - 底 `.remind-foot`：`清除提醒`（`#remindClear`，当 obj.remindAt 时才 display）→ `obj.remindAt=0; remindRepeat='none'; remindFired=false; renderAll(); closeRemindDialog(); toast「已清除任务提醒」`；`sp`；`完成`（`#remindDone` → close）。
  - 点遮罩 / × → 关闭。
- 选 preset：`applyRemind(at)` → `remindAt=at; remindFired=false;`（weekly 时 `alignWeeklyDays`）；toast「已设置任务提醒：<whenText>」→ renderAll → close。
- 点重复按钮 → 设 `obj.remindRepeat`；若 weekly 且无 `remindDays` 则 `[getDay(remindAt)]`；`syncRepeatButtons()`；toast「重复提醒：<每天/每周/每月>」。
- 点星期按钮 → 切换该 day 在 `remindDays`，设 `remindRepeat='weekly'`；若 days 为空仍保持 weekly（可继续点）；再 `alignWeeklyDays`（weekly 时把 `remindAt` 对齐到下一个选中日）。
- **`whenText(obj)` 的显示文案**：
  - 无重复 → `今天 HH:MM` / `明天 HH:MM` / `M 月 D 日 HH:MM`
  - daily → `每天 HH:MM`；weekly → `每周一、三、五 HH:MM`（按 `remindDays` 映射 日一二三四五六）；monthly → `每月 D 日 HH:MM`
- **行内显示**：
  - `.rm-when`：字体 10px，fg-caption，nowrap ellipsis，max-width 56px；仅 `.hov` 显示；内容 `whenText`。**被截断**（scrollWidth>clientWidth）时 `hover 铃铛` 显示 `.rm-tip` 浮字「提醒：<全文>」（fixed 定位、黑底白字）。
  - `.rm-left`：当 `0 < remindAt - now <= 3600000`（1 小时内）→ 文本「还有 N 分钟」（`Math.ceil(diff/60000)`），橙色 `var(--warn)` 600 10px；每秒刷新（`updateRemindCountdowns()`）；不用 hover 就能看到；hover 该行时隐藏（让位给日期）。
  - 所有 `.rm-left` 的 `data-at` 存 remindAt。
- **到点**：每秒 `setInterval` 检查（所有设备/工作区的 running + tasks）：`remindAt && !remindFired && remindAt <= now` → `fireRemind(obj)`:
  - `remindFired=true`；`#remindAlert` 弹窗（`.modal.remind-alert-modal` 宽 340）
  - 铃铛 icon + 「任务提醒」标题 + 右侧时间 `#raTime`（`fmtRemind(Date.now())`）+ `#raTask` 任务名 + `#raSub`：`progressTextOf(obj)`（「已完成 x/y · 还有 n 项待完成」；子任务 → 「子任务」+ 是否已完成）+ 若 repeat 非 none 追加 `· 每天重复` 等
  - 按钮：`稍后提醒 · 10 分钟`（`#raSnooze`：`remindAt=Date.now()+10*60000; remindFired=false;` toast「已稍后提醒：10 分钟后」；关闭）与 `知道了`（`#raOk` → `ackRemind()`）：
    - 无重复 → `remindAt=0`
    - 重复 → `remindAt=nextRepeatAt(remindAt, repeat, days)`：daily +1 天；weekly 按 `remindDays` 下一个选中的星期几；monthly +1 月（循环直到 > now）
    - `remindFired=false; renderAll(); close alert`
  - 点遮罩 → ack。
- **智能识别日期**：在可编辑标题的 `input` 事件 → `parseDateText(text)` → 若命中：`.smart-hint#smartHint` 显示「已识别时间：<when> [· 每周重复] → 松开后设为提醒」（fixed，accentsoft 底）；提交（blur / 回车 `commitOne`）时写入 `remindAt/remindRepeat/remindDays/remindFired=false`，toast「已识别时间 <when>，已设置提醒」。
  - 支持：今天/今日/明天/明日/后天/大后天、周X/下周X/星期X/礼拜X、X月X日/号、X天后、HH:MM / HH：MM、N点(半)、上午/下午/晚上/傍晚/中午/今晚；重复：每天|每日、每周|每星期|每礼拜、每月。
  - 「每周一、三、五」→ `remindDays=[1,3,5]`；没有星期明写时 weekly 默认当前日。
  - 陷阱：`周X` 后不能紧跟量词（个/位/名/次）——「本周三个」不得误识别。
  - 时间已过：无重复 → 顺延到明天（daily）/下个选中星期（weekly）/下月（monthly）。
  - 无时间仅有日期 → 默认 09:00；只有时间无日期 → 今日。
  - 提醒输入支持：`每周一、三、五 9点 站会` → `whenText` = `每周一、三、五 09:00`。
- 侧边栏打开时提醒弹窗在 panel 内。

### 10.3 DSH 原生状态图标 `.st-icon`（**必须用 DSH 原生资源，不能自创**）

- 显示条件：`obj.actStatus` 存在（`statusOf` 只用显式值）。**位置：行外左侧 `left:-14px`（拖拽手柄同坐标），hover 该行时隐藏让位给手柄。** 14px 槽位，`place-items:center`。
- 四种：
  - `running` → **DSH StateDot ongoing loader**：`<svg class="dsh-spinner-svg" viewBox="0 0 8 8">` 里两个 circle：轨道 `.dsh-sp-track`（r=2.5, stroke-width .6, opacity .25）+ 旋转弧 `.dsh-sp-arc`（r=2.5, .6, round, dasharray "4.5 16"），CSS `transform-origin:4px 4px; animation:st-spin 1.5s linear infinite`。**颜色 `var(--status-spinner)` = #81858c 深灰**（不是蓝）。**尺寸 8px**（比 DSH 原生 14 小，用户明确要求缩小）。
  - `done` → 实心圆点：`.dsh-dot`（10×10 容器，`::after inset:20%` → 6px 圆点，`background:currentColor`），颜色 `--success`。
  - `attention` → 同 `.dsh-dot`，颜色 `--warn`。
  - `failed` → 同 `.dsh-dot`，颜色 `--danger`。
- ⚠️ 之前曾用 `ActivityStatusIcon` 的圈+勾/叉/实心感叹号 → **已废弃**。用户明确要 **StateDot 的纯色圆点**，颜色用 DSH `--dsw-static-green-500 #22c55e` / amber-500 `#f59e0b` / red-600 `#ec1313` / label-tertiary `#81858c`。
- 数据里 `actStatus` 由 DSH 会话活动状态提供（原型用 `seedActStatus()` 演示：main= running；live= running；hz=done；bs=attention；rep=failed；TASKS[0].subs[1]=attention；TASKS[2].subs[0]=failed）。
- 注意：不要再用「未读橙色圆点」`.rm-dot`（已删）。未读语义只在顶部徽标 `hasUnread` 中保留。
- 无需额外交互（pointer-events:none）。

### 10.4 尺寸表（最终值，取自原型 CSS）

| 元素 | 值 |
|---|---|
| `.ft-ghead .caret` / `.ft-bhead .caret` | 11px / 10px；stroke-width 1.5；color `--fg-caption`；transition transform .2s |
| `.pt-check` | 16×16，radius 4，1.5px `--border-strong`；tick 10px |
| `.ft-sub .tick` | 16×16，radius 4，1.5px；svg 10px |
| `.rm-bell` / `.rm-del` / `.rm-prio` / `.rm-add` 图标槽 | 16×16 |
| `.ft-ghead .pt-check` | margin-left:0（无 caret 时最靠左） |
| `.rm-tools` | inline-grid；`> .rm-icons` 和 `> .gcount/.bc` grid-area 1/1；gap 0 |
| `.ft-sub .rm-tools` | margin-left −4px；`.ft-ghead/.ft-bhead .rm-tools` −2px |
| `.editable` | padding 1px 2px; margin −1px −2px; radius 4 |
| `.ft-ghead` | padding 8px 6px; radius 8; gap 8 |
| `.ft-bhead` | padding 4px 2px; radius 6; gap 6 |
| `.ft-subrow` | padding 5px 4px; radius 7; gap 9 |
| `.ft-subs` | padding 2px 6px 8px 26px |
| `.ft-bsubs` | padding-left 17px |
| `.ft-subkids` | padding-left 22px; margin 2px 0 0 |
| `.st-icon` | 14×14, left −14px, top 50%, translateY(−50%)，place-items center |
| drag handle `.rm-drag` | left −14px; top 0; bottom 0; width 14px; display flex; `opacity:.6`; color caption；svg 14px（子任务 13px） |


---

## 11. 拖拽（任意 ↔ 任意，用户最后强调「要支持任何方式的拖拽调整」）

### 11.1 拖柄

- `.rm-drag`：6 点（2×3 dots）SVG（viewBox 24，6 个 circle r 1.7）——**只在 hover 该行时显示**（`.hov`），位置行外左侧竖条（left −14，top 0 bottom 0，width 14），图标居中，`cursor:grab`。
- hover 拖柄时**只变蓝**（`color:var(--accent)`；无背景块）；拖动中（`.dragging`）拖柄仍蓝不淡。
- 实现是 **pointer/mouse 事件**（`mousedown` → window `mousemove` capture → `mouseup`），不是 HTML5 drag API。
- 拖柄上点击不触发折叠/勾选/开对话（capture 阶段 stopPropagation + `justDragged` 抑制）。

### 11.2 拖动中的反馈

- 拖动阈值 `|dy| >= 4`（或按原型的 moved 逻辑，见 `onDragMove`）后才 `moved=true`：给拖动块加 `.dragging`（内容 opacity .45，手柄不淡），`body.rm-dragging`（user-select none）。
- 每次 `mousemove`：**先清除上一次反馈**（占位框 / `.drop-inside` / hint）**再量目标**（否则会卡在旧位置）。
- 目标行按指针 x/y 命中：候选由 `hitTestBlock(x,y)` 决定（按原型 `updateDragAt`）；横向拖出列表（x < 行.left−28 或 x > 行.right+16）→ 无落点，松手不生效。行间空隙 16px 内取最近行。
- 命中目标后按指针在目标块内的相对高度 `rel` 分三区：
  - `rel < 0.28` → **before**（放它前面，成为同级）
  - `rel > 0.72` → **after**（放它后面，同级）
  - 中间（0.28–0.72）→ **inside**（成为它的子任务，追加到末尾）
- `before/after`：在目标块前/后插入**灰色占位框** `.drag-ph`（`height:14px; border-radius:6px; background:var(--bg-active); border:1px dashed var(--border-strong); margin:1px 0`），宽度=目标行宽。
- `inside`：给目标块加 `.drop-inside`（浅蓝底 `--accent-soft` + 1px 内 `--accent` 描边）。
- `drag-hint` 小气泡（fixed，指针旁）：「松开 → 放到「xxx」之前/之后」或「松开 → 移入「xxx」」；按视口宽高夹住不超出屏幕。
- 悬停自动展开：拖到收起的会话/大任务**中间**（inside 区）并停留 0.45s → 展开它（`open=true`）、`renderAll()`、`refreshDragBlock()` 把 `.dragging` 恢复到新 DOM、按指针重算落点 → 可直接拖进新露出的子任务。
- 自动滚动：拖到滚动容器（`.float-stack`/`.rp-body`）上下 30px 边缘 → rAF 自动滚动。

### 11.3 松开 → `applyDrop(dragObj, targetObj, zone)`

- `applyDrop`：
  - `dragObj === targetObj` 或 `subtreeHas(dragObj, targetObj)` → false（防环：不能拖到自己的子树）。
  - `zone==='inside'` → `destArr = kidsOf(targetObj)`（没有则创建 `subs=[]`），`destIndex = destArr.length`；
  - `before` → 目标所在数组 index；`after` → index+1。
  - 先从原数组 `splice` 移除（`findContainer` 递归找 `{arr,i}`），再按目标数组**换形状**，插入：
    - 目标数组是 `running` → `toSessionShape`（`name/t` → `title`，补 `id`）
    - 目标数组是 `TASKS` → `toBigShape`（`t/title` → `name`）
    - 目标数组是某个 subs → `toSubShape`（`title/name` → `t`，删 `shared/id`）
  - 子任务带去任何层级都**保留自己的 `subs` 整棵子树**。
  - `zone==='inside'` 且目标有 subs / shared → `targetObj.open=true`。
  - 拖 `shared` 主会话离开原位时 `foldSharedChildren` 把 `TASKS` 收编成它的 `subs` 一起搬走（不丢大任务）。
- 松手后：`recalcTotals(); allRunning=running.slice(); renderAll();`
  - inside → toast「已移到「xxx」下」
  - before/after → toast「已调整任务位置」
- **允许的组合（全都要）**：会话→会话（before/after）；会话→大任务（before/after）；会话→子任务（before/after/inside）；大任务→大任务；大任务→子任务；子任务→子任务；子任务→大任务/会话（before/after）；子任务→别家的子任务；嵌套子任务参与同等。**唯一禁止：拖进自身子树。**
- 以下都不许发生：拖完误触发折叠/勾选/弹窗（用 justDragged/capture click 拦截）。

---

## 12. 任务对话弹窗（`#detailModal`）

- 单击任意标题 → `openConv(obj)`（240ms 延迟）。**先在 `locateObj(obj)` 自动切到该任务所属设备/工作区**，`expandRelated(obj, proj)` 展开相关分组；`markReadObj(obj)` 标已读；`renderAll()`。
- 弹窗 `.modal-mask#detailModal`（全局居中，宽 min(640,100%)，max-height 88vh，radius 14），或（侧边栏打开时）在 `#rightPanel` 内 `position:absolute; inset:0` 铺满 372×764（`.right-panel #detailModal{padding:0;background:var(--bg)}`；`.right-panel #detailModal .modal{width:100%;height:100%;max-height:none;border-radius:0;box-shadow:none}`）。
- 头部 `.modal-head`：`#detailTitle` 任务标题（`obj.name||obj.t||obj.title`）+ **`#openOriginBtn`「打开原会话」按钮（在 × 前）** + `#detailClose` ×。
  - 「打开原会话」：外链 icon + 文字「打开原会话」；点击 `openOriginalSession()`：locateObj 切设备/工作区 → `sessionOf(obj)` 找原会话（自身为会话；大任务/子任务 → 所属 shared 会话或所在 running 会话）→ `closeConv()` → `expandRelated` → `switchConversation(sess)`（主对话区标题 `.main-head .ttl`、用户气泡 `.msg-user .bubble`、左侧会话 active、toast「已切换到对话：xxx」）。
- 消息区 `#convBody`：`.conv-msg.user`（右对齐、蓝底气泡 `--bg-bubble`、radius 14 14 4 14）/ `.conv-msg.assistant`（左、`--bg-card`+border、radius 14 14 14 4）；空 → `.conv-empty`「还没有对话，输入需求开始与 AI 对话…」；滚动到底。
- 输入区 `.conv-composer`：`textarea#convInput` placeholder「发消息或描述任务，继续与 AI 对话…」；`.conv-bar`：`#convHint`（绿 success，保存成功提示）+ `#saveDraftBtn` 保存草稿 + `#sendBtn` 发送（accent）。
  - **草稿**：input 停止 **3 秒**后自动 `saveDraft(true)` → hint「草稿保存成功」+ toast；blur **立即**保存；`保存草稿` 手动；打开时回填 `obj.draft`。
  - **发送**：push user 消息 + assistant 回复「好的，已收到。我会按这个继续处理「<name>」。」→ 清输入 + draft；若该对象没有 `convId` 且不是会话 → 在所属项目的 `running` 里创建新会话（`{id:'s-'+Date.now(), title, open:true, shared:false, subs:[], conv, taskRef}`）+ `obj.convId=sid` + renderAll + toast「已在<设备>的工作区「<proj>」创建会话：<title>」。
  - `Ctrl/Cmd+Enter` 发送。
- 底部 `.conv-subs`：标题「子任务」 + `#convSubs` 列表 + `＋ 添加子任务`（#convAddSub）。
  - 每项 `.conv-sub`：`.tick`（勾选同步 done）+ `.stxt`（contenteditable，Enter 在其后插入新子任务，blur 保存）。
  - 「添加子任务」→ 加到 owner（shared? TASKS[0] : 当前对象）的 subs。
- 点击遮罩 / × → `closeConv()`（先 saveDraft）。
- 侧边栏模式下：dialog 属于 panel；`setPanel(false)` 关闭它。
- 键盘：Esc 不专门处理（除非 pending/其他）。
- （演示用）`#convHint` 文本等按原型。


---

## 13. 必须删除的「演示专用」代码与数据（实现时绝对不能带过去）

> 用户原话：「去掉演示用的多余代码和数据」。原型 `prototype/index.html` 为演示可交互，内置了下列东西；真实实现里**全部删除**，并且**不要**把它们当功能做进插件。验收时用 grep 搜 `demo` / `演示` 应当 0 命中（除本 PRD 外）。

| 演示物 | 原型中的位置 | 处理 |
|---|---|---|
| 顶部「窗口宽度」滑块 `.demo-bar`（`#widthSlider` `#widthVal` `#gutterState`、`applyWidth()`、`demo-bar` CSS） | HTML ±681、JS 末尾 | 删 |
| `.demo-switch` 多任务/单任务（`#demoMulti` `#demoSingle` 及 click handler） | float 内、JS 3089 起 | 删 |
| 「演示进度」`#demoBtn` 及 click handler | 面板脚 | 删 |
| 「重新解析」`#reparseBtn` 及 click handler | 面板脚 | 删 |
| 提醒弹窗里的「演示 · 5 秒后提醒」`#remindDemo` 及 handler | 提醒弹窗 | 删 |
| 示例设备 / 工作区 / 任务数据：`DEVICES`（4 台设备、7 个工作区）、`running`/`TASKS` 的示例任务、`CONVS` 演示对话、`seedProjectConvs()`、`seedActStatus()`、`allRunning` 快照等 | 脚本顶部的数据 | 换成真实数据源（DSH 会话、工作区）；不要灌示例任务 |
| 原型复刻的「整页外壳」：左侧栏、会话列表、标题栏、对话区、输入框、`foot-note`、`main-head` 等 | HTML 外壳 | 真实实现由 DSH 提供，插件不画这些 |
| `demo`/`演示` 字样的注释、`window` 的 `gutterState` 状态文本 | 各处 | 不要抄 |

**保留**的反馈（不是演示）：`.toast#toast`（自动 1.5s 消失）——用于「已添加任务」「已切换到工作区：…」「已删除…」「已撤销删除」「已清空回收站…」「优先级：高」等所有 toast 文案。
**不要**因为「演示」而保留「多任务/单任务」— 汇总环永远按实际数据多段显示。

---

## 14. 原型图对照表（`prototype/` 目录）

**最终态两张（先看这两张）：**

![默认浮窗 · 最终态](prototype/prototype-preview.png)

![嵌套拖拽 · 最终态](prototype/prototype-nested.png)

> **最新=最终态**的只有：`prototype-preview.png`（17:27，默认浮窗）、`prototype-nested.png`（17:25，嵌套拖拽）。
> 其余是**迭代过程中的状态截图**，用于对照某一需求当时的形态；部分已被后续需求推翻（例如「橙色未读圆点」「父级图标」「旧收尾图标」），**不要照它回退旧样式**。

### 14.1 最终态（验收主图）

| 文件 | 状态 |
|---|---|
| `prototype/prototype-preview.png` | 默认打开：浮窗停靠态（含待办区 / 完成 / 回收站 / 五段环 / 两行统计） |
| `prototype/prototype-nested.png` | 把父任务拖入子任务后的嵌套层级与动态统计 |

### 14.2 需求对应截图（按对话顺序）

| 文件 | 对应要求 |
|---|---|
| `prototype-collapsed-preview.png` | 早期 collapse 态（历史） |
| `prototype-single-task-preview.png` | 单任务演示态（历史，演示开关已删） |
| `prototype-preview.png` / `prototype-progress-preview.png` | 默认浮窗 / 右侧栏（面板与浮窗同款） |
| `prototype-panel-parity.png`、`prototype-panel-parity2.png`、`prototype-panel-parity-remote.png` | 面板 = 浮窗同款（同源渲染）验证 |
| `prototype-panel-web.png` / `prototype-remote-office.png` / `prototype-device-menu.png` | 设备切换 / 远程工作区 |
| `prototype-panel-device-menu.png` | 侧边栏头部设备菜单（不关侧栏） |
| `prototype-panel-head.png` | 面板头部 = 浮窗头部同款（去「待办清单/待办插件」） |
| `prototype-panel-dialog.png` | 侧边栏内的任务对话弹窗（铺满 372×764） |
| `prototype-overlay-1097.png` | 1097 窗口的 overlay（280 宽整块面板） |
| `prototype-narrow-open.png` / `prototype-narrow-collapsed.png` | 窄屏浮出 / 收起（无 FAB） |
| `prototype-unread-dots.png` / `prototype-unread-hover.png` | 旧「未读橙点」（**已被 DSH 状态图标取代，勿用**） |
| `prototype-priority.png`, `prototype-priority-colors.png` | 优先级感叹号 + 颜色 |
| `prototype-subtask-priority.png` | 子任务 priority（hover 图标） |
| `prototype-remind-dialog.png`, `prototype-remind-dialog-panel.png` | 设置提醒弹窗（浮窗 / 侧栏） |
| `prototype-remind-weekdays.png` | 每周 + 周一~周日 |
| `prototype-remind-smart-hint.png` | 标题里输入日期 → 智能识别浮提示 |
| `prototype-remind-hover.png` | hover 显示日期时间 `.rm-when` |
| `prototype-remind-tooltip.png` | 日期过长 → hover 铃铛浮动全文 |
| `prototype-remind-alert.png` | 到点提醒弹窗 |
| `prototype-subtask-remind.png` | 子任务提醒 / 铃铛 |
| `prototype-trash-open.png` | 回收站展开 |
| `prototype-trash-count-right.png` | 回收站数量在右（历史过渡截图） |
| `prototype-clear-confirm.png` | 清空回收站确认弹窗（无法恢复） |
| `prototype-undo-bar.png` | 底部撤销条（倒计时 + 独立撤销按钮） |
| `prototype-done-section.png` | 已完成区展开 |
| `prototype-add-task-input.png` | 待办区里的添加任务输入框 |
| `prototype-add-subtask-plus.png` | 行尾 `＋` 添加子任务 |
| `prototype-childless-parent.png` | 无子任务父级：勾选框最靠左、无 caret |
| `prototype-drag-handles.png` | 拖拽手柄（hover 才显示，行外左） |
| `prototype-drag-hover.png`, `prototype-drag-hover-sub.png` | hover 行时显示图标组 / 隐藏数量 |
| `prototype-drag-placeholder.png` | 拖拽灰占位框（14px 高） |
| `prototype-reserved-icons.png`, `prototype-reserved-icons-hover.png` | 图标槽位常驻（互斥 grid，宽度不变） |
| `prototype-open-origin-btn.png` | 对话弹窗头部的「打开原会话」 |
| `prototype-parent-icon.png` | **历史**：旧父级图标（后被勾选框取代） |
| `prototype-bold-collapsed.png`, `prototype-conv-preview.png`, `prototype-detail-preview.png`, `prototype-md-preview.png` | 历史：未读加粗 / 会话弹窗 / 详情 / Markdown 预览 |

### 14.3 左侧菜单「待办」主页面（新增，最终态见 §19）

> 这一组是**另一个入口**的验收图，不改 §14.1 的浮窗 / 右侧栏最终态。

| 文件 | 状态 |
|---|---|
| `prototype/todo-master-detail.html` | 可运行原型：左侧菜单「待办」→ 父级单独列表 → 点父级右侧子任务列表 → 回收站 tab |
| `prototype/todo-master-detail-flow.gif` | 9 帧交互动效：入口 → 父级列表 → 子任务列表 → 勾选同步 → 空态 → 全完成 → 回收站 → 工作区 → DSH 电脑 |
| `prototype/screens-master-detail/01-entry.png` | 会话入口，左侧菜单「待办」提示 |
| `prototype/screens-master-detail/02-parent-list.png` | 父级任务单独列表，右侧空态 |
| `prototype/screens-master-detail/03-subtask-list.png` | 点父级后右侧单独子任务列表 |
| `prototype/screens-master-detail/04-subtask-progress.png` | 勾选子任务后左右进度同步 |
| `prototype/screens-master-detail/05-subtask-empty.png` | 无子任务父级的添加引导 |
| `prototype/screens-master-detail/06-all-done.png` | 子任务全部完成的「可以收尾」状态 |
| `prototype/screens-master-detail/07-trash-tab.png` | 回收站 tab：已删除父级 / 子任务、还原、清空 |
| `prototype/screens-master-detail/08-workspace-tabs.png` | 工作区 tabs：切换后父级数据独立 |
| `prototype/screens-master-detail/09-device-switch.png` | DSH 电脑切换菜单：本机 / 远程 / 服务器、在线状态 |
| `prototype/todo-master-detail.README.md` | 操作说明与验证记录 |

> `prototype/refs/` 是对着复刻用的官方 DSH 界面截图（如 `latest-sidebar.png` / `official-float-wide.png`），**不是本轮待办 UI 的验收图**。


---

## 15. 验收检查表（逐条对比实现；任何一条不通过 = 不通过）

> 用浏览器跑 `prototype/index.html` 当浮窗 / 右侧栏的「标准画面」；A8 用 `prototype/todo-master-detail.html` 当左侧菜单主页面的「标准画面」。实现里逐条操作看是否一致。标 ★ 的必须截图对比。

### 15.1 布局 / 入口

| # | 操作 | 期望 |
|---|---|---|
| A1 ★ | 打开默认（宽 ≥1108） | 右上角有**待办卡**（仅此一张），宽 300、上 12 右 8、高不超过输入框；对话列右缩 348；右侧栏隐藏；顶栏「待办」高亮 |
| A2 | 点顶栏「待办」 | 浮窗显示/隐藏切换；**不**开右侧栏；徽标仍显示未读数 |
| A3 | 打开右侧栏（原生分栏图标） | 面板 372 宽；头部是设备切换器 + 同步/新建工作区/收起/×，**没有**「待办清单/待办插件」标题；正文和浮窗一致（除输入框 id） |
| A4 | 右侧栏打开时点顶栏「待办」 | 浮窗照常显示/隐藏切换；右侧栏保持打开，两者同时显示 |
| A5 ★ | 窗口 1097（main <1108） | 浮窗隐藏、对话列占满；点「待办」→ overlay 280 宽、上 12 右 8、整块一张 12px 圆角面板（内层卡片无边框/圆角）；再点/点外/Esc 关闭；无任何「待办」小胶囊 FAB |
| A6 | 拖回 1360 | 自动回停靠（overlay 关闭） |
| A7 | 浮窗里卡片 | 只有 1 张待办卡；**没有**「环境」「代码统计」 |
| A8 ★ | 点左侧菜单「待办」→ 点父级 → 回收站 tab → 工作区 / DSH 电脑 | 主区域为父级单独列表；点父级后右侧单独出现子任务列表；筛选含「回收站」tab；顶部有工作区 tabs 与 DSH 电脑切换器；详见 §19.7 验收表 |

### 15.2 汇总

| # | 操作 | 期望 |
|---|---|---|
| B1 ★ | 统计文案 | 第一行「N 个任务 · M 个子任务」；第二行 `对话中 R · 未读 Y · 待回答 Z · 失败 W · 未完成 X`（**未完成放最后**）；5 段颜色 = 深灰 #8b929b / 绿 #22c55e / 橙 #f59e0b / 红 #ec1313 / 灰 #b8bec7 且**全部不加粗**；数字 0 时该段变灰（`.zero`） |
| B2 ★ | 圆环 | 48px；**6 段**从 12 点开始依次 **completed 蓝(--accent #4176e6，必须第一段) → running 深灰(--ring-running #8b929b) → done 绿 → attention 橙 → failed 红 → left 浅灰(--bg-active #eceef1)（最后）**；后 5 段与第二行文案同序，running 段与第二行「对话中」文字同色；r=20、stroke-width=4；中心百分比蓝字、12px/700 |
| B3 | 勾选一个未完成子任务 | 中心 % 变、环段占比变、两行数字变（未完成/未读/回等按状态定义），浮窗+侧栏同变 |
| B4 | 勾选父级进入「已完成」 | 「未完成」等数字变、环的重算 |
| B5 | 拖一个会话进子任务 | 任务数 / 子任务数 / 未完成 / 环 全部按递归重新统计（例如 6→5 任务、18→19 子任务、13→14 未完成） |

### 15.3 行 / hover / 图标

| # | 操作 | 期望 |
|---|---|---|
| C1 ★ | 鼠标不在行上 | 只见：状态图标（有的话，行外左）/ caret（有子任务）/ `.pt-check`（或子 `.tick`）/ 标题 / 数量在最右；`＋ 优先级 铃铛 删除` 不可见；行无 hover 底色 |
| C2 ★ | 鼠标移到行上 | 数量隐藏；出现 `＋` `！` 铃铛 删除（在右侧，同一槽位，距 2×，宽度不变）；状态图标隐藏，露出拖拽手柄（同为行外左）；hover 整行不改变宽度/不闪；无背景块 |
| C3 | 移开 | 恢复原状 |
| C4 | hover 中触发重绘（勾选/折叠） | `.hov` 仍在、hover 状态不丢（`syncHoverFromPointer`） |
| C5 ★ | 无子任务的父级 | 没有 caret，也没有占位空白；`.pt-check` 最靠左，与有 caret 行的 caret 同 x |
| C6 | 有子任务的父级 | caret（11px ghead / 10px bhead，细 1.5）+ `.pt-check`（16px），caret 在勾选框左 |
| C7 | 长标题 | 换行（`white-space:normal`），无省略号 |
| C8 ★ | hover 时右侧顺序 | `＋ → ！ → 铃铛 → 删除`；计数（`x/y`）平时最右 |
| C9 ★ | 每一行图标与结构 | 会话/大任务：`drag · st-icon · caret · pt-check · 标题 · rm-tools`；子任务：`drag · st-icon · tick · st · rm-tools` |

### 15.4 优先级 / 提醒 / 状态

| # | 操作 | 期望 |
|---|---|---|
| D1 ★ | 点 `！` | 无→高（3 个红感叹号）→中（2 橙）→低（1 蓝）→无（1 灰）；感叹号居中、中心距 4px；toast 文案对 |
| D2 | 设优先级后 | 该行 `.pt-check` 边框变色；其下未完成子任务 tick 边框变色；caret 保持灰 |
| D3 | 勾子任务完成 | tick 灰填、文字灰（无删除线）；优先级不再显示在该 done 子任务上？(见图/原型) |
| D4 ★ | 点铃铛 | 设置提醒弹窗；含 4 快捷、datetime-local+自定义、重复 4 按钮；选每周出现 7 个圆钮 |
| D5 | 选 5 分钟后 | 行内出现「还有 5 分钟」橙色（`.rm-left`）；hover 时在铃铛后出现日期时间（`.rm-when`，56px 截断）；超过 56 截断时 hover 铃铛有 `.rm-tip` 浮字 |
| D6 | 设每周一、三、五 | `remindDays=[1,3,5]`；whenText「每周一、三、五 HH:MM」；对齐到 next 选中日；到点后 nextRepeatAt 按选中日跳 |
| D7 | 标题里输入「明天 9 点开会」 | 输入时出 `.smart-hint`；失焦后设上提醒，铃铛变蓝带点；「本周三个」不误识 |
| D8 ★ | 到点 | `#remindAlert` 弹窗：任务名、时间、进度副文案（+「每天重复」等）；`稍后提醒 · 10 分钟`、`知道了`；点了重复要推下一次 |
| D9 ★ | 状态图标 | running=8px 深灰 #81858c 转圈（1.5s）；done=绿点 #22c55e；attention=橙点 #f59e0b；failed=红点 #ec1313（点 6px，在 10px 容器） |
| D10 | 状态图标位置 | 行外左侧（left:-14，同拖拽手柄）；hover 行时隐藏→显示手柄 |

### 15.5 分区 / 删除 / 添加

| # | 操作 | 期望 |
|---|---|---|
| E1 ★ | 三个分区 | 顺序 待办 → 已完成 → 回收站；各自头部：图标+标题+计数（右）+最右 caret；待办默认展开；已完成/回收站默认收起 |
| E2 | 点各头部 | 展开/收起切换；caret 旋转 90° |
| E3 ★ | 待办头部 hover | 右侧数量隐藏，出现 `＋`；点击 `＋` 新建空标题顶层任务：标题显示占位「新任务」+ 自动聚焦；输入后占位消失；**回车确认**才留下；失焦或 Esc 取消（toast「已取消添加」） |
| E4 ★ | 添加输入框 | 在 `.ft-active-list` 最上面；placeholder「填写你的任务，回车添加」；浅灰无边框（color-mix 45%，focus 同色）；回车把新会话插到 running 最前（`nt…`）；清空输入；toast「已添加任务：xxx」；空回车无效；之后重绘不丢输入/焦点 |
| E5 | 点 `＋`（行内） | 住父级添加一个空标题子任务（大任务→子任务；非 shared→子任务；shared 会话→ TASKS 新大任务+1 子任务）；聚焦、占位、回车确认/失焦Esc取消（同 E3） |
| E6 ★ | 点父级勾选框 | 该父级变 done → 从待办树消失 → 进「已完成」区（数量+1）；**已完成区不自动展开**；再在已完成里点击勾选框 → 回待办 |
| E7 | 点删除（任意层级） | 从原数组删除、进 TRASH、底部出现撤销条（见 E8）；**不弹 toast** |
| E8 ★ | 撤销条 | 底部 `.undo-wrap`：左条（「任务已被删除：xxx」+ 5 秒橙字；背景进度条铺满宽度，从 100%→0 每 100ms）+ 右边独立 34px 按钮（橙色撤销图标）；5 秒到 → 自动消失；点撤销 → 原位置恢复 + toast「已撤销删除」 |
| E9 ★ | 回收站 | 回收站不可拖；头部顺序 扫把 → 数量 → caret；扫把始终显示（空时 0.4 灰色禁用）；点扫把 → 确认框（「确定清空回收站吗？」+「N 个任务将被永久删除，清空后无法恢复」+ 取消/清空红）；取消不改；清空 → 清空 + 撤销条隐藏 + toast「回收站已清空，任务无法恢复」 |
| E10 | 回收站展开 | 点头部才展开；条目 line-through + 「撤销」按钮；空时「暂无已删除任务」 |

### 15.6 拖拽

| # | 操作 | 期望 |
|---|---|---|
| F1 ★ | hover 行 | 拖柄出现（行外左竖条 14px；只变蓝）；可按住拖 |
| F2 | 拖到目标行上/中/下三区 | 上 28% → 灰占位框在目标前；下 28% → 目标后；中间 → 目标浅蓝 `.drop-inside`；旁边 drag-hint 气泡 |
| F3 ★ | 放开（同级） | 同级重排成功，toast「已调整任务位置」 |
| F4 ★ | 放开（中间 inside） | 成为该目标子任务（换形状 title→t 等）；toast「已移到「xxx」下」；可嵌套 |
| F5 | 任意跨级 | 会话→子任务、大任务→子任务、子任务→子任务/大任务/会话、嵌套子任务 都可；不能拖进自己的子树 |
| F6 | 拖动中 | 目标折叠时停留 0.45s 自动展开；拖到滚动区上下 30px 自动滚；拖出列表（x 太远）取消落点 |
| F7 | 拖完 | 不触发折叠/勾选/开对话 |
| F8 | 换形状后 | 原字段完整保留（如 `subs` 子树随行）；priority / remind / done 保留 |

### 15.7 侧边栏 / 对话弹窗

| # | 操作 | 期望 |
|---|---|---|
| G1 | 侧边栏里点设备芯片 | 菜单在 panel 内展开（不关侧栏），选设备后侧栏不关、内容切换；点外关闭 |
| G2 ★ | 侧边栏里点标题 | 对话弹窗在侧栏内铺满 372×764；× 关闭回到列表；关侧栏一并关闭 |
| G3 | 弹窗头部 | 标题 + **`打开原会话`**（在 × 前）+ ×；点它：关闭弹窗并切到该会话（标题/气泡/左侧 active）|
| G4 | 草稿 | 输入停 3s 自动保存「草稿保存成功」，失焦立即保存，保存草稿按钮；重开回填；发送清空 |
| G5 | 发送 | 生成 user + assistant 两条，空任务则新建会话（toast）|
| G6 | 弹窗底部子任务 | tick 勾选同步；标题可编辑；Enter 下插新子任务；＋ 添加子任务 |
| G7 | 侧边栏打开时的各类弹窗 | 提醒设置/提醒到点/清空确认 都在侧栏内打开（`mountDialog`），关侧栏时一并关闭 |

---

## 16. 被推翻的老做法（不要重复做）

| 老做法 | 最终要求 |
|---|---|
| 未读橙色圆点 `.rm-dot`、未读加粗、橙色 caret、橙色 tick | **删除**；未读改 DSH 原生状态图标（§10.3）；未读语义仅用于徽标和统计 |
| 父级任务图标（`pt-ico`/三层横条/翻转/双图标/感叹号） | **所有父级任务都是 `.pt-check` 勾选框**；点击勾选完成 |
| `ActivityStatusIcon` 的圈+勾/叉 / 实心感叹号 | **StateDot 纯色圆点**（done 绿 / attention 橙 / failed 红）；running 深灰 spinner |
| 状态图标在行内标题前（14px，6px 间距） | **回到行外左侧（left:-14，拖拽手柄位置）；hover 让位** |
| 状态图标蓝（`--accent`） | **深灰 `#81858c`** |
| spinner 14px / 12px | **8px**（viewBox 8，r2.5，sw 0.6，1.5s），轨道 opacity .25 |
| 汇总第一行「待完成 10 · 失败 2」 | **改回「N 个任务 · M 个子任务」** |
| 汇总第二行全灰 / 加粗 | **对话中深灰 #8b929b、未读绿、待回答橙、失败红、未完成灰 #b8bec7；5 段全部不加粗，未完成放最后** |
| 圆环单色蓝 / 4段 / 5段 | **6 段：completed 蓝(--accent) 固定第一段 → running 深灰(--ring-running) → done 绿 → attention 橙 → failed 红 → left 浅灰(--bg-active) 放最后；r20 sw4 与最初一致** |
| `.rm-drag` 在行内、占位较宽占位 | 拖柄 **hover 才显示**，绝对定位行外左（14px 竖条） |
| 拖拽 before/after 蓝线 | **灰占位框 .drag-ph（14px 高）** + inside 浅蓝 |
| hover 有背景块 | **没有** hover 背景 — 只通过 `.hov` 显示图标组 |
| `：hover` CSS 切换图标显隐（opacity） | **JS .hov 状态机 + visibility**（`display:none/visibility`）→ width 不变 |
| `.editable:hover` 灰底 | 已删（会闪） |
| 三张卡片（环境 / 待办 / 代码统计） | **只留待办一张卡** |
| 窄屏 FAB「待办 3」 | **删除** |
| 右侧面板标题「插件图标+待办清单+待办插件」 | **删**；头部 = 浮窗头部同款 |
| 面板弹窗是全局遮罩 | 侧栏打开时**弹窗在侧栏内**（铺满） |
| 「把第一行改回原文」 | 见上 |
| 「演示进度」「重新解析」「演示·5秒后提醒」「多任务/单任务」「窗口宽度」 | 演示，删 |

---

## 17. 对话要求索引（溯源）

> 按用户本轮对话发生的先后（由前端集成方记录），粗略对应到本 PRD 章节：

1. 右侧栏待办与浮窗同款 → §4.4、§8
2. 去掉窄屏浮动「待办」小胶囊 → §4.3
3. 浮动组件 docking 规则（真实 Harness）→ §4.2/4.3
4. 浮窗只保留待办卡（删环境/代码统计）→ §4.2
5. 浮窗与右侧栏独立共存、侧栏内操作留在侧栏内 → §4.5
6. 提醒铃铛：点击设置提醒 + 到点 DSH 弹窗 → §10.2
7. 铃铛要在数量前、数量最右 → §8.2
8. 输入文字日期智能识别 + 重复提醒 + 周几多选 → §10.2
9. 悬停才显示图标、＋删除图标、hover 隐藏数量 → §9、§8.2
10. 优先级（感叹号：无/低1，中2，高3）+ 上色 caret/勾选 → §10.1
11. 拖拽图标（hover 才显、行外左、蓝色）；`onDrag` 任意层级 → §11
12. 已完成区（回收站前）、点父级图标完成 → §7.3、§8.1
13. 待办区（收纳所有任务）→ §7.1
14. 添加任务输入框（待办区里、灰底无边框、回车）→ §7.2
15. 空标题占位「新任务」→ §8.3
16. 删除撤销条 → §7.5；回收站/清空确认 → §7.4/7.6
17. 状态图标（DSH 原生 StateDot）→ §10.3
18. 汇总统计两行 + 5 段环 → §6
19. 嵌套子任务 + 动态统计 → §2.3、§11.3
20. 父级→子任务拖拽（任何方式）→ §11
21. 新增「对话中」统计：进第二行（对话中 · 未读 · 待回答 · 失败 · 未完成）、进圆环（深灰环，未完成浅灰环放最后收尾），第二行全部不加粗，圆环顺序按文案顺序 → §2.3、§3、§6
22. 后续修正：第二行与圆环都把「未完成」挪到最后 → §2.3、§6、§15.2
23. 颜色调整：原「对话中」文字灰 #b8bec7 改给「未完成」文字；「对话中」文字与圆环段一起加深到 #8b929b 保持一致 → §3、§6、§15.2
24. 新增蓝色「已完成」环段：口径 = 勾选完成且无未读/待回答/对话中/失败等状态、也不是未完成；**必须固定在环形第一位**；只进圆环不进第二行（第二行仍 5 项）→ §2.3、§6.1（不可变约定）、§15.2
25. 工作区 tabs 箭头按方向独立显隐：哪边不能滚就隐藏哪边的 `‹`/`›`（先做的「两边都不需要滑动就一起隐藏」已按此修正）→ §5.3、R-06
26. 会话自动建待办：DSH 原生聊天每条用户消息规则拆解成父子任务、关联会话 ID + 原话、可跳回对话、用户勾选开关、会话切换激活对应工作区并展开关联任务、首次同步 DSH 工作区 → §20
24. 左侧菜单「待办」：父级单独列表 + 点父级右侧单独出现子任务列表 + 回收站 tab + 工作区 tabs + DSH 电脑切换 → §19



---

## 18. 图标 / 素材（照原型常量大段复制，不要重画）

所有 SVG 都以 `prototype/index.html` 里对应常量为准（`viewBox`、`stroke-width`、`round`/`miter` 等要一模一样）：

| 常量 | 用途 |
|---|---|
| `caretSvg` | 展开收起箭头（viewBox 24，`m9 6 6 6-6 6`，stroke-width 1.5） |
| `tickSvg` | 勾号（viewBox 24，`m5 12 4 4L19 6`，stroke-width 3） |
| `plusSvg` | `＋`（`M12 5v14M5 12h14`，sw 1.8） |
| `bellSvg` | 铃铛（24 viewBox，铃身 + 底部弧） |
| `trashSvg` | 删除图标（24 viewBox 垃圾桶） |
| `dragSvg` | 6 点拖柄（viewBox 24，6 个 r1.7 圆） |
| `prioMarkSvg` | 优先级感叹号（viewBox 0 0 4 24，竖线 + 圆点，sw 2.4） |
| `ptCheckHTML` 的 `tickSvg` | 父级/子任务勾选框里的 tick（10px） |
| `st-icon` 的 `.dsh-spinner-svg` | running：viewBox 0 0 8 8，r2.5，sw0.6，dasharray 4.5 16，1.5s |
| `.dsh-dot` | done/attention/failed：10px 容器 + ::after inset20% |
| `.ft-trash-clear` 的扫把 | **用户给的 1024 viewBox path**（`M868.266667 18.645333…`） |
| `.undo-btn` 的撤销 | **用户给的 1024 viewBox path**（`M396.8 200.533333…`） |
| `DEVICE_ICONS.local` / `remote` / `server` | 设备类型图标（本机=显示器；远程=电脑+云；服务器=云） |
| `addProjectBtn` 的 `project-add-outline` | 官方 IconProjectAddOutlineRegular（16 viewBox，sw 1） |
| `ft-active-ico` | 时钟（`circle r=9` + `M12 7v5l3.5 2`） |
| `ft-done-ico` | 勾（`m5 12 4 4L19 6`，sw 1.8） |
| `ft-trash-ico` | 回收站（24 viewBox 垃圾桶） |

> 不要用别家图标库里「近似」的图标；不要自画带颜色填充的 emoji。颜色一律 `currentColor` 由 CSS 上色。

---

## 19. 左侧菜单「待办」主页面：父级列表 + 右侧子任务列表（新增需求）

> 最终事实来源：`prototype/todo-master-detail.html`（可运行原型）与 `prototype/screens-master-detail/*.png`。
> 本页是左侧菜单「待办」对应的**主页面**，与顶栏按钮 / 浮窗 / 右侧栏是并列入口。浮窗与右侧栏仍按 §1–§18 原样实现，本页不替换、不复用它们的 DOM 结构。

### 19.1 范围与数据映射

- 入口：左侧菜单「待办」项；沿用当前插件已有的 `sidebar.panellist` + `main` 注册方式，不要再新增另一个面板 id。
- 数据层级：`devices[] → workspaces[] → { roots, trash }`，与现有 schema 2 的 `devices → projects → { roots, trash }` 对齐；不要为这个页面再建一套独立数据。
  - 设备：`{ id, name, kind:'local'|'remote'|'server', online, workspaces:[] }`。本机 / 远程电脑 / 服务器；离线设备点击切换要拒绝并 toast。
  - 工作区：`{ id, name, parents, trash }`，其中 `parents` 就是该工作区的 `roots`，`trash` 是该工作区的回收站。每个工作区数据互相独立；切换设备时整个工作区列表跟设备走。
- **直接使用现有 `roots` / `subs`**，不要为父级 / 子任务再建一棵树。
  - 父级任务 = `roots[]`（每条根任务），子任务 = `root.subs[]`。
  - 可选的 `due?: string` 只做展示（如「今天」「今天 18:00」「本周六」），不新增必填字段。
  - 父级勾选完成写 `root.done`，子任务勾选写 `sub.done`；与浮窗 / 右侧栏共享同一份状态，其它入口下一次渲染要同步反映。
- 回收站 `trash[]` 也是本页数据的一部分（可复用现有 `state.json.trash` 概念，不要另建只属于原型的临时数组）。条目结构：
  - 父级：`{ kind:'parent', index, title, obj: <原 root 对象> }`
  - 子任务：`{ kind:'sub', index, parentId, parentTitle, title, obj: <原 sub 对象> }`
  - `index` 是删除前在原数组中的位置；还原时插回该位置（越界则放末尾）。删除父级时，属于它的子任务还原项一并移除，避免出现「原父级已删除」的孤儿项。
- 页面自有 UI 状态（不需要持久化）：`view: 'chat' | 'todo'`、`sessionId`、`deviceId`、`workspaceId`、`selectedParentId`、`filter: 'all' | 'open' | 'done' | 'trash'`、`deviceMenuOpen`。
- **不要带进实现**：原型顶部的演示控制条（④ 个步骤按钮 + ↺）、「从这里开始」提示的自动播放、演示用的示例会话切换逻辑。提示本身可以按 §19.4 保留为首次引导，但不要做成演示动画。

### 19.2 页面结构（DOM / 类名）

主区域在「会话」和「待办」之间切换；待办页骨架如下（class 名保留，便于对照原型）：

```text
.main-head
  .ttl                       "待办"
  .workspace-label           "默认工作区"
  .device-wrap
    button.device-switch     deviceIcon + 设备名 + ▾，aria-expanded
    .device-menu             .dm-title + .dm-item × N + .dm-foot，选中设备打勾
  [button.head-ic[data-action="sync-device"]]  仅远程 / 服务器显示 ↻
  .overall-stats             "N 个父级 · M 个子任务 · 已完成 K"（K = 已完成子任务数）
.todo-page
  .ws-tabs-row               ‹ + .ws-tabs(.ws-tab × N，各带 .ws-tab-count) + › + ＋
  .master-detail
    section.parent-pane      # 左：父级任务
      .pane-head             .pane-ico + h2「父级任务」+ .pane-sub「平铺展示，不在这里展开子任务」+ .pane-count
      .filter-tabs           「全部 / 未完成 / 已完成 / 回收站」四个 tab，各带数量
      form.add-form#parentAddForm   input[placeholder="新建任务"] + button「添加」
      .trash-tools           #trashToolsText + #clearTrashBtn，仅回收站 tab 显示
      .parent-list           role=list；只渲染 .parent-item，**绝不渲染 .subtask-row**
    section.child-pane       # 右：子任务列表
      header.child-head      .head-ico + h3「子任务列表」+ .child-context + #collapseBtn
      #childEmpty            「选择一个父级任务」空态（未选中时显示）
      #childDetail           .detail-body（选中后显示）
        .detail-hero         .detail-title + .detail-tags + .ring-wrap（进度环）
        #detailProgress      .bar-track + .bar-meta
        form.add-form#subAddForm       input[placeholder="添加子任务"] + button「添加」
        .sub-list-head       「子任务」+ #subCount +「勾选即完成」
        .subtask-list        .subtask-row × N
        .detail-foot         情境提示
```

左侧 `.parent-list` 的每项：

```text
.parent-item{data-id} [.is-selected] [.is-done]
  button.parent-check[data-action="toggle-parent"]   role=checkbox aria-checked
    span.box > svg(tick)
  button.parent-main[data-action="select-parent"]
    .parent-row-top > .parent-title + .parent-chev
    .parent-meta > .mini-bar + .pmeta-count("x/y 子任务" 或 "无子任务") + [.pmeta-due]
  button.parent-del[data-action="del-parent"]       aria-label="删除父级任务：xxx"
```

回收站 tab 下的 `.parent-item.is-trash[data-trash-index]`：

```text
button.parent-check[data-action="restore-trash"][data-index]   role=button（还原图标，不是勾选框）
  span.box > svg(undo)
span.parent-main
  .parent-row-top > .parent-title + .parent-ico（不是选中箭头）
  .parent-meta > [.mini-bar + .pmeta-count("x/y 子任务 · 已删除")] 或 "来自：<父级标题>"
```

右侧 `.subtask-row{data-sub-id}`：

```text
button.sub-check[data-action="toggle-sub"] role=checkbox aria-checked > span.sbox > svg(tick)
span.sub-title
button.sub-del[data-action="del-sub"] aria-label="删除子任务：xxx"
```

### 19.3 交互规格（逐条必须实现）

| # | 操作 | 结果 |
|---|---|---|
| M-01 | 初始 / 从会话切回 | 主区域显示会话；左侧菜单「待办」未高亮；首次进入前有「从这里开始」气泡指向待办项。点击左侧「待办」菜单项 → 切到待办页，`view='todo'`，高亮菜单项，气泡消失且当前会话内不再出现。 |
| M-02 | 进入待办页 | `.parent-list` 显示**所有父级任务，平铺、不展开子任务**；右侧 `#childEmpty` 显示「选择一个父级任务」；`selectedParentId = null`。列表里不能出现任何 `.subtask-row`。 |
| M-03 | 点击父级标题（`.parent-main`） | 仅更新 `selectedParentId`；该行加 `.is-selected`；右侧 `#childEmpty` 隐藏、`#childDetail` 显示；右侧标题 = 父级标题，`.child-context` = `· <父级标题>`。左侧列表不展开子任务。 |
| M-04 | 切换父级 | 右侧子任务列表整体替换并做一次轻微淡入（`detailIn` 动画）；左侧选中态同步；不滚动乱跳，添加输入框草稿清空。 |
| M-05 | 勾选子任务 | 写 `sub.done`；该行 `.is-done`（标题变灰、勾框填充）；右侧进度环 / 进度条 /「已完成 x / y」/「还有 n 项待完成」同步；左侧该父级 `.pmeta-count`、`.mini-bar` 同步；顶部「已完成 K」同步；焦点仍留在被勾选的 `.sub-check`。蓝色进度条（右侧 `.bar-fill`、左侧 `.mini-bar i`）与进度环弧从旧值平滑补间 0.3s 到新值（见 §19.5「进度动效」），不瞬间跳变；计数与标签同帧更新。 |
| M-06 | 子任务全完成 | 若 `total > 0 && done === total`：进度环与进度条变绿，标签显示「可以收尾」，底部提示「子任务全部完成，可以在左侧勾选父级任务收尾。」；父级本身仍未完成，不自动改 `done`。 |
| M-07 | 勾选父级左侧方框 | 写 `root.done`；「全部」筛选下该行移到列表尾（未完成在前、已完成在后）并保留选中；「未完成」筛选下消失且右侧清空；「已完成」筛选下可再次点击取消完成。顶部「N 个父级 / 未完成数量」同步。 |
| M-08 | 筛选 tab | 四个 tab「全部 / 未完成 / 已完成 / 回收站」带实时数量，当前项 `aria-pressed=true`。切筛选后若当前选中父级不在结果中（或切到回收站）→ 清空右侧选中态；键盘 `← → Home End` 可切换 tab。 |
| M-09 | 新建父级 | 筛选 tab 下方的「新建任务」输入框输入非空白后回车 / 点「添加」→ `roots.unshift({ title, done:false, subs:[] })`，切到「全部」筛选并自动选中新父级，右侧显示空子任务引导；焦点移到「添加子任务」输入框；输入框清空、按钮禁用。 |
| M-10 | 新建子任务 | 右侧输入框输入非空白后回车 / 点「添加」→ 追加到当前父级 `subs`，新行做一次 `addedGlow` 高亮；左侧父级计数同步；焦点留在输入框，输入框清空。 |
| M-11 | 删除子任务 | 行尾垃圾桶点按 → 从当前父级 `subs` 移除并写入 `trash[]`（`kind:'sub'` + `parentId` + `index`）；左右两侧计数与进度同步；toast「已删除子任务：<标题>，可在回收站还原」；焦点回到输入框。 |
| M-12 | 收起右侧 | `#collapseBtn` 或 `Esc`（焦点不在输入控件时）→ `selectedParentId = null`，右侧回到空态；焦点回到刚才选中的父级标题。 |
| M-13 | 键盘导航 | 焦点在父级标题时 `↑ / ↓ / Home / End` 在可见父级间移动选中并更新右侧；焦点在筛选 tab 时 `← → Home End` 切换筛选。 |
| M-14 | 点击会话 | 左侧会话列表任一会话 → 切回会话视图，主区域显示该会话；再次点左侧「待办」回到待办页（选中态可重置为空）。 |
| M-15 | 删除父级 | 父级行尾垃圾桶点按 → 从 `roots` 移除并写入 `trash[]`（`kind:'parent'` + 原对象 + `index`）；若删的是当前选中父级则清空右侧；同时移除该父级名下已有的子任务还原项；顶部统计与左侧菜单角标同步；toast「已删除父级任务：<标题>，可在回收站还原」。 |
| M-16 | 回收站 tab | 切到「回收站」→ 左侧列出 `trash[]`（父级行显示 `x/y 子任务 · 已删除`，子任务行显示 `来自：<父级标题>`）；右侧空态改为「回收站」，不显示子任务列表；`.trash-tools` 显示「共 N 项，可逐项还原」与「清空回收站」按钮，N=0 时按钮禁用。 |
| M-17 | 还原 | 点回收站行的还原图标 → 按 `kind` 插回原 `roots` / 原父级 `subs` 的 `index` 处；从 `trash[]` 移除该条；左右统计刷新；toast「已还原：<标题>」。若子任务的原父级已不在 `roots`（应先还原父级），则提示「原父级已删除，请先还原父级任务」且不改动数据。 |
| M-18 | 清空回收站 | 点「清空回收站」→ `trash[]` 清空；左侧显示「回收站是空的」，计数变 0，按钮禁用；toast「已清空回收站（N 项），无法恢复」。**本页不弹确认框**（确认框属于浮窗 / 右侧栏的 §7.6，不要混进主页面）。 |
| M-19 | 工作区 tabs | 待办页顶部常驻一行：‹ / 工作区 tab（每个带父级数量）/ › / ＋。当前工作区高亮，头部 `.workspace-label` 和左侧 `Workspaces` 下的文件夹名同步显示当前工作区名；tabs 超出横向滚动，选中项自动居中；首尾时对应箭头禁用。 |
| M-20 | 切换工作区 | 点 tab / 点 ‹ › → 只切换当前设备的 `workspaces[]` 引用：`parents` / `trash` 换成目标工作区的数据；清空右侧选中态、筛选回到「全部」；左右面板与顶部统计整块重绘；toast「已切换到工作区：<名称>」。不同工作区的任务 / 回收站互不影响。 |
| M-21 | 新建工作区 | 点最右 ＋ → 在当前设备 `workspaces[]` 追加 `{ name:'新工作区 N', parents:[], trash:[] }`（N = 当前设备已有工作区数 + 1），切过去并选中；左侧显示「还没有父级任务」空态，右侧空态；toast「已新建并切换到工作区：<名称>」。 |
| M-22 | DSH 电脑切换 | 点头部设备切换器展开菜单：本机 / 远程电脑 / 服务器，各带类型图标与在线圆点，当前项打勾。点在线设备 → 切 `deviceId`，整组 `workspaces[]` 跟设备切换，自动落到该设备第一个工作区，清空选中态 / 筛选回「全部」，关闭菜单，toast「已切换到 DSH 电脑：<名称>」。点离线设备 → 不切换，关闭菜单，toast「设备离线，无法切换：<名称>」。点菜单外 / 再点切换器 → 关闭菜单。远程 / 服务器设备显示 ↻ 同步按钮，点击 toast「已同步远程 DSH「<设备名>」：N 个父级任务」。 |

### 19.4 文案（简体中文，逐字一致）

| 位置 | 文案 |
|---|---|
| 菜单 / 页面标题 | `待办` |
| 首次引导气泡 | `从这里开始` |
| 工作区 tabs | `默认工作区` / `官网改版` / `移动端 App` / `设计系统` / `数据看板`；新建 `新工作区 N`；箭头 `‹` `›`，新建 `＋` |
| 设备切换器 | `本机 · MacBook Pro` / `办公室台式机` / `家里笔记本` / `云端服务器`；菜单标题 `切换 DSH 电脑`；底部说明 `离线设备不可切换；远程电脑 / 服务器可点顶部 ↻ 同步任务。` |
| 左面板标题 / 副标题 | `父级任务` / `平铺展示，不在这里展开子任务` |
| 左输入框 / 按钮 | `新建任务` / `添加`（输入框位于筛选 tab 之后） |
| 筛选 | `全部` / `未完成` / `已完成` / `回收站` |
| 父级行 meta | `x/y 子任务` / `无子任务`；可选日期 `今天` / `今天 18:00` / `本周六` |
| 右面板标题 / 未选中上下文 | `子任务列表` / `未选择父级` |
| 空态标题 / 正文 | `选择一个父级任务` / `点击左侧任意父级，这里会单独展示它的子任务列表；勾选子任务后，左侧进度同步更新。` |
| 回收站空态标题 / 正文 | `回收站` / `左侧列出已删除的父级和子任务。点「还原」放回原处；清空后不可恢复。` |
| 回收站工具条 | `共 N 项，可逐项还原` / `回收站是空的` / 按钮 `清空回收站` |
| 回收站行 meta | 父级：`x/y 子任务 · 已删除`；子任务：`来自：<父级标题>` |
| 选中后上下文 | `· <父级标题>` |
| 状态标签 | `进行中` / `可以收尾` / `父级已完成` |
| 进度区 | `已完成 x / y`；`还有 n 项待完成` / `全部完成` / `还没有子任务` |
| 右输入框 / 按钮 | `添加子任务` / `添加` |
| 子任务列表头 | `子任务` + 数量 + `勾选即完成` |
| 无子任务空态 | `这个父级还没有子任务` / `在上方输入一个子任务，按回车或点「添加」。` |
| 底部提示 | `先添加一个子任务，把父级拆成可以勾选的小步骤。` / `父级任务已完成，子任务清单仍可随时调整。` / `子任务全部完成，可以在左侧勾选父级任务收尾。` / `勾选子任务后，左侧的进度会同步更新。` |
| 删除 toast | `已删除子任务：<标题>，可在回收站还原` / `已删除父级任务：<标题>，可在回收站还原` |
| 还原 / 清空 toast | `已还原：<标题>` / `已清空回收站（N 项），无法恢复` / `原父级已删除，请先还原父级任务` |
| 工作区 / 设备 toast | `已切换到工作区：<名称>` / `已新建并切换到工作区：<名称>` / `已切换到 DSH 电脑：<名称>` / `设备离线，无法切换：<名称>` / `已同步远程 DSH「<设备名>」：N 个父级任务` |

### 19.5 视觉与布局规格

- 以上为浅色规格；`data-dsh-todo-skin="dark"` 时按 §21.4 的深色语义令牌重映射颜色、边框与阴影，尺寸、间距、字体、圆角、布局与交互不变。头部皮肤切换器按 §21.2 加入。
- 沿用 §3 设计令牌；父级行、勾选框、进度条、标签的颜色与圆角以原型为准：选中父级背景 `#f2f6ff` + 左侧 3px 蓝色条；完成项文字灰 `#646b77`；警告标签文字 `#935900` / 背景 `#fff4de`。这些值已按 WCAG AA 对比度校正，不能改回过浅的灰。
- 左面板固定 `366px`，右面板 `flex:1`；两面板均为 14px 圆角、1px 浅边框、轻阴影，间距 `16px`。
- 桌面高度不足（≤840px）时压缩 pane-head / 行高 / 字体，保持两块面板不出现双滚动条；窄于 `980px` 时父级栏缩到 `288px` 并隐藏副标题；窄于 `760px` 时上下堆叠（父级面板 `330px`、子任务面板 `430px`），仍保持父级列表与子任务列表两块独立区域。
- 长标题换行，不允许横向溢出；标题里的 `<` `>` 等字符必须转义为纯文本，不能插入 DOM。
- 进度环：54px、r=23、stroke-width 4.5，从 12 点起；`0%` 时不画前景弧（`.ring-fg` 仍挂载，`opacity:0`；SVG 圆仍带 `strokeDasharray`，以便从 0 补间）；`100%` 时前景弧变绿。
- **进度动效**：右侧 `.bar-fill`（`width`）、左侧 `.mini-bar i`（`width`）、右侧进度环 `.ring-fg`（`stroke-dasharray` + `opacity`）在勾选 / 取消子任务时用 DSH 动效令牌补间——`--ds-transition-duration-slow`（0.3s）、`--ds-ease-in-out`（`cubic-bezier(.4,0,.2,1)`）；完成转绿（`background-color` / `stroke`）同曲线。补间发生在同一 DOM 节点上（计数与标签即时更新，不等动画）。`.child-detail` 以 `detail-<selected.id>` 为 React key：切换父级重挂载、新父级从 0% 起，不会把上一个父级的百分比滑过来。`prefers-reduced-motion: reduce` 沿用 `.dsh-todo-master` / `.dsh-todo-proto` / `.dsh-todo-dock` 的 `.001ms !important` 规则 → 直接跳变，无动画。真浏览器实测（Edge headless，`artifacts/progress-motion/`）：0→33→67→100% 每步约 17 个中间帧、到 99% 约 280ms；切父级首帧即 0%；reduce 下 0 个中间帧。
- 回收站行：文字灰 `#646b77`；还原按钮沿用 `.parent-check` 的 28px 槽位，但图标是 undo 且为蓝色；工具条 `#f4f6f9` 底、圆角 8px，清空按钮空态禁用（opacity .45）。回收站 tab 下右侧固定为「回收站」空态，不出现 `#childDetail`。
- 工作区 tabs 行：30px 高的 tab、8px 圆角；选中项白底 + 蓝色描边 + 蓝字，数量徽标蓝底浅蓝字；‹ › / ＋ 为 26px 方形按钮，首尾禁用时 opacity .35；tabs 单行不换行，超出横向滚动且隐藏滚动条。
- 设备切换器：30px 高、8px 圆角、1px 边框，图标 14px，名称 + ▾；下拉菜单 262px 宽、11px 圆角、12px 阴影，条目 36px 高，在线点绿 / 离线点灰，当前项浅蓝底打勾。菜单点外部关闭；远程 / 服务器才显示 ↻。

### 19.6 原型 / 截图对照

见 §14.3。实现时逐张对照：默认入口、父级列表、选中父级、勾选同步、无子任务、子任务全完成、回收站 tab、工作区 tabs、DSH 电脑切换菜单。

### 19.7 验收表（新增；全部必须通过）

| # | 维度 | 操作 | 期望 |
|---|---|---|---|
| M-A1 | 功能 | 点左侧「待办」 | 切到待办页；父级列表可见且只有父级；右侧为空态；菜单高亮 |
| M-A2 | 功能 | 点父级 → 点子任务 | 右侧出现并替换子任务列表；勾选后左右进度与顶部统计同步 |
| M-A3 | 功能 | 筛选 / 新增 / 删除 / 收起 / 键盘 | 符合 §19.3 M-08～M-14 |
| M-A4 ★ | 功能 | 切「回收站」→ 还原 / 清空 | 四个 tab 带实时数量；回收站列出已删父级与子任务、右侧固定空态；还原插回原位；清空后空态 + 按钮禁用；符合 §19.3 M-15～M-18 |
| M-A5 ★ | 功能 | 切工作区 / 切 DSH 电脑 | 工作区 tabs 常驻且数据独立；新建工作区为空；设备菜单列出 4 台电脑，离线拒绝、在线切换、远程显示 ↻；符合 §19.3 M-19～M-22 |
| M-B1 | 审美 | 对照 `03-subtask-list.png` | 两栏比例、间距、圆角、标签、进度环一致；无横向溢出 |
| M-B3 | 审美 | 勾选 / 取消子任务；切换父级 | 右侧蓝色进度条、进度环弧、左侧父级行 `.mini-bar` 从旧值平滑增长 / 回落（0.3s），存在可量化的中间帧、不瞬间跳变；标签与计数同帧更新；切父级时从新父级的 0% 开始、不从上个父级的百分比滑过去；`prefers-reduced-motion: reduce` 下直接切换 |
| M-B2 | 审美 | 1366×768 / 1024×768 / 720×900 | 布局按 §19.5 切换，父级与子任务仍为两块独立列表 |
| M-C1 | 性能 | 连续切换 20 个父级 | 每次切换只重绘右侧子任务区域与左侧选中态，无整页闪烁；输入焦点不丢 |
| M-D1 | 无障碍 | 键盘走完 M-01～M-22 | 所有可操作元素可聚焦；`role=checkbox`/`aria-checked`/`aria-current`/`aria-label` 正确；`Esc` 可收起 |
| M-D2 | 无障碍 | axe 扫描待办页 | WCAG 2 / 2.1 A、AA 0 违规；正文对比度 ≥ 4.5:1 |

> 原型已跑通 39 条浏览器交互断言、axe A/AA 六状态 0 违规、6 种视口无横向溢出；实现后按本表复验，不把原型自测当实现通过。

### 19.8 与现有入口的关系

- 浮窗 / overlay / 右侧栏：继续按 §1–§18，DOM 与 CSS 不变；左侧主页面不替换它们。
- 左侧主页面修改 `root.done` / `sub.done` / `subs` 后，浮窗 / 右侧栏下次渲染必须反映同一份数据；反之亦然。
- 回收站与本页的删除 / 还原共用同一份 `trash`，不是另一套临时数据；浮窗 / 右侧栏的撤销条与确认框仍按 §7.4–7.6，本页的回收站 tab 只是同一份数据的另一个视图，清空后其它入口也看不到这些条目。
- 左侧主页面**显示**设备切换器与工作区 tabs（§19.3 M-19～M-22），并与浮窗 / 右侧栏共用同一套 `devices / projects` 数据：切换后其它入口下次渲染落到同一设备 / 工作区。
- 左侧主页面是正式上线功能，**完整对齐浮窗的功能点**（见 §19.9）；父级列表 + 右侧子任务列表的分栏布局只是呈现方式，不缩减能力。

### 19.9 正式功能口径（高于早期原型截图）

> 用户要求：主页面是正式上线产品，不是演示原型；功能完全参考浮窗，同时去掉多余解释。

- **功能对齐**：主页面父级行与递归子任务行均具备 DSH 原生状态图标、勾选、优先级循环、提醒铃铛、删除、hover 操作区、拖拽手柄；支持双击行内编辑、同级回车新增、任务对话弹窗、提醒设置 / 到期弹出 / 稍后提醒、智能日期、before / inside / after 拖拽、防环、自动展开与滚动、递归子任务、shared 会话分组与未读 / 待回答 / 失败统计、底部 5 秒撤销条、清空回收站确认框。普通浮窗与主页面读写同一份 `devices / projects / roots / trash / conv` 数据。
- **文案收敛**：删除原型式教学说明与演示文案——不显示 `平铺展示，不在这里展开子任务`、空态插画旁的长操作教程、键盘 tip chips、`勾选即完成`、`detail-foot` 提示条；空态只保留短句（如「暂无任务」「请选择任务」「暂无子任务」「回收站为空」），反馈只保留必要操作 toast。
- **保留布局**：筛选 tabs 下是「新建任务」输入框，再是列表；父级 pane 与右侧子任务 pane 的视觉 tokens、间距、圆角、响应式沿用原型，但不以原型截图里的解释性元素为验收项。

---

## 20. 会话自动建待办（DSH 原生聊天 → 待办树）

> 用户要求：在 DSH 里新建工作区直接对话时，根据用户发的内容自动新增待办、关联对话、归纳拆成父子级任务；每条消息都尝试拆，但优先完善对话中已建的任务，确实需要时才拆子任务；用户可勾选是否自动关联并生成；新建/打开会话自动激活对应工作区并展开关联任务；首次安装无工作区时同步 DSH 已有工作区。

### 20.1 触发与数据来源

- **触发**：Host 端监听 `agent/inbox/inserted`（`payload = { agent, message }`），只取 `role=user` 的文本块（`message.content` 里 `type:'text'`），按 `agent.id` 作为 `sessionId`。`session/created` 事件不直接触发建任务。
- **会话工作区**：用 `ctx.sessions.get(sessionId).header.cwd` 取会话目录；`api-session/added` 的 `summary.cwd` 也可用。
- **开关**：`state.autoLink`（默认 `true`），持久化在状态里；Client 头部自动关联按钮（用户提供的星光 A 图标，SVG `viewBox="0 0 1218 1024"`）切换（`aria-pressed`），开/关 toast 提示。Host 在关闭时不写入任何任务。
- **限流**：无 LLM、纯规则；只在能解析出父任务时写状态；按消息 ID 去重由会话根 `sessionId` + 原话记录保证。

### 20.2 规则拆解（`splitUserMessage()`，纯函数，无 AI）

- 按行切分：首个非空行 = 父任务标题（去 `#` / 数字序号 / 项目符号）。
- 以 `-` `*` `•` `1.` `1)` `1、` `（1）` 开头的行 = 子任务。
- 缩进 ≥2 空格 / Tab 的子任务挂到上一个顶层子任务下（二级）；再深缩进平铺到二级。
- 无项目符号的普通行也作为子任务；单行消息 → 无子任务。
- 标题与每行截断 500 字；空消息返回 `null`。

### 20.3 状态写入（`applyChatMessage()`）

- 按 `cwd` 找/建工作区：项目加 `dshCwd` 与 `dshWorkspaceId`（DSH workspace 记录的稳定 id）字段；无 cwd 时用当前激活工作区。找不到则新建「会话工作区」并激活。
- 按 `sessionId` 找根任务：有则**原地完善**（追加消息到 `conv`、补缺失的子任务、去重标题、不新建重复根）；无则新建根任务。
- 根任务字段：`sessionId`、`sourceText`（用户原话）、`conv`（含用户消息）、`open:true`。子任务带 `subs`。
- 每次写入更新 `state.updatedAt` 并把 `activeProjectId` 切到该工作区。

### 20.4 客户端联动

- **轮询**：`ensureStore()` 每 2s GET `/state`，`updatedAt` 变化且无本地待保存（`saveChainPending`）时才采用，避免覆盖本地编辑。
- **自动展开**：`state.activeSessionId` 变化时，找到 `sessionId` 匹配的根任务，切到对应设备/工作区、`setActiveOpen(true)`、展开该根节点（只处理一次）。
- **跳回对话**：行尾的 `↗`（`rm-chat`）图标已移除，任务行不再提供跳回原会话的入口；`sessionId` 字段仍保留用于自动展开等联动。
- **首次同步与删除同步**：Host `app-boot/config-reload` 事件 + 启动 1.5s 后调用 `workspaceRegistry.list()`，把 DSH 已有工作区按 `path` 同步成项目（带 `dshCwd`、`dshWorkspaceId`），置 `workspacesSynced:true`。每次同步都把当前快照与待办项目对齐：DSH 已不存在、但带 `dshWorkspaceId` 的待办工作区整体删除（含 roots 与 trash）；旧项目按 `dshCwd` 补上 `dshWorkspaceId`；新出现的 DSH 工作区新增空待办工作区。没有 `dshWorkspaceId` 的用户自建工作区与会话目录工作区不动。详见 §20.6。
- **工作区名称跟随 DSH**：待办 tab、头部 `.workspace-label` 和切换 toast 显示的工作区名与 DSH 侧栏一致。DSH 首次使用工作区的存储标题是字面量 `default-workspace`，显示时才本地化：复用 DSH 公共语言键 `workspace.defaultName`（中文「默认工作区」、English “Default workspace” 等，随 DSH 语言切换），规则同 `@deepseek-ai/dsh-api-workspace-controller/default-workspace` 的 `workspaceDisplayTitle`；其他标题原样显示，且不把本地化结果写回 state（存储标题保持 `default-workspace`）。

### 20.5 验收

| # | 操作 | 期望 |
|---|---|---|
| N1 | 新会话发「发货系统↵- 订单列表↵- 物流接口」 | 待办自动出现父任务「发货系统」+ 2 个子任务，带会话标记 |
| N2 | 同会话再发「发货系统↵- 增加退货流程」 | 不新增重复根，`conv` 追加原话，子任务补到 3 个 |
| N3 | 头部自动关联按钮（星光 A 图标）关闭后再发消息 | 不产生任何新待办；再开启恢复 |
| N4 | 点任务行尾 `↗` | 跳回该 DSH 会话 |
| N5 | 建/开会话 | 自动激活对应工作区并展开关联任务 |
| N6 | 首次安装 | 自动同步 DSH 已有工作区为待办 tabs |

### 20.6 删除 DSH 工作区时同步删除待办（v1.6 新增）

> 用户要求：「删除工作区时，待办也要同时删除」。

- **事件来源**：DSH `workspaceRegistry.delete()` 写入 `workspace` 域的 `workspaces` 表后发出 `domain/changed`（`{ domain:'workspace', table:'workspaces', operation:'deleted', key:<workspaceId> }`）。Host 监听该事件，立即用 `workspaceRegistry.list()` 的当前快照调用 `reconcileWorkspaceTodos(state, workspaces)` 并持久化；不轮询、不自己建工作区注册表。
- **删除范围**：与已删 DSH workspace id 对应的待办工作区整块删除——`roots`（含所有嵌套子任务）、`trash`、`conv`、提醒等随项目一起消失；`activeProjectId` 若指向被删工作区，则回退到同设备剩余的第一个工作区，没有则 `null`。不删除 DSH 的文件夹、会话日志，也不影响其他工作区的任务。
- **不误删**：只有带 `dshWorkspaceId` 且该 id 已不在 `workspaceRegistry.list()` 中的待办工作区会被删。用户自建的待办工作区（无 `dshCwd`/`dshWorkspaceId`）和只有 `dshCwd` 的会话目录工作区保留。
- **防复活**：`POST /api/dsh-todo/state` 保存前也按 `workspaceRegistry.list()` 做同一对齐，删除前截下的旧客户端快照不能把已删工作区写回来。插件未运行时发生的删除，下次启动同步按 id 清理；重新把同一目录添加为 DSH 工作区时生成新的空待办工作区，旧任务不恢复。

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| N7 | 功能 | 在 DSH 删除一个工作区，查看待办 | 对应待办工作区（含 roots 与全部 trash）消失；其他工作区任务不变；`activeProjectId` 回退到剩余工作区或 `null` |
| N8 | 功能 | 删除后刷新页面、重新打开待办面板 | 已删工作区的待办不复活；其余数据及活动选择正确 |
| N9 | 功能 | 删除时用删除前的旧 state 快照 POST `/api/dsh-todo/state` | 旧快照不能复活已删工作区；其他合法修改仍可保存 |
| N10 | 功能 | 删除全部 DSH 工作区，或插件未运行时删除后重启 | 仅 DSH 镜像工作区被清理；用户自建/会话目录待办保留 |
| N11 | 功能 | 重新在 DSH 把同一目录加回工作区 | 出现新的空待办工作区，旧任务不回来 |

---

## 21. 皮肤切换与暗黑模式（v1.4 新增）

> 用户要求：待办增加皮肤切换，其中有跟随 DSH 设置的模式；增加暗黑模式支持，并写入 PRD。
> 本节是新增功能的事实来源。旧的浅色原型仍是浅色外观与布局基准；新增的切换器、三档皮肤和暗黑配色按本节执行。
>
> **v1.5 修订（用户要求「点击皮肤图标要直接切换不需要弹窗选择」）**：取消下拉菜单，点击皮肤图标直接按三档循环切换。§21.2 的交互、§21.5–§21.7 的菜单相关表述已随之改写；三档皮肤、默认 `follow`、本地持久化、DSH 主题跟随规则、暗黑配色与对比度要求不变。
>
> **v1.5 图标修订 2（用户要求「图标换成dsh一样的，增加全局规则：如果dsh已有的功能，必须优先参考dsh的，不要自己造」）**：皮肤图标改用 DSH「设置 → 外观」的官方图标组件 `IconLightOutlineMedium` / `IconDarkOutlineMedium` / `IconFollowsystemOutlineMedium`（`@deepseek-ai/dsh-client-ui-primitives`），视觉与 DSH 设置内的三个图标一致；`follow` 对应 DSH 的「跟随系统」显示器图标，**取代上一版自绘的日月合并图标**。同时把「DSH 已有能力优先复用」写入全局规则（`~/.dsh/skills/dsh-native-first/SKILL.md`、`~/.dsh/AGENTS.md`）与本 PRD §0.2。

### 21.1 三档皮肤、默认值与跟随规则

待办的皮肤是**待办自己的显示偏好**，不等同于 DSH 的全局主题设置。待办只读取 DSH 的主题并跟随，绝不调用 `ctx.theme.setTheme()`，也不写 DSH 的设置文件。

| 内部值 | 中文文案 | English | 生效的明暗 | 是否随 DSH 改变 |
|---|---|---|---|---|
| `follow` | `跟随 DSH` | `Follow DSH` | 取 DSH 当前生效主题的 `active.colorScheme`（`light` 或 `dark`） | 是，实时 |
| `light` | `浅色` | `Light` | 固定浅色（§21.4 浅色沿用现有外观） | 否 |
| `dark` | `深色` | `Dark` | 固定深色（§21.4 暗黑令牌） | 否 |

- **默认值是 `follow`**：没有存过值、值非法、或 `localStorage` 不可用时，都按 `follow` 处理，且不得抛错阻断待办加载。
- **本地持久化**：键名 `dsh.todo.skin.mode`，只接受 `follow` / `light` / `dark` 三个值；保存在浏览器 `localStorage`，不写任务 `state.json`、不随任务同步、不传给 Host。清掉该键或换一个没有该键的浏览器配置后回到 `follow`。
- **与 DSH 的唯一事实来源同步**：DSH 客户端主题服务 `theme`（`dsh-client-ui-theme`）已把真实主题解析成不可变快照并持续发布。待办按官方插件契约接入：
  - 依赖声明：插件 Cordis `inject` 加 `theme`，`package.json` 的 `dsh.client.inject` 加 `@deepseek-ai/dsh-client-ui-theme`；不能只在 render 里碰运气读可选全局。
  - 组件通过 DSH 注入的 slot 全局标准 prop `useTheme(s => s.active.colorScheme)` 读取**已解析的明暗**；只在解析值变化时更新 UI。由 renderer 管理的主题订阅负责初值与后续同步，不手写第二套主题状态、不轮询、不用定时器、不自行监听 OS 媒体查询来代替 DSH，也不从 `body[data-ds-dark-theme]` 猜。仅 `apply` 层需要直接读时才用 `ctx.theme.getTheme()`；若采用 `ctx.on('theme/change', …)` 桥接，只允许插件级一个监听并在生命周期结束时退订。
  - **只判断 `active.colorScheme`**，不判断 `preference` 或主题 id。DSH 的 `preference` 可以是 `system`（此时由 OS 决定实际明暗），也可以是注册的自定义主题 id；它们都通过 `active.colorScheme` 正确归到浅/深两种待办皮肤。
  - DSH 从浅→深、深→浅、`system` 下 OS 明暗翻转、换自定义主题、注册表/令牌覆盖层导致解析结果变化时，处于 `follow` 的待办必须**无刷新、即时**跟随；从深切到浅再切回深也必须正确往返。
  - 处于 `light` / `dark` 时，DSH 的主题变化不得覆盖待办已选皮肤，也不得改动已保存的待办选择；当用户之后再选回 `follow`，要立即取 DSH 的当前值（而不是进入跟随前的旧值）。
- **降级**：主题依赖由 DSH 保证；若注入的读取函数缺失、快照非法或抛错，安全落到浅色且不阻断待办加载/操作，不能崩溃或卡在空白。正常 DSH 运行环境不得走降级绕过主题服务。
- **互不影响**：切换待办皮肤只改待办自有界面的外观；不改变 DSH 外壳、其他插件、任务内容、筛选、展开/折叠、当前工作区/设备、打开的对话/提醒/确认框、正在输入的文字、草稿或键盘焦点。不产生 `/state` 请求，不产生 toast。

### 21.2 切换器的入口、外观与交互

**入口覆盖**：每一个待办自有界面都有同一个切换器，且共享同一份皮肤状态：

1. 左侧菜单「待办」主页面（§19）的 `.main-head` 工具区；
2. 浮窗卡片头部 `.fc-head` 的右侧 `.fc-head-actions`（停靠态与 overlay 态同用这一个；窄屏展开 overlay 时也在）；
3. 右侧栏「待办」标签页头部（与浮窗同款的 `.fc-head-actions`）。

DSH 顶栏最左的「待办」开关属于 DSH 的原生顶栏 chrome，**不**加待办皮肤切换器，也不受待办固定浅/深选择影响；它继续按 DSH 原生主题显示（DSH 换肤时它本来就跟随 DSH）。

**触发器（按钮）**：

- 是真实的 `<button type="button">`，沿用所在头部的紧凑图标按钮尺寸与圆角：浮窗/右侧栏 `26×26px`（与 `.expand` 同高，居中、不挤压设备名或已有动作），主页面 `28×28px`（与 `.head-ic` 对齐）；点击热区不小于 `24×24px`。带稳定属性 `data-dsh-todo-skin-switch` 与可读名称；不设置 `tabIndex=-1`，保持普通按钮的 Tab 顺序。**没有下拉菜单 / 弹窗 / 浮层：不设置 `aria-haspopup`、`aria-expanded`，不渲染 `role=menu` / `menuitemradio` / `aria-checked` 或任何选项 DOM。**
- 图标按**已保存的模式**显示，**直接复用 DSH 设置「外观」的三枚官方图标**（`@deepseek-ai/dsh-client-ui-primitives` 的 `IconLightOutlineMedium` / `IconDarkOutlineMedium` / `IconFollowsystemOutlineMedium`，16px、16 viewBox、`stroke-width:1.3`、`fill:none`、`stroke:currentColor`，经 ui-theme 的 `dsw-icon-<glyph>-medium` 图标精灵渲染；不自己另画一套）：
  - `light` → `IconLightOutlineMedium`（glyph `light-outline`，DSH「浅色」的太阳）；
  - `dark` → `IconDarkOutlineMedium`（glyph `dark-outline`，DSH「深色」的月亮）；
  - `follow` → `IconFollowsystemOutlineMedium`（glyph `followsystem-outline`，DSH「跟随系统」的显示器），**无论 DSH 当前生效浅色还是深色都保持这一枚**；
  - 官方组件不可用（单测 / 非 DSH 宿主）时才用内联兜底：路径数据逐字拷贝自 DSH `ICON_ARTWORK` 的 medium 权重（同一 `data-icon` 名、同 16 viewBox / 1.3 线宽、`vector-effect:non-scaling-stroke`），不得改成自创图形；
  - `follow` 当前**生效的浅/深**由根属性、可见外观与可读名称里的 `当前浅色` / `当前深色` 表达，不由图标表达。
- 可读名称 / `title`（随模式与生效明暗即时更新）由“当前状态 + 下一档”组成：
  - 当前状态：`follow` + 浅色 `皮肤：跟随 DSH（当前浅色）`；`follow` + 深色 `皮肤：跟随 DSH（当前深色）`；`light` `皮肤：浅色`；`dark` `皮肤：深色`。English：`Skin: Follow DSH (currently light)` / `Skin: Follow DSH (currently dark)` / `Skin: Light` / `Skin: Dark`。
  - 后缀：中文 `，点击切换到{下一档选项名}`；English ` · Click to switch to {next}`。选项名逐字：`跟随 DSH` / `浅色` / `深色`，English `Follow DSH` / `Light` / `Dark`。例：`皮肤：跟随 DSH（当前浅色），点击切换到深色`、`Skin: Dark · Click to switch to Follow DSH`。
- 静止为透明底 + `--fg-secondary` 图标；hover 用该皮肤的 `--bg-hover`，图标变 `--accent`；键盘焦点有 2px 高对比焦点环。

**点击直接切换（无菜单）**：

- 点击触发器（或聚焦后按 Enter / Space）立即把皮肤切到循环的下一档并持久化（`localStorage` 的 `dsh.todo.skin.mode`），**不弹菜单、不要求二次确认**；所有已挂载入口共享同一 store，在同一轮通知中同步更新图标、可读名称与根属性。不产生 toast 或 `/state` 请求，不清空焦点、输入或草稿；每次点击只有一次 store 通知。
- 循环顺序是「先换外观，再走另一档显式，最后回到跟随 DSH」，保证 DSH 明暗固定时第一下点击一定改变当前可见外观；三档都可达，三下回到起点：
  - DSH 当前为浅色：`follow → dark → light → follow → …`；
  - DSH 当前为深色：`follow → light → dark → follow → …`。
  - 等价规则：`follow` ⟶ 与当前生效明暗相反的显式档；显式档 ≠ 当前 DSH 明暗 ⟶ 当前 DSH 明暗对应的显式档；显式档 = 当前 DSH 明暗 ⟶ `follow`。从“显式档等于 DSH 当前明暗”回到 `follow` 的那一下外观不变，是预期行为（`title` / 可读名称写明下一档）。
- 键盘与焦点：按钮可 Tab 聚焦，Enter / Space 触发与鼠标点击完全相同的切换；点击后焦点留在按钮上（若点之前焦点在别处，不抢夺）。可读名称与 `title` 同步变为新的“当前状态 + 下一档”。没有菜单，也没有焦点陷阱、方向键导航或 Esc 关闭；皮肤切换器**不注册任何 window/document 的 click / keydown 监听**，无监听可泄漏。
- 连续点击（含同一帧内快速激活）始终基于 store 的最新模式推进：用 `getSkinMode()` 取当前模式再算下一档，不重复应用旧模式。点击只调用 `setSkinMode`，不写任何其它 localStorage 键，不写任务数据。

### 21.3 待办自有界面与状态落点

- 皮肤必须从**入口根节点**整体生效，禁止只改 `body` 背景或一两个局部：
  - 原型样式根 `.dsh-todo-proto`（浮窗 `variant:'float'`、右侧栏 `variant:'panel'`，以及仍使用该根的页面变体）同时挂：
    - `data-dsh-todo-skin="light|dark"`：当前**生效**的明暗；
    - `data-dsh-todo-skin-mode="follow|light|dark"`：用户**已保存**的模式；
    - CSS `color-scheme` 对应 `light` / `dark`（原生 input、滚动条随皮肤）。
  - 主页面根 `.dsh-todo-master` 同样挂上述两个属性与 `color-scheme`，加载中/加载失败态也带正确皮肤，不能先闪一帧白底。
  - 浮窗最外层 `.dsh-todo-float`（`.is-docked` / `.is-overlay`）也必须挂生效皮肤属性并持有/继承外层壳令牌：overlay 的底色与阴影画在这一层，而局部变量目前声明在子层 `.dsh-todo-proto`，只标子层会让父壳取不到深色令牌；窄屏 overlay 与停靠态都要验。
  - `TodoPanel` 的加载中/失败早退根 `.dsh-todo-root` 也要挂皮肤属性，并把这段旧样式实际可见的底色、正文/按钮文字和边框在深色下映射到本表（可在该待办自有根内局部覆盖所用别名，禁止改全局令牌）。皮肤为 `dark` 且 DSH 为浅色时，加载到内容、切换设备/重载数据都不得出现宿主白底闪烁。
- 覆盖范围（全部随生效皮肤切换）：主页面的头栏、工作区 tabs、筛选、新建输入、父/子面板、选中/完成/回收站行、进度环与标签、空态插画、设备菜单、toast；浮窗与右侧栏的卡片/外壳、头部与设备菜单、工作区 tabs、汇总环与两行统计、待办/已完成/回收站区、行、勾选框、优先级/铃铛/删除/拖拽柄、删除撤销条、toast、拖拽提示、提醒悬浮提示；所有 `#detailModal` 对话弹窗、提醒设置、到点提醒、清空回收站确认框（含右侧栏的 `.inpanel` 内嵌变体）。
- 浮窗外层 `.dsh-todo-float` / `.is-overlay`、右侧栏 `.dsh-todo-proto-panel` 与 `.right-panel` 的底色必须同皮肤；不能出现“里面深、浮窗外壳或右栏底仍白”的夹层。半透明/渐变/阴影/遮罩/伪元素也要走皮肤令牌。
- **主页面整幅内联 SVG 空态插画**（`MasterEmptyIllustration` 的几十个 `fill/stroke` hex，含整张白色卡片与蓝色高光）必须逐色改为读取皮肤变量或提供等价深色绘制；SVG 父级 `color`/`currentColor` 不会覆盖自身固定 hex，不能只在根上换变量。`#000` 的透明点阵 alpha mask、减淡共用路径不属于可见配色，可保留。其它 `currentColor` 图标、原生 checkbox/datetime 控件、选中/焦点边框、滚动条同理必须实看。
- 不写 `document.body[data-ds-dark-theme]`、不改 DSH 全局 `--dsw-*` 令牌、不注册全局裸选择器；除顶栏原生开关外，不改任何非待办 DOM。固定定位的弹窗/提示虽脱离布局流，也不能逃出皮肤作用域。
- 皮肤更新只改根属性与派生样式；不得用会卸载/重建入口的 key 换肤，不重新拉取 `/state`，不清输入/草稿/撤销计时/展开状态。

### 21.4 两套语义配色（浅色保持原样，深色完整重映射）

**浅色**：`light` 与 `follow` 且 DSH 为浅色时，保持现有原型浅色值、渐变、边框、阴影、状态色与尺寸不变；这次只新增切换器。为支持深色，允许把原有硬编码颜色抽成局部语义变量，但浅色解析值必须等价。焦点、勾选、状态色等已有浅色无障碍规则继续有效。

**深色**：下表是待办自有深色令牌的基线（锚定 DSH 深色 `neutral-bluish` / `deepseek` 色阶：底 `#151517`、抬升面 `#232324`、蓝 `#7aaaff`）。两套样式根各自把下表映射到自己的局部变量；不得直接拿 `--dsw-alias-brand-primary` 当作强调蓝（DSH 深色下该别名近白）。深色只换颜色、边框与阴影，不改字号、字重、圆角、间距、尺寸、布局、图标形状或文案。

| 角色 | 浅色（保持现有各入口值） | 深色基值 |
|---|---|---|
| 主表面 `--bg` | `#ffffff` | `#232324` |
| 页面画布（主页面 `.todo-page`） | 现有浅色渐变 `#f8f9fb → #f3f5f8` + 蓝柔光 | `radial-gradient(720px 340px at 96% -10%, rgba(122,170,255,.10), transparent 68%)` 叠 `linear-gradient(180deg,#1b1b1c 0%,#151517 100%)` |
| 侧栏/嵌套表面 `--bg-sidebar` / `--bg-card` / 主页面面板 | `#f9f9fa` / `#f7f7f8` / `#ffffff` | `#1b1b1c`（主页面两块面板用 `#232324`，1px 边 `rgba(255,255,255,.08)`） |
| hover `--bg-hover` / 选中填充 `--bg-active` | `#f0f1f3` / `#eceef1` 等现有值 | `rgba(255,255,255,.08)` / `#353638` |
| 浮层菜单/弹窗底 `--bg-overlay` | `#ffffff`（原型） | `#2c2c2e` |
| 用户气泡 `--bg-bubble` | `#eef2ff` | `#25324a` |
| 主文字 `--fg` / 次文字 `--fg-secondary` / 说明与占位 `--fg-caption` | `#1d1d1f` / `#6b6f76`（主页面 `#636973`）/ `#9aa0a8`（主页面 `#626a77`） | `#f5f6f7` / `#c7cbd0` / `#a0a7b0` |
| 边线 `--border` / `--border-soft` / 强边 `--border-strong` | `#e6e7ea` / `#eef0f3` / `#d8d9dd` | `#393a3e` / `#2d2e31` / `#51545c` |
| 强调 `--accent` / 加强文字 `--accent-strong` / 浅底 `--accent-soft` | `#4176e6` / `#3362c8` / `#e8efff`（主页面 `#edf3ff`） | `#7aaaff` / `#a7c6ff` / `#20304c` |
| 强调底上的文字/勾 `--on-accent` | 现有 `#ffffff` | `#10141c`（主要按钮、选中的星期/提醒按钮、强调底勾选框等统一用此色，不留硬编码白字） |
| 成功 `--success` / 成功浅底 `--success-soft` | `#22c55e` / `#e6f6ee`（主页面 `#18a058` / `#eaf7ef`） | `#4ed17e` / `#1d3528` |
| 提醒 `--warn` / 浅底 `--warn-soft` | `#f59e0b` / 主页面 `#935900`、`#fff4de` | `#f7ad31` / `#3e2c12`（深色下单独给文字用亮橙，不能沿用深棕 `#935900`） |
| 危险文字/描边 `--danger` / 危险浅底 `--danger-soft` | `#ec1313` / `#fdecec`（主页面 `#dc2626`） | `#ff7474` / `#422020` |
| 危险填充按钮 `--danger-fill` / hover / 其上文字 | `#ec1313` / `#cf3a3f` / `#ffffff` | `#c93d3d` / `#b83232` / `#ffffff`（深色下不能拿亮红 `#ff7474` 当白字按钮底） |
| 进度环：已完成 / 对话中 / 未读(已完成态) / 待回答 / 失败 / 未完成 | `--accent #4176e6` / `--ring-running #8b929b` / `--success #22c55e` / `--warn #f59e0b` / `--danger #ec1313` / `--bg-active #eceef1` | `#7aaaff` / `#a8afb8` / `#4ed17e` / `#f7ad31` / `#ff7474` / `#69717e`（未完成段必须与底有 ≥3:1 的可见差异，不再复用近黑的 hover 底） |
| 环旁计数文字 | `--ring-left-text` 等现有值 | 未完成 `#b8c0ca`、对话中 `#a8afb8`；未读绿/待回答橙/失败红用本表对应状态色 |
| 勾选完成底 | `#e2e4e7` / 主页面 `#6b7381` 等现有值 | 用 `--accent` 填充 + `--on-accent` 勾，或等价的 ≥ 4.5:1 高对比组合；深色下勾必须清楚可见，不能白勾配浅灰底 |
| 深色提示/吐司底与文字 | 现有 `#1d1d1f` + `#ffffff`（注意 `--bg-card` 等仍按浅色） | `--tooltip-bg:#353638` / `--tooltip-fg:#f5f6f7`；浮窗 toast、拖拽提示、提醒 tooltip、智能提示统一高对比 |
| 强调底 hover | 现有 `#3566d4` 等 | 强调填充 hover `#96bcff`（仍配 `--on-accent`）；浅底链接/hover 用 `--accent-strong` |
| 卡/弹窗阴影与遮罩 | 现有 rgba 阴影、遮罩 | 深色阴影 `0 2px 12px rgba(0,0,0,.38),0 1px 2px rgba(0,0,0,.28)`；主页面卡阴影 `0 1px 2px rgba(0,0,0,.25),0 12px 28px rgba(0,0,0,.30)`；弹窗遮罩 `rgba(0,0,0,.60)` |

**硬编码颜色的处理**：原 CSS 中直接写死的 `#fff`、`#f0f1f3`、`#e2e4e7`、`#fdecec`、`#c7d7ff`、`#1d1d1f`、`#3566d4`、`#cf3a3f`、`#eef2ff`、渐变里的 `#fff`、以及主页面大量 `#f2f4f7/#f6f7fa/#f8f9fb/#eef0f4/#929aa6/#606773/#adb4bf/#c7cdd7/#6b7381/#193a76/#cfd8e8/...` 都必须纳入皮肤令牌或深色规则；不能只在根上换 `--bg/--fg` 就宣称完成。另须处理旧 `CSS` 在右栏 `.dsh-todo-proto.dsh-todo-proto-panel` 上后注入的 `background:#fff`（其优先级压过先注入的 `PROTO_CSS` 底），以及 `--accent`/`--danger` 同时承担“深底上的亮文字”和“白字实心按钮底”两种角色的冲突（拆分前景、实心填充、hover、其上文字角色）。浅色保持原视觉，深色逐项有对应色。`--dsw-alias-*` 只可用于本来就跟随 DSH 原生 chrome 的元素（如顶栏开关、原生状态图标），不能作为待办固定皮肤的深色来源。

### 21.5 生命周期、性能与响应

- **订阅有界**：DSH 的 slot 主题 Hook 由 renderer 管理，每个已挂载待办入口按 React 生命周期订阅/释放；待办自己的皮肤模式用一个模块级外部 store + `useSyncExternalStore`，所有入口共用同一稳定快照。禁止每按钮渲染或每秒轮询去注册主题监听；若额外写 `theme/change` 桥接，一个插件 fiber 只能有一份。入口卸载、插件卸载/`ctx.effect` 清理时必须取消其拥有的监听；**皮肤切换器是无菜单、无本地 state 的普通按钮，不注册任何 window/document 的 click / keydown 监听**，不存在菜单监听的清理遗漏。
- **事件路径短**：DSH 发布解析后的明暗 → `follow` 时计算生效皮肤 → 仅结果变化时更新根属性/可读名称（图标只随保存模式变化：`follow` 恒为 DSH 的跟随系统图标，DSH 明暗变化不换图标）并通知其它入口；显式 `light/dark` 下解析值变化也不得改变根属性或任务内容（由官方 Hook 引起的局部重绘可以，但 DOM 皮肤结果稳定）。不重建任务 store、不重新挂载面板、不发网络请求、不写 `localStorage`（除非用户自己点了皮肤按钮）。
- **预算**：点击皮肤按钮到根 `data-dsh-todo-skin` 与所有入口的图标/可读名称更新为同一同步任务内；单次皮肤切换的同步 JS 处理 ≤ 16ms；连续 20 次 DSH 明暗变化后最终生效值必须等于最后一次 DSH `active.colorScheme` 的解析结果；重复点击皮肤按钮与挂卸入口后，插件拥有的监听计数保持基线（不新增全局监听），无无限重绘或控制台报错。
- **稳定**：皮肤 store 的 `getSnapshot` 在未变化时返回同一引用，更新只通知一次；无无限重绘或控制台报错。切换器不持有菜单/展开本地 state，点击只调用共享 store 的 `setSkinMode`，不写任务数据。

### 21.6 无障碍与文案

- 文案逐字：中文 `皮肤`、`跟随 DSH`、`浅色`、`深色` 以及 §21.2 的触发器可读名称；English 对应 `Skin`、`Follow DSH`、`Light`、`Dark` 及可读名称。两套字典都必须有，不能回落成 key 或英文混进中文。
- 触发器是真正的 button，可 Tab 聚焦、Enter/Space 激活；点击直接切换，无菜单、无焦点陷阱、无需方向键导航或 Esc 关闭。可读名称随模式和 DSH 生效明暗更新，包含当前状态与下一档（例：“皮肤：跟随 DSH（当前深色），点击切换到浅色”），读屏可知道当前是跟随、显式浅色还是显式深色以及点击会发生什么。
- 不再有菜单选中态或 `aria-checked` / 勾选图标；当前模式由图标形状与可读名称里的当前状态共同表达，不只靠颜色：`follow` 为 DSH 跟随系统（显示器）图标 +（`当前浅色` / `当前深色`）；`light` 为 DSH 太阳 + `皮肤：浅色`；`dark` 为 DSH 月亮 + `皮肤：深色`；English 对应 `Skin: Follow DSH (currently light/dark)` / `Skin: Light` / `Skin: Dark`。
- 深色文字对比度：正常文本在其所在表面上 ≥ 4.5:1；由本表可算得：主文字 `#f5f6f7` 对 `#232324` ≈ 14.5:1，次文字 `#c7cbd0` ≈ 9.6:1，说明 `#a0a7b0` ≈ 6.5:1，强调文字 `#7aaaff` ≈ 6.8:1，成功 `#4ed17e` ≈ 8.0:1，提醒 `#f7ad31` ≈ 8.2:1，危险文字 `#ff7474` ≈ 6.0:1；强调按钮 `#10141c` 对 `#7aaaff` ≈ 7.9:1；危险按钮白字对 `#c93d3d` ≈ 5.0:1。不得用 `#935900` 等只适合浅底的深色当深色文字。
- 非文本对比：进度环各段（尤其未完成段）、焦点环、输入边框/勾选框边界、皮肤按钮的 hover/focus 态在深色下相对相邻底色 ≥ 3:1 或有不依赖颜色的形状/文字冗余（焦点环加粗、完成态有勾）。`prefers-reduced-motion` 下不加动画；缩放文字/窄宽度下 26/28px 按钮尺寸保持不变，不挤占设备名或其他头部动作。

### 21.7 验收表（全部 must；与旧表叠加，不替代旧验收）

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| S-F1 | 功能 | 新环境打开待办；分别让 DSH 生效主题为浅、深、`system` 且 OS 深/浅、自定义深色/浅色主题 | 无存储时选中 `跟随 DSH`；待办根属性、可见外观与可读名称里的当前浅/深等于 DSH `active.colorScheme` 解析值，不看 `preference`/id；`follow` 图标始终是 DSH 跟随系统（显示器）图标（不随解析出的浅/深变成太阳或月亮）；三枚图标与 DSH 设置「外观」的官方图标一致 |
| S-F2 | 功能 | 保持 `follow`，连续制造 DSH `theme/change`：浅→深→浅、`system` 下 OS 翻转、自定义主题、注册/覆盖层变化 | 每次事件后所有已挂载待办入口无刷新同步；往返正确，不丢任务/焦点/草稿；不写 DSH 设置；整个过程中 `follow` 图标保持 DSH 跟随系统图标不变，仅根属性/外观/可读名称的当前浅深更新 |
| S-F3 | 功能 | DSH 固定在浅色，点击皮肤图标进入待办 `深色`；再让 DSH 浅→深→浅；随后点击到 `浅色`、再回 `跟随 DSH` | 选深后待办保持深、DSH 怎么变都不覆盖；选浅后保持浅；回到跟随时立即采用 DSH 那一刻的值并恢复 DSH 跟随系统图标。`data-dsh-todo-skin-mode` 与按钮可读名称始终等于已保存模式 |
| S-F4 | 功能 | 三入口逐一直接点击皮肤图标：主页头部、浮窗停靠、浮窗窄 overlay、右侧栏；各走完三档循环 | 每处都有且仅有一个 26/28px 触发器；**一次点击立即切到下一档，绝不出现菜单/弹窗/选项 DOM，也不弹二次确认**；点击后所有已挂载入口同一轮更新、焦点留按钮、无 toast、无 `/state` 写请求；三档均可到达，三下回到起点；图标映射正确：`follow` = DSH `followsystem-outline`（跟随系统）、`light` = DSH `light-outline`（太阳）、`dark` = DSH `dark-outline`（月亮） |
| S-F5 | 功能 | 选 `深色` 后重新挂载/刷新页面；写入非法值/模拟 `localStorage` 抛错；清除键 | 重启保持用户选择；非法或不可读写不抛错并按 `follow`；清除键回 `follow`，任务数据完全不受影响 |
| S-F6 | 功能 | 深色下打开/操作：主页面的设备菜单、筛选、四 tab、输入、选中/完成/回收站行、空态；浮窗/右栏的 tabs/设备菜单、三区、子任务、删除撤销条、对话弹窗、提醒设置、到点提醒、确认框、toast、hover 提示 | 所有表面都处于深色语义配色，不用切回浅色才能看清；功能与浅色相同，弹窗层级、滚动、裁切正常 |
| S-A1 | 审美 | 对照 §21.4，以真实渲染的 computed style / 截图逐表面检查浅→深→浅 | 浅色与基线等价、仅新增切换器；深色主表面为 `#232324`/画布深色渐变，文字、边线、状态色、阴影均符合表；无白底卡片、白边、浅蓝大面积底、硬编码白字白勾或白色 placeholder 残留 |
| S-A2 | 审美 | 看三入口触发器（浅/深各一次，含 280px overlay 与右侧栏边界）并逐次点击 | 图标居中不挤设备名/其他动作；`follow` 显示 DSH「跟随系统」显示器图标、显式浅/深分别显示 DSH「浅色」太阳与「深色」月亮（三枚均为 DSH 官方 `*-outline-medium` 组件、16px、1.3px 线性、与 DSH 设置内视觉一致）；点击时无任何菜单/弹层/布局位移；hover/focus 态清晰，圆角/尺寸与同头部其他图标按钮一致。DSH 顶栏原生开关保持原生外观 |
| S-A3 | 审美 | 深色下看汇总环、两行统计、勾选/优先级/状态图标、提醒/危险按钮、选中 tab/行 | 六段环从已完成起顺序与浅色一致且六色可区分（未完成段可见）；勾和状态色明亮可辨；提醒为亮橙、危险为亮红文字/较深红按钮；选中项是深蓝底 + 亮蓝文字；字重/布局未变 |
| S-P1 | 性能 | 统计主题/皮肤订阅与全局监听，连续点击 20 次并测同步处理；挂卸入口与插件后再触发事件 | 主题订阅随已挂载入口有界且卸载后归零（插件自建 `theme/change` 桥接若有则恒 ≤1），皮肤切换不新增任何 window/document 的 click/keydown 监听；单次切换 p95 ≤ 16ms；20 次后最终皮肤等于最后事件，无无限重绘/控制台错误、无 `/state` 请求 |
| S-X1 | 无障碍 | 键盘走完：Tab 到触发器→Enter/Space 直接切换→再 Tab 离开；鼠标逐次点击循环 | 点击 / Enter / Space 立即切换且焦点留在按钮；无 `aria-haspopup/expanded`、无 `role=menu/menuitemradio/aria-checked`；`aria-label` / `title` 含当前状态与下一档，并随模式和生效明暗更新；无全局 Esc 拦截，浮窗/设备菜单/弹窗原有键盘行为不变 |
| S-X2 | 无障碍 | 深色实测文字/背景对比度（计算样式与表值）及非文本可见性 | 所有正文/小字/占位/状态文字 ≥ 4.5:1；环、焦点环、勾选框、皮肤按钮 hover/focus ≥ 3:1 或有等价形状冗余；减少动态效果下无动画；无仅颜色传达的状态 |
| S-X3 | 无障碍 | 浅色回归：三入口触发器可聚焦、焦点环可见、热区达标、对话/提醒原键盘行为不变 | 浅色既有功能/对比度不回退；新控件有可见 `:focus-visible`（≈2px 强调色），可读名称与 tooltip 正确；目标 ≥ 24×24px |

> 验收证据以实际运行/真实 DOM+CSS 计算值为准；仅用正则检查“存在某个颜色字符串”不算完成。浅色旧原型没有暗黑截图，深色按 §21.4 的语义表和四维实测判定。

---

## 22. AI 标题与子任务（新增）

> 用户要求：「如果用户修改了对话的标题，或者是用户创建的任务标题，则不再进行AI修改标题，但可以增加子任务等处理」。
> 经确认：**范围是待办任务标题**；本轮**新增 AI 标题 / 子任务能力**（此前 §20 是纯规则、无模型调用）。

### 22.1 标题归属 `titleSource`

- 每个任务节点（根与子任务）可带 `titleSource`，取值：`user`（用户手动创建/修改过标题）、`auto`（自动关联按用户消息原文创建，§30）、`ai`（模型生成/改写过）。
- **用户锁**：`titleSource === 'user'` 的标题只读。缺省/未知 `titleSource` 的既存数据也一律按用户锁处理（保守，不猜旧数据来源）。
- 只有 `auto` / `ai` 的标题允许模型再次改写；模型写入后 `titleSource='ai'`。
- 自动关联新建的会话根任务（`applyChatMessage`）与它按规则追加的子任务 `titleSource='auto'`；已有根只有在标题为空/「新任务」且未被用户锁时才用消息原文补齐并把 `titleSource` 置 `auto`。
- 客户端所有真正改字的手动入口都把节点标 `titleSource='user'`：顶部/主页面新建任务、新建子任务、双击改名提交（Enter / 失焦）、对话弹窗里的子任务改名、对话弹窗新建的子任务与被用户改名后新建的会话任务。**只是打开编辑又原样失焦（值未变）不升级用户锁。**
- `normalizeNode` 白名单保留 `titleSource ∈ {user, auto, ai}`，其余值丢弃（回落到缺省 = 用户锁）。拖拽/折叠/提醒/回收站等不改变该字段。
- **用户锁只锁「标题文字」**：任何其它自动处理（追加原话、按规则/模型新增子任务等）照常进行。

### 22.2 触发与模型调用

- 触发点仍是 Host 的 `agent/inbox/inserted` 且 `autoLink` 开启。先同步入规则链路（建/找会话根、追加 `conv`、补规则子任务、给空标题的新根填消息原文）并落盘、**不等待也不阻塞** agent 主循环；随后异步触发一次 AI 归纳。
- 无意义用户消息（纯空白/零宽字符、仅标点/符号/空白/控制字符或 emoji、去首尾标点空白后大小写不敏感精确命中纯应答词表）由 `isMeaninglessUserMessage` 静默跳过：不建根/子任务、不追加 `conv`、不触发 AI 调用、不写 `aiFailures`，`GET /api/dsh-todo/state` 保持不变；「修一下」「继续」等短指令照常建任务，不额外调模型。
- 模型路由：优先该会话最近一次 `requestHeader().config` 的 `provider`/`model`；没有时取 `agentDefaultModel.currentSelection()`。二者都没有则不调用模型。
- 路由时序：`agent/inbox/inserted` 可能早于 `request/header` 写入；首次取不到路由时延迟 400ms 重试一次 `sessions.get(sessionId).requestHeader()`，仍无路由才放弃并记录 `no-route`。定时器在路由重试、新消息或插件卸载时清理；后续每条真实用户消息仍自动重试。
- 请求：`ctx.llm.prepareCall({provider, model, maxTokens: 320})` → `prepared.stream(...)`，`purpose:'dsh-todo-auto'`，带 `sessionId`，system 用 `TODO_AI_SYSTEM_PROMPT`，尽量选该模型最低 reasoning effort。**不写会话日志、不改 DSH 会话标题、不进主对话上下文**。
- 模型输入是一段限长 JSON：`currentTitle`、`titleLocked`、`existingSubtasks`（root 全部子孙标题，去重前最多 60 条）、`newMessage`（≤4000 字）、`recentUserMessages`（最近 6 条用户消息，每条 ≤600 字）。不含工具结果、assistant 消息或文件。
- 系统提示要求只返回一个 JSON 对象：`{"title": string|null, "subtasks": string[]}`；`titleLocked=true` 时 `title` 必须 `null`；否则**始终**输出简洁标题（约 8 词或 16 个 CJK 字，与消息同语言、纯文本、无引号或装饰性标点），明确禁止原样复述过长 `currentTitle` 或多行原文；`subtasks` 只列新消息里明确要求、且不在 `existingSubtasks` 里的 0–5 条。
- 超时 20 秒；同一 session 只保留一个在飞请求：新消息到来先 abort 上一个，迟到的旧结果还要通过 token 校验才会被采用。插件卸载/停用时 abort 所有在飞请求并清理计时器（`ctx.effect`）。

### 22.3 应用结果（安全闸）

- 应用前按 `sessionId`（+ `rootId`）在**最新** state 里重新定位根任务；找不到（被删除）就丢弃结果，不复活。
- **标题**：仅当 `!isTitleLocked(root)`（`titleSource` 为 `auto`/`ai`）且新标题非空、与当前不同才写入；锁定的标题即便模型给了 title 也原样保留。写入后 `titleSource='ai'`。
- **子任务**：只追加，不删除/改名/改勾选/改优先级/改层级。与 root 的现有子树标题去重（trim 后忽略大小写）；每次最多 8 条、每条 ≤120 字符；清理列表前缀（`- ` `1. ` 等）与首尾引号/换行。新节点 `{done:false, open:true, prio:0, subs:[], titleSource:'ai'}`。与规则拆解同名的子任务因去重不会重复。
- 解析失败 / 空输出 / finish 不是 `stop` / 超时 / 取消 / 模型不可用 / 抛错 → 静默丢弃 AI 部分，保留规则链路结果，无 toast、不影响 agent 主流程；按原因码 `no-llm` / `no-route` / `timeout` / `aborted` / `finish-not-stop` / `invalid-json` / `empty-result` / `request-error` 写入有界内存 `aiFailures`（上限 50 条，按 sessionId 记录 `{reason, at, attempts}`，成功后清除），并输出 `console.warn('[dsh-todo] ai-title skipped: <reason> session=<id>')`（不含用户正文）。下一条真实用户消息自动重新触发。
- 输出清洗：文本先取 `text-delta` 累加（无 delta 时回退 `block-end` 的 text 块），剥 ```json 围栏或首尾多余文字再 JSON.parse；非对象/非法 JSON → 视为失败；标题 ≤120 字，每条子任务 ≤120 字，一次最多 8 条。

### 22.4 非目标

- 不读取/不写入 DSH 自带的会话列表标题（session-title，由官方 `dsh-session-title` 服务管理，用户重命名会钉住；不属本轮）。
- 不让模型删除、重排、完成/取消任务，也不改优先级、提醒或消息记录。
- 不对没有 `sessionId` 的手动任务按内容猜归属关系；它们不会被 AI 链路碰到（标题依旧受保护）。
- 不新增设置项/按钮：AI 归纳与自动关联共用同一个开关（`autoLink`）。

### 22.5 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| AI-1 | 功能 | 自动关联开、新会话发「发布页改版↵- 对齐文案」，模型返回 `{"title":"发布页改版上线","subtasks":["回归测试"]}` | 规则立即建根（`auto`）；随后根标题=「发布页改版上线」且 `titleSource:'ai'`；子任务=「对齐文案」「回归测试」；无重复根；同一 session 再次发消息仍是同一根 |
| AI-2 | 功能 | 用户双击改名（或对话弹窗子任务改名）并提交；再发消息，模型仍返回新 title + 新 subtasks | 标题保持用户值、`titleSource:'user'`；新子任务仍被加上 |
| AI-3 | 功能 | 打开编辑后不改字直接失焦；再发消息 | `titleSource` 不被改成 `user`；仍可由模型改写（auto/ai 才可改） |
| AI-4 | 功能 | 旧数据（缺 `titleSource`）收到模型结果 | 标题不改（等价用户锁）；仍可新增子任务 |
| AI-5 | 功能 | 模型返回非法 JSON / 空 / max-tokens / 超时 / 无路由 / 请求抛错 | 不崩、无 toast；规则标题与规则子任务保持；不发第二次请求 |
| AI-6 | 功能 | 上一条消息的模型请求未完成时又来一条消息 | 旧请求被 abort，旧结果迟到也不落盘（token 校验） |
| AI-7 | 功能 | 模型返回与现有/子孙同名的子任务、与当前相同的 title | 不产生多余节点；相同 title 不把 `titleSource` 升级为 `ai` |
| AI-8 | 功能 | 模型请求期间用户删除该任务 | 结果丢弃，任务不复活 |
| AI-9 | 功能 | 自动关联关闭；或没有可用的模型路由 | 不发起模型调用；规则行为与之前一致 |
| AI-10 | 功能 | 用户手动新建任务、子任务与对话新建的会话 | 标题带 `titleSource:'user'`；可被规则/模型只加子任务，不能被改标题 |
| AI-11 | 功能 | 模型一次给出 30 条子任务、500 字标题 | 只取前 8 条；标题/子任务每条截到 120 字；既有子任务的标题/勾选/优先级/层级完全不变 |
| AI-12 | 性能 | 在 `agent/inbox/inserted` 里先落规则结果，再异步调模型 | 事件处理不等模型（模型 20s 也不阻塞主对话）；卸载时 abort 在飞请求、清理计时器，不泄漏 |
| AI-13 | 功能 | 手动任务（无 sessionId）与 DSH 会话标题 | 手动任务不被 AI 链路触碰；DSH 会话列表标题不被改变 |
| AI-14 | 无障碍 | 本功能无新增可见控件；改名后标题文本仍可被读屏读到 | 既有标题编辑/读屏/键盘行为不回退 |
| AI-15 | 功能 | 自动关联后发长段/多行原文（如 338 字），模型返回约 16 汉字标题 | 规则结果先落盘；根标题精简为 ≤24 汉字且 `titleSource='ai'`；`sourceText` 与 `conv[0].text` 仍为完整原文；无重复根/子任务；DSH 会话标题不变 |
| AI-16 | 功能 | 发送空白/纯标点或 emoji/纯应答词（含尾随标点与大小写变体） | 静默跳过，不建任务、不追加 `conv`、辅助模型调用 0 次、`GET /api/dsh-todo/state` 与发送前一致；「修一下」「继续」照常建任务 |

验证：`node --test test/*.test.mjs`（`test/ai.test.mjs` 覆盖 AI-1~AI-12、AI-15/AI-16 的纯函数与带假 llm 的 Host 集成用例，含失败原因码、路由延迟重试与每条消息最多 1 次 `maxTokens: 320` 辅助请求；`test/client.test.mjs` 覆盖 AI-2/AI-3 的 `titleSource='user'` 客户端行为）。`node ~/.dsh/skills/dsh-plugin-framework/check-framework.mjs .` 必须全 PASS。

---

## 23. 会话输入框上方待办条（v1.7 新增）

> 用户要求：对应任务的对话的输入框上方显示当前单条待办任务和勾选按钮，右侧显示任务数量、右侧操作图标组等原有逻辑；如果当前对话用户又发起了对话，则恢复原来的对话为未完成状态，再建一个子任务供勾选。
> 本节是 v1.7 的新增事实来源；与 §20.3 的「同会话后续消息按列表行拆子任务」冲突处，以本节的「后续消息只加 1 条首行子任务」为准。

### 23.1 位置、数据与视觉

- **位置**：Client 注册 DSH 官方 `conversation.input.dock`（list，session 作用域），id `dsh-todo-dock`、order 30，位于官方 todo / queue dock 之后、原生输入框正上方。只有当前 `sessionId` 能关联到根任务（跨全部 device / project 的 `roots` 里 `root.sessionId === sessionId`）才渲染；否则返回空。
- **宽度**沿用官方 TodoPanel 的公式：`100% - 2×--dsh-composer-side-clearance - 4×--dsh-composer-dock-inset`，`max-width` 同公式减掉 `--dsh-composer-card-max-width`；不自己发明容器宽度。
- **主题**：只读 DSH 官方 token（`--dsw-alias-bg-base`、`--dsw-alias-label-primary/tertiary`、`--dsw-alias-border-l3`、`--dsw-alias-brand-primary`、`--dsw-alias-state-*`、`--dsw-specific-bubble`、`--dsw-elevation-panel` 等），并在未定义时给 fallback；不切变量、不写 DSH 全局样式。**无外描边**：`--dsw-elevation-stroke-color: transparent` 后 `box-shadow: var(--dsw-elevation-panel)`，只保留极淡投影。
- **进度背景**：已完成段 = DSH 用户消息气泡底色 `var(--dsw-specific-bubble, #eef2ff)`；未完成段 = 卡片底（浅色为白）透明露出。背景横向渐变从圆角卡片的一边铺到另一边：卡片 padding 0 + `overflow:hidden` 裁圆角；头行自身 `padding:11px 14px 11px 6px`（42px 行高），上下不留白。已完成段用 `background-image` 纯色层 + `background-size: var(--p,0%) 100%`，`transition:background-size` 同 DSH 动效令牌（0.3s / `--ds-ease-in-out`），避免 Chromium 渐变色标不插值导致的瞬间跳变。
- **行布局（左→右）**：有子任务才显示的展开/收起箭头（真 button；19px 命中区用 -4px margin 回收成 11px 占位，左内边距 6px，和浮窗 `.ft-ghead` 的 6px / 8px 间距一致）→ 16px 勾选框 → 13px/20px/500 标题（单行省略）→ 右侧任务数量（默认）或操作图标组（hover / focus-within）。**不显示勾选前的状态图标**（无 spinner / 圆点 / st-icon）。
- **数量与图标组**：右侧 `done/total`（`subStatsOf(root)`）；hover / focus-within 时数量让位给原有操作图标组：＋ 添加子任务、优先级（0→3→2→1→0）、提醒铃铛、删除。优先级颜色 3 红 / 2 橙 / 1 蓝与树一致，完成态勾选框同树样式。默认只看得到数量；图标仅 opacity 0、仍可命中点击且可 Tab 聚焦，focus-within 时显示；计数层 `pointer-events:none`，不得遮挡右侧图标。优先级多个竖条用横向 `inline-flex` 排列，不换行、不堆叠。
- **子任务列表**（仅展开时）：卡片内、头行下方，`border-top` 分隔，左缩进 39px，**子任务勾选框 x = 父级标题左缘 = 父级勾选框后 22px**（与浮窗同构），最大 200px 高可滚动。每行是勾选按钮（真 button，`aria-pressed`，读屏「标记完成/取消完成：标题」）+ 普通标题文本；已完成的划线置灰。列表 = `dockSubsOf(root)`，与 `subStatsOf(root)` 的统计对象完全一致（含嵌套；shared 根按 tree 同样规则跳过不计的直接子级）。

### 23.2 交互

- **勾选**：根 / 子任务勾选按钮翻转 `done`，计数 / 进度 / 待办树 / 汇总同步。根勾选后待办条仍在（划线灰、可取消）。子任务**只能点勾选按钮**才勾选；标题不是按钮，无 onClick。
- **展开/收起**：默认收起；每个会话各自记住展开 state；箭头 `aria-expanded` 同步；无子任务（0/0）不显示箭头、无列表。
- **双击编辑**：根标题、子任务标题都能原地编辑（input 自动聚焦并全选；`aria-label=任务标题`）。
  - Enter / 失焦保存（trim）；Esc 取消。文本真的变化才写 `titleSource='user'`（沿用 §22 的标题锁）；保存后待办条与待办树同步。只编辑标题，不影响完成态。
  - **子任务标题编辑时按 Enter**（非 pending）：保存当前标题后，在当前子任务之后插入 **1 条**空子任务（`__pendingAdd`，占位「新任务」）并聚焦它的输入框；Esc 会移除此未保存的 pending。
  - **父级（根任务）标题编辑时按 Enter**：保存根标题后展开列表、在根 `subs` 末尾追加 1 条空子任务并聚焦编辑；Esc 不新增；失焦只保存不新增。
- **点击「＋」**：给根 `subs` 追加 1 条空子任务，自动展开并聚焦编辑；失焦时空标题则移除，有文字则提交；Enter 提交（不再追加空节点）。
- **优先级 / 提醒 / 删除**：优先级循环写 `prio`；铃铛打开共用的提醒弹窗（浮窗未挂载时先打开浮窗，TodoPanel 消费 pending 请求后调用 `openRemind`）；删除把节点移入该 workspace 的 `trash`，根被删后待办条消失，并在会话底部显示 5 秒撤销提示（「任务已被删除：<label>」+ 倒计时 + 「撤销」按钮，portal 到 body，不随待办条卸载）。点撤销按原 index 还原并提示「已恢复」；5 秒后提示消失，任务仍留在回收站。
- **新消息规则（Host，§20 的 `applyChatMessage` 更新）**：
  - 已有该 `sessionId` 的根：追加 `conv`；`root.done = false`；`root.subs.push({ title: parsed.title, done:false, open:true, prio:0, subs:[], titleSource:'auto' })`，其中 `parsed.title` 是 `splitUserMessage` 的首个非空行（去 # / 序号 / 列表符号，≤500 字）。**每次后续用户消息都只加 1 条这样的子任务**，不再按消息里的列表行拆多条；已有子任务全部保留。
  - 全新会话的第一条消息：仍按原规则建根 `root.title=parsed.title` 并把 `parsed.subs` 拆成子任务。
  - §22 的 AI 标题 / 子任务链路保持；AI 仍可在该子任务之后追加自己的 subtasks，不改用户锁定的标题。

### 23.3 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| D-1 | 功能 | 在当前会话（已关联根任务）看原生输入框正上方；再切到无根任务的会话 | 有根任务的会话在 `conversation.input.dock` 显示 1 条待办条：根标题、勾选按钮、右侧 `done/total`；无根任务会话不渲染任何节点。`cordis_inspect` 可见 slot `conversation.input.dock` 上 id `dsh-todo-dock` order 30 active。 |
| D-2 | 功能 | 点根/子任务勾选按钮；点根作废前后 | `done` 翻转；计数和进度背景立即同步、待办树/汇总同步；根完成后待办条仍显示且划线，可再点取消。子任务标题没有 onClick，点标题不改变 done；只有勾选按钮切换。 |
| D-3 | 功能 | 有子任务与无子任务的根分别看箭头 | 有子任务：箭头显示（aria-expanded=false），点击展开 `dockSubsOf(root)` 的列表（数量=count 分母）、再点收起；无子任务：不渲染箭头和列表。 |
| D-4 | 功能 | 双击根标题改名→Enter；Esc；再改名→失焦 | 根标题保存并同步待办树；changed 时 `titleSource='user'`。Enter 会新增 1 条空子任务、展开并聚焦其输入框；Esc 取消不新增；失焦只保存。子任务标题双击→Enter 保存后在其后新增 1 条同级空子任务；Esc 取消 / 移除 pending；失焦保存。 |
| D-5 | 功能 | hover/聚焦待办条，看数量与图标组；点＋；点优先级；点删除 | 默认只见数量；hover/focus-within 时 icon 组出现（＋ / 优先级 / 铃铛 / 删除）且数量隐藏，四个图标均可点击；＋ 追加空子任务、展开并聚焦；prio 0→3→2→1→0；删除进 workspace.trash、待办条消失并出现 5 秒撤销提示，点撤销按原 index 还原；5 秒后提示消失、任务仍在回收站。 |
| D-6 | 功能 | 既有根已勾选完成 → 在同一会话再发一条用户消息 | `applyChatMessage` 后 root.done=false；只在 root.subs 末尾加 **1 条**子任务，title = 消息首个非空行（去 # / 列表符号）；已有子任务保留；不按列表行拆多条；新会话首条仍按原规则拆 `parsed.subs`。 |
| D-7 | 审美 | 浅色下看待办条 vs 用户消息气泡、浮窗任务行；开关外描边、上下留白 | 外圈无描边（只有淡投影）；已完成进度段背景色 = 用户消息气泡 `--dsw-specific-bubble` 的实际 computed 值；未完成段 = 卡片底；渐变四边与卡片边界重合（卡片 padding 0 / 行圆角 0）；左内边距 6px、箭头到勾选框 8px（= 浮窗实测）；子任务勾选框在父级勾选框之后 22px 并与父级标题对齐；无勾选前状态图标。 |
| D-8 | 性能 / 无障碍 | 展开/收起/勾选/保存后看 DOM；Tab 顺序；读屏名称 | 不用额外轮询/定时器；状态走既有 store；按钮都是真 `<button>` 且可 Tab；aria-label 含操作 + 标题、aria-pressed / aria-expanded 同步；编辑 input 有可读名称；焦点在 Esc/取消后不丢。 |
| D-9 | 回归 | §20 新会话自动建根、§22 AI 标题/子任务、原浮窗/侧栏/主页面既有测试 | `node --test test/*.test.mjs` 全过；`check-framework.mjs` 全 PASS；真实 DSH 中展开/收起、勾选根/子任务、双击编辑、Enter 新增 + Esc 取消、＋ 新增 + Esc 取消均可复现且最终状态可还原。 |

验证：`test/dock.test.mjs` 覆盖 D-1~D-5、D-7 的纯函数/组件与 CSS 断言；`test/host.test.mjs` 覆盖 D-6；真实 DSH 桌面 UI 通过可访问性树与 `~/.dsh/dsh-todo/state.json` 独立复验。

## 24. 任务点击打开 DSH 原版 AI 对话弹窗（v1.8 新增）

> 用户要求：「点击任务后，打开AI对话的功能，并支持填写任务标题进对话框，然后对话框要使用dsh的原版完全进行实现弹窗版」。
> 经确认：弹窗外壳用 DSH 官方 `Modal`，内部内容用 DSH 官方 `conversation.content` 工厂渲染真正的原生对话；任务标题写入 DSH 原生输入框草稿；优先复用任务已有会话，没有则新建。
> 后续要求：「点击任务时，若未创建对话的，则把标题填入新的会话输入框，如果已经发出去过了，就不再填写对应的任务标题到输入框中」。即标题只作为**空白会话**的起始提示：一旦该会话已经发送过用户消息（DSH `SessionSnapshot.blank === false`，或事件窗口已有 `user/message` / `turn/start` / `assistant/message` / `turn/end`），再次点击任务只复用并展示原对话，不写标题草稿。
> **§26 已撤销「写入任务标题草稿」**：点击任务标题不再向官方输入框填入任何内容；其余弹窗与会话复用机制不变。
> 本节取代 §12 中「单击标题打开本地 `#detailModal` 气泡弹窗」的行为；提醒、到点提醒、清空回收站确认框仍是原弹窗。

### 24.1 DSH 已有能力复用（事实来源）

- 弹窗外壳：`@deepseek-ai/dsh-client-ui-primitives` 的官方 `Modal`（`headless: true`，保留 body portal、遮罩、焦点陷阱、Tab 循环、Escape 关闭、返回焦点、`aria-modal`/`aria-label`）。不自己画遮罩或对话框焦点逻辑。
- 对话内容：官方 `conversation.content` Factory（`dsh-client-ui-conversation`），通过 `SessionProvider session={reference}` 绑定一个 `ctx.sessions.retain()` 得到的 `SessionReference`，再由 `renderFactorySlot('conversation.content', { variant:'embedded', phase:'active', hero:false, headline, onWorkspaceSelected }, { slots: { views: AiConvChatOnlyView, widthControls: AiConvNoWidthControls } })` 渲染。**必须用 `embedded` 变体**：它的 `.embeddedBody` 规则让输入框座位 `position:sticky; bottom:0` 浮在弹窗底部、宽度按弹窗列收窄（`main` 变体的 sticky 规则只挂在主页面 `.root` 上，弹窗内不生效）。**固定 `phase:'active', hero:false`**：空白任务会话也直接显示底部浮动输入框，不显示居中的新建会话 Hero。消息流、Lexical 原生输入框、模型选择、工具调用、官方会话待办条全部为 DSH 原版实现，**不复制任何气泡/输入框/假回复代码**。
- 工作区与会话：`ctx.workspaces.list`（权威 DSH 工作区列表）、`ctx.uiWorkspace.connectWorkspace()`（新建或复用空白会话）、`ctx.sessions.retain()` + `binding.ready` + `ctx.sessions.scope(sid).get('conversation').input.for(scope)`（`focus`，不再 `setDraft`）、`ctx.uiWorkspace.openSession()`（在主对话打开）。Client 半部模块 `inject` 声明 `['slots', 'locale', 'theme', 'sessions', 'workspaces', 'uiWorkspace']`，`package.json` 的 `dsh.client.inject` 补齐对应官方包。

### 24.2 入口与会话绑定

- 入口：浮窗 / 右侧栏的标题单击（保留 240ms 双击保护）、左侧「待办」主页面任务行的对话气泡（`rm-chat`），统一调用 `openAiConv(node)`；双击标题仍是原地改名。
- `openAiConv(node)`：按 `locateAcross` 定位任务所属设备/工作区，切 `activeDeviceId` / `activeProjectId`，展开祖先、标已读，然后发布请求 `{ nodeId, title, sessionId, dshWorkspaceId, dshCwd }`。
- **会话复用**：
  - 任务已有 `sessionId` → `ctx.sessions.retain(sessionId, { source:'controllerOperation' })`，等待 `binding.ready`；若该会话已失效则回退到新建。
  - 任务没有 `sessionId` → 用 `dshWorkspaceId`（找不到则按 `dshCwd` 匹配，再回退到官方列表第一个工作区）调用 `ctx.uiWorkspace.connectWorkspace(workspaceId)` 得到 `sid`，`retain(sid)`，并把 `sid` 写回待办节点的 `sessionId`（避免首条消息触发自动关联时重复建根）。
- **输入框**：`await binding.ready` 后不向官方输入框写入任何内容（见 §26），只调用官方 `input.focus()` 把键盘交还原生输入框。
- 生命周期：弹窗关闭或切换会话时 `reference.release()`；组件卸载时释放；`phase` / `hero` 按官方 `conversationPhase` 口径由 `useSession` / `useConversation` / `useSessions` 计算。
- 弹窗头部显示任务标题、「在主对话打开」（`ctx.uiWorkspace.openSession(sid)` 并关闭弹窗）、「关闭」（官方 Modal 的 `closeLabel`）。
- **先显示、后补全历史（原生打开速度）**：`ctx.sessions.retain(sessionId, { source:'controllerOperation', facets:{ conversation:true } })` 必须声明 `conversation` facet，否则官方 `UiConversation` 汇编器不跟随会话事件流、原生消息区空白。`binding.ready`（尾部一页就绪，与 DSH 原生切换会话同一条路径）后**立即挂载** `SessionProvider` / `conversation.content`，不等待历史分页；随后在后台调用官方 `session.loadThrough(0)`（一次合并 prepend 的跳转加载器）把剩余页补全，`loadThrough` 不可用或被占用时回退到 `loadOlder()` / `consumeOlder()` 循环直到 `hasMore === false`（最多 80 页，出错或修订号不前进时停止；弹窗关闭/切换后立即停止）。弹窗内用 CSS 隐藏官方 `[data-chat-history]` 控件（`.dsh-todo-ai-conv [data-chat-history]{display:none}`），所以不出现「加载更早」按钮，历史在后台补齐后自然可见。空会话没有历史页可加载，不触发分页请求。`binding.ready` 后还会在 `ref` 挂载后的 effect 里调用官方 `input.focus()` 把键盘交还原生输入框（`setDraft` 在 ready 后即执行，输入框挂载前 `focus()` 为 no-op）。

### 24.3 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| C-1 | 功能 | 单击浮窗/右侧栏任一任务标题，或左侧待办页任务行的对话气泡 | 打开官方 Modal 弹窗，内部为 DSH 原生对话（轮次导航、原生输入框、官方会话待办条），无自定义本地气泡弹窗；Esc / 遮罩 / 关闭按钮均可关闭 |
| C-1b | 审美 / 功能 | 打开有历史/空白的任务弹窗，向上滚动对话记录 | 输入框始终浮动（sticky）在弹窗底部（滚动历史时位置不变，`data-conversation-variant="embedded"`）；空白会话也是底部输入框，不出现居中的新建会话 Hero |
| C-2 | 功能 | 单击有 `sessionId` **但尚未发送过消息**的任务 | 直接复用该 DSH 空白会话；弹窗原生输入框预填任务标题并聚焦（关闭未发送即清除），不新建会话 |
| C-2b | 功能 | 单击有 `sessionId` 且**已发送过消息**的任务（如「点击皮肤图标要直接切换不需要弹窗选择」） | 直接复用该 DSH 会话并展示原消息历史；原生输入框保持原样，不新建会话 |
| C-3 | 功能 | 单击无 `sessionId` 的任务（如「帮我把插件推送到远程仓库，并发布0.0.0版本」） | 在任务所属工作区新建空白 DSH 会话，弹窗原生输入框预填任务标题并聚焦（§26 关闭未发送即清除草稿）；待办节点不写 `sessionId`，只写 `pendingDialogSession`（§29） |
| C-3b | 功能 / 性能 | 单击有多轮历史的会话任务（如「点击皮肤图标要直接切换不需要弹窗选择」） | `binding.ready` 后立即挂载原生对话（首屏只等尾部一页，与 DSH 原生打开同速），随后后台补齐全部原版历史（含全部用户轮次与助手回复）；全程不出现「加载更早」（`[data-chat-history]` 被弹窗 CSS 隐藏）；`retain` 带 `facets:{conversation:true}`；后台加载不阻塞输入框聚焦 |
| C-4 | 功能 | 在弹窗原生输入框直接发送消息，或点「在主对话打开」 | 走 DSH 原生发送链路（自动关联按 §23 更新同一根任务），或切到主对话显示该空白会话并关闭弹窗（随后解绑） |
| C-5 | 架构 / 无障碍 | 检查 Client 模块 inject 与弹窗 DOM | `['slots','locale','theme','sessions','workspaces','uiWorkspace']` 声明完整；弹窗为 `role=dialog` + `aria-modal=true` + `aria-label=任务标题`，焦点陷阱与返回焦点来自官方 Modal；无 `cannot get property ... without inject` |
| C-6 | 回归 | `node --test test/*.test.mjs`、`check-framework.mjs .`，以及真实 DSH 中双击改名、提醒弹窗、浮窗待办条勾选 | 109+ 测试全过、框架 21 PASS；既有功能不回退 |

验证：`test/ai-conv.test.mjs` 覆盖 C-1~C-3 的官方 Modal/SessionProvider/工厂调用、空白会话不填入标题、会话复用/新建及回写；`test/client.test.mjs` 覆盖入口切换与 `apply` 注册；真实 DSH 桌面 UI 通过可访问性树读取 `AXApplicationDialog`、`AXTextArea` 与 `~/.dsh/dsh-todo/state.json` 独立复验。

## 25. 待办浮窗：固定边框 + 高度只跟随对话框（v1.9 新增）

> 用户要求：「滚动待办浮窗时，不要把上下边框都跟着滚动，要显示固定的边框」「待办浮窗的高度只要跟着对话框变动，不需要跟对话框上面的其他的组件进行变动」。

### 25.1 规格

- **固定边框**：浮窗外壳 `.dsh-todo-float`（docked / overlay 同用）是固定画框：`box-sizing:border-box; overflow:hidden`，停靠态的 `background / border / border-radius / box-shadow` 都画在这一层；内层 `.dsh-todo-proto` 是唯一的纵向滚动容器（`flex:1 1 auto; min-height:0; overflow-y:auto; overscroll-behavior:contain`）。`.float-card` 在浮窗内不再画边框/圆角/阴影，随内容滚动的只有卡片内容，上下左右边框始终可见。
- **拖拽自动滚动**目标同步改为内层 `.dsh-todo-proto`（右侧栏仍为 `.rp-body`）。
- **高度只跟随对话框（活动会话）**：活动会话（官方 `data-content-phase="active"`）里，浮窗底边锚定原生输入框卡片 `[data-composer-card]` 的顶边（`bottom = cardRect.top - 12`），不再使用 `--dsh-composer-height`（那是整个 composer seat 的高度，包含输入框上方 dock 行）。composer 卡片不存在时才回退到旧 seat 公式。
- **新会话页面（hero / settling）按会话页面高度**：新会话 / 空白会话时官方把输入框渲染成居中的 Hero，草稿变高会让卡片顶边上移；此时浮窗**不锚定输入框卡片**，底边按会话页面高度计算（`bottom = ar.top + 12 + viewportHeight - 24`），高度不随输入框草稿行数变化。判断依据是 `[data-conversation-content]` 的 `data-content-phase ∈ {hero, settling}`（官方 `ConversationMainPanel` 派生：`hero` = 没有 session 或 session 仍 blank）。
- 对话框上方其它组件（待办条 `.dsh-todo-dock` 展开/收起、队列 dock 等）增高时，浮窗高度不变；活动会话里原生输入框卡片自身增高（多行草稿、附件等）时，浮窗底边随之上移、高度缩小。宽/窄停靠门限与顶部位置规则不变。

### 25.2 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| E-1 | 功能 | 浮窗内容溢出时滚动 | `.dsh-todo-float` 外框 bounds 不随滚动变化；滚动只发生在 `.dsh-todo-proto` 内，四边框固定可见 |
| E-2 | 功能 | 在有关联待办条的会话展开/收起输入框上方待办条；再把原生输入框写多行 | 待办条展开/收起不改变浮窗高度；输入框卡片变高时浮窗底边跟其上移、高度缩小；浮窗底边距输入框卡片顶边 12px |
| E-2b | 功能 | 新会话 / 空白会话页面（Hero 输入框居中）里把草稿写成多行 | 浮窗高度不随输入框卡片高度变化；底边按会话页面高度算（`页面顶 + 12 + viewportHeight - 24`），与草稿行数无关；一旦发送首条消息进入活动会话，恢复锚定输入框卡片 |
| E-3 | 审美 | 浅色/深色停靠态与 overlay | 浮窗视觉与旧版一致（边框色/圆角/阴影不变），滚动时边框不消失 |
| E-4 | 回归 | `node --test test/client.test.mjs`、`check-framework.mjs .` | client 50/50 全过、框架 21 PASS；`test/ai-conv.test.mjs` 的 2 个预填断言为既有失败，不属本轮浮窗范围 |

验证：`test/client.test.mjs` 覆盖 E-1/E-2/E-2b（滚动容器与固定边框的 CSS 断言、`measureFloatLayout` 在 active 只跟随 composer 卡片、seat 高度变化不影响 maxHeight、hero 按页面高度且草稿卡片顶边变化不影响 maxHeight、切回 active 重新锚定）；真实 DSH 桌面 UI 通过可访问性树 bounds 独立复验（滚动前后外框 bounds 不变、内容位移；活动会话浮窗底边 = 输入框卡片顶边 − 12）。

## 26. 不填官方新会话输入框 + 官方新会话独立建父级任务（v1.10 新增）

> 用户要求：「点击任务标题填入新会话时，不要对官方的发起新会话页面的输入框进行填入任何内容，同时官方的发起新会话页面的输入框进行对话的，必须新建父级任务，不能在上次打开的会话的任务下新建子任务」。
> 本节取代 §24 中「把任务标题写入原生输入框草稿」的规定。

### 26.1 根因与规格

- DSH 官方 `uiWorkspace.startSession()` → `connectBlank()` 会复用工作区内已有的空白会话；§24 点击任务标题时用 `connectWorkspace()` 产生的空白会话并把 `sessionId` 回写任务，随后用户转去官方「发起新会话」页面输入时，命中的仍是同一个空白会话，`applyChatMessage` 因此把新需求当成该任务的后续消息，追加成子任务。
- **官方新会话输入框不填、弹窗草稿可填**：`TodoAiConvDialog` 仅对**未发送过消息的空白任务会话**调用 `input.setDraft(title)` 把任务标题填入弹窗自己的原生输入框；弹窗未发送即关闭（含「在主对话打开」）时立即 `input.setDraft('')` 清除该草稿，确保官方「发起新会话」页面的输入框始终为空；已发送过消息的会话不写也不清草稿。
- **空白会话不写任务关联（§29 收窄）**：弹窗打开空白会话时只写临时握手 `state.pendingDialogSession`，不写根的 `sessionId`；弹窗关闭时清除握手。只有首条用户消息真正发出后，Host 才把 `sessionId` 写回任务。已发送过消息的会话保持 `sessionId` 绑定，后续消息仍按 §23 更新同一根。
- **Host 兜底**：`normalizeNode` 保留 `dialogLinked`；`applyChatMessage` 命中 `sessionId` 对应根时，若 `dialogLinked !== true` 且根尚无 `conv` 消息（空白会话的首条用户消息），判定为官方新会话复用，先删除旧根的 `sessionId` 再新建父级任务；`dialogLinked === true` 时按弹窗发送更新同一根并清除该标记。

### 26.2 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| F-1 | 功能 | 单击空白/新建会话的任务标题，先看弹窗输入框；未发送直接关闭或点「在主对话打开」，再看官方输入框 | 弹窗输入框预填任务标题并聚焦；关闭后草稿被清空，官方「发起新会话」输入框保持为空；已发送会话不预填 |
| F-2 | 功能 | 单击无 `sessionId` 的任务打开弹窗后不发送直接关闭，再在官方「发起新会话」页面输入新需求并发送 | 自动关联**新建父级任务**（`title` = 新需求首行），上次打开的任务 `sessionId` 已解绑、没有新增子任务、没有新消息写入其 `conv` |
| F-3 | 功能 | 单击任务打开弹窗并在弹窗内直接发送消息 | `dialogLinked:true` 生效，自动关联更新同一根任务（无重复根），随后 `dialogLinked` 被清除；关闭弹窗后 `sessionId` 保留 |
| F-4 | 回归 | 同一已发送会话继续在官方对话发消息；`node --test test/*.test.mjs`、`check-framework.mjs .` | 后续消息仍按 §23 只追加 1 条子任务并恢复根为未完成；122+ 测试全过、框架 21 PASS |

验证：`test/ai-conv.test.mjs` 覆盖 F-1/F-2/F-3 的 `setDraft` 零调用、空白会话关闭解绑与已发送会话保绑；`test/host.test.mjs` 覆盖 F-2/F-3/F-4 的 `dialogLinked` 规范化与 Host 兜底。

## 27. 新会话页面不在输入框上方显示待办条（v1.11 新增）

> 用户要求：「新会话页面，输入框上面不能显示待办」。经确认：空白 / 新会话（Hero）页面输入框上方不显示待办条；已有关联任务的会话保持现状。

### 27.1 规格

- **根因**：`conversation.input.dock` 的待办条只要当前 `sessionId` 关联到根任务就渲染。§24 点击无 `sessionId` 的任务会新建空白 DSH 会话并把 `sessionId` 回写任务，于是该空白会话仍处 Hero 页时，待办条错误地出现在居中输入框上方。
- **判据**：`TodoDock` 通过 session 作用域 slot 的官方 `useSession` 读取 `SessionSnapshot`。DSH 在首条被接受的用户消息前保持 `blank === true` 且不再回空，故以 `blank === true && !promptAttempted && !awaitingFirstTurn` 为「新会话页面」判据（`isNewSessionPage`）：命中则待办条返回空、不渲染任何节点。无 snapshot 时按原行为渲染（fail-safe）。
- **恢复**：发出首条消息（`blank === false`）或消息在途（`promptAttempted` / `awaitingFirstTurn`）时，已关联任务的会话恢复显示待办条，交互与视觉不变。
- **不改动**：浮窗、右侧栏、左侧主页面、AI 对话弹窗及 Host 自动关联逻辑均不受影响；待办条自身的勾选/编辑/展开等（§23）在活动会话里保持原样。

### 27.2 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| G-1 | 功能 | 在官方「发起新会话」页面（Hero 输入框居中）查看输入框上方 | 即使该空白会话因点击任务回写了 `sessionId`，也不渲染任何待办条节点 |
| G-2 | 功能 | 在该新会话发出首条消息后查看 | 会话进入活动态，已关联任务的会话输入框上方恢复显示待办条 |
| G-3 | 功能 | `isNewSessionPage` 单元判据 | `blank:true` 且无在途消息 → 隐藏；`blank:false` 或 `promptAttempted`/`awaitingFirstTurn` → 不隐藏；无 snapshot → 不隐藏 |
| G-4 | 回归 | `node --test test/*.test.mjs`、`check-framework.mjs .` | 124 测试全过、框架 21 PASS；§23/§24/§25/§26 既有行为不回退 |

验证：`test/dock.test.mjs` 覆盖 G-1/G-2/G-3（向 `TodoDock` 注入 `useSession` 快照断言隐藏/显示，以及 `isNewSessionPage` 判据）；真实 DSH 桌面 UI 通过可访问性树确认 Hero 页无待办条、首条消息后该会话待办条出现。

## 28. 待办浮窗：列表独立滚动，添加输入框吸顶在「待办」内（v1.12 新增，v1.14 修订）

> 用户要求：「待办浮窗内的列表要超出滚动，不包括添加输入框，避免整个浮窗都滚动」。
> 本节收窄 §25「内层 `.dsh-todo-proto` 是唯一纵向滚动容器」：浮窗内改为专用列表容器滚动，浮窗整块内容不再一起滚动。
> 后续用户要求：「填写任务回车应该要放进待办里面的顶部，而不是在外面」——添加输入框从 `.float-card` 直属子节点移回 `.ft-active-list` 最上面（「待办」区头之下、任务之上），并以 `position:sticky;top:0` 吸顶，兼顾滚动时可见与语义归属。

### 28.1 规格

- **固定区**：`.dsh-todo-float`（固定画框）→ `.dsh-todo-proto`（`display:flex; flex-direction:column; overflow:hidden`）→ `.float-card`（同为 flex 列、`overflow:hidden`）。card 内 `.fc-head`、`.ws-tabs-row`、`.ts-summary` 均 `flex:none`，滚动时始终停在原位。
- **滚动区**：新增 `.float-list`（`flex:1 1 auto; min-height:0; overflow-y:auto; overflow-x:hidden; overscroll-behavior:contain`），只包 `.ft-active`、`.ft-done`、`.ft-trash` 三个任务区；撤销条 `.undo-wrap` 留在 `.float-list` 之后并固定在浮窗底部。
- **添加输入框**：`.add-task` 位于 `.ft-active-list` 最上面（「待办」区头之下，与右侧栏一致），浮窗下追加 `position:sticky;top:0;z-index:4;background:var(--bg)`；滚动任务列表时吸顶保持可见，回车新增仍 `unshift` 到待办顶部；折叠「待办」分区时随分区内容一起收起。
- **拖拽自动滚动**：浮窗分支的目标由 `.dsh-todo-proto` 改为 `.float-list`；右侧栏仍为 `.rp-body`，右侧栏 DOM 与 CSS 不变（添加输入框仍在 `.ft-active-list` 内）。
- **高度联动不变**：§25 的浮窗底边锚定（active 跟 `[data-composer-card]` 顶边 − 12；hero/settling 按会话页面高度）与停靠/overlay 门限不变。

### 28.2 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| L-1 | 功能 | 任务多于浮窗可容纳高度时，在列表区滚动 | 仅 `.float-list` 纵向滚动；`.dsh-todo-float` 外框 bounds、`.fc-head`、`.ws-tabs-row`、`.ts-summary`、`.undo-wrap` 的 y 坐标均不变；`.add-task` 吸顶在「待办」区头下方保持可见 |
| L-2 | 功能 | 滚动列表时输入任务并回车 | 添加输入框仍可见、可输入、回车添加生效，新任务插到待办第一条；折叠「待办」分区时输入框随该分区一起收起 |
| L-3 | 功能 | 在浮窗内拖动任务到列表上下边缘 | 拖拽自动滚动作用于 `.float-list`；右侧栏拖拽自动滚动仍作用于 `.rp-body` |
| L-4 | 回归 | `node --test test/*.test.mjs`、`check-framework.mjs .` | 133+ 测试全过、框架 21 PASS；浮窗与右侧栏添加输入框均在 `.ft-active-list` 最上面 |

验证：`test/client.test.mjs` 检查 `.float-list` 为唯一滚动容器、`.fc-head`/`.ws-tabs-row`/`.ts-summary` 固定区 `flex:none`、`.add-task` `position:sticky;top:0`、浮窗/右侧栏真实 vnode 树结构中 `.add-task` 均为 `.ft-active-list` 首子节点、拖拽自动滚动目标；真实 DSH 桌面 UI 通过可访问性树 bounds 独立复验。

## 29. 未发送过的弹窗任务会话不关联，只在发出后关联（v1.13 新增）

> 用户要求：「这个‘帮我把插件推送到远程仓库，并发布0.0.0版本’任务并没发送过会话记录，但是打开对话弹窗会显示关联的对话历史，是否为之前新会话关联了弹窗的任务导致，帮我排查其他会话是否有类似的历史遗留问题，未发送过的弹窗任务会话，不要关联新会话，只有发出去了才能开始关联」。

### 29.1 根因与规格

- **历史遗留**：旧版点击任务标题即 `connectWorkspace()` 建空白会话并回写 `root.sessionId`，即使从未在弹窗发送。之后官方「发起新会话」复用该空白会话时，`agent/inbox/inserted` → `applyChatMessage` 按 `sessionId` 把别的会话消息追加入该任务，弹窗因此显示与任务无关的对话历史。
- **临时握手**：`TodoAiConvDialog` 打开无 `sessionId` 的任务时，只写 `state.pendingDialogSession = { sessionId, nodeId }`，**不写 `root.sessionId`**；弹窗关闭或切工作区时清除握手。`normalizeState` 保留 `pendingDialogSession`。
- **发出才关联**：Host `applyChatMessage` 收到首条用户消息时，若 `pendingDialogSession.sessionId === sessionId`，才把 `sessionId` 写回对应任务根并消费握手，随后按 §23 更新同一根；无握手则按全新会话新建父级任务。旧 `dialogLinked` 兜底仍保留用于历史状态。
- **历史数据排查**：对 `~/.dsh/dsh-todo/state.json` 全部 20 个根与其 `session.v4.jsonl.zstd` 真实用户消息逐条比对，发现 5 个遗留异常（详见验收 L-5），其中 4 个属于「未发送却已写入 `sessionId`」或「同会话重复引用」。清除这些遗留 `sessionId` 即可让弹窗不再显示无关历史；不涉及删除用户任务或 `conv` 原文。

### 29.2 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| M-1 | 功能 | 单击无 `sessionId` 的任务打开对话弹窗（未发送） | `root.sessionId` 保持未定义，只写 `pendingDialogSession`；输入框为空；关闭弹窗后握手清除、任务仍无 `sessionId` |
| M-2 | 功能 | 上述未发送状态下在官方「发起新会话」输入并发送 | 无握手且无根引用该空白 `sessionId`，自动关联**新建父级任务**，不落到上次点击的任务下 |
| M-3 | 功能 | 在弹窗内发出第一条消息 | Host 消费 `pendingDialogSession`，把 `sessionId` 写回点击的任务并更新同一根（无重复根）；随后同一会话继续发消息仍按 §23 更新同一根 |
| M-4 | 回归 | `node --test test/*.test.mjs`、`check-framework.mjs .` | 127+ 测试全过、框架 21 PASS；§23/§24/§25/§26/§27/§28 不回退 |
| M-5 | 功能 | 排查并修正历史遗留 | 已备份 `state.json` 并把 `tmxvyje8xnsdotd`、`tmxyuld7d56n9jv` 解绑，将 `session-60b3d5d8-…`（首条真实消息「滚动待办浮窗时…」）归位到 `tmxyu8xqnnh3tp6`；`session-848b6829-…` 只保留 `tmxyu8ytsscvjoc`；所有 `sessionId` 不再重复；`tmxusfu5lh92teb` 的会话历史早于任务标题，待用户决定是否解绑 |

验证：`test/ai-conv.test.mjs` 覆盖 M-1/M-2 的 `pendingDialogSession` 与 `sessionId` 零写入；`test/host.test.mjs` 覆盖 M-2/M-3 的 `pendingDialogSession` 规范化、首条消息绑定、无关会话忽略与旧 `dialogLinked` 兜底；历史数据通过解压 `session.v4.jsonl.zstd` 的真实 `user/message` 与 `state.json` 交叉比对独立复验。

## 30. 换行消息不拆分任务 + 对话弹窗待办置顶（v1.14 新增）

> 用户要求：「换行的任务时一起的不要分开创建，任务标题支持换行即可；然后对话框的待办要放在最上面，不要影响官方的组件」。

### 30.1 规格

- **一条消息一个任务**：`splitUserMessage` 不再按换行/列表符号拆父任务与子任务，而是把整条用户消息（去首尾空行、逐行 trim、保留内部换行，最长 500 字）作为单个任务的 `title`；`subs` 恒为空。新会话首条消息建一个多行标题父级根；后续每条用户消息（包括多行）在根下追加 1 条多行标题子任务，`conv` 与 `sourceText` 仍记录完整原文。该多行完整标题由规则层先落盘（`titleSource:'auto'`），随后按 §22 由 AI 异步精简为约 16 汉字的待办标题（`titleSource:'ai'`）；用户锁定的标题与 `sourceText`/`conv` 原文不受影响。
- **标题显示换行**：`MULTILINE_CSS` 统一给浮窗/右侧栏/主页面/待办条/弹窗标题加 `white-space:pre-wrap; overflow-wrap:anywhere`，紧凑行用 `-webkit-line-clamp` 限 2–3 行，避免单行省略号吞掉换行内容，也不撑破布局。
- **弹窗待办置顶、不动官方组件**：`TodoAiConvDialog` 在头部下方渲染 `TodoDock` 的 `variant:'dialog'` 实例（完整勾选/展开/编辑/优先级/提醒/删除交互，一行紧贴头部、无圆角阴影、底部分隔线）；仅在弹窗 CSS 内隐藏 `conversation.content` 自带槽位渲染的 `.dsh-todo-dock`（`.dsh-todo-ai-conv .dsh-todo-ai-content .dsh-todo-dock{display:none!important}`），官方输入框、消息流与主会话的 `conversation.input.dock` 均不受影响。

### 30.2 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| N-1 | 功能 | 在会话发送多行文本（含 `-` 列表或普通第二行） | 规则层只新建 **1 个**父级任务且 `title` 完整保留换行、无自动子任务；按 §22 AI 异步把 `auto`/`ai` 根标题精简为 ≤24 汉字（`titleSource:'ai'`），`sourceText` 与 `conv[0].text` 仍完整保留换行原文；后续再发多行消息只追加 1 条多行标题子任务 |
| N-2 | 审美 | 在浮窗、右侧栏、待办主页面、待办条与弹窗中查看多行标题 | 换行可见（`white-space:pre-wrap`），长文本限行不撑破行高 |
| N-3 | 功能 | 打开任务对话弹窗查看待办位置；再查看主对话官方输入框上方与官方组件 | 弹窗的待办位于头部下方最顶部；弹窗内官方槽位待办条不重复显示；主会话与官方消息流/输入框不变 |
| N-4 | 回归 | `node --test test/*.test.mjs`、`check-framework.mjs .` | 128+ 测试全过、框架 21 PASS；§23/§24/§26/§29 不回退 |

验证：`test/host.test.mjs` 覆盖 N-1 的 `splitUserMessage` 与 `applyChatMessage`；`test/ai-conv.test.mjs` 覆盖 N-3 的弹窗置顶 dock 与官方槽位隐藏 CSS；`MULTILINE_CSS` 覆盖 N-2。

## 31. 过滤 DSH 系统注入的用户角色消息（v1.15 新增）

> 用户要求：「怎么本次会话有这种不相关的英文任务的？」（截图中的 `The user changed the approval policy from "ask the user for approval" to "never ask the user for approval".` 被当成子任务）。

### 31.1 根因与规格

- **根因**：DSH 会把审批权限变更、时间上下文、窗口交互等系统通知写成 `role:'user'` 的 `user/message` 事件并触发 `agent/inbox/inserted`（例如权限变更的 `source.kind === 'user-approval'`，时间上下文的 `source.kind === 'time-context'`）。旧 Host 监听只判断 `role === 'user'` 与文本非空，把这些系统通知也当真实用户提示词建任务/子任务并触发 AI 精炼。
- **过滤**：`agent/inbox/inserted` 仅处理 `message.source.kind === 'user'` 的真实用户提示词；`applyChatMessage` 再对 `<system-reminder>`、`[model changed: ...]`、`The user changed the approval policy from ...`、`A user or an automated program interacted with window ...` 等系统文本做兜底拒绝（不建任务、不建工作区、不写 `conv`）。
- **历史清理**：已从 `state.json` 移除 10 条污染 `conv` 与 3 条污染子任务，备份于 `state.json.bak-sys-*`；真实任务与原始用户消息未动。

### 31.2 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| O-1 | 功能 | 触发审批策略变更、时间上下文等系统注入消息 | 待办树与 `conv` 不新增任何英文系统任务，也不触发 AI 精炼 |
| O-2 | 功能 | 同会话发送真实用户消息 | 正常按 §23/§30 建/更新任务（含多行标题） |
| O-3 | 回归 | `node --test test/*.test.mjs`、`check-framework.mjs .` | 130+ 测试全过、框架 21 PASS |

验证：`test/ai.test.mjs` 覆盖 `user-approval` / `time-context` 来源过滤与真实 `user` 提示词；`test/host.test.mjs` 覆盖 `applyChatMessage` 系统文本兜底。

## 32. 弹窗会话与官方新会话草稿分离（v1.16 新增）

> 用户要求：「怎么点击浮窗的未关联对话任务时，填入了对话框后，关闭后，再点击官方的工作区新建会话时，还会保留上一次的浮窗填入的对话内容？要区分开，不要搞混一起了」。

### 32.1 根因与规格

- **根因**：弹窗用 `ctx.uiWorkspace.connectWorkspace()` 打开空白会话，会复用官方「发起新会话」页面的同一空白会话，并把任务标题写进该会话的原生草稿（持久化在 `localStorage['dsh.conversation.<sessionId>']`）。关闭弹窗时组件先卸载、官方草稿持久化 writer 解绑，`input.setDraft('')` 只改了内存草稿，未写回持久化；官方「新建会话」复用同一空白会话时 `readConversationDraft()` 又读回旧标题。
- **弹窗专用会话**：无 `sessionId` 的任务在弹窗里改用 `ctx.sessions.create({ workspaceId })` 新建**专属会话**（不传 `sessionId` 时 Host 铸造全新会话，不走空白复用；无 `create` 时回退 `connectWorkspace`），不再占用官方新建会话的空白会话。
- **关闭即清空**：`closeDialog` 在组件仍挂载（草稿持久化 writer 仍绑定）时调用 `clearDialogDraft`：`input.setDraft('')` + 同步清 `localStorage['dsh.conversation.<sid>'].draft`；同时 `archiveSession(sid)` 退掉该弹窗专属空白会话，官方「新建会话」不会复用它。
- **保留路径**：点击「在主对话打开」时置 `keepDialogSession`，保留草稿、不归档会话；已发送过消息的会话不清理不归档。
- **未关联状态不变**：空白弹窗会话仍只写 `pendingDialogSession` 握手，首条消息真正发出后 Host 才写 `sessionId`（§29）。

### 32.2 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| P-1 | 功能 | 点击浮窗里未关联对话的任务 → 弹窗输入框预填任务标题 → 关闭（不发送） → 点官方工作区「新建会话」 | 官方新会话输入框为空；官方新建会话是另一个新会话（弹窗专属空白会话已归档） |
| P-2 | 功能 | 关闭未发送后再次点同一任务 | 新开一个弹窗专属空白会话并预填标题；任务仍未写 `sessionId` |
| P-3 | 功能 | 弹窗内发送首条消息 / 点「在主对话打开」 | 发送后 `pendingDialogSession` 生效关联同一根；「在主对话打开」保留草稿且不归档该会话 |
| P-4 | 回归 | `node --test test/*.test.mjs`、`check-framework.mjs .` | 133+ 测试全过、框架 21 PASS；§24/§26/§29/§30 不回退 |

验证：`test/ai-conv.test.mjs` 覆盖 P-1/P-2（`sessions.create({workspaceId})` 新会话、关闭时 `setDraft('')` + 清 localStorage + `archiveSession`）与 P-3（主对话打开保留草稿、已发送会话不清理）。

*END OF PRD*


## 32. 待办主页面头部：自动关联图标与设置入口（v1.16 新增）

> 用户要求：「点击dsh左侧的待办菜单的页面时，待办页面的右上角增加一个设置按钮，同时把自动关联对话并生成待办任务的图标也加上去显示」
>
> 用户澄清：设置按钮打开**待办设置弹窗**（不改 DSH 全局设置）；头部保留现有按钮，顺序为「远程同步(如有) → 皮肤切换 → 自动关联 → 设置 → 布局图标」。

### 32.1 规格

- **头部排布**：仅左侧栏「待办」主页面 `.main-head` 的右侧工具区新增，按上述顺序排在皮肤切换之后、布局图标之前；浮窗 / 右侧栏 / 顶栏原生开关不变。
  - **自动关联按钮** `#mdAutoLinkBtn`：复用浮窗同款 `ProtoAutoLink()`（用户提供的星光 A，`viewBox="0 0 1218 1024"`）；`title` / `aria-label` 为 `自动关联对话并生成任务`；`aria-pressed` 反映 `state.autoLink`。点击切换同一份 Host 持久化 `state.autoLink` 并 toast `autoLinkOn` / `autoLinkOff`，与浮窗、右侧栏、设置弹窗即时同步；开启时 `--accent` 蓝色、关闭时灰色；28×28 与 `.head-ic` / 皮肤按钮对齐。
  - **设置按钮** `#mdSettingsBtn`：复用 DSH 官方 `IconSettingsOutlineMedium`（`@deepseek-ai/dsh-client-ui-primitives`，16 viewBox、1.3px 线性）；官方组件缺失时以内联兜底，两条 path 逐字取自 DSH `ICON_ARTWORK` 的 `settings-outline`。`title` / `aria-label` 为 `待办设置`，`aria-haspopup="dialog"`、`aria-expanded` 随弹窗状态更新。
  - 现有远程 / 服务器 `↻` 同步按钮、皮肤切换按钮、装饰性布局图标保持原样。
- **待办设置弹窗** `#settingsDialog`（`.modal.settings-modal`）：点齿轮打开，`role="dialog"`、`aria-modal="true"`、可读名称「待办设置」。`#settingsCloseBtn`、`完成`、点遮罩、`Esc` 都可关闭；打开时焦点移到关闭按钮。弹窗只读写待办自己的偏好，不调用 DSH 设置，不改 DSH 全局主题。
  - **外观**：三选一「跟随 DSH / 浅色 / 深色」，图标复用 §21 的三枚 DSH 官方皮肤图标，`aria-pressed` 标当前；点击写共享 `skinMode` store（`localStorage` 键 `dsh.todo.skin.mode`），与头部皮肤按钮同一状态。头部皮肤按钮仍按 §21.2 直接循环切换，无下拉菜单。
  - **自动关联**：`role="switch"` + `aria-checked` 显示 `state.autoLink`；点击走同一 `setAutoLink` 持久化开关并 toast，头部图标、浮窗 / 右侧栏按钮即时同步。
  - 弹窗使用待办本地 tokens（`--bg-overlay` / `--border` / `--accent` / `--on-accent` 等），浅色与 `data-dsh-todo-skin="dark"` 均随 §21.4 重映射；不写 DSH 全局令牌。
- **无障碍与响应式**：新按钮可 Tab 聚焦，中英文案齐全（`settings` / `settingsDesc` / `settingsAppearance` / `settingsAppearanceDesc` / `settingsAutoLinkDesc` / `settingsDone`）；`aria-label` / `aria-pressed` / `aria-checked` / `aria-haspopup` / `aria-expanded` 正确；弹窗标题可读、关闭有名称；`Esc` 复用主页面 document keydown，依赖含 `settingsOpen`，随状态清理。不改变 `.main-head` 高度；≤1180px 隐藏整体统计后仍无横向溢出。

### 32.2 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| P-1 | 功能 | 点左侧栏「待办」看主页面右上角 | 现有远程同步（如有）/ 皮肤 / 布局按钮保留；新增星光 A 自动关联与齿轮设置；顺序为 远程同步 → 皮肤 → 自动关联 → 设置 → 布局 |
| P-2 | 功能 | 点头部自动关联图标；再点设置弹窗里的开关 | 两者都切换同一 `state.autoLink` 并 toast；开启/关闭图标颜色变化；`aria-pressed` / `aria-checked` 与浮窗、右侧栏同步；刷新后状态保持 |
| P-3 | 功能 | 点齿轮 → 选 浅色 / 深色 / 跟随 DSH；再关弹窗 | 弹窗打开且 `role=dialog`；三档皮肤即时生效并持久化；头部皮肤图标与设置选中项同步；DSH 全局主题不被改写 |
| P-4 | 审美 | 浅、深两套皮肤看头部与设置弹窗 | 新图标 28×28 与 `.head-ic` / 皮肤按钮对齐；官方齿轮与星光 A 不拉伸；弹窗配色随待办皮肤（含深色）；无横向溢出 |
| P-5 | 功能 | 用 完成 / × / 遮罩 / Esc 关闭弹窗 | 四种方式都能关闭；不改任务、筛选、工作区、输入草稿；焦点回到可操作位置 |
| P-6 | 无障碍 | Tab 走头部与弹窗，读屏读名称与状态 | 新按钮可聚焦且名称明确；`aria-pressed`、`role=switch` + `aria-checked`、`aria-haspopup` + `aria-expanded` 正确；弹窗有可读名称且关闭按钮有名称 |
| P-7 | 回归 | `node --test test/*.test.mjs`、`check-framework.mjs .` | 133+ 测试全过、框架 21 PASS；§19 / §21 / §23 等原有行为不回退 |

验证：`test/client.test.mjs` 覆盖主页面头部顺序、星光 A 按钮与 `aria-pressed`、齿轮按钮与官方图标组件、设置弹窗的外观三档 / 自动关联 switch / 关闭按钮；`node --test test/*.test.mjs` 133 pass，`check-framework.mjs .` 21 PASS。实机截图：`artifacts/master-header-settings/01-master-header.png`、`02-settings-dialog.png`、`03-header-crop.png`（另已实机验证头部与弹窗开关双向同步、深色皮肤、恢复跟随 DSH）。

*END OF PRD*


## 33. 顶部「进行中」岛段、DSH 状态同步与新会话顶栏（v1.17 新增）

> 用户反馈：「如果工作区有在跑任务，怎么顶部没有正常出现进行中的任务？同时待办任务里面也没有显示对应的 dsh 状态；新建对话也要显示顶部的待办图标和进行中的任务。」
> 用户确认：待办状态同步覆盖**所有已关联会话的任务**；顶部沿用已实现的灵动岛样式。

### 33.1 根因与规格

1. **DSH 状态从未接线**：客户端虽然已有 `st-icon`（running 深灰转圈 / done 绿点 / attention 橙点 / failed 红点）和 `summaryOf().runningN`，但从未读取 DSH 会话状态，任务节点 `status` 恒为空，因此行尾状态点、汇总「对话中」、圆环 running 段与顶栏运行数都为 0。
   - Client 注入官方 `@deepseek-ai/dsh-client-ui-session` / `@deepseek-ai/dsh-client-ui-session-status`，在 `ctx.inject(['uiSession', 'uiSession.sessionStatus'])` 中订阅官方 `getSnapshot()` / `subscribe()`（`Map<sessionId, SessionStatus>`，兼容 `{ byId }`）。
   - `deriveDshStatus(entry)` 为**每个会话 / 任务取唯一主状态**：`running === true → running`；`pendingInteraction → attention`（待授权 / 待回答）；`completionFailed → failed`；`completionUnread → done`；其余无状态。一个任务只持有一个状态，不会同时叠加多个。
   - 按 `root.sessionId` 把状态**渲染时浅拷贝叠加**到 `withDevices()` 的结果上（按 `state` 与状态快照身份缓存），覆盖所有设备 / 工作区中已关联会话的根任务；**不写回 `state.json`**，避免与本地保存竞争；状态清空后恢复原始 state 引用。
2. **顶栏岛段：有状态的工作区名 + 该区总数**：`TodoHeaderButton` 的岛段由 `islandSummaryOf(state, t)` 计算：遍历所有设备 / 工作区，按 `sessionId` 去重统计每个工作区中**有主状态的任务数**，为每个总数 > 0 的工作区生成一个 `{ name, count }` 段，渲染为 `工作1区 3｜工作2区 5`；0 状态工作区不出现，顶栏**不拆五态**。任一工作区有状态即点亮官方同款边框光晕。浮窗 / 右侧栏的汇总环、统计行与任务树仍按当前工作区显示；原型见 `artifacts/island-prototype/index.html`（直接列出各工作区不同状态数量与 0 状态行，支持场景切换与轮播）。
3. **新会话（空白 Hero）顶栏**：DSH 在 `blank` 会话隐藏 `conversation.session.header.utilities`（官方「会话面板」开关与插件「待办」按钮都不渲染），但保留 `conversation.header.leading` 与 `[data-conversation-header-corner]`。插件通过 `conversation.header.leading` 官方根作用域槽挂载 `BlankSessionTodoToggle`：仅当主视图会话为 blank 时，用 `createPortal` 把同一个 `TodoHeaderButton` 放进 Hero 顶栏的官方 corner 座位（`order:-1` 排在官方展开按钮前），不遮蔽 / 不替换任何官方控件；会话进入活动态后自动卸载，改由 utilities 座位渲染，避免重复。

### 33.2 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| Q-1 | 功能 | 当前工作区有 DSH 正在跑 / 未读 / 待授权 / 待回答 / 错误的会话，查看对应待办任务 | 岛段显示对应状态数字（多项可并存）；所有带 `sessionId` 的关联根任务行显示 running 深灰转圈 / attention 橙点 / failed 红点 / done 绿点；汇总「对话中」、圆环与顶栏同步；`state.json` 不被状态同步写入 |
| Q-1b | 功能 | 多个工作区同时有状态，且有的工作区无状态 | 顶栏岛段显示 `有状态工作区名 该区总数` 的并列段（如 `工作1区 3｜工作2区 5`）；每个任务只有一个主状态；0 状态工作区不上岛；浮窗 / 右侧栏汇总环始终按当前工作区显示 |
| Q-2 | 功能 | 运行结束后再查看 | 状态点、计数与光晕随之清除，不留陈旧状态 |
| Q-3 | 功能 | 点左侧「新建会话」看空白 Hero 页顶部 | 右上角显示同一枚「待办」按钮与「进行中 N」岛段；官方右侧栏展开按钮仍在；不出现两枚待办按钮 |
| Q-4 | 功能 | 从新会话发出首条消息进入活动态 | 空白页 portal 按钮卸载，utilities 座位按钮接管，位置与岛段连续、无重复 |
| Q-5 | 回归 | `node --test test/*.test.mjs`、`check-framework.mjs .` | 146+ 测试全过、框架 21 PASS；§23 / §27 等待办条与浮窗行为不回退 |

验证：`test/client.test.mjs` 覆盖单主状态映射、浅拷贝叠加与缓存 / 清除、`runningN`、顶栏按工作区总数段与光晕、按 `sessionId` 去重与无状态工作区省略、新会话 corner 复用；`node --test test/*.test.mjs` 147 pass，`check-framework.mjs .` 21 PASS。实机验证：`coderko-todo` 工作区有 1 个运行中会话时，活动会话与新会话顶栏均显示 `coderko-todo 1 · 待办`，汇总显示「对话中 1」；交互原型 `artifacts/island-prototype/index.html` 直接列出各工作区的不同状态数量与 0 状态行，可切换场景 / 轮播体验。

*END OF PRD*

## 34. 原生 Agent 工具 `todo_manage`：在 DSH 对话里直接管理待办（v1.18 新增）

> 用户原话：「待办要开发 mcp 或 skill 能力，给 dsh 对话调用，可以直接使用 dsh 来添加，修改，删除任务，清空任务，切换工作区等」

### 34.1 规格

- **选型**：不另起 MCP server，也不只写 SKILL.md；按 DSH 0.3.0-rc.4 原生 `ctx.tools` 注册一个全局模型可见工具 `todo_manage`（不是模型自己的 `todo_write` 计划清单）。工具定义直接构造 `ToolDefinition`：`name` / `description`（英文，首句说明是用户在 DSH「待办」面板里的任务树）/ `parameters` / `output.schema` / `output.render` / `execute` / `presentCall`；不 import `@deepseek-ai/dsh-tools`，不加任何依赖，不做网络请求。
- **注册与依赖**：`export const inject` 与 `cordis.patch.yml` 都加 `tools`；在 HTTP 路由注册之后用 `ctx.effect(() => ctx.tools.register(tool), 'dsh-todo: agent tool')` 注册；取不到 `tools` 时必须安全跳过（现有 HTTP 测试的 fakeCtx 没有 `tools`）。`presentCall` 返回 `{ card: 'generic', title, kind: 'other', rawInput: args }`，不造新 UI、不做 `presentResult`。
- **参数**：`action`（必填；`list` / `add` / `update` / `delete` / `clear` / `switch_workspace`）、`workspace`（工作区名称或 id；先精确 id 再大小写不敏感名称；重名报错并列出 id；缺省=当前 active）、`id`（update/delete 必填）、`title`（add 必填；trim 后非空且 ≤500 字符，保留内部换行）、`parentId`（add/update；string 或 null）、`prio`（`none` / `low` / `medium` / `high` → 0/1/2/3；update 可设）、`done` / `open`（boolean；update）、`allWorkspaces`（boolean；仅 clear）。每个 action 只接受自己的字段，不适用字段直接报错；参数 JSON Schema 使用 DSH 支持的子集（`type` / `properties` / `required` / `additionalProperties` / `items` / `enum` / `const` / `oneOf` / `description`）。
- **动作**：
  - `list`：只读；返回 active device 的全部工作区（`id` / `name` / `active` / `taskCount` / `trashCount`）及当前或指定工作区的任务树（前序展开：`id` / `title` / `done` / `prio` / `depth` / `parentId`）；`workspace` 只临时查看不切换。输出有界：最多 200 个任务行、渲染文本 ≤16000 字符，超出即停止并返回 `truncated: true` 与说明；不再把整棵 5000 节点树灌进上下文。
  - `add`：在 active/指定工作区末尾加根任务；给了 `parentId` 则加为该父任务的最后一个子任务，并使用**父任务所在工作区**（同时给 `workspace` 时必须与父任务所在工作区一致，否则报错）。新节点 `{ id: newId(), title, done: false, open: true, prio: 0, subs: [], titleSource: 'user' }`，返回新 `id`。空标题 / 超 500 字 / 未知 parent / 无当前工作区 / 跨区冲突都报错且不写盘。
  - `update`：在 active device 内按全局唯一的 `id` 定位；至少给一个 `title` / `done` / `prio` / `open` / `parentId` / `workspace`，否则报错。`title` 写入时设 `titleSource: 'user'`；`parentId` 改挂父级（`null` 移到顶部，追加到末尾）；`workspace` 表示移动到目的工作区（默认移到该区根部；同时给 `parentId` 则挂到目标工作区的该父任务末尾），仅目标父任务存在才可移动。禁止挂到自己或自己的后代（cycle）→ 报错不落盘。`changed` 只列实际变化的字段；全部值相同则不写盘、`changed: []`。
  - `delete`：删除 `id` 对应节点及整棵子树，移入「它所在工作区」的 trash（给了 `workspace` 时必须匹配它所在工作区）：`{ label: node.title || '任务', at: Date.now(), parentId, index, node }` 追加；`parentId` / `index` 按删除前的父级与相对位置记录，可恢复。返回 `deleted`（含子树的节点数）；不是永久删除。
  - `clear`：把当前/指定工作区的所有 roots 逐条按 `index=0..n-1`、`parentId:null` 移入该工作区 trash，`roots` 变 `[]`，既有 trash 保留；`allWorkspaces: true` 时清 active device 的全部工作区（各自 trash，remote device 不动），与 `workspace` 同时给报错；`allWorkspaces` 未给/false 时只清当前或指定工作区，无当前工作区报错。返回 `clearedWorkspaces`（确有 root 被清的工作区数）/ `clearedRoots` / `clearedTasks` 及逐区明细；重复 clear 返回 0 且不写盘；不清空 trash。
  - `switch_workspace`：必填 `workspace`；只在当前 active device 的工作区里找，设 `activeDeviceId`（该 device）与 `activeProjectId` 并保存，返回名称/id；找不到或重名给可读错误并列出可选名称/id。仅切换待办面板的 tab，不改 DSH 会话 cwd（描述里写明）。
- **输出与错误**：`output.schema` 为按 `action` 区分的 `oneOf`（六个分支，`additionalProperties: false`），覆盖 `{ action: 'list', device, workspaces, current, tasks, totalTasks, truncated }`、`{ action: 'add', id, workspaceId, workspaceName, parentId, title }`、`{ action: 'update', id, workspaceId, workspaceName, title, done, open, prio, parentId, changed }`、`{ action: 'delete', id, workspaceId, workspaceName, deleted }`、`{ action: 'clear', clearedWorkspaces, clearedRoots, clearedTasks, workspaces }`、`{ action: 'switch_workspace', workspaceId, workspaceName }`。`output.render` 返回 `[{ type: 'text', text }]`，文本含受影响任务 id / 工作区 / 数量，list 文本带 `id=` 供后续传 id。失败一律 `throw new Error(可读消息)`，不吞错。
- **持久化与原子性**：全部参数与目标校验完成后才 `structuredClone(store.get())` → 修改克隆 → `store.save(next)`；坏请求不落盘，也不会部分写入。所有写入走 `createStore`，沿用 schema 2（`devices → projects → { roots, trash }`）、`newId()` / 现有节点字段，不改名不删已有数据、不另存一份。
- **updatedAt**：`createStore.save` 在 `normalizeState` 后令 `next.updatedAt > max(lastUpdatedAt, 内存 state.updatedAt)`（同毫秒连续保存也严格递增）；Client 的 2 秒轮询只要 `updatedAt` 不同就采纳 host 状态，因此工具改完最迟下一轮轮询刷新 UI。
- **文档**：README FAQ 删掉「还没有 Agent 工具」句，新增「在 DSH 对话里直接管理待办」小节（5 个示例句、同一份 state、2 秒内同步、软删除进回收站、list 上限）；PRD 末尾追加本节。

### 34.2 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| T-1 | 功能 | `list` 后看工作区与任务树；带 `workspace` 查看别的工作区；构造 360 节点 / 500 字标题的大树 | 返回工作区计数与 active 标记、前序任务（id/done/prio/depth/parentId）；`workspace` 不切换 active；完全不写盘；≤200 行、渲染文本 ≤16000 字符、`truncated=true` 并声明截断 |
| T-2 | 功能 | `add` 多行标题 / 空白与 501 字标题 / 带 parentId / 跨区 parentId / 无工作区 | 去首尾空白保留换行；新节点字段齐全且 `titleSource:'user'`、`prio:0`；加到父级末尾或父工作区；坏输入全部可读报错且文件字节不变 |
| T-3 | 功能 | `update` 改名/完成/优先级/展开收起、`parentId` 改挂与置 null、`workspace` 移到别区（含同时给 parentId）、挂自己或后代、无字段 | 字段与 `titleSource:'user'`、prio 0–3 正确；自挂/cycle 报错且不写；跨区移到目标根或目标父级末尾，原工作区 active 不变；无实际变化 `changed: []` 且不写 |
| T-4 | 功能 | `delete` 子树 / 根 / 错 workspace；`clear` 当前区 / `allWorkspaces:true` / 重复清空 | trash entry 的 label/at/parentId/index/node 正确并追加，旧 trash 保留；可按 index 还原原树；`allWorkspaces` 只清 active device 各区；返回计数正确；不永久删、不清 trash |
| T-5 | 功能 | `switch_workspace` 名称大小写 / id / 重名 / 未知 / 缺参 | 设置并持久化 activeProjectId（activeDeviceId=local）；返回名称/id；重名与未知报错列候选；`list` 默认切到新工作区；不改会话 cwd |
| T-6 | 持久化 | 连续同步 `store.save`（updatedAt 置 0 后保存 25 次）；工具写入后读盘 | 每次 `store.save` 的 updatedAt 严格大于上一次且等于磁盘值；工具写入后 state.json 更新、updatedAt 递增；`list` 与失败请求不改文件 |
| T-7 | 回归 | `node --test test/*.test.mjs`、`check-framework.mjs .`、运行中 `@deepseek-ai/dsh-tools` 校验 | 全部测试通过（含 15 个新增 `test/tools.test.mjs`）；框架 21 PASS；parameters/output schema 通过 `assertSupportedJsonSchema`，六种 action 结果通过 `validateJsonSchemaValue`，六分支 `oneOf` 唯一命中，`projectToolSchema` 正常 |

验证：`test/tools.test.mjs` 15 个用例覆盖 T-1 至 T-6（真实 `apply(ctx, { dataDir })` + 捕获到的 ToolDefinition 调 `execute`；含标题校验、未知 id/workspace、重名、self/descendant cycle、软删除与 trash 还原、allWorkspaces 仅 active device、updatedAt 同毫秒严格递增、200 节点 / 16000 字符截断）；`node --test test/*.test.mjs` 全量通过（本轮 lead 复跑为 164 pass，含 15 个新增；`test/tools.test.mjs` 15 pass），`check-framework.mjs .` 21 PASS。另用运行中 DSH 的 `@deepseek-ai/dsh-tools`（`ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" /tmp/validate-todo-tool.mjs`）验证 `assertSupportedJsonSchema(parameters)`、`assertSupportedJsonSchema(output.schema)`、`projectToolSchema` 与六种 action 结果的 `validateJsonSchemaValue` 全通过。**实机已重新加载并验证**：`plugin_manager` 对 `include:dsh-todo` disable→enable 后该行 `fiberPhase=active`，`cordis_inspect(host Tool.listTools)` 出现 `todo_manage`；独立 DSH 对话的只读 `list` 实调成功（3 个工作区 / active `coderko-todo` / 119 个任务 / `truncated=false`），no-op `update` 与 `switch_workspace` 成功且读盘 `updatedAt` 未变。证据见 `artifacts/agent-tools/VERIFICATION.md` 与 `artifacts/agent-tools/*.log`。

---

## 35. 浮窗放大（盖住会话页面）与 DSH 侧边栏图标（v1.19 新增）

> 用户原话：「待办浮窗顶部右侧增加放大图标，点击后可以放大待办浮窗，可以盖住会话页面，不是右侧栏；把右侧栏的放大图标换到上面的放大浮窗图标用，然后右侧栏图标换成 dsh 的侧边栏图标样式」。本节优先于 §4.2/§4.4/§5.2 中旧的「放大图标 = 打开右侧栏」描述。

### 35.1 浮窗放大（仅 float）

- 浮窗头部 `.fc-head-actions` 新增 `button#ftMaximize.expand`，顺序在 `#addProjectBtn` 之后、`#ftExpandAll` 之前。只对 `variant === 'float'` 渲染；右侧栏面板 / 主页面没有这个按钮。
- 文案：未放大时 `title` / `aria-label` =「放大待办浮窗」，放大中 =「还原待办浮窗」。`aria-pressed` 反映开/关（浏览器 AX 中因此呈现为 toggle）；`data-dsh-todo-maximize` 标记是放大控件。
- 图标：未放大用 DSH 右侧栏 PanelChrome 的 `FullscreenGlyph`（16×16，四角括号，填 currentColor），放大中用 `ExitFullscreenGlyph`（两段向内折角）。两条 path 逐字取自运行安装的 `@deepseek-ai/dsh-client-ui-sidebar-right`（这两个 glyph 是该包局部组件，ui-primitives 没有导出）；不是另画一套。
- 点击只切换 `TodoFloat` 自身的 `maximized` 本地 state：不调用 `sidebarRight`，不打开/收起右侧栏，也不改顶部「待办」按钮与 `floatOpen` 持久值。
- 几何：`measureFloatLayout()` 新增 `maximize` = `[data-conversation-content]` 矩形四边各内缩 12px：`top = r.top + 12`，`left = r.left + 12`，`width = r.width - 24`，`height = r.height - 24`（用 `right - width` 求 left，测试 DOM 不必补全 left）。放大时浮窗 style 用 `top/left/width/height`，不再给 `right/maxHeight`；内部仍是 `.float-list` 自己滚动，外框不动。
- 外层 class = `dsh-todo-float is-docked is-maximized`，并带 `data-dsh-todo-maximized="true"`。沿用浮窗外层的 `--float-bg / --float-border / --float-shadow` 与现有皮肤（`data-dsh-todo-skin` / colorScheme），不因放大换肤。
- 盖住的范围：只到会话页面正文 `[data-conversation-content]`（四边 12px 内缩），不盖左边的 DSH 侧边栏、不盖会话页顶部标签栏、也不扩到右侧栏。窄屏 overlay 态同样可放大（几何与 docked 无关）。
- 还原：再次点 `#ftMaximize` 或按 Esc，回到原 docked/overlay 的 top/right/width/maxHeight。Esc 只还原、不关闭浮窗：`overlayOpen` 的 click-outside / Esc 关闭监听排除 `maximized`。
- 重置：关闭浮窗、`rightOpen` 变 true（例如点了 `#ftExpandAll` 或 DSH 自带的「打开右侧边栏」）后 `maximized` 置 false；再回浮窗从普通 docked/overlay 开始。窗口或内容 resize 时 `maximize` 也纳入 `sameLayout` 重算（top/left/width/height）。
- 无障碍：新按钮是真实 button（`type="button"`），可 Tab 聚焦；有可读名称与当前态（`aria-pressed`）。放大不设 `aria-modal`——它是非模态的浮窗放大，不是对话框。
- 300px 最小浮窗内的头部挤压：为放下 5 个动作（皮肤 / 自动关联 / 新建工作区 / 放大浮窗 / 展开完整侧边栏）仍保持一行，`.fc-head-actions` gap 2→0、`.fc-head .expand` 与 `.fc-head .skin-switch-btn` 26→24px、`.dsh-todo-float .fc-head .device-switch` padding 0 6→0 4 / gap 6→4。实际 1546×820 窗口实测设备名「本机 · MacBook Pro」完整（未放大前先前会被 26px 挤压截断）。

### 35.2 侧边栏图标

- `#ftExpandAll`「展开完整侧边栏」与 `#rpCollapseBtn`「收起侧边栏」都改为 DSH 的侧边栏图标：`@deepseek-ai/dsh-client-ui-primitives` 的 `IconPanelLeftOutlineRegular`（官方 `panel-left-outline`，regular 1px，16 viewBox），用 CSS `transform: scaleX(-1)` 镜像（同 DSH `ExpandButton` / PanelChrome 的 `collapseGlyph` 做法）。`__ui` 不可用时 fallback 是逐字复制的官方 artwork 两条 path。
- 行为不变：`#ftExpandAll` → `sidebarRight.openTab('dsh-todo')`（`setFloatOpen(false)`）；`#rpCollapseBtn` → `sidebarRight.toggleExpanded()` 回浮窗。两者都补 `aria-label`，文案同 title。
- 旧的 24 viewBox 四角 `ProtoExpandOut` / `ProtoCollapseIn` 不再用于这两个按钮（已删除）。

### 35.3 验收（must）

| # | 维度 | 断言 / 验证 | 结果 |
|---|---|---|---|
| M-1 | 功能 | 浮窗头部有点击目标，点击后浮窗进入放大态、再点还原；aria-pressed/title 随之变化 | `#ftMaximize` 在 float 唯一；`aria-pressed` true/false；文案「放大待办浮窗」↔「还原待办浮窗」 |
| M-2 | 功能 | 放大只盖 `[data-conversation-content]`（四边 12px 内缩），不真的开启右侧栏 | 1546×820 窗口实测：docked 浮窗 bounds [1307,202,300,590]（屏幕点）→ 放大 [369,202,1241,720]；`打开右侧边栏` 按钮仍在（右侧栏未开）；放大前后 `#rightOpen` 无关 |
| M-3 | 功能 | 还原回原尺寸；Esc 只还原；关闭 / 进右侧栏后再次打开浮窗不是放大态 | 再点后 [1307,202,300,590]；`rightOpen` 时浮窗不在（TodoFloat null）；回浮窗 `maximized=false` |
| M-4 | 审美 | 放大图标 = DSH 右侧栏 fullscreen glyph；右侧栏/展开完整侧边栏图标 = DSH panel-left 镜像；400% 截图与 DSH chrome 对照 | 放大态图标与 DSH chrome 的 fullscreen 一致；右栏 header 的 panel-left 竖线在右（镜像）与 DSH chrome 一致；300px 头部设备名完整、一行无重叠 |
| M-5 | 性能 | 将 `maximize` 纳入 `sameLayout`，每次 measure 仅字段比较（不额外 DOM 查询，复用 contentRect）；rAF+250ms 轮询不新增 listener | `measureFloatLayout` 在同一 `content` 上读 `getBoundingClientRect` 计算边界；`sameLayout` 含 max 四 geometry 值；无新 timer |
| M-6 | 无障碍 | 新按钮有可读名称（放大/还原待办浮窗）、`type=button`、aria-pressed 状态；键盘焦点仍在原按钮，Esc 还原 | AX：`AXCheckBox subrole=AXToggleButton "放大待办浮窗" = "0"` ↔ `= "1" "还原待办浮窗"`；Esc 只还原 |
| M-7 | 回归 | `node --test test/*.test.mjs` 全过（含本次新增的 2 个用例）；`check-framework.mjs .` 21 PASS；未改变浮窗 docked/overlay 规则与已有交互 | 改完时全量 165 pass；本次 2 新用例单独跑 2 pass；随后并行会话「工作区自定义图标」未收尾使 island 用例失败（非 §35）；check-framework 21 PASS |

证据目录：`artifacts/float-maximize/`（00 改前 / 01 docked / 02 放大 / 03 右栏 / 04 清理后 + `evidence.md`）。


*END OF PRD*

---

## 36. 待办任务标题 14px（同 DSH 默认正文字号）+ 各级大标题加大加粗（v1.20 新增）

> 用户原话：「待办标题字体要跟 dsh 默认字体大小一致，其他大标题字体该加大加大，该加粗加粗」。
> 经用户确认：「待办标题」= **待办任务标题行**（父级 / 子任务标题），不是主页面左上角的「待办」页面标题，也不是浮窗分区头；「DSH 默认字体大小」= DSH `ui-theme` `FONT_SIZE_SPECS.text.default`（设置 → 外观「文字」默认值）**14px**。
> 「其他大标题」= 页面 / 面板 / 详情 / 空态 / 分区 / 弹窗标题，按层级加大加粗（本轮是审美取舍，用户确认后的固定规格）。

### 36.1 规格

- **任务标题统一 14px**（与 DSH 默认正文字号一致），覆盖所有待办表面；字号只改大小，不改配色 / 字重规则（选中 650、已完成 500、普通 550 等原样保留）。
  - 主页面 `.parent-title` 13.5px → **14px**，`.sub-title` 13px → **14px**；`@media (max-height:840px) and (min-width:761px)` 的 13px / 12.8px 也改为 **14px**（紧凑高度不再缩小任务标题）。
  - 浮窗 / 右侧栏 `.ft-ghead .gt` 11.5px、`.ft-sub .st` 11px、`.ft-bhead .bn` 10.5px、`.ft-bsubs .ft-sub .st` / `.ft-bsubs .ft-ghead .gt` 10.5px、`.ft-done-item` 11px、`.ft-trash-item` 11px → 全部 **14px**。
  - 输入框上方待办条 `.dsh-todo-dock-title` 13px → **14px**，`.dsh-todo-dock-subtitle` 12.5px / 18px → **14px / 20px**；编辑态 `.dsh-todo-dock-edit` 与 `.dsh-todo-dock-sub .dsh-todo-dock-edit` 同步 13 / 12.5 → **14px**（进入编辑不回缩）。
  - 弹窗里的任务标题同样 14px：提醒弹窗 `.remind-task`、提醒提醒 `.ra-task`、旧对话弹窗子任务 `.conv-sub .stxt`、旧弹窗标题 `.dsh-todo-dialog-title` 13–12 → **14px**（`.dsh-todo-remind-task` / `.dsh-todo-embed .dsh-todo-title` 同）。
- **其他大标题加大加粗**（层级：页面标题 > 面板 / 详情 / 空态标题 > 任务标题；分区头 ≥ 任务标题）：

| 位置 | 选择器 | 改前 | 改后 |
|---|---|---|---|
| 主页面标题「待办」 | `.dsh-todo-master .main-head .ttl` | 14.5px / 600 | **20px / 28px / 700** |
| 面板标题「父级任务」「子任务列表」 | `.pane-head h2`、`.child-head h3` | 14px、12.5px / 650 | **16px / 700**（紧凑高度 15px） |
| 任务详情标题、空态标题「请选择任务 / 回收站」 | `.detail-title`、`.empty-title` | 19px / 650 | **22px / 700**（紧凑高度 20px） |
| 「子任务」小标题 | `.sub-list-head` | 11.5px / 550 | **13px / 650** |
| 浮窗 / 侧栏分区头「待办」「已完成」「回收站」 | `.ft-active-ttl`、`.ft-done-ttl`、`.ft-trash-ttl` | 11px / 600 | **13px / 700** |
| 弹窗 / 确认弹窗 / 任务提醒弹窗标题 | `.modal-head .ttl`、`.confirm-title`、`.ra-title` | 14 / 14 / 13px / 600 | **16px / 700** |

- 深色皮肤（§21.4）仍只换颜色，不改字号 / 字重；主页面 `font-family` 与 DSH 官方字体设置不变（不改 DSH 全局设置）。
- 未改动：正文 / 统计 / 标签 / 按钮 / 输入框（除待办条编辑态外）字号；浮窗 / 侧栏 / 待办条结构、拖拽、行数钳制与交互不变。

### 36.2 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| T-1 | 功能 / 审美 | 主页面父级与子任务标题、浮窗 / 右侧栏任务标题、待办条标题的实际 `font-size` | 全部 **14px**，= DSH `FONT_SIZE_SPECS.text.default` 的 14 |
| T-2 | 审美 | 主页面「待办」标题、两块面板标题、详情 / 空态标题、分区头 | 页面标题 20px / 700；面板标题 16px / 700；详情与空态 22px / 700；分区头 13px / 650–700；大标题一眼大于任务标题 |
| T-3 | 审美 | 窄高（≤840px 高）窗口 | 任务标题仍 14px 不缩小；大标题走紧凑档 15 / 20px |
| T-4 | 无障碍 | Tab / 标题层级 / 对比度 | 标题仍是语义 h2 / h3 / h1 结构（`AXHeading`），无新增焦点变化，无横向溢出；深色对比沿用 §21.4 |
| T-5 | 回归 | `node --test test/*.test.mjs`、`check-framework.mjs .`、实机浮窗/右栏/主页面 | 全量测试 172 pass（2026-12-26 14:22 复跑）、框架 21 PASS；字号改动不回退既有交互与布局 |

验证：`test/client.test.mjs` 新增 `task-title typography` 用例；`node --test test/*.test.mjs` 172 pass，`check-framework.mjs .` 21 PASS；实机截图见 `artifacts/title-typography/`。

*END OF PRD*

---

## 37. 工作区自定义灵动岛图标 + 上岛 3 秒后收起标题（v1.21 新增）

> 用户原话：「待办工作区要支持自定义图标样式在岛上显示，当任务刚开始上岛时，显示图标加工作区标题加数量，3 秒后只显示图标加数量，然后如果没上传图标的，图标默认取首字母当图标」。
> 已向用户确认：入口 = 工作区页签右键「自定义图标」（待办主页 / 浮窗 / 右侧栏都有）；计时 = 数量每增加一次就重新展开 3 秒；3 秒后保留「待办」按钮标签；图标 = 上传本地图片，自动缩到小尺寸存插件 state.json，没上传就用工作区标题首字母。

### 37.1 规格

- **数据**：工作区（project）新增可选 `icon`，值为客户端 64×64 canvas 重新编码的 PNG data URL（`data:image/png;base64,...`），≤96 KiB。host `normalizeProject` 只保留匹配 `^data:image/(png|jpeg|webp);base64,...$` 的值，否则丢弃（客户端同样校验）。`normalizeState` 往返 / `state.json` 重载 / 工具 `todo_manage` 保存都保留该字段；删除工作区时随项目一起消失；不新增后端、不上传网络、不改 schema 版本。
- **入口**：待办主页（`TodoMasterDetail`）与浮窗 / 右侧栏（共享 `TodoPanel`）的 `.ws-tab` 增加 `onContextMenu` → `openWorkspaceIconDialog`（`preventDefault` 且不切换工作区），同时 `aria-haspopup="dialog"`、`data-ws-tab="<id>"`。右键 / ContextMenu 键 / Shift+F10 都会打开「自定义工作区图标」弹窗；弹窗关闭后焦点回到打开它的页签。
- **弹窗**：用官方 `@deepseek-ai/dsh-client-ui-primitives` 的 `Modal`（标题、焦点陷阱、Esc、遮罩点击、关闭按钮）与 `Button`；官方组件不可用时保留同内容的本地 modal 兜底（测试即走这条）。内容：48×48 预览（自定义图标或首字母）+ 工作区标题 + 状态「当前使用首字母 / 当前使用自定义图标」；说明「支持 PNG、JPG、WebP、SVG；会自动缩成 64×64 的小图标，保存在本地。」；「上传图标 / 更换图标」+ 有图标时的「移除图标」+「完成」。文件上限 4 MB；非白名单 MIME（Type 为空时看扩展名）或超限会给出可读错误（`role="alert"`）。
- **上传处理**：`readWorkspaceIconFile` → `FileReader` data URL → `Image` 解码 → 正方形 64×64 canvas，`cover` 居中裁切（`scale = max(64/sw, 64/sh)`，`drawImage` 偏移居中）；透明边角保留；`toDataURL('image/png')` → 复验 data URL → `project.icon`。SVG 也在本地栅格化成 PNG，因此 host 永远不会持久化 SVG 原文。移除即 `delete project.icon`，回到首字母。
- **首字母**：`workspaceIconLetter(name)` = `Array.from(name.trim())[0].toUpperCase()`（「coderko-todo」→ `C`，「默认工作区」→ `默`，「éclair」→ `É`；空名 `?`）。默认 badge 是 16×16、4px 圆角的淡底块，取 DSH 顶栏的 `--dsw-*` 语义色；上传图标用同尺寸 `object-fit:cover`。
- **岛段**：`islandSummaryOf` 的每项由 `{ name, count }` 扩展为 `{ key, name, count, icon }`（`key = deviceId/projectId`，与改名无关）。`TodoHeaderButton` 的每个工作区段（`.dsh-todo-tgl-part.dsh-todo-tgl-ws`）内部是 `.dsh-todo-tgl-ws-row`：`WorkspaceIconBadge` → 只包标题的 `TglCollapse(.dsh-todo-tgl-ws-title)` → `.dsh-todo-tgl-count`。标题折叠复用官方 Collapse 的 `grid-template-columns 1fr ↔ 0fr`；标题展开时在名前补 5px 间距，收起后只剩 16px 图标 + 5px + 数量。`待办` 的 glyph / label 保持原样（3 秒后仍是「[图标 数量] ☰ 待办」）。
- **计时（模块级共享）**：`advanceIslandTitles(prev, parts, now, 3000)` 纯函数：某 key 的 `count > prevCounts[key]`（含首次上岛 0→N）→ `until[key] = now + 3000`；数量不变不延长；在岛数量减少不重开；离开岛（count 0 / 消失）丢弃该 key；再上岛重新从 0→N 计 3 秒。每个工作区独立，互不影响。`syncIslandTitles(parts)` 在 `TodoHeaderButton` 的 `useEffect([islandSig])` 里调用；`islandTitles` / 监听器 / 单个 `setTimeout` 在 module 级，空会话 Hero portal 与活动会话 header 共享同一个钟，组件重挂不会重播 3 秒。到点清 `until` 并通知 `useSyncExternalStore` 重绘；空闲不轮询、不新增 interval。
- **首帧防闪**：渲染时 `titleShown = (until[key] > now) || part.count > counts[key]`；`counts` 尚未记录这次增加的当帧也先展示标题（effect 提交后写入 3 秒 deadline）。
- **无障碍**：按钮 `aria-label` 仍为「待办 · 工作区名 数量」列表（与标题收不收无关）；图标 `aria-hidden`（装饰，名称已在按钮里）；`aria-expanded` / `aria-controls` 保持；弹窗 role=dialog / aria-modal / aria-label，错误 role=alert。TglCollapse 自带 `aria-hidden="true"`。
- **回归**：浮窗 / 右栏 / 主页面原有 tabs 点击切区、滚动箭头、新建工作区行为不变；没有图标的 workspace 完全按原布局工作（只是首字母小徽标）；无效图标被忽略后 summary 仍产出该 workspace。

### 37.2 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| W-1 | 功能 | 右键主页 / 浮窗 / 右侧栏工作区页签 | 打开「自定义工作区图标」dialog：48px 预览 + 标题 + 当前使用状态；不切换工作区；关闭后焦点回页签 |
| W-2 | 功能 | 选 PNG/JPG/WebP/SVG → 上传；再「移除图标」 | 图片居中裁切成 64×64 PNG，`project.icon` 写入 state.json；岛上与预览即时换成自定义图标；移除后回首字母 |
| W-3 | 功能 | 工作区无图标 / 首字母 | 淡底 16×16 首字（英文大写）徽标（C / 默 / É）；空名 `?`；坏数据 URL 被忽略 |
| W-4 | 功能 | 上岛 0→N 时看岛段；3 秒后再看 | 0–3s：图标 + 工作区标题 + 数量；≥3s：图标 + 数量（`待办` 按钮标签保留） |
| W-5 | 功能 | 在岛上数量 +1、数量不变、数量减少、掉岛再上岛 | 只在数量增加时重开该区自己的 3 秒；其余不变；掉岛后下次上岛重新计 3 秒；其他工作区不受影响 |
| W-6 | 持久化 | 保存后读 state.json / 重载插件 / 传坏 icon | 合法 icon 保留；非法（SVG 原文、javascript:、超长、非白名单）被丢弃不落盘；无后端请求 |
| W-7 | 审美 | 浅色 / 深色顶栏及弹窗预览 | 徽标与 16px 顶栏 / 48px 预览比例协调、圆角一致；标题收起过渡顺滑不跳动；弹窗间距与 DSH 官方 Modal 一致 |
| W-8 | 性能 | 空闲、上岛、到点 | 单个 setTimeout 到点重绘，无 interval/轮询、无每帧工作；无新网络请求；图标 data URL 只在 state 里 |
| W-9 | 无障碍 | 键盘 / 读屏 | 弹窗 role=dialog + aria-modal + 可读标题；按钮可 Tab；错误 role=alert；页签 aria-haspopup=dialog；岛按钮 aria-label 仍读「待办 · 工作区 数量」 |
| W-10 | 回归 | `node --test test/*.test.mjs`、`check-framework.mjs .` | 本次新增 8 个用例全过，框架 21 PASS；原有行为不回退 |

验证：`test/client.test.mjs` 新增 `workspace icons` / `island summary carries a valid custom icon` / `island title hold: 3s on entry...` / `island part markup` / `right-clicking workspace tabs...` / `workspace icon dialog...` / `workspace icon upload helper...` / `workspace icon dialog: choosing a file...`，`test/host.test.mjs` 新增 `workspace icons survive normalize/save...`（共 9 个用例；`node --test --test-name-pattern="workspace icon|island title hold|island part markup|right-clicking workspace tabs|island summary carries|workspace icons:" test/client.test.mjs test/host.test.mjs` → 9 pass）。全量 `node --test test/*.test.mjs` → 175 pass（连续 3 次复跑全过）；`check-framework.mjs .` → 21 PASS。实机（运行中 DSH）：右键 coderko-todo 页签打开官方 Modal 的「自定义工作区图标」弹窗，48px 首字母预览与「上传图标 / 完成」齐全（`artifacts/ws-island-icon/01-dialog-rightclick.png`）；**同一轮上岛 0–3 秒实机截图 `[C] coderko-todo 3 ≡ 待办`（`05-live-expanded-letter.png`），4 秒后同一按钮收起为 `[C] 3 ≡ 待办`（`06-live-collapsed-after-3s.png`）**，计数 3→2 后为 `[C] 2 ≡ 待办`（`03-island-collapsed-letter-2.png`，数量减少不重开）。展开态与「数量增加→重新展开 3 秒」/ 自定义图标 / 多工作区独立计时的视觉核对见 `artifacts/ws-island-icon/04-prototype-states.png`（`prototype.html` 的 TOGGLE_CSS 直接从 client.js 取，静态核对稿）。文件上传光栅化由 `workspace icon upload helper` 与 `workspace icon dialog: choosing a file...` 用例覆盖（200×100 → 居中 cover 64×64，PNG 编码，坏类型/超限拒绝，选文件→缩图→写 `project.icon` 全链路）；真实 Chromium 跑 `artifacts/ws-island-icon/upload-raster-eval.html` 用仓库 `icon.svg` 得到 `64×64 PNG data:image/png;base64,...`（2114 字符，通过 host 校验，结果见 `upload-raster-eval.result.json`）；state.json 往返由 host 用例覆盖。

## 38. 待办工作区标题跟随 DSH 官方工作区标题（v1.22 新增）

> 用户原话：「点击新建工作区，选择本地文件夹后，发起任务，待办浮窗的工作日会只显示文件夹路径，不是显示dsh的工作区标题」。

### 38.1 原因

- DSH 的权威工作区记录（`workspaceRegistry` / `@deepseek-ai/dsh-api-workspace-controller` 的 `WorkspaceView`）同时有 `path` 与 `title`；新建工作区选择本地文件夹时标题默认取 `basename(path)`，用户可在 DSH 里重命名。
- 本插件 host 的 `trackSession` 在会话首次进入时从 `cwd` 造待办工作区，名字取 `cwd.split('/').pop()`（文件夹路径末段），没有查 DSH 的 `title`；`reconcileWorkspaceTodos` 只按 `dshWorkspaceId` / `dshCwd` 链接与增删，从不把权威 `title` 同步回已存在的 `project.name`。
- `domain/changed` 监听只处理 `operation === 'deleted'`，DSH 新建 / 重命名工作区发出的是 `operation === 'put'`，因此不会触发同步。

### 38.2 规格

- **host 权威同步**：`reconcileWorkspaceTodos` 对已匹配 DSH 工作区的项目（按 `dshWorkspaceId` 或 `dshCwd`）把 `project.name` 更新为 `w.title`，返回 `retitled` 计数；todo-only 项目（无 DSH 绑定）保持自己的名字。
- **host 事件**：`ctx.on('domain/changed')` 对 `domain === 'workspace' && table === 'workspaces'` 的 `put` 与 `deleted` 都调用 `syncWorkspaces()`（DSH 写盘后才发事件，见 `@deepseek-ai/dsh-storage-domain` 的 `emitPut` / `emitDeleted`）。
- **host 会话建区**：`trackSession` 创建 / 更新项目时先经 `dshWorkspaceTitleFor(listWorkspaces(ctx), workspaceId, cwd)` 取 DSH 标题，只在没有权威标题时才回退到文件夹末段。
- **client 实时显示**：`ctx.inject(['workspaces'])` 订阅的官方 `workspace.list` 快照写入模块级 `officialWorkspaces` 并发布给监听者；新增 `workspaceTitleOf(project, t)` 按 `dshWorkspaceId` → `dshCwd` 匹配官方 `WorkspaceView`，优先渲染官方 `title`，再经原 `workspaceDisplayTitle`（`default-workspace` → 本地化「默认工作区」）显示。所有工作区页签、头部 `.workspace-label`、灵动岛岛段、图标弹窗、切换 toast 全部改用 `workspaceTitleOf`；同时 `syncOfficialWorkspaceNames` 在官方列表到达时将权威标题同步进待办 state（仅变化时写一次，不产生回环）。

### 38.3 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| T-1 | 功能 | 选择本地文件夹新建 DSH 工作区并发起任务 | 待办浮窗 / 主页面 / 右侧栏工作区页签显示 DSH 工作区标题，而非文件夹路径或路径末段 |
| T-2 | 功能 | 在 DSH 中重命名已关联工作区 | 待办标题跟随新标题；`domain/changed` 的 `put` 触发 host 同步，客户端官方列表即时更新 |
| T-3 | 功能 | 默认工作区（`default-workspace`） | 仍按 DSH 公共语言键本地化为「默认工作区」/「Default workspace」，存储标题不被改写 |
| T-4 | 功能 | 待办自建工作区（无 `dshWorkspaceId` / `dshCwd`） | 保留用户自定义名字，不受同步影响 |
| T-5 | 回归 | `node --test test/*.test.mjs`、`check-framework.mjs .` | 177 pass / 0 fail；框架 21 PASS / 0 FAIL |

---

## 39. 工作区岛段悬停任务浮窗（v1.23 新增）

> 用户原话：「悬停单个工作区岛段，只弹该工作区的上岛任务浮窗；点标题要跟浮窗的任务标题的一样，弹对话弹窗」。
> 已拍板：悬停单个工作区岛段（`.dsh-todo-tgl-part.dsh-todo-tgl-ws`）500ms 后弹出额外浮窗，移到另一岛段切换；只列该工作区上岛任务（带 DSH 会话状态的未完成根任务）；额外浮窗跟随鼠标移动、超出视口贴最边边，移入浮窗后停住方便点击；与原有「待办浮动窗口」并存，点击岛按钮仍照常开关原浮窗；点标题调 `openAiConv(root)` 弹与浮窗完全一致的官方 AI 对话弹窗；点勾选框经 `mutateStore` 写 `root.done` 并即时更新岛计数。
> 交互与视觉原型：`artifacts/island-hover-tasks/index.html`（截图 `01-hover-island.png` / `02-conv-dialog.png` / `03-dark-hover.png`）；落地时按用户修正把「点标题」改为复用 `openAiConv`。

### 39.1 规格

- **原生优先核对（DSH 0.3.0-rc.4）**：运行版本 `@deepseek-ai/dsh-client-ui-primitives` 导出 `HoverCard`、`Modal`、`Checkbox`、`Button`、`Tooltip`、`StateDot`；主题令牌来自 `@deepseek-ai/dsh-client-ui-theme`。本功能使用官方 `Checkbox`（16×16、`--dsw-radius-xs`、`--dsw-alias-border-l4`、选中 `--dsw-alias-button-primary-fill`）与官方 `StateDot`（`ongoing` / `warning` / `error` / `done`，颜色取 `--dsw-alias-state-idle-primary` / `warn-primary` / `error-primary` / `success-primary`），并在官方组件缺失时提供逐字对齐令牌的本地兜底；任务标题点击直接调用现有 `openAiConv(node)`（与待办浮窗标题同一入口），复用 `TodoAiConvDialog` / `TodoDock` / `SessionProvider` /「在主对话打开」，**不另造详情弹窗、不改原有对话弹窗**。
- **官方 HoverCard 的偏差与原因**：官方 `HoverCard` 的 `variant="preview"` 以锚点矩形定位（`widthAnchorRef.width - 48` 定宽、`left = bounds.left + 24`、`top = anchor.bottom + 8`），`inline` 变体上宽 300px、贴在锚点一侧；两者都不支持「跟随鼠标实时移动、超出视口贴最边边、移入卡片后停住」。因此采用本地兜底 `IslandHoverOverlay`，其行为与材质逐项抄自 `HoverCard.tsx`、`HoverCard.module.css`（`.card` / `.preview`）与 `pointer-grace.ts`：500ms 停留、180ms pointer grace、Escape 关闭、100ms 透明度过渡、`--dsw-radius-lg`、`--dsw-elevation-panel`、`--dsw-alias-bg-layer-1`、`-webkit-app-region:no-drag`；未发明新的颜色、圆角或阴影。
- **触发与范围**：`TodoHeaderButton` 的每个岛段（`.dsh-todo-tgl-part.dsh-todo-tgl-ws`）带 `data-island-key="<deviceId>/<projectId>"`、`tabIndex=0`、`role=button`、`aria-label`；鼠标进入 500ms 后打开该 `key` 的浮窗，移到另一个岛段切换；focus 立即打开；mouse leave / blur / Escape 关闭，但有 180ms pointer grace 让指针跨过 8px 间隙进入卡片。纯函数 `islandTasksOf(state, key)` / `onIslandTaskRowsOf(state, key, justDone)`（均导出到 `mod.__test`）按 `islandSummaryOf` 的规则按 `sessionId` 去重、取 `dshStatus.snap[sid]` 存在且 `!root.done` 的根任务；普通任务与已完成旧任务不出现。
- **岛计数与勾选**：`islandSummaryOf` 同步改为跳过 `root.done` 根任务（去重先于 done 判断，避免同会话重复根任务复活计数），因此勾选完成即岛段计数 -1，该工作区全部勾选完成时离开岛段。`toggleIslandTaskDone(id, done)` 经 `mutateStore` 写 `root.done` 并触发 `/state` 保存，同时把本次勾选 id 记入模块级 `justDoneIsland`；勾选行以划线样式移入卡片底部「本次已勾选完成（{count}）」分组，勾选框可再点取消完成。全部完成时浮窗保持打开（指针仍在卡内），显示空态与本次完成分组，不突然闪退。
- **行交互（两种动作）**：每行 = 官方 `StateDot` + 原生 `<button class="dsh-todo-hc-title">` 任务标题 + 官方 `Checkbox`（label 视觉隐藏但保留读屏名称）。点标题 → `dismissIslandHover()` 后 `openAiConv(root)`，弹出与待办浮窗一致的官方 AI 对话弹窗；点勾选框 → `toggleIslandTaskDone(root.id, next)`，不打开对话弹窗。
- **定位与共存**：`IslandHoverOverlay` 挂在 `shell.overlay` 只渲染一次，与 `TodoFloat` 并存；岛段 `onPointerMove` 更新指针坐标，纯函数 `islandHoverPlacementOf(pointer, viewport, cardWidth, cardHeight)` 计算 `left = clamp(pointer.x - 24, 8, viewport.width - cardWidth - 8)`，默认 `top = pointer.y + 8`，下方放不下则翻到指针上方，仍放不下则贴视口上/下边缘；指针移入卡片后冻结坐标，便于点击标题与勾选。不再为避让原待办浮窗大幅左移，靠近右侧时允许覆盖（浮窗 z-index 100 > 原浮窗 70）。
- **文案**：新增 `hover*` 键同时存在于 `client.js` 内联 `zh` / `en` 字典与 `locale/zh.json` / `locale/en.json` 的 `ui` 段，两侧逐字一致；`mod.inject` 与 `package.json` inject 不变。

### 39.2 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| H-1 | 功能 | 悬停单个工作区岛段 500ms；在岛段上移动鼠标；移到另一岛段；移开 / Esc | 只弹该工作区 330px 额外浮窗并跟随鼠标移动，移到视口任意边缘均贴边不越界；指针移入浮窗后停住可点；180ms grace 后自动收起；Esc 关闭；点击岛按钮开关原「待办浮动窗口」行为不变 |
| H-2 | 功能 | 对照 `islandSummaryOf` 检查浮窗行 | 只含该工作区带 DSH 状态且未完成的根任务（按 sessionId 去重），普通任务、其他工作区任务、已完成任务均不出现；岛计数与该列表长度一致 |
| H-3 | 功能 | 点任务标题 | 关闭悬停浮窗并调用 `openAiConv(root)`，弹出与待办浮窗点标题完全相同的官方 AI 对话弹窗（含 `TodoDock`、`SessionProvider`、关联会话与「在主对话打开」）；不出现独立详情弹窗 |
| H-4 | 功能 | 点勾选框；再点已完成分组的勾选框 | 经 `mutateStore` 写 `root.done` 并保存；岛计数立即 -1（全部完成则该工作区掉岛）；该行划线移入「本次已勾选完成」分组；取消勾选恢复岛计数与列表 |
| H-5 | 审美 | 浅色 / 深色顶栏，鼠标在岛段与视口边缘间移动 | 330px 卡片贴近鼠标、超出即贴边（不越界），移入后停住；圆角 `--dsw-radius-lg`、阴影 `--dsw-elevation-panel`、背景 `--dsw-alias-bg-layer-1` 与官方 HoverCard preview 同源；状态点用官方 `StateDot`/`--dsw-alias-state-*`，勾选框用官方 `Checkbox` |
| H-6 | 性能 | 空闲 / 悬停 / 勾选 / 关闭 | 空闲无新增 interval、无轮询与网络请求；仅 500ms 停留定时器与 180ms grace 定时器；勾选后复用既有 `/state` 保存链；浮窗在 `shell.overlay` 单实例挂载 |
| H-7 | 无障碍 | 键盘 Tab / 读屏 | 岛段 `tabIndex=0`、`role=button`、`aria-label`（含工作区名与数量），focus 即开；卡片 `role=region` + `aria-label`；标题为原生 `<button>`，勾选框为官方 `<label><input type="checkbox">`（label 文本读屏可读）；Escape 可关闭 |
| H-8 | 回归 | `node --test test/*.test.mjs`、`check-framework.mjs .`、`node --check client.js` | 全量测试通过（含 `test/island-hover.test.mjs` 9 个新用例）；框架 21 PASS / 0 FAIL；`mod.inject` 与原有浮窗 / 主页面 / 右侧栏行为不回退 |

验证：`test/island-hover.test.mjs` 覆盖上岛过滤与去重、`mutateStore` 勾选与岛计数联动、悬停时序与定位公式、岛段键盘/无障碍属性、官方 `Checkbox`/`StateDot` 与 CSS 令牌、点标题调用 `openAiConv` 并产出 `getAiConvRequest()`、locale 双字典与 `locale/*.json` 键一致性；全量 `npm test` 与 `check-framework.mjs .` 见交付说明。

---

## 40. 待办设置显示版本号与更新红点提醒（v1.24 新增）

> 用户原话：「设置项里面要显示当前版本号并检测到有更新时，在左侧菜单显示红点提醒」；补充：「红点要跟官方的一样显示在图标的右上角位置」。
> 用户拍板：设置位置 = 待办齿轮设置弹窗；红点位置 = DSH 左侧栏「待办」入口；检测方式 = 启动自动检测 + 定时轮询 + 手动检查；红点消除 = 打开待办设置弹窗即清除，弹窗内可立即更新。

### 40.1 原生优先核对与规格

- **DSH 官方能力**：DSH 0.3.0-rc.4 的 `@deepseek-ai/dsh-client-ui-settings-general` 已在「设置 → 通用」显示 `CurrentVersionRow`（`process.env.DSH_CLIENT_VERSION`），`DesktopUpdateIndicator` / `DesktopUpdateBadge` 提供官方 6px 圆形徽标（`.badge`：`position:absolute; inset-inline-end:2px; top:2px; width:6px; height:6px; border-radius:50%`）。待办插件不改动 DSH 全局设置，只复用其徽标几何与语义红令牌 `--dsw-alias-state-error-primary`（官方 `dsh-client-ui-theme` 的 `state-error-primary`）。
- **宿主更新能力**：Host `index.js` 已有 `GET /api/dsh-todo/update/check`、`POST /api/dsh-todo/update`、`GET /api/dsh-todo/update/progress`，委托 DSH 官方 `pluginManager.listVersions` / `updateBundle`，插件不自行访问 npm / GitHub。客户端共享 `updateStore`（`getUpdateSnap` / `subscribeUpdate` / `setUpdateSnap` / `checkForUpdates` / `applyUpdate` / `markUpdateSeen` / `hasUpdateDot`），单次在途检查复用同一 Promise。
- **检测时机**：`apply` 注册 `startUpdateChecks(ctx)`，启动 1.5s 后首次检查，之后每 30 分钟轮询一次；设置弹窗内「检查更新」按钮手动触发同一函数。仅当 `/update/check` 返回 `bundle.update === 'registry'` 且 `result.status === 'listed'`，存在 `bundle && !deprecated && !prerelease && !incompatible` 的候选版本时，`kind === 'available'` 且 `seen === false` 点亮红点；本地安装、已是最新、无合格版本、检测失败均不点亮。
- **红点位置**：`sidebar.panellist` 的图标由 `TodoNavIcon` 渲染（`position:relative` 包裹 `TodoIcon` + 6px 绝对定位圆点，`top:-2px; right:-2px`，`aria-hidden="true"`），因此在展开侧边栏与 56px 折叠栏中都固定在「待办」图标右上角，视觉与官方徽标一致；`sidebar.panellist.trailing` 官方 `aria-describedby` 座仅在红点点亮时提供视觉隐藏的读屏描述（`updateDotLabel` + 版本号），不改变行布局。
- **设置弹窗**：`#settingsDialog` 新增「版本与更新」区块，位于 `.settings-body` 内，与「外观」「自动关联」共享 18px 左右内边距（不可贴边），`.settings-foot` 仍留在 `.modal` 内部；显示 `版本 <当前版本>`（取自 `/state` 的 `meta.version`）、更新状态（`checking` / `localInstall` / `upToDate` / `foundUpdate` / `needNewerDsh` / `noneEligible` / `refused` / `updating` / `updateOk` / `updateFailed`）、「检查更新」按钮；存在合格版本时追加「更新到 vX」按钮，点击走 `POST /update` 并展示结果。打开弹窗调用 `markUpdateSeen()` 清除红点，保留可用版本信息供一键更新。
- **文案**：`settingsVersion`、`updateDotLabel` 同时写入 `client.js` 内联 `zh`/`en` 字典与 `locale/zh.json`、`locale/en.json` 的 `ui` 段；其余状态复用既有 `version` / `checkUpdate` / `foundUpdate` 等键。

### 40.2 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| V-1 | 功能 | 打开待办齿轮设置弹窗 | 「版本与更新」区块与上方区块左对齐（18px 内边距、不贴边），显示当前版本（如 `版本 0.0.0`）、更新状态与「检查更新」按钮；底部说明与「完成」仍在弹窗内；手动点击触发 `/update/check` 并更新状态 |
| V-2 | 功能 | 启动插件 / 30 分钟轮询 / 手动检查，模拟 registry 返回合格新版本 | 检测到可用版本后左侧栏「待办」图标右上角出现红点；本地安装、已是最新、预发布/弃用/不兼容或检查失败不亮红点 |
| V-3 | 功能 | 红点点亮时打开待办设置弹窗 | 红点立即消除；弹窗仍显示「发现新版本 vX」与「更新到 vX」按钮；点击后走 `POST /update` 并显示更新结果 |
| V-4 | 审美 | 展开侧栏与折叠栏各看一次，浅/深主题 | 6px 红点固定在「待办」图标右上角（`-2px/-2px`），颜色取 `--dsw-alias-state-error-primary`，不挤压标题、不引发布局位移 |
| V-5 | 无障碍 | 读屏 / 键盘查看「待办」菜单按钮 | 红点 `aria-hidden=true`；`sidebar.panellist.trailing` 提供视觉隐藏的「待办有新版本：vX」描述（官方 `aria-describedby` 座）；按钮可 Tab 聚焦 |
| V-6 | 回归 | `npm test`、`check-framework.mjs .`、`node --check client.js` | 195+ 测试全过（含 `test/update.test.mjs` 8 个新用例）；框架 21 PASS / 0 FAIL；原有设置、浮窗、主页面行为不回退 |

验证：`test/update.test.mjs` 覆盖检查解析、红点点亮/消除、一键更新、图标右上角几何与官方红令牌、读屏描述、slot 注册与自动检查、设置弹窗版本与按钮、locale 双字典一致性；实机在 DSH 0.3.0-rc.4 已确认设置弹窗显示「版本 0.0.0」与「本地安装，不参与 registry 更新检测」，手动「检查更新」正常。

---

## 41. 任务标题统一 12px（覆盖 §36 的任务标题 14px）

> 用户原话：「任务标题的字比工作区的字体大了，不是一模一样的」；经确认：「任务标题调到 12px」。
> 本节只改**待办任务标题行**的字号，覆盖 §36 中任务标题统一 14px 的规定；§36 的「其他大标题加大加粗」继续有效。

### 41.1 规格

- **所有待办任务标题统一 12px**，覆盖所有待办表面；只改字号，不改字重 / 配色 / 行高 / 结构 / 交互。
  - 主页面 `.parent-title`、`.sub-title`（含 `@media (max-height:840px) and (min-width:761px)` 紧凑规则）→ **12px**。
  - 浮窗 / 右侧栏 `.ft-ghead .gt`、`.ft-sub .st`、`.ft-bhead .bn`、`.ft-bsubs` 子任务标题、`.ft-done-item`、`.ft-trash-item` → **12px**。
  - 输入框上方待办条 `.dsh-todo-dock-title`、`.dsh-todo-dock-subtitle` 及编辑态 `.dsh-todo-dock-edit` / `.dsh-todo-dock-sub .dsh-todo-dock-edit` → **12px**（行高保持 20px，进入编辑不回缩）。
  - 弹窗里的任务标题：提醒弹窗 `.remind-task`、提醒通知 `.ra-task`、旧对话弹窗子任务 `.conv-sub .stxt`、旧弹窗标题 `.dsh-todo-dialog-title`、`.dsh-todo-remind-task`、`.dsh-todo-embed .dsh-todo-title`、AI 对话弹窗头部 `.dsh-todo-ai-ttl` → **12px**。
  - 工作区悬停浮窗任务标题 `.dsh-todo-hc-title` → **12px**。
- 工作区 tab / 工作区名 / 会话标题等非任务标题的字号不变；DSH 原生侧栏完全不动。
- 大标题层级仍按 §36（页面 20px、面板 16px、详情 / 空态 22px、分区头 13px 等），保持大于任务标题。

### 41.2 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| U-1 | 功能 / 审美 | 主页面父级与子任务标题、浮窗 / 右侧栏任务标题、已完成 / 回收站 / 待办条标题、弹窗任务标题、悬停浮窗任务标题的实际 `font-size` | 全部 **12px** |
| U-2 | 审美 | 页面 / 面板 / 详情 / 分区头与任务标题对比 | 大标题仍大于任务标题（≥13px），层级与 §36 一致 |
| U-3 | 回归 | `npm test`、`node --check client.js`、`node --check index.js` | 全量测试通过（含 `task-title typography` 更新为 12px 断言） |

验证：`test/client.test.mjs` 的 `task-title typography` 用例断言所有任务标题选择器为 12px；`npm test` 全量通过。

---

## 42. 用 DSH 时间线标题创建任务与子任务（覆盖 §22 的 AI 归纳）

> 用户原话：「待办的任务标题和子任务创建，要以dsh的时间线的标题作为任务的标题和子任务」。
> 经确认：① 时间线**任务树标题**（`tree.title`）→ 待办父任务标题，任务树里的**任务标题**（`tasks[].title`，按 `parent` 层级）→ 待办子任务/嵌套子任务；② **替换 AI 归纳，时间线出现时同步**；③ 子任务**只追加去重，保留已有子任务**。
> 本节覆盖 §22 的模型标题/子任务归纳链路：不再调用 LLM；§22 的 `titleSource` 用户锁、自动关联触发点（`agent/inbox/inserted`）、无意义消息过滤、规则链路（完整原文保留在 `sourceText`/`conv`）与 `autoLink` 开关继续有效。

### 42.1 规格

- **数据来源**：Host 注入 `sessionProjections`，读取 DSH「时间线」会话投影 `timeline` 的视图（`{ trees, activeTreeId, ... }`）；取 `activeTreeId` 对应树，缺省取最后一棵树。
- **标题映射**：`tree.title` 清洗后写入该会话关联的待办根任务标题（`titleSource: 'timeline'`），仅当根标题未被用户锁（`titleSource` 为 `auto` / `ai` / `timeline`，旧数据缺省视为用户锁）且与当前不同才写入。
- **子任务映射**：`tree.tasks` 按 `parent` 关系还原父子层级，跳过 `status === 'retired'` 与空标题；以 `title`（trim、忽略大小写）对整个已存在子树去重，只追加新节点 `{done:false, open:true, prio:0, subs:[], titleSource:'timeline'}`，最多追加 100 条、层级上限 16。已有节点的标题、勾选、优先级、顺序与来源一律不动；若同名节点已存在，其时间线子任务挂到该节点下。
- **同步时机**：
  1. `agent/inbox/inserted` 规则链路落盘后，立即读一次该会话的时间线视图并同步（覆盖已有时间线的会话）。
  2. 订阅 `sessionProjections.onChanged` 的 `timeline` 键；时间线任务树出现或更新时同步到对应待办根任务（无关联根任务则不新建）。
- **无模型调用**：移除 `llm` / `agentDefaultModel` 依赖、`TODO_AI_SYSTEM_PROMPT`、`aiFailures` 与路由重试定时器；不发辅助请求、无 `[dsh-todo] ai-title skipped` 日志。
- **开关与边界**：`autoLink` 关闭时规则与时间线同步均不写入；系统注入消息与无意义消息照常静默跳过；时间线投影不可用或无任务树时保留规则结果、不报错。

### 42.2 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| T-1 | 功能 | 自动关联开，会话发消息后时间线出现任务树 `tree.title` + 层级 `tasks` | 关联根任务标题 = `tree.title`（`titleSource:'timeline'`），子任务按 `parent` 层级追加 |
| T-2 | 功能 | 时间线任务标题更新、新增顶层/子任务 | 根标题更新（未锁时）；新任务标题追加、已有子任务状态与顺序不变、无重复 |
| T-3 | 功能 | 用户双击改名（`titleSource:'user'`）或旧数据缺省来源后时间线更新 | 根标题保持用户值；时间线仍可追加子任务 |
| T-4 | 功能 | 监听时间线投影变化、无模型服务 | 辅助模型调用 0 次；`agent/inbox/inserted` 不等异步工作 |
| T-5 | 功能 | 自动关联关闭 / 系统注入消息 / 纯应答词 | 不建任务、不追加子任务、不调用时间线同步 |
| T-6 | 回归 | `npm test`、`node --check index.js`、`node ~/.dsh/skills/dsh-plugin-framework/check-framework.mjs .` | 全量测试通过（含 `test/timeline.test.mjs`）；框架 21 PASS / 0 FAIL |

验证：`test/timeline.test.mjs` 覆盖 `selectTimelineTree`、`timelineTaskForest`、`applyTimelineTree` 的标题映射/层级/去重/用户锁/上限，以及带假 `sessionProjections` 的 Host 集成用例；`npm test` 全量通过。

---

## 43. 子任务打开父级已关联对话并预填子任务标题

> 用户原话：「如果已经在父级创建了待办任务，那子任务也是打开关联父级任务的对话页面，并填写子任务标题到对话框上面」。
> 本节覆盖 §24/§26 中「任务没有自己的会话就在工作区新建空白会话」与「已发送过消息的会话不再预填标题」在**子任务**上的行为：子任务复用父级任务已关联的对话，并把自己的标题填入弹窗原生输入框。

### 43.1 根因与规格

- **根因**：`openAiConv(node)` 只读取任务自身的 `sessionId`；子任务节点没有该字段，于是每次都新建空白会话，无法看到父级任务已经建立的对话。原预填规则（`aiConvSessionHasSent`）也把已有历史的会话整体排除在外。
- **会话解析**：`openAiConv` 先看任务自身是否有 `sessionId`；没有则沿父级链向上找**最近一个**已关联会话的祖先（支持无限嵌套），用它的 `sessionId` 打开弹窗，并在请求上标记 `inheritedSession: true`。自身有 `sessionId` 的子任务仍优先打开自己的会话；没有任何祖先关联时维持原行为（新建弹窗专属空白会话 + `pendingDialogSession` 握手）。
- **预填输入框**：继承父级会话时，只要弹窗原生输入框当前为空，就把**子任务标题**写入并聚焦，即使该父级会话已经发送过消息（因为子任务操作本来就发生在已有对话里）；输入框已有草稿时不覆盖。任务自身会话仍按 §24/§26 只在空白会话预填，已发送的父级/根任务标题不再写入。
- **关闭清理**：继承父级会话且被预填过时，未发送即关闭（×、遮罩、Esc、切到另一任务）要清除该预填草稿（内存草稿 + `localStorage['dsh.conversation.<sid>'].draft`），避免子任务标题残留在父级对话输入框；**不归档**父级会话、不改父级任务的 `sessionId`。点「在主对话打开」保留草稿；已实际发送后关闭不再清空。
- **入口不变**：浮窗 / 右侧栏标题单击、左侧「待办」主页面任务行的对话气泡仍统一走 `openAiConv(node)`；弹窗头部显示所点任务的标题（子任务标题）。

### 43.2 验收

| # | 维度 | 操作 / 断言 | 必须得到的结果 |
|---|---|---|---|
| Q-1 | 功能 | 单击父级任务已关联会话（`sessionId`）的子任务 | 弹窗打开父级那个 DSH 会话的完整历史；头部是子任务标题；原生输入框为空时预填**子任务标题**并聚焦，即使父会话已有发送记录 |
| Q-2 | 功能 | 嵌套子任务（自己与直接父级都无 `sessionId`，根任务有） | 打开最近一个有 `sessionId` 的祖先会话；中间祖先有 `sessionId` 时取中间那个 |
| Q-3 | 功能 | 子任务自身有 `sessionId` | 打开自己的会话，不继承父级；不标记 `inheritedSession` |
| Q-4 | 功能 | 子任务及其祖先都没有关联会话 | 沿用原逻辑：新建弹窗专属空白会话，预填子任务标题，发送前只写 `pendingDialogSession` |
| Q-5 | 功能 | 子任务弹窗预填后未发送直接关闭，再查看父级对话输入框 | 预填草稿被清除；父级会话未被归档、父任务 `sessionId` 保持不变；点「在主对话打开」则保留草稿 |
| Q-6 | 回归 | 父级/根任务自身单击、已发送会话、`npm test`、`node --check client.js`、`check-framework.mjs .` | 根任务行为不变（已发送不预填）；全量测试通过（含 `ai-conv` 新增用例）；框架 21 PASS / 0 FAIL |

验证：`test/ai-conv.test.mjs` 新增「子任务继承父级会话并预填标题」「嵌套取最近祖先 / 自有会话优先」「无关联祖先维持新建会话」用例，并断言未发送关闭清空父会话草稿且不归档；`npm test` 全量通过。

*END OF PRD*
