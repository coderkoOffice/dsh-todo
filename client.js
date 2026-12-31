/**
 * dsh-todo-coderko — Client half.
 *
 * Registers a `sidebar.panellist` entry ("待办" / "Todo") and the matching
 * `main` panel. State comes from the Host half over /dsh-todo/*.
 */
window.__ModuleLoader__.load({
  id: 'dsh-todo-coderko',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef, useCallback, useReducer, useSyncExternalStore } = React;
    let ReactDOM = null;
    try { ReactDOM = require('react-dom'); } catch { ReactDOM = null; }
    const createPortal = ReactDOM && typeof ReactDOM.createPortal === 'function' ? ReactDOM.createPortal : null;

    // Official DSH primitives (same Button / Tooltip the session-panel toggle uses).
    let __ui = {};
    try { __ui = require('@deepseek-ai/dsh-client-ui-primitives') || {}; } catch { __ui = {}; }
    const UIButton = __ui.Button || null;
    const UITooltip = __ui.Tooltip || null;
    const UIFlatListIcon = __ui.IconFlatListOutlineRegular || null;
    const UIModal = __ui.Modal || null;
    // Official atoms for the workspace-island hover card rows.
    const UICheckbox = __ui.Checkbox || null;
    const UIStateDot = __ui.StateDot || null;
    // Same glyph DSH's right-sidebar ExpandButton / PanelChrome use
    // (mirrored panel-left-outline, regular weight).
    const UIPanelLeftOutlineRegular = __ui.IconPanelLeftOutlineRegular || null;

    // "添加电脑" is not implemented yet. Confirm with the user inside the
    // component through DSH's official Modal; the local markup is only a
    // fallback for environments where the official primitives are absent.
    const comingSoonDialogEl = ({ open, onClose, t }) => {
      const title = t('addDevice');
      const message = t('comingSoon');
      const ok = t('gotIt');
      if (UIModal) {
        return h(UIModal, {
          key: 'add-device-soon', open, onClose, title, closeLabel: t('close'), description: message,
          footer: h(UIButton, { variant: 'primary', 'data-modal-autofocus': true, onClick: onClose }, ok)
        });
      }
      if (!open) return null;
      return h('div', { key: 'add-device-soon', className: 'modal-mask open', onClick: (e) => { if (e.target === e.currentTarget) onClose(); } },
        h('div', { className: 'modal confirm-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
          h('div', { className: 'modal-head' },
            h('span', { className: 'ttl' }, title),
            h('button', { type: 'button', className: 'close', title: t('close'), onClick: onClose }, '×')),
          h('div', { className: 'confirm-body' }, h('div', { className: 'confirm-title' }, message)),
          h('div', { className: 'confirm-foot' },
            h('button', { type: 'button', className: 'conv-btn primary', id: 'comingSoonOk', onClick: onClose }, ok))));
    };

    const NS = 'dsh-todo';
    const PANEL_ID = 'dsh-todo';
    const API = '/api/dsh-todo';
    const TAB_ID = 'dsh-todo-coderko/todo';
    const TAB_KIND = 'dsh-todo';
    const FLOAT_KEY = 'dsh.todo.float.open';

    // ------------------------------------------------------------------ locale
    const zh = {
      title: '待办',
      heading: '待办清单',
      subtitle: '把要做的事拆成任务，拖一拖就能调整层级',
      addPlaceholder: '填写你的任务，回车添加',
      add: '添加',
      summaryTasks: '{tasks} 个任务 · {subs} 个子任务',
      summaryDone: '已完成 {done}/{total}',
      loading: '加载中…',
      loadFailed: '加载失败：{message}',
      saveFailed: '保存失败：{message}',
      empty: '还没有任务，先在上面添加一个吧',
      untitled: '未命名任务',
      taskFallback: '任务',
      drag: '拖动调整（上/下边缘 = 排序，中间 = 成为子任务）',
      collapse: '收起',
      expand: '展开',
      markDone: '标记完成',
      markUndone: '取消完成',
      editHint: '双击改名',
      prioNone: '设置优先级',
      prioHigh: '高',
      prioMid: '中',
      prioLow: '低',
      addSub: '添加子任务',
      del: '删除任务',
      reorder: '已调整任务位置',
      movedUnder: '已移到「{name}」下',
      deleted: '任务已被删除：{label}',
      undo: '撤销',
      trash: '回收站',
      trashEmpty: '暂无已删除任务',
      restore: '还原',
      clearTrash: '清空回收站',
      doneSection: '已完成',
      doneEmpty: '暂无已完成任务',
      activeSection: '待办',
      about: '关于',
      version: '版本 {v}',
      checkUpdate: '检查更新',
      checking: '正在检查更新…',
      upToDate: '已是最新版本',
      localInstall: '本地安装，不参与 registry 更新检测',
      foundUpdate: '发现新版本 {v}',
      publishedAt: '发布时间 {d}',
      updateTo: '更新到 {v}',
      confirmUpdate: '确认更新到 {v}？更新期间请不要关闭 DSH。',
      confirmYes: '确认更新',
      cancel: '取消',
      updating: '正在更新…',
      stepChecking: '检查目标版本',
      stepRemoving: '移除当前版本',
      stepInstalling: '安装新版本',
      stepRestoring: '恢复旧版本',
      updateOk: '更新完成，当前版本 {v}',
      updateFailed: '更新失败：{message}',
      updateCancelled: '更新已取消',
      restored: '旧版本已恢复',
      restoreFailed: '旧版本未能恢复，请查看插件页',
      refused: '无法检查更新：{reason}',
      noneEligible: '发现 {n} 个新版本，但没有可用候选（预发布 / 已弃用 / 不兼容）',
      needNewerDsh: '需要先升级 DSH：{v} 与当前 DSH 不兼容',
      hintInside: '松开 → 移入「{name}」',
      hintBefore: '松开 → 放到「{name}」之前',
      hintAfter: '松开 → 放到「{name}」之后',
      childCount: '{done}/{total}',
      openSidebar: '在右侧栏打开',
      collapseSidebar: '收起右侧栏',
      close: '关闭', gotIt: '知道了',
      pendingCount: '未完成 {n} 项',
      switchDevice: '切换 DSH 电脑', addDevice: '添加电脑', comingSoon: '敬请期待',
      deviceLocal: '本机', deviceRemote: '远程电脑', deviceServer: '服务器', deviceOnline: '在线', deviceOffline: '离线',
      deviceOfflineToast: '设备离线：{name}',
      deviceSwitched: '已切换到：{name}',
      newWorkspace: '新建工作区',
      newWorkspaceName: '新项目 {n}', newTaskTitle: '新任务',
      prevWorkspace: '上一个工作区', nextWorkspace: '下一个工作区',
      workspaceSwitched: '已切换到工作区：{name}',
      unread: '未读', waitReply: '待回答', failedLabel: '失败', inConversation: '对话中', inProgress: '进行中',
      autoLink: '自动关联对话并生成任务', autoLinkOn: '已开启：发消息自动建待办', autoLinkOff: '已关闭',
      summaryTasksShort: '{tasks} 个任务 · {subs} 个子任务',
      summaryInline: '已完成 {done}/{total}',
      remind: '设置任务提醒', remindFor: '设置任务提醒', remindQuick5: '5 分钟后', remindQuick30: '30 分钟后', remindQuick60: '1 小时后',
      remindTomorrow: '明天 9:00', remindCustom: '自定义时间', remindClear: '清除提醒', remindAt: '提醒时间',
      repeatNone: '不重复', repeatDaily: '每天', repeatWeekly: '每周', repeatMonthly: '每月',
      remindSaved: '已设置提醒', remindCleared: '已清除提醒',
      remindAlertTitle: '任务提醒', remindSnooze: '稍后提醒 · 10 分钟', remindOk: '知道了', remindDue: '到时间了',
      remindWeekdays: '重复的星期',
      wd0: '日', wd1: '一', wd2: '二', wd3: '三', wd4: '四', wd5: '五', wd6: '六',
      convTitle: '任务对话', convEmpty: '还没有对话，输入需求开始与 AI 对话…',
      convPlaceholder: '发消息或描述任务，继续与 AI 对话…', convDraft: '保存草稿', convSend: '发送',
      convDraftSaved: '草稿保存成功', convSent: '已发送', convSubs: '子任务', convAddSub: '＋ 添加子任务',
      convReply: '好的，已收到。我会按这个继续处理「{name}」。',
      aiConvTitle: '与 AI 对话', aiConvOpenMain: '在主对话打开', aiConvReady: '已把任务标题填入对话输入框',
      aiConvOpening: '正在打开对话…',
      aiConvNoWorkspace: '没有可用的工作区，无法发起 AI 对话', aiConvStartFailed: '无法打开 AI 对话：{message}',
      remindLeft: '还有 {n} 分钟',
      leftCount: '未完成',
      clickToEdit: '点击修改',
      deviceConnected: '已连接远程 DSH：{name}',
      deviceOfflineAdd: '设备离线，无法新增项目',
      newProjectName: '新项目 {n}',
      projectAdded: '已新增项目「{name}」',
      projectAddedRemote: '已在远程 DSH「{dev}」创建工作区「{name}」',
      workspaceSwitchedInline: '已切换到工作区「{name}」',
      mdParentTitle: '父级任务',
      mdNewParent: '新建任务',
      mdFilterAll: '全部', mdFilterOpen: '未完成', mdFilterDone: '已完成',
      mdChildTitle: '子任务列表',
      mdNoSelection: '未选择父级',
      mdStatusRunning: '进行中', mdStatusReady: '可以收尾', mdStatusDone: '父级已完成',
      mdDoneProgress: '已完成 {done} / {total}',
      mdRemain: '还有 {n} 项待完成', mdAllDone: '全部完成', mdNoSub: '暂无子任务',
      mdSubHead: '子任务',
      mdDeleteParent: '删除父级任务', mdDeleteSub: '删除子任务',
      mdDeletedParent: '已删除父级任务：{title}，可在回收站还原',
      mdDeletedSub: '已删除子任务：{title}，可在回收站还原',
      mdRestored: '已还原：{title}',
      mdRestoreLabel: '还原：{title}',
      mdRestoreFailed: '无法还原该项目，请刷新后重试',
      mdDeleteLabel: '{action}：{title}',
      mdCheckLabel: '{action}：{title}',
      mdProgress: '完成进度',
      mdWorkspaceTabs: '工作区',
      mdParentAdded: '已添加父级任务，可继续添加子任务',
      mdTrashCleared: '已清空回收站（{n} 项），无法恢复',
      mdOrphan: '原父级已删除，请先还原父级任务',
      mdTrashEmpty: '回收站为空',
      mdTrashTools: '共 {n} 项',
      mdTrashParentMeta: '{done}/{total} 子任务 · 已删除',
      mdTrashSubMeta: '来自：{name}',
      mdNewWorkspaceName: '新工作区 {n}',
      mdWorkspaceAdded: '已新建并切换到工作区：{name}',
      mdDeviceSwitched: '已切换到 DSH 电脑：{name}',
      mdDeviceOffline: '设备离线，无法切换：{name}',
      mdDeviceSync: '已同步远程 DSH「{name}」：{n} 个父级任务',
      mdDeviceFoot: '离线设备不可切换；远程电脑 / 服务器可点顶部 ↻ 同步任务。',
      mdSyncTitle: '同步远程任务',
      mdParentCount: '{n} 个父级', mdSubCount: '{n} 个子任务', mdDoneCount: '已完成 {n}',
      mdEmptyTasks: '暂无任务', mdPickTask: '请选择任务', mdSubEmpty: '暂无子任务',
      mdOpenConversation: '任务对话', mdOpenOrigin: '打开原会话', mdRemindLabel: '提醒：{when}（点击修改）',
      mdReminderTip: '提醒：{when}', mdDeleteTask: '删除任务', mdDrag: '拖动排序', mdPriorityLabel: '优先级：{label}',
      mdPrioritySet: '优先级：{label}', mdSessionCreated: '已创建会话：{name}', mdSwitchedSession: '已切换到对话：{name}',
      mdRemindSetNow: '已设提醒：{when}', mdRepeatToast: '重复提醒：{label}', mdRepeatSuffix: '重复',
      mdSmartSet: '已识别时间 {when}，已设置提醒', mdAddCancelled: '已取消添加', mdTaskAdded: '已添加任务',
      mdTypeThenEnter: '输入任务名后回车确认', mdPickTime: '请选择时间', mdClearConfirmTitle: '确定清空回收站吗？',
      mdClearConfirmBody: '回收站内的 {n} 个任务将被永久删除，清空后无法恢复。', taskDeleted: '任务已被删除', secondsShort: '秒',
      mdSmartHint: '已识别时间：{when}', mdParentMainLabel: '父级任务：{title}，子任务已完成 {done}/{total}',
      mdChildCount: '{done}/{total} 子任务', mdNoSubShort: '无子任务', mdDeletedSuffix: '已删除',
      mdRingLabel: '完成进度 {pct}%', mdAddSubtask: '添加子任务', mdAddSub: '添加子任务',
      mdSubListLabel: '子任务列表', mdParentsUnit: '个父级', mdSubsUnit: '个子任务', mdDonePrefix: '已完成',
      mdFilterLabel: '筛选任务', mdParentListLabel: '父级任务列表',
      dockLabel: '当前会话待办', dockExpand: '展开子任务', dockCollapse: '收起子任务', dockSubList: '子任务列表',
      dockDoneToast: '已完成：{title}', dockRestoreToast: '已恢复：{title}',
      dockTitleSaved: '已更新任务标题：{title}', dockSubTitleSaved: '已更新子任务标题：{title}',
      dockTitleInput: '任务标题',
      skin: '皮肤', skinFollow: '跟随 DSH', skinLight: '浅色', skinDark: '深色',
      skinFollowLight: '皮肤：跟随 DSH（当前浅色）', skinFollowDark: '皮肤：跟随 DSH（当前深色）',
      skinLightLabel: '皮肤：浅色', skinDarkLabel: '皮肤：深色',
      settings: '待办设置', settingsDesc: '这些设置只作用于待办，不会改动 DSH 的全局设置。',
      settingsAppearance: '外观', settingsAppearanceDesc: '选择待办界面的明暗外观；右上角的皮肤按钮仍可直接循环切换。',
      settingsAutoLinkDesc: '开启后，在 DSH 对话里发送消息会自动创建并更新待办任务。',
      settingsVersion: '版本与更新', updateDotLabel: '待办有新版本',
      settingsDone: '完成',
      wsIconTitle: '自定义工作区图标', wsIconDesc: '上传一张图片作为这个工作区在顶栏灵动岛上的图标；未上传时显示工作区名首字母。',
      wsIconUpload: '上传图标', wsIconReplace: '更换图标', wsIconRemove: '移除图标', wsIconDone: '完成',
      wsIconDefault: '当前使用首字母', wsIconCustom: '当前使用自定义图标',
      wsIconHint: '支持 PNG、JPG、WebP、SVG；会自动缩成 64×64 的小图标，保存在本地。',
      wsIconTooLarge: '图片不能超过 4 MB', wsIconBadType: '只支持 PNG、JPG、WebP、SVG 图片', wsIconBadFile: '无法读取这张图片',
      wsIconUpdated: '已更新「{name}」的图标', wsIconRemoved: '已移除工作区图标，改用首字母',
      skinSwitchName: '{label}，点击切换到{mode}',
      hoverIslandLabel: '{name} {count} 个上岛任务，悬停查看列表',
      hoverCardLabel: '工作区上岛任务',
      hoverIslandCount: '上岛 {active} / {total}',
      hoverScopeHint: '仅上岛任务（含 DSH 状态）',
      hoverActionHint: '点标题开对话 · 勾选完成',
      hoverEmpty: '该工作区上岛任务已全部勾选完成',
      hoverJustDone: '本次已勾选完成（{count}）',
      hoverCoexistHint: '跟随鼠标定位，超出页面贴边；移入后停住方便点击，鼠标移开自动收起。',
      hoverMarkDoneTask: '标记完成：{title}',
      hoverUncheckTask: '取消完成：{title}',
      hoverTitleHint: '点击打开任务对话'};
    const en = {
      title: 'Todo',
      heading: 'Todo list',
      subtitle: 'Break work into tasks — drag a task to change its level or order',
      addPlaceholder: 'Add a task and press Enter',
      add: 'Add',
      summaryTasks: '{tasks} tasks · {subs} subtasks',
      summaryDone: '{done}/{total} done',
      loading: 'Loading…',
      loadFailed: 'Failed to load: {message}',
      saveFailed: 'Save failed: {message}',
      empty: 'No tasks yet. Add one above.',
      untitled: 'Untitled task',
      taskFallback: 'Task',
      drag: 'Drag to move (top/bottom edge = reorder, middle = nest)',
      collapse: 'Collapse',
      expand: 'Expand',
      markDone: 'Mark done',
      markUndone: 'Mark not done',
      editHint: 'Double-click to rename',
      prioNone: 'Set priority',
      prioHigh: 'High',
      prioMid: 'Medium',
      prioLow: 'Low',
      addSub: 'Add subtask',
      del: 'Delete task',
      reorder: 'Task moved',
      movedUnder: 'Moved under “{name}”',
      deleted: 'Task deleted: {label}',
      undo: 'Undo',
      trash: 'Trash',
      trashEmpty: 'Trash is empty',
      restore: 'Restore',
      clearTrash: 'Empty trash',
      doneSection: 'Completed',
      doneEmpty: 'No completed tasks yet',
      activeSection: 'To do',
      about: 'About',
      version: 'Version {v}',
      checkUpdate: 'Check for updates',
      checking: 'Checking for updates…',
      upToDate: 'You are up to date',
      localInstall: 'Local install — not eligible for registry update checks',
      foundUpdate: 'New version {v} available',
      publishedAt: 'Published {d}',
      updateTo: 'Update to {v}',
      confirmUpdate: 'Update to {v}? Keep DSH open while it runs.',
      confirmYes: 'Confirm update',
      cancel: 'Cancel',
      updating: 'Updating…',
      stepChecking: 'Checking target',
      stepRemoving: 'Removing installed version',
      stepInstalling: 'Installing new version',
      stepRestoring: 'Restoring previous version',
      updateOk: 'Updated — now on {v}',
      updateFailed: 'Update failed: {message}',
      updateCancelled: 'Update cancelled',
      restored: 'The previous version was restored',
      restoreFailed: 'The previous version could not be restored — check the Plugins page',
      refused: 'Cannot check for updates: {reason}',
      noneEligible: '{n} newer versions found, but none are eligible (prerelease / deprecated / incompatible)',
      needNewerDsh: 'Upgrade DSH first: {v} is incompatible with this DSH',
      hintInside: 'Release → nest under “{name}”',
      hintBefore: 'Release → before “{name}”',
      hintAfter: 'Release → after “{name}”',
      childCount: '{done}/{total}',
      openSidebar: 'Open in the right sidebar',
      collapseSidebar: 'Collapse the right sidebar',
      close: 'Close', gotIt: 'Got it',
      pendingCount: '{n} pending',
      switchDevice: 'Switch DSH computer', addDevice: 'Add computer', comingSoon: 'Coming soon',
      deviceLocal: 'This computer', deviceRemote: 'Remote computer', deviceServer: 'Server', deviceOnline: 'Online', deviceOffline: 'Offline',
      deviceOfflineToast: 'Device offline: {name}',
      deviceSwitched: 'Switched to: {name}',
      newWorkspace: 'New workspace',
      newWorkspaceName: 'New project {n}', newTaskTitle: 'New task',
      prevWorkspace: 'Previous workspace', nextWorkspace: 'Next workspace',
      workspaceSwitched: 'Switched to workspace: {name}',
      unread: 'Unread', waitReply: 'Waiting', failedLabel: 'Failed', inConversation: 'In conversation', inProgress: 'Running',
      autoLink: 'Auto-link chat to tasks', autoLinkOn: 'On: new messages create tasks', autoLinkOff: 'Off',
      summaryTasksShort: '{tasks} tasks · {subs} subtasks',
      summaryInline: '{done}/{total} done',
      remind: 'Set a reminder', remindFor: 'Set a reminder', remindQuick5: 'In 5 minutes', remindQuick30: 'In 30 minutes', remindQuick60: 'In 1 hour',
      remindTomorrow: 'Tomorrow 9:00', remindCustom: 'Custom time', remindClear: 'Clear reminder', remindAt: 'Remind at',
      repeatNone: 'No repeat', repeatDaily: 'Daily', repeatWeekly: 'Weekly', repeatMonthly: 'Monthly',
      remindSaved: 'Reminder set', remindCleared: 'Reminder cleared',
      remindAlertTitle: 'Reminder', remindSnooze: 'Snooze · 10 minutes', remindOk: 'OK', remindDue: 'Due now',
      remindWeekdays: 'Repeat on',
      wd0: 'Sun', wd1: 'Mon', wd2: 'Tue', wd3: 'Wed', wd4: 'Thu', wd5: 'Fri', wd6: 'Sat',
      convTitle: 'Task conversation', convEmpty: 'No messages yet — type a request to start.',
      convPlaceholder: 'Send a message or describe the task…', convDraft: 'Save draft', convSend: 'Send',
      convDraftSaved: 'Draft saved', convSent: 'Sent', convSubs: 'Subtasks', convAddSub: '＋ Add subtask',
      convReply: 'Got it — saved this message to the task.',
      aiConvTitle: 'AI conversation', aiConvOpenMain: 'Open in main chat', aiConvReady: 'Task title filled into the composer',
      aiConvOpening: 'Opening conversation…',
      aiConvNoWorkspace: 'No workspace available to start an AI conversation', aiConvStartFailed: 'Could not open the AI conversation: {message}',
      remindLeft: '{n} min left',
      leftCount: 'open',
      clickToEdit: 'click to change',
      deviceConnected: 'Connected to remote DSH: {name}',
      deviceOfflineAdd: 'Device offline, cannot add a project',
      newProjectName: 'New project {n}',
      projectAdded: 'Added project “{name}”',
      projectAddedRemote: 'Created workspace “{name}” in remote DSH “{dev}”',
      workspaceSwitchedInline: 'Switched to workspace “{name}”',
      mdParentTitle: 'Parent tasks',
      mdNewParent: 'New task',
      mdFilterAll: 'All', mdFilterOpen: 'Open', mdFilterDone: 'Completed',
      mdChildTitle: 'Subtasks',
      mdNoSelection: 'No parent selected',
      mdStatusRunning: 'In progress', mdStatusReady: 'Ready to close', mdStatusDone: 'Parent completed',
      mdDoneProgress: '{done} / {total} done',
      mdRemain: '{n} remaining', mdAllDone: 'All done', mdNoSub: 'No subtasks',
      mdSubHead: 'Subtasks',
      mdDeleteParent: 'Delete parent task', mdDeleteSub: 'Delete subtask',
      mdDeletedParent: 'Parent task deleted: {title}. Restore it from the trash.',
      mdDeletedSub: 'Subtask deleted: {title}. Restore it from the trash.',
      mdRestored: 'Restored: {title}',
      mdRestoreLabel: 'Restore: {title}',
      mdRestoreFailed: 'Could not restore this item. Refresh and try again.',
      mdDeleteLabel: '{action}: {title}',
      mdCheckLabel: '{action}: {title}',
      mdProgress: 'Progress',
      mdWorkspaceTabs: 'Workspaces',
      mdParentAdded: 'Parent task added — you can add subtasks now',
      mdTrashCleared: 'Trash emptied ({n} items); this cannot be undone',
      mdOrphan: 'The original parent was deleted. Restore the parent task first.',
      mdTrashEmpty: 'Trash is empty',
      mdTrashTools: '{n} item(s)',
      mdTrashParentMeta: '{done}/{total} subtasks · deleted',
      mdTrashSubMeta: 'From: {name}',
      mdNewWorkspaceName: 'New workspace {n}',
      mdWorkspaceAdded: 'Created and switched to workspace: {name}',
      mdDeviceSwitched: 'Switched to DSH computer: {name}',
      mdDeviceOffline: 'Device offline, cannot switch: {name}',
      mdDeviceSync: 'Synced remote DSH “{name}”: {n} parent tasks',
      mdDeviceFoot: 'Offline devices cannot be switched; remote computers / servers support the ↻ button above.',
      mdSyncTitle: 'Sync remote tasks',
      mdParentCount: '{n} parents', mdSubCount: '{n} subtasks', mdDoneCount: '{n} done',
      mdEmptyTasks: 'No tasks', mdPickTask: 'Select a task', mdSubEmpty: 'No subtasks',
      mdOpenConversation: 'Task conversation', mdOpenOrigin: 'Open original session', mdRemindLabel: 'Reminder: {when} (click to edit)',
      mdReminderTip: 'Reminder: {when}', mdDeleteTask: 'Delete task', mdDrag: 'Drag to reorder', mdPriorityLabel: 'Priority: {label}',
      mdPrioritySet: 'Priority: {label}', mdSessionCreated: 'Session created: {name}', mdSwitchedSession: 'Switched to conversation: {name}',
      mdRemindSetNow: 'Reminder set: {when}', mdRepeatToast: 'Repeat: {label}', mdRepeatSuffix: ' repeat',
      mdSmartSet: 'Recognized {when}; reminder set', mdAddCancelled: 'Add cancelled', mdTaskAdded: 'Task added',
      mdTypeThenEnter: 'Type a task name and press Enter', mdPickTime: 'Choose a time', mdClearConfirmTitle: 'Empty the trash?',
      mdClearConfirmBody: 'The {n} item(s) in Trash will be permanently deleted. This cannot be undone.', taskDeleted: 'Task deleted', secondsShort: 's',
      mdSmartHint: 'Recognized time: {when}', mdParentMainLabel: 'Parent task: {title}, {done} of {total} subtasks done',
      mdChildCount: '{done}/{total} subtasks', mdNoSubShort: 'No subtasks', mdDeletedSuffix: 'Deleted',
      mdRingLabel: '{pct}% complete', mdAddSubtask: 'Add subtask', mdAddSub: 'Add subtask',
      mdSubListLabel: 'Subtask list', mdParentsUnit: 'parents', mdSubsUnit: 'subtasks', mdDonePrefix: 'Done',
      mdFilterLabel: 'Filter tasks', mdParentListLabel: 'Parent task list',
      dockLabel: 'Current conversation todo', dockExpand: 'Expand subtasks', dockCollapse: 'Collapse subtasks', dockSubList: 'Subtask list',
      dockDoneToast: 'Done: {title}', dockRestoreToast: 'Restored: {title}',
      dockTitleSaved: 'Task title updated: {title}', dockSubTitleSaved: 'Subtask title updated: {title}',
      dockTitleInput: 'Task title',
      skin: 'Skin', skinFollow: 'Follow DSH', skinLight: 'Light', skinDark: 'Dark',
      skinFollowLight: 'Skin: Follow DSH (currently light)', skinFollowDark: 'Skin: Follow DSH (currently dark)',
      skinLightLabel: 'Skin: Light', skinDarkLabel: 'Skin: Dark',
      settings: 'Todo settings', settingsDesc: 'These settings only affect Todo and never change DSH global settings.',
      settingsAppearance: 'Appearance', settingsAppearanceDesc: 'Choose the light or dark appearance for Todo; the skin button in the header still cycles directly.',
      settingsAutoLinkDesc: 'When on, sending a message in a DSH conversation automatically creates and updates todo tasks.',
      settingsVersion: 'Version & updates', updateDotLabel: 'Todo update available',
      settingsDone: 'Done',
      wsIconTitle: 'Custom workspace icon', wsIconDesc: 'Upload an image to use as this workspace\'s icon in the top-bar island. Without one, the workspace\'s first letter is used.',
      wsIconUpload: 'Upload icon', wsIconReplace: 'Change icon', wsIconRemove: 'Remove icon', wsIconDone: 'Done',
      wsIconDefault: 'Using the first letter', wsIconCustom: 'Using a custom icon',
      wsIconHint: 'PNG, JPG, WebP or SVG; resized to a 64×64 icon and stored locally.',
      wsIconTooLarge: 'The image must be 4 MB or smaller', wsIconBadType: 'Only PNG, JPG, WebP and SVG images are supported', wsIconBadFile: 'Couldn\'t read this image',
      wsIconUpdated: 'Updated the icon for “{name}”', wsIconRemoved: 'Workspace icon removed — using the first letter',
      skinSwitchName: '{label} · Click to switch to {mode}',
      hoverIslandLabel: '{name} · {count} on-island tasks, hover to view',
      hoverCardLabel: 'Workspace on-island tasks',
      hoverIslandCount: 'On island {active} / {total}',
      hoverScopeHint: 'On-island tasks only (with DSH status)',
      hoverActionHint: 'Title opens chat · checkbox to complete',
      hoverEmpty: 'All on-island tasks in this workspace are done',
      hoverJustDone: 'Completed this session ({count})',
      hoverCoexistHint: 'Follows the cursor and clamps to the viewport edge; stops when hovered so you can click. Move away to dismiss.',
      hoverMarkDoneTask: 'Mark done: {title}',
      hoverUncheckTask: 'Mark not done: {title}',
      hoverTitleHint: 'Click to open task conversation'};

    // -------------------------------------------------------------- pure helpers
    function clone(value) { return JSON.parse(JSON.stringify(value)); }
    function newId() { return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

    function findPath(nodes, id, parentId) {
      if (!Array.isArray(nodes)) return null;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n.id === id) return { arr: nodes, index: i, node: n, parentId: parentId === undefined ? null : parentId };
        if (n.subs && n.subs.length) {
          const r = findPath(n.subs, id, n.id);
          if (r) return r;
        }
      }
      return null;
    }

    function subtreeHas(node, id) {
      if (!node) return false;
      if (node.id === id) return true;
      return (node.subs || []).some((s) => subtreeHas(s, id));
    }

    function subtreeIds(node) {
      const out = [];
      (function walk(n) { out.push(n.id); (n.subs || []).forEach(walk); })(node);
      return out;
    }

    // ------------------------------------------------------- DSH session status
    // Live status projection from the official `uiSession.sessionStatus` table.
    // It is overlaid at render time (never written back to state.json) so every
    // linked root reflects DSH's running / attention / failed / done state.
    const dshStatus = { snap: Object.freeze({}), listeners: new Set() };
    let statusOverlayCache = null;
    function getDshStatusSnap() { return dshStatus.snap; }
    function subscribeDshStatus(fn) { dshStatus.listeners.add(fn); return () => { dshStatus.listeners.delete(fn); }; }
    /**
     * One primary status per DSH session / task. Priority:
     * running → attention (approval / question) → failed → done (unread).
     * A task never carries multiple statuses at once.
     */
    function deriveDshStatus(entry) {
      if (!entry) return null;
      if (entry.running === true) return 'running';
      if (entry.pendingInteraction) return 'attention';
      if (entry.completionFailed === true) return 'failed';
      if (entry.completionUnread === true) return 'done';
      return null;
    }
    function setDshStatuses(map) {
      const next = {};
      for (const key of Object.keys(map || {})) {
        const st = deriveDshStatus(map[key]);
        if (st) next[key] = st;
      }
      dshStatus.snap = Object.freeze(next);
      statusOverlayCache = null;
      dshStatus.listeners.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
      store.listeners.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
    }
    /** Shallow-clone only devices/projects/roots whose linked status changed. */
    function withDshStatus(st) {
      if (!st || !Array.isArray(st.devices)) return st;
      const statuses = dshStatus.snap;
      if (!Object.keys(statuses).length) return st;
      if (statusOverlayCache && statusOverlayCache.st === st && statusOverlayCache.statuses === statuses) {
        return statusOverlayCache.result;
      }
      const devices = st.devices.map((dev) => {
        let devChanged = false;
        const projects = (dev.projects || []).map((proj) => {
          let projChanged = false;
          const roots = (proj.roots || []).map((root) => {
            if (!root || !root.sessionId) return root;
            const next = statuses[root.sessionId] || null;
            if ((root.status || null) === next) return root;
            projChanged = true;
            const copy = Object.assign({}, root);
            if (next) copy.status = next;
            else delete copy.status;
            return copy;
          });
          if (!projChanged) return proj;
          return Object.assign({}, proj, { roots });
        });
        if (projects.some((p, i) => p !== (dev.projects || [])[i])) devChanged = true;
        return devChanged ? Object.assign({}, dev, { projects }) : dev;
      });
      const result = devices.some((d, i) => d !== st.devices[i]) ? Object.assign({}, st, { devices }) : st;
      statusOverlayCache = { st, statuses, result };
      return result;
    }

    // Workspaces (projects) live inside devices; the active project's roots
    // and trash are what every view renders.
    function curDevice(st) {
      const list = (st && st.devices) || [];
      return list.find((d) => d.id === st.activeDeviceId) || list[0] || null;
    }
    function curProject(st) {
      const dev = curDevice(st);
      if (!dev) return null;
      const list = dev.projects || [];
      return list.find((p) => p.id === st.activeProjectId) || list[0] || null;
    }
    function viewRoots(st) { const p = curProject(st); return p ? p.roots : []; }
    // Tolerate a host still serving a schema-1 document (roots/trash at top level).
    // Keep the user's real tasks in one workspace; fabricate no device name or
    // sample tasks. The same 'p-legacy' id is used by the host migration.
    function withDevices(st) {
      if (!st) return st;
      const base = Array.isArray(st.devices) && st.devices.length ? st : Object.assign({}, st, {
        devices: [{ id: 'local', name: '本机', kind: 'local', online: true,
          projects: [{ id: 'p-legacy', name: '默认工作区', roots: Array.isArray(st.roots) ? st.roots : [], trash: Array.isArray(st.trash) ? st.trash : [] }] }],
        activeDeviceId: 'local', activeProjectId: 'p-legacy'
      });
      return withDshStatus(base);
    }
    function viewTrash(st) { const p = curProject(st); return p ? p.trash : []; }

    /** The heart of drag-and-drop: move `dragId` relative to `targetId` (before / inside / after). Takes a roots array, returns a new roots array. */
    function applyDrop(roots, dragId, targetId, zone) {
      if (!Array.isArray(roots)) return null;
      if (dragId === targetId) return null;
      const dragLoc = findPath(roots, dragId);
      if (!dragLoc) return null;
      if (subtreeHas(dragLoc.node, targetId)) return null; // never drop a task into its own subtree
      if (!findPath(roots, targetId)) return null;
      const next = clone(roots);
      const d = findPath(next, dragId);
      const moved = d.arr.splice(d.index, 1)[0];
      if (zone === 'inside') {
        const t = findPath(next, targetId);
        if (!t) return null;
        t.node.subs = Array.isArray(t.node.subs) ? t.node.subs : [];
        t.node.subs.push(moved);
        t.node.open = true;
      } else {
        const t = findPath(next, targetId);
        if (!t) return null;
        t.arr.splice(t.index + (zone === 'after' ? 1 : 0), 0, moved);
      }
      return next;
    }

    function statsOf(roots) {
      let total = 0, done = 0, subs = 0;
      const walk = (n, depth) => {
        total += 1;
        if (n.done) done += 1;
        if (depth > 0) subs += 1;
        (n.subs || []).forEach((c) => walk(c, depth + 1));
      };
      (roots || []).forEach((n) => walk(n, 0));
      return { total, done, tasks: (roots || []).length, subs };
    }

    function childStats(node) {
      let total = 0, done = 0;
      (node.subs || []).forEach((c) => { total += 1; if (c.done) done += 1; });
      return { total, done };
    }

    function descStats(node) {
      let total = 0, done = 0;
      (function walk(n) { (n.subs || []).forEach((c) => { total += 1; if (c.done) done += 1; walk(c); }); })(node);
      return { total, done };
    }

    /**
     * Subtask-only stats (prototype subStatsOf): a shared session's direct children are
     * 大任务 groups (not subtasks) and are only counted through their own subtask children.
     */
    function subStatsOf(node) {
      let total = 0, done = 0;
      (function walk(o) {
        (o.subs || []).forEach((c) => {
          if (!o.shared) { total += 1; if (c.done) done += 1; }
          walk(c);
        });
      })(node);
      return { total, done };
    }

    /* ---------- pure helpers for the master/detail page (PRD §19) ---------- */
    function filterRoots(roots, filter) {
      const list = Array.isArray(roots) ? roots : [];
      if (filter === 'all') {
        // PRD M-07: completed parents stay in the list but move to the bottom, stably.
        return list
          .map((r, i) => ({ r, i }))
          .sort((a, b) => (a.r.done ? 1 : 0) - (b.r.done ? 1 : 0) || a.i - b.i)
          .map((x) => x.r);
      }
      if (filter === 'open') return list.filter((r) => !r.done);
      if (filter === 'done') return list.filter((r) => r.done);
      return list.slice();
    }

    function masterOverview(roots) {
      const list = Array.isArray(roots) ? roots : [];
      let open = 0, subs = 0, subsDone = 0;
      list.forEach((root) => {
        if (!root.done) open += 1;
        const st = subStatsOf(root);
        subs += st.total;
        subsDone += st.done;
      });
      return { all: list.length, open, done: list.length - open, subs, subsDone };
    }

    /** Existing trash entries use { parentId, index, node }; parentId === null means a root. */
    function trashKindOf(entry) {
      return entry && entry.parentId ? 'sub' : 'parent';
    }

    function trashTitleOf(entry) {
      if (!entry) return '';
      if (typeof entry.title === 'string') return entry.title;
      if (typeof entry.label === 'string') return entry.label;
      return (entry.node && entry.node.title) || '';
    }

    function trashParentTitleOf(entry, roots) {
      if (!entry || !entry.parentId) return '';
      if (typeof entry.parentTitle === 'string') return entry.parentTitle;
      const loc = findPath(roots || [], entry.parentId);
      return loc && loc.node ? (loc.node.title || '') : '';
    }

    function clampRestoreIndex(index, length) {
      const n = Number(index);
      if (!Number.isFinite(n)) return Math.max(0, length);
      return Math.max(0, Math.min(Math.trunc(n), Math.max(0, length)));
    }

    /**
     * Restore one trash entry into a project draft. Mutates the draft only.
     * Returns { ok:false, orphan:true } when a subtask's parent is gone.
     */
    function restoreEntryInProject(project, entry) {
      if (!project || !entry || !entry.node) return { ok:false };
      const list = Array.isArray(project.trash) ? project.trash : [];
      const idx = list.findIndex((e) => e && e.node && e.node.id === entry.node.id && e.at === entry.at);
      if (idx < 0) return { ok:false };
      const kind = trashKindOf(entry);
      let parent = null;
      let arr = Array.isArray(project.roots) ? project.roots : (project.roots = []);
      if (kind === 'sub') {
        const loc = findPath(arr, entry.parentId);
        if (!loc || !loc.node) return { ok:false, orphan:true };
        parent = loc.node;
        parent.subs = Array.isArray(parent.subs) ? parent.subs : [];
        arr = parent.subs;
      }
      list.splice(idx, 1);
      arr.splice(clampRestoreIndex(entry.index, arr.length), 0, entry.node);
      if (parent) parent.open = true;
      return { ok:true, node:entry.node, kind };
    }

    /** Esc inside a text field keeps its native behavior (PRD M-12 exclusion). */
    function isEditableEscTarget(target) {
      if (!target || typeof target.closest !== 'function') return false;
      return !!target.closest('input, textarea, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]');
    }

    function cyclePrio(p) { return p === 0 ? 3 : (p || 0) - 1; }

    /** Every descendant of a node (not the node itself) — unread is aggregated over these. */
    function leavesOf(node) {
      const out = [];
      (function walk(n) { (n.subs || []).forEach((c) => { out.push(c); walk(c); }); })(node);
      return out;
    }
    function nodeHasConv(n) { return !!(n && Array.isArray(n.conv) && n.conv.length > 0); }
    function leafUnread(s) { return !!(s && s.unread && nodeHasConv(s)); }
    function hasUnreadOf(node) { return leavesOf(node).some(leafUnread); }

    /**
     * Prototype renderSummary(), one recursive walk over running + TASKS:
     *  - allTotal/allDone/pct/leftN only count subtasks (depth > 0 in our uniform model);
     *  - ring segments are driven by the explicit status only; a checked task without a
     *    status is NOT a done segment (PRD §2.3);
     *  - runningN is the number of objects with status 'running' (对话中), used by both
     *    the second summary line and the ring's 对话中 segment;
     *  - completedN is the blue 已完成 segment: checked tasks with NO explicit status and
     *    no unread flag (PRD §2.3). It is always the FIRST ring segment at 12 o'clock.
     *  - displayed status counts follow the prototype exactly.
     */
    function summaryOf(roots) {
      let allTotal = 0, allDone = 0, unreadN = 0, waitingN = 0, failedN = 0;
      const seg = { completed: 0, left: 0, done: 0, attention: 0, failed: 0, running: 0 };
      const seen = new Set();
      const walk = (o, isSub) => {
        if (!o || seen.has(o)) return;
        seen.add(o);
        if (isSub) { allTotal += 1; if (o.done) allDone += 1; }
        const st = o.status || '';
        if (st && Object.prototype.hasOwnProperty.call(seg, st)) seg[st] += 1;
        else if (!o.done) seg.left += 1;
        // 蓝色「已完成」：勾选完成、无任何显式状态（未读/待回答/对话中/失败等）、也不是未完成
        if (o.done && !st && !o.unread) seg.completed += 1;
        if (st === 'done') unreadN += 1;
        else if (st === 'attention') { unreadN += 1; waitingN += 1; }
        else if (st === 'failed') failedN += 1;
        (Array.isArray(o.subs) ? o.subs : []).forEach((c) => walk(c, !o.shared));
      };
      (roots || []).forEach((r) => walk(r, false));
      const segTotal = seg.completed + seg.left + seg.done + seg.attention + seg.failed + seg.running || 1;
      return {
        tasks: (roots || []).length, allTotal, allDone,
        pct: allTotal ? Math.round((allDone / allTotal) * 100) : 0,
        leftN: Math.max(0, allTotal - allDone),
        completedN: seg.completed, unreadN, waitingN, failedN, runningN: seg.running, seg, segTotal
      };
    }

    // A workspace icon is a small raster data URL stored on the project
    // (`project.icon`). The host validates the same shape again before it is
    // written to state.json; an absent/invalid icon falls back to the initial.
    const WORKSPACE_ICON_MAX_CHARS = 96 * 1024;
    const WORKSPACE_ICON_DATA_URL = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

    function sanitizeWorkspaceIcon(value) {
      return typeof value === 'string' && value.length > 0 && value.length <= WORKSPACE_ICON_MAX_CHARS
        && WORKSPACE_ICON_DATA_URL.test(value) ? value : '';
    }

    /** First character of the workspace title, uppercased for Latin initials. */
    function workspaceIconLetter(name) {
      const text = String(name == null ? '' : name).trim();
      if (!text) return '?';
      let first = '';
      try { first = Array.from(text)[0] || ''; } catch { first = text.charAt(0); }
      return first ? first.toUpperCase() : '?';
    }

    /**
     * Top-bar island summary: one `{ key, name, count, icon }` per workspace
     * that has at least one unfinished root task with a DSH status (进行中 /
     * 未读 / 待授权 / 待回答 / 错误). A task with multiple flags counts once in
     * its workspace; checking a root done removes it from the count (and a
     * workspace leaves the island at 0). Workspaces with no status are omitted.
     * `key` (device + project ids) is the stable handle for the 3-second
     * title-hold timer, independent of a renamed workspace.
     */
    function islandSummaryOf(st, t) {
      const workspaces = [];
      for (const dev of (st && st.devices) || []) {
        for (const proj of dev.projects || []) {
          let count = 0;
          const wsSeen = new Set();
          for (const root of proj.roots || []) {
            const sid = root && root.sessionId;
            if (!sid || wsSeen.has(sid)) continue;
            wsSeen.add(sid);
            if (root.done) continue;
            if (dshStatus.snap[sid]) count += 1;
          }
          if (count) {
            const name = workspaceTitleOf(proj, t);
            if (name) workspaces.push({
              key: String(dev.id == null ? '' : dev.id) + '/' + String(proj.id == null ? '' : proj.id),
              name, count, icon: sanitizeWorkspaceIcon(proj.icon)
            });
          }
        }
      }
      return { workspaces };
    }

    /**
     * On-island roots of one workspace (`key = deviceId/projectId`): the exact
     * set `islandSummaryOf` counts — root tasks with `sessionId` present in
     * `dshStatus.snap`, deduped by `sessionId`, excluding `done` roots.
     * Ordinary tasks (no linked DSH status) are never included.
     */
    function islandTasksOf(st, key) {
      const out = [];
      if (!st || !key) return out;
      const seen = new Set();
      for (const dev of st.devices || []) {
        for (const proj of dev.projects || []) {
          const k = String(dev.id == null ? '' : dev.id) + '/' + String(proj.id == null ? '' : proj.id);
          if (k !== key) continue;
          for (const root of proj.roots || []) {
            const sid = root && root.sessionId;
            if (!sid || seen.has(sid)) continue;
            seen.add(sid);
            if (!dshStatus.snap[sid]) continue;
            if (!root.done) out.push(root);
          }
          return out;
        }
      }
      return out;
    }

    /**
     * Hover-card rows for one workspace: active on-island roots plus on-island
     * roots checked off during this session (`justDone` = Set of root ids).
     * Previously completed tasks not in `justDone` stay hidden.
     */
    function onIslandTaskRowsOf(st, key, justDone) {
      const active = [];
      const done = [];
      if (!st || !key) return { active, done };
      const seen = new Set();
      for (const dev of st.devices || []) {
        for (const proj of dev.projects || []) {
          const k = String(dev.id == null ? '' : dev.id) + '/' + String(proj.id == null ? '' : proj.id);
          if (k !== key) continue;
          for (const root of proj.roots || []) {
            const sid = root && root.sessionId;
            if (!sid || seen.has(sid)) continue;
            seen.add(sid);
            if (!dshStatus.snap[sid]) continue;
            if (root.done) {
              const wasJustDone = justDone && (typeof justDone.has === 'function'
                ? justDone.has(root.id) : justDone[root.id]);
              if (wasJustDone) done.push(root);
            } else active.push(root);
          }
          return { active, done };
        }
      }
      return { active, done };
    }

    /**
     * Follow the pointer with the 330px hover card: 24px to the right of the
     * cursor so a short downward move enters the card; flip above the cursor
     * when there is no room below, and clamp to the viewport's edges otherwise.
     * Pure: no DOM.
     */
    function islandHoverPlacementOf(pointer, viewport, cardWidth = 330, cardHeight = 420) {
      const margin = 8;
      const gap = 8;
      const pointerInset = 24;
      const vw = viewport && viewport.width > 0 ? viewport.width : 0;
      const vh = viewport && viewport.height > 0 ? viewport.height : 0;
      const w = cardWidth > 0 ? cardWidth : 330;
      const h = cardHeight > 0 ? Math.min(420, cardHeight) : 420;
      const px = pointer && Number.isFinite(pointer.x) ? pointer.x : margin;
      const py = pointer && Number.isFinite(pointer.y) ? pointer.y : margin;
      const maxLeft = vw > 0 ? Math.max(margin, vw - w - margin) : Infinity;
      const left = Math.max(margin, Math.min(px - pointerInset, maxLeft));
      const maxTop = vh > 0 ? Math.max(margin, vh - h - margin) : Infinity;
      const below = py + gap;
      const above = py - gap - h;
      let top;
      if (vh > 0 && below + h + margin <= vh) top = below;
      else if (vh > 0 && above >= margin) top = above;
      else top = Math.max(margin, Math.min(below, maxTop));
      return { left: Math.round(left), top: Math.round(top), width: w, height: h };
    }

    /**
     * Island title hold model. Each workspace that just came onto the island
     * (count grew from 0/absent to N) shows its title for 3 seconds, then only
     * icon + count. Every later count increase for that workspace restarts its
     * own 3-second hold; a decrease while it is still on the island does not.
     * A workspace that leaves the island (count 0) loses its state, so its next
     * appearance starts a fresh hold.
     */
    const ISLAND_TITLE_HOLD_MS = 3000;

    /** Pure transition: previous `{ counts, until }` + island parts → next state. */
    function advanceIslandTitles(prev, parts, now, holdMs) {
      const prevCounts = (prev && prev.counts) || {};
      const prevUntil = (prev && prev.until) || {};
      const hold = holdMs == null ? ISLAND_TITLE_HOLD_MS : holdMs;
      const counts = {};
      const until = {};
      const seen = new Set();
      (parts || []).forEach((part) => {
        const key = part && part.key;
        const count = Number(part && part.count) || 0;
        if (!key || count <= 0 || seen.has(key)) return;
        seen.add(key);
        counts[key] = count;
        if (count > (Number(prevCounts[key]) || 0)) until[key] = now + hold;
        else if (Number(prevUntil[key]) > now) until[key] = prevUntil[key];
      });
      return { counts, until };
    }

    function sameIslandTitles(a, b) {
      const ak = Object.keys(a.counts);
      if (ak.length !== Object.keys(b.counts).length) return false;
      for (const key of ak) {
        if (a.counts[key] !== b.counts[key] || (a.until[key] || 0) !== (b.until[key] || 0)) return false;
      }
      return true;
    }

    // Module-level so the blank-hero portal and the active-session header
    // share one clock: remounting the same button must not replay the title.
    let islandTitles = { counts: {}, until: {} };
    const islandTitleListeners = new Set();
    let islandTitleTimer = null;

    function getIslandTitles() { return islandTitles; }
    function subscribeIslandTitles(fn) { islandTitleListeners.add(fn); return () => { islandTitleListeners.delete(fn); }; }
    function emitIslandTitles() {
      islandTitleListeners.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
    }

    function scheduleIslandTitleExpiry() {
      if (islandTitleTimer !== null) { clearTimeout(islandTitleTimer); islandTitleTimer = null; }
      const now = Date.now();
      let soonest = 0;
      for (const key of Object.keys(islandTitles.until)) {
        const at = islandTitles.until[key];
        if (at > now && (!soonest || at < soonest)) soonest = at;
      }
      if (!soonest) return;
      islandTitleTimer = setTimeout(() => {
        islandTitleTimer = null;
        const current = Date.now();
        const until = {};
        let changed = false;
        for (const key of Object.keys(islandTitles.until)) {
          if (islandTitles.until[key] > current) until[key] = islandTitles.until[key];
          else changed = true;
        }
        if (changed) {
          islandTitles = { counts: islandTitles.counts, until };
          emitIslandTitles();
        }
        scheduleIslandTitleExpiry();
      }, Math.max(0, soonest - now) + 20);
    }

    /** Record current island counts; call from the header button effect. */
    function syncIslandTitles(parts, now) {
      const at = now == null ? Date.now() : now;
      const next = advanceIslandTitles(islandTitles, parts, at, ISLAND_TITLE_HOLD_MS);
      if (!sameIslandTitles(islandTitles, next)) {
        islandTitles = next;
        emitIslandTitles();
      }
      scheduleIslandTitleExpiry();
      return next;
    }

    /**
     * Six segments starting at 12 o'clock. The blue 已完成 (completed) segment MUST be
     * FIRST — do not move it when changing the other segments (PRD §6.1).
     * completed (blue) → running (对话中, darker gray) → done (未读, green)
     * → attention (待回答, orange) → failed (失败, red) → left (未完成, light gray, last).
     */
    function ringSegments(sum) {
      const r = 20, C = 2 * Math.PI * r;
      const colors = {
        completed: 'var(--accent)', running: 'var(--ring-running)', done: 'var(--success)',
        attention: 'var(--warn)', failed: 'var(--danger)', left: 'var(--bg-active)'
      };
      let acc = 0;
      return ['completed', 'running', 'done', 'attention', 'failed', 'left'].map((key) => {
        const frac = (sum.seg[key] || 0) / (sum.segTotal || 1);
        const seg = { key, color: colors[key], dash: frac * C, offset: -acc * C, C };
        acc += frac;
        return seg;
      });
    }

    /** fmtRemind() from the prototype: today/tomorrow/M 月 D 日 HH:MM */
    function fmtRemind(ts) {
      const d = new Date(ts), now = new Date();
      const p2 = (x) => String(x).padStart(2, '0');
      const hh = p2(d.getHours()), mm = p2(d.getMinutes());
      if (d.toDateString() === now.toDateString()) return '今天 ' + hh + ':' + mm;
      const tm = new Date(now); tm.setDate(now.getDate() + 1);
      if (d.toDateString() === tm.toDateString()) return '明天 ' + hh + ':' + mm;
      return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 ' + hh + ':' + mm;
    }

    /** Weekly reminder time: move remindAt to the next selected weekday (prototype alignWeeklyDays). */
    function alignWeeklyDays(obj) {
      if (obj.remindRepeat !== 'weekly') return;
      if (!Array.isArray(obj.remindDays) || !obj.remindDays.length) return;
      if (!obj.remindAt) return;
      const now = Date.now(); const d = new Date(obj.remindAt); let guard = 0;
      while ((!obj.remindDays.includes(d.getDay()) || d.getTime() <= now) && guard++ < 400) d.setDate(d.getDate() + 1);
      obj.remindAt = d.getTime();
    }

    /**
     * Smart date recognition for titles — verbatim port of the prototype's parseDateText().
     * Supports 今天/明天/后天/大后天, 周X/下周X/星期X, X月X日/号, X天后, HH:MM, N点(半), 上午/下午/晚上,
     * and repeats 每天/每周/每月 (每周一、三、五 → remindDays).
     */
    function parseDateText(text) {
      const s0 = String(text || '');
      const now = new Date();
      let repeat = 'none';
      if (/每天|每日/.test(s0)) repeat = 'daily';
      else if (/每周|每星期|每礼拜/.test(s0)) repeat = 'weekly';
      else if (/每月/.test(s0)) repeat = 'monthly';

      let days = null;
      if (repeat === 'weekly') {
        const mm2 = s0.match(/每(?:周|星期|礼拜)\s*([一二三四五六日天、,，和及\s]+)/);
        if (mm2) {
          const list = [...new Set(mm2[1].replace(/[和及,，\s]/g, '').split('').map((ch) => '日一二三四五六'.indexOf(ch === '天' ? '日' : ch)).filter((x) => x >= 0))];
          if (list.length) days = list.sort((a, b) => a - b);
        }
      }

      let base = null, hasDate = false, m;
      if ((m = s0.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/))) {
        const y = now.getFullYear();
        const d = new Date(y, (+m[1]) - 1, +m[2], 0, 0, 0, 0);
        if (d.getTime() < new Date(y, now.getMonth(), now.getDate()).getTime()) d.setFullYear(y + 1);
        base = d; hasDate = true;
      } else if ((m = s0.match(/(下)?\s*(?:周|星期|礼拜)\s*([一二三四五六日天])(?![个位名次])/))) {
        const target = '日一二三四五六'.indexOf(m[2] === '天' ? '日' : m[2]);
        const d = new Date(now); d.setHours(0, 0, 0, 0);
        let diff = (target - d.getDay() + 7) % 7;
        if (diff === 0) diff = 7;
        if (m[1]) diff += 7;
        d.setDate(d.getDate() + diff);
        base = d; hasDate = true;
      } else if ((m = s0.match(/(\d+)\s*天后/))) {
        const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + (+m[1]));
        base = d; hasDate = true;
      } else if (/大后天/.test(s0)) {
        const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 3); base = d; hasDate = true;
      } else if (/后天/.test(s0)) {
        const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 2); base = d; hasDate = true;
      } else if (/明天|明日/.test(s0)) {
        const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 1); base = d; hasDate = true;
      } else if (/今天|今日|今晚/.test(s0)) {
        const d = new Date(now); d.setHours(0, 0, 0, 0); base = d; hasDate = true;
      }

      let hh = null, mm = 0;
      if ((m = s0.match(/(\d{1,2})\s*[:：]\s*(\d{1,2})/))) { hh = +m[1]; mm = +m[2]; }
      else if ((m = s0.match(/(上午|早上|早晨|中午|下午|傍晚|晚上)?\s*(\d{1,2})\s*[点時时]\s*(?:(\d{1,2})\s*分?)?/))) {
        hh = +m[2]; mm = m[3] ? +m[3] : 0;
        const ap = m[1] || '';
        if ((ap === '下午' || ap === '傍晚' || ap === '晚上') && hh < 12) hh += 12;
        if (ap === '中午' && hh < 12) hh += 12;
      }
      if (hh === null && /今晚|明晚|晚上|傍晚/.test(s0)) hh = 20;
      if (!hasDate && hh === null) return null;

      const d = hasDate ? new Date(base) : new Date(now);
      if (hh !== null) d.setHours(hh, mm, 0, 0); else d.setHours(9, 0, 0, 0);
      if (d.getTime() <= now.getTime()) {
        if (repeat === 'monthly') d.setMonth(d.getMonth() + 1);
        else if (repeat === 'weekly') d.setDate(d.getDate() + 7);
        else d.setDate(d.getDate() + 1);
      }
      return { at: d.getTime(), repeat, days };
    }

    /** Next occurrence after acknowledging a reminder — prototype nextRepeatAt(). */
    function nextRepeatAt(ts, rep, days) {
      const d = new Date(ts), now = Date.now(); let guard = 0;
      if (rep === 'weekly' && Array.isArray(days) && days.length) {
        do { d.setDate(d.getDate() + 1); } while ((!days.includes(d.getDay()) || d.getTime() <= now) && ++guard < 400);
        return d.getTime();
      }
      do {
        if (rep === 'daily') d.setDate(d.getDate() + 1);
        else if (rep === 'weekly') d.setDate(d.getDate() + 7);
        else if (rep === 'monthly') d.setMonth(d.getMonth() + 1);
        else break;
      } while (d.getTime() <= now && ++guard < 500);
      return d.getTime();
    }

    function remindWhenText(n) {
      const at = n.remindAt;
      if (!at) return '';
      const d = new Date(at);
      const p2 = (x) => String(x).padStart(2, '0');
      const hh = p2(d.getHours()), mm = p2(d.getMinutes());
      const rep = n.remindRepeat || 'none';
      if (rep === 'daily') return '每天 ' + hh + ':' + mm;
      if (rep === 'weekly') {
        const days = (Array.isArray(n.remindDays) && n.remindDays.length) ? n.remindDays : [d.getDay()];
        return '每周' + days.map((x) => '日一二三四五六'[x]).join('、') + ' ' + hh + ':' + mm;
      }
      if (rep === 'monthly') return '每月 ' + d.getDate() + ' 日 ' + hh + ':' + mm;
      return fmtRemind(at);
    }

    function hasKidsOf(node) { return !!(node.subs && node.subs.length); }


    // ------------------------------------------------------------------- styles
    // One multiline user message is one task with a multiline title; compact
    // rows clamp to a few lines instead of truncating to a single line.
    const MULTILINE_CSS = `
.dsh-todo-proto .ft-ghead .gt,.dsh-todo-proto .ft-sub .st,.dsh-todo-proto .ft-bhead .bn,
.dsh-todo-master .parent-title,.dsh-todo-master .sub-title{white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word}
.dsh-todo-proto .ft-done-label,.dsh-todo-proto .ft-trash-label,.dsh-todo-trash-item .lbl,.dsh-todo-done-label{
  white-space:pre-wrap;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.dsh-todo-dock-title,.dsh-todo-dock-subtitle,.dsh-todo-ai-conv .dsh-todo-ai-head .dsh-todo-ai-ttl{
  white-space:pre-wrap;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
.dsh-todo-ai-conv .dsh-todo-ai-head .dsh-todo-ai-ttl{-webkit-line-clamp:2}
`;

    const CSS = `
.dsh-todo-root{height:100%;overflow-y:auto;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:14px;box-sizing:border-box}
.dsh-todo-root *{box-sizing:border-box}
.dsh-todo-page{max-width:820px;margin:0 auto;padding:30px 24px 90px}
.dsh-todo-header{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.dsh-todo-h1{margin:0;font-size:22px;font-weight:600;letter-spacing:-.01em}
.dsh-todo-sub{font-size:12px;color:var(--dsw-alias-label-secondary)}
.dsh-todo-summary{display:flex;align-items:center;gap:14px;margin:18px 0 16px}
.dsh-todo-ring{flex:none;width:48px;height:48px;position:relative;display:grid;place-items:center}
.dsh-todo-ring svg{position:absolute;inset:0}
.dsh-todo-pct{font-size:11px;font-weight:600;font-variant-numeric:tabular-nums}
.dsh-todo-sum-text{display:flex;flex-direction:column;gap:2px;min-width:0}
.dsh-todo-l1{font-size:14px;font-weight:600}
.dsh-todo-l2{font-size:12px;color:var(--dsw-alias-label-secondary)}
.dsh-todo-add{display:flex;gap:8px;margin-bottom:16px}
.dsh-todo-add input{flex:1;min-width:0;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:10px;padding:10px 12px;font-size:14px;outline:none;font-family:inherit}
.dsh-todo-add input:focus{border-color:var(--dsw-alias-brand-primary)}
.dsh-todo-btn{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:8px;padding:6px 12px;font-size:13px;cursor:pointer;font-family:inherit}
.dsh-todo-btn:hover{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.dsh-todo-btn.primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}
.dsh-todo-btn:disabled{opacity:.5;cursor:default}
.dsh-todo-section{margin-top:14px}
.dsh-todo-section-head{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary);margin:14px 0 4px}
.dsh-todo-block{position:relative}
.dsh-todo-row{display:flex;align-items:center;gap:6px;padding:6px 6px;border-radius:9px;position:relative;transition:background .12s}
.dsh-todo-row-progress{background-image:linear-gradient(to right,color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent) 0 var(--dsh-todo-p,0%),transparent var(--dsh-todo-p,0%))}
.dsh-todo-row:hover{background:var(--dsw-alias-bg-layer-2)}
.dsh-todo-row.dsh-todo-drop-inside{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent);box-shadow:inset 0 0 0 1.5px var(--dsw-alias-brand-primary)}
.dsh-todo-row-source{opacity:.45}
.dsh-todo-kids{margin-left:20px;padding-left:10px;border-left:1px solid var(--dsw-alias-border-l1)}
.dsh-todo-ph{height:14px;border-radius:6px;border:1px dashed var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);margin:2px 0}
.dsh-todo-drag{width:16px;height:22px;display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-secondary);opacity:0;cursor:grab;flex:none;border-radius:4px}
.dsh-todo-row:hover .dsh-todo-drag,.dsh-todo-row:focus-within .dsh-todo-drag{opacity:1}
.dsh-todo-drag:hover{color:var(--dsw-alias-brand-primary)}
.dsh-todo-caret{width:18px;height:18px;display:grid;place-items:center;border:0;background:transparent;color:var(--dsw-alias-label-secondary);padding:0;cursor:pointer;flex:none;border-radius:4px}
.dsh-todo-caret:hover{background:var(--dsw-alias-bg-layer-2)}
.dsh-todo-caret svg{transition:transform .15s}
.dsh-todo-caret.open svg{transform:rotate(90deg)}
.dsh-todo-caret-empty{visibility:hidden;pointer-events:none}
.dsh-todo-check{width:16px;height:16px;border-radius:4px;border:1.5px solid var(--dsw-alias-border-l2);background:transparent;display:grid;place-items:center;padding:0;cursor:pointer;flex:none;color:var(--dsw-alias-bg-base)}
.dsh-todo-check[aria-checked="true"]{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.dsh-todo-title{flex:1;min-width:0;line-height:1.45;word-break:break-word;cursor:text;border-radius:4px}
.dsh-todo-title:hover{text-decoration:underline dotted var(--dsw-alias-border-l2)}
.dsh-todo-row-done .dsh-todo-title{color:var(--dsw-alias-label-secondary);text-decoration:line-through}
.dsh-todo-edit{flex:1;min-width:0;font:inherit;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-brand-primary);border-radius:5px;padding:2px 5px;outline:none}
.dsh-todo-count{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;flex:none}
.dsh-todo-actions{display:flex;align-items:center;gap:2px;flex:none;opacity:0;transition:opacity .12s}
.dsh-todo-row:hover .dsh-todo-actions,.dsh-todo-row:focus-within .dsh-todo-actions{opacity:1}
.dsh-todo-iconbtn{width:22px;height:22px;display:grid;place-items:center;border:0;background:transparent;color:var(--dsw-alias-label-secondary);border-radius:5px;cursor:pointer;padding:0;flex:none}
.dsh-todo-iconbtn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dsh-todo-iconbtn.dsh-todo-del:hover{color:var(--dsw-alias-state-error-primary)}
.dsh-todo-prio{display:inline-flex;align-items:center;justify-content:center;gap:1px;width:22px;height:22px;border:0;background:transparent;border-radius:5px;cursor:pointer;padding:0;flex:none;color:var(--dsw-alias-label-secondary);opacity:.75}
.dsh-todo-prio:hover{background:var(--dsw-alias-bg-layer-2);opacity:1}
.dsh-todo-prio.p1{color:var(--dsw-alias-brand-primary)}
.dsh-todo-prio.p2{color:var(--dsw-alias-state-warn-primary)}
.dsh-todo-prio.p3{color:var(--dsw-alias-state-error-primary)}
.dsh-todo-empty{padding:26px 8px;color:var(--dsw-alias-label-secondary);font-size:13px;text-align:center}
.dsh-todo-trash-item{display:flex;align-items:center;gap:8px;padding:5px 8px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.dsh-todo-trash-item .lbl{flex:1;min-width:0;text-decoration:line-through;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-todo-link{background:none;border:0;padding:0;color:var(--dsw-alias-brand-primary);cursor:pointer;font:inherit;font-size:12px}
.dsh-todo-link:hover{text-decoration:underline}
.dsh-todo-about{margin-top:34px;padding-top:14px;border-top:1px solid var(--dsw-alias-border-l1);display:flex;flex-direction:column;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.dsh-todo-about-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.dsh-todo-update{display:flex;flex-direction:column;gap:6px;align-items:flex-start}
.dsh-todo-update .ver{color:var(--dsw-alias-label-primary);font-weight:600}
.dsh-todo-hint{position:fixed;z-index:9999;pointer-events:none;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);border-radius:7px;padding:4px 9px;font-size:12px;white-space:nowrap;box-shadow:0 6px 18px color-mix(in srgb,var(--dsw-alias-label-primary) 18%,transparent)}
.dsh-todo-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:10000;display:flex;align-items:center;gap:10px;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);border-radius:9px;padding:7px 12px;font-size:12px;box-shadow:0 8px 24px color-mix(in srgb,var(--dsw-alias-label-primary) 22%,transparent)}
.dsh-todo-toast button{border:1px solid var(--dsw-alias-brand-primary);background:transparent;color:var(--dsw-alias-brand-primary);border-radius:6px;padding:2px 8px;font-size:12px;cursor:pointer}
body.dsh-todo-dragging{cursor:grabbing;user-select:none}
.dsh-todo-hbtn{position:relative;display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 8px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font-family:inherit;font-size:13px;cursor:pointer;flex:none}
.dsh-todo-hbtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsh-todo-hbtn.is-open{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}
.dsh-todo-hbtn-badge{position:absolute;top:-3px;right:-3px;min-width:14px;height:14px;padding:0 3px;border-radius:7px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base);font-size:9px;line-height:14px;font-weight:600;text-align:center}
.dsh-todo-float{box-sizing:border-box;position:fixed;display:flex;flex-direction:column;background:transparent;border-radius:12px;pointer-events:auto;z-index:70;overflow:hidden}
.dsh-todo-proto.dsh-todo-proto-panel{width:100%;min-width:0;height:100%;display:flex;flex-direction:column;background:var(--bg,#fff);overflow:hidden;color:var(--fg)}
.dsh-todo-proto.dsh-todo-proto-panel .rp-body{flex:1;min-height:0;overflow:auto}
.dsh-todo-float .dsh-todo-root{height:auto;min-height:0;flex:1 1 auto;overflow-y:auto;background:transparent;font-size:13px}
.dsh-todo-float .dsh-todo-proto{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;overflow:hidden;background:transparent}
.dsh-todo-float .dsh-todo-proto .float-card{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;overflow:hidden}
.dsh-todo-float .dsh-todo-proto .fc-head,.dsh-todo-float .dsh-todo-proto .ws-tabs-row,.dsh-todo-float .dsh-todo-proto .ts-summary{flex:none}
.dsh-todo-float .dsh-todo-proto .add-task{position:sticky;top:0;z-index:4;background:var(--bg);margin:2px 0 4px;padding:2px 0 4px}
.dsh-todo-float .dsh-todo-proto .float-list{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;margin-left:-14px;padding-left:14px}
.dsh-todo-embed-root{height:auto;overflow:visible;background:transparent}
.dsh-todo-embed{padding:12px 12px 16px}
.dsh-todo-embed-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}
.dsh-todo-embed-title{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600}
.dsh-todo-embed-actions{display:inline-flex;align-items:center;gap:2px}
.dsh-todo-embed .dsh-todo-summary{margin:8px 0 10px;gap:10px}
.dsh-todo-embed .dsh-todo-add{margin-bottom:10px}
.dsh-todo-embed .dsh-todo-add input{padding:6px 9px;font-size:12px;border-radius:8px;border:0;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 70%,transparent)}
.dsh-todo-embed .dsh-todo-add input:focus{border:0;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 70%,transparent)}
.dsh-todo-embed .dsh-todo-add .dsh-todo-btn{display:none}
.dsh-todo-embed .dsh-todo-row{gap:4px;padding:4px 4px}
.dsh-todo-embed .dsh-todo-kids{margin-left:12px;padding-left:8px}
.dsh-todo-embed .dsh-todo-title{font-size:12px}
.dsh-todo-embed .dsh-todo-sum-text .dsh-todo-l1{font-size:12px}
.dsh-todo-embed .dsh-todo-sum-text .dsh-todo-l2{font-size:11px}
.dsh-todo-sec{margin-top:6px;border-top:1px dashed var(--dsw-alias-border-l1);padding-top:4px}
.dsh-todo-sec-head{display:flex;align-items:center;gap:6px}
.dsh-todo-sec-toggle{display:flex;align-items:center;gap:6px;flex:1;min-width:0;text-align:left;border:0;background:transparent;padding:4px 2px;border-radius:6px;cursor:pointer;font:inherit;font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.dsh-todo-sec-toggle:hover{background:var(--dsw-alias-bg-layer-2)}
.dsh-todo-sec-caret{width:12px;height:12px;display:grid;place-items:center;flex:none;transition:transform .15s}
.dsh-todo-sec-caret.open{transform:rotate(90deg)}
.dsh-todo-sec-ico{width:14px;height:14px;display:grid;place-items:center;flex:none}
.dsh-todo-sec-count{font-size:10px;font-weight:400;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.dsh-todo-sec-add{width:20px;height:20px;display:grid;place-items:center;border:0;background:transparent;color:var(--dsw-alias-label-secondary);border-radius:5px;cursor:pointer;padding:0;flex:none;visibility:hidden}
.dsh-todo-sec-head:hover .dsh-todo-sec-add,.dsh-todo-sec-add:focus-visible{visibility:visible}
.dsh-todo-sec-add:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dsh-todo-sec-clear{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font-size:10px;cursor:pointer;padding:2px 4px;border-radius:4px;font-family:inherit}
.dsh-todo-sec-clear:hover{color:var(--dsw-alias-state-error-primary)}
.dsh-todo-done-list{padding:2px 2px 4px 8px}
.dsh-todo-done-item{display:flex;align-items:center;gap:6px;padding:3px 0;font-size:11px}
.dsh-todo-done-label{flex:1;min-width:0;color:var(--dsw-alias-label-secondary);text-decoration:line-through;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-todo-pct{color:var(--dsw-alias-brand-primary)}
.dsh-todo-dot{position:absolute;left:-7px;top:50%;margin-top:-3.5px;width:7px;height:7px;border-radius:50%;background:#f59e0b}
.dsh-todo-status{width:8px;height:8px;border-radius:50%;flex:none}
.dsh-todo-st-attention{background:var(--dsw-alias-state-warn-primary)}
.dsh-todo-st-failed{background:var(--dsw-alias-state-error-primary)}
.dsh-todo-st-running{background:var(--dsw-alias-brand-primary)}
.dsh-todo-row-unread .dsh-todo-title{font-weight:600}
.dsh-todo-bell.is-on{color:var(--dsw-alias-brand-primary)}
.dsh-todo-embed-headwrap{position:relative;min-width:0}
.dsh-todo-devswitch{display:flex;align-items:center;gap:6px;height:26px;padding:0 6px;border:0;background:transparent;border-radius:7px;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;font-weight:600;cursor:pointer;min-width:0;max-width:100%}
.dsh-todo-devswitch:hover{background:var(--dsw-alias-bg-layer-2)}
.dsh-todo-devlabel{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.dsh-todo-devcaret{font-size:9px;color:var(--dsw-alias-label-secondary)}
.dsh-todo-devmenu{position:absolute;top:30px;left:0;width:232px;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l2);border-radius:11px;box-shadow:0 10px 30px rgba(0,0,0,.16);padding:5px;z-index:40}
.dsh-todo-devmenu-title{font-size:10px;color:var(--dsw-alias-label-secondary);padding:5px 8px 4px}
.dsh-todo-devitem{display:flex;flex-direction:column;align-items:flex-start;gap:1px;width:100%;text-align:left;border:0;background:transparent;border-radius:8px;padding:6px 8px;cursor:pointer;font:inherit}
.dsh-todo-devitem:hover{background:var(--dsw-alias-bg-layer-2)}
.dsh-todo-devitem.active{background:var(--dsw-alias-bg-layer-2)}
.dsh-todo-devname{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.dsh-todo-devstate{font-size:10px;color:var(--dsw-alias-label-secondary)}
.dsh-todo-spacer{flex:1}
.dsh-todo-wsrow{display:flex;align-items:center;gap:0;margin:8px -12px 0;padding:0 3px}
.dsh-todo-wstabs{display:flex;align-items:center;gap:4px;flex:1;min-width:0;overflow-x:auto;white-space:nowrap;scrollbar-width:none}
.dsh-todo-wstabs::-webkit-scrollbar{display:none}
.dsh-todo-wsnav{flex:none;width:14px;height:20px;padding:0;border:0;border-radius:4px;background:transparent;color:var(--dsw-alias-label-secondary);font-size:12px;cursor:pointer}
.dsh-todo-wsnav:disabled{opacity:.3;cursor:default}
.dsh-todo-wstab{border:0;background:transparent;border-radius:7px;padding:3px 7px;font-size:10.5px;color:var(--dsw-alias-label-secondary);cursor:pointer;font-family:inherit;white-space:nowrap;max-width:110px;overflow:hidden;text-overflow:ellipsis;flex:0 0 auto}
.dsh-todo-wstab:hover{background:var(--dsw-alias-bg-layer-2)}
.dsh-todo-wstab.active{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary);font-weight:600}
.dsh-todo-unread-count{color:var(--dsw-alias-state-success-primary);font-weight:600}
.dsh-todo-wait-count{color:var(--dsw-alias-state-warn-primary);font-weight:600}
.dsh-todo-fail-count{color:var(--dsw-alias-state-error-primary);font-weight:600}
.dsh-todo-unread-count.zero,.dsh-todo-wait-count.zero,.dsh-todo-fail-count.zero{color:var(--dsw-alias-label-secondary);font-weight:400}
.dsh-todo-mask{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.28);display:flex;align-items:center;justify-content:center;padding:16px}
.dsh-todo-dialog{width:min(520px,100%);max-height:min(640px,calc(100vh - 32px));display:flex;flex-direction:column;gap:8px;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);border-radius:12px;box-shadow:0 18px 50px rgba(0,0,0,.25);padding:12px;font-size:13px;overflow:hidden}
.dsh-todo-dialog-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex:none}
.dsh-todo-dialog-title{font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-todo-msgs{flex:1;min-height:80px;max-height:260px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding:2px}
.dsh-todo-msg{max-width:86%;padding:6px 9px;border-radius:10px;font-size:12px;line-height:1.5;white-space:pre-wrap;word-break:break-word}
.dsh-todo-msg.is-user{align-self:flex-end;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 14%,transparent);color:var(--dsw-alias-label-primary)}
.dsh-todo-msg.is-bot{align-self:flex-start;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dsh-todo-conv-input{width:100%;min-height:64px;resize:vertical;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:7px 9px;font:inherit;font-size:12px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);outline:none}
.dsh-todo-conv-bar{display:flex;justify-content:flex-end;gap:6px}
.dsh-todo-conv-subs{border-top:1px solid var(--dsw-alias-border-l1);padding-top:6px;display:flex;flex-direction:column;gap:4px;max-height:150px;overflow-y:auto}
.dsh-todo-conv-substitle{font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.dsh-todo-conv-sub{display:flex;align-items:center;gap:6px;font-size:12px}
.dsh-todo-remind-task{font-size:12px;font-weight:600}
.dsh-todo-remind-quick{display:flex;flex-wrap:wrap;gap:6px}
.dsh-todo-remind-row{display:flex;align-items:center;flex-wrap:wrap;gap:6px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.dsh-todo-remind-repeats{display:inline-flex;gap:4px;flex-wrap:wrap}
.dsh-todo-remind-days{display:inline-flex;gap:3px}
.dsh-todo-wd{width:24px;height:24px;border-radius:50%;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);font-size:11px;cursor:pointer;padding:0}
.dsh-todo-wd.on{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}
.dsh-todo-remind-actions{display:flex;justify-content:flex-end;gap:6px}
.dsh-todo-remind-time{font-size:11px;color:var(--dsw-alias-label-secondary)}
/* Todo-local light/dark aliases for the legacy root (early loading/error states). Only on todo roots. */
.dsh-todo-root[data-dsh-todo-skin]{--dsw-alias-bg-base:#ffffff;--dsw-alias-bg-layer-1:#ffffff;--dsw-alias-bg-layer-2:#f0f1f3;--dsw-alias-bg-overlay:#ffffff;--dsw-alias-label-primary:#1d1d1f;--dsw-alias-label-secondary:#6b6f76;--dsw-alias-border-l1:#e6e7ea;--dsw-alias-border-l2:#d8d9dd;--dsw-alias-border-l3:#b9c0ca;--dsw-alias-brand-primary:#4176e6;--dsw-alias-state-error-primary:#ec1313;--dsw-alias-state-warn-primary:#f59e0b;--dsw-alias-state-success-primary:#22c55e;--dsw-alias-interactive-bg-hover:#f0f1f3;--dsw-alias-interactive-bg-active:#eceef1;background:#ffffff;color:#1d1d1f}
.dsh-todo-root[data-dsh-todo-skin="dark"]{--dsw-alias-bg-base:#232324;--dsw-alias-bg-layer-1:#2c2c2e;--dsw-alias-bg-layer-2:#353638;--dsw-alias-bg-overlay:#2c2c2e;--dsw-alias-label-primary:#f5f6f7;--dsw-alias-label-secondary:#c7cbd0;--dsw-alias-border-l1:#393a3e;--dsw-alias-border-l2:#51545c;--dsw-alias-border-l3:#6b707a;--dsw-alias-brand-primary:#7aaaff;--dsw-alias-state-error-primary:#ff7474;--dsw-alias-state-warn-primary:#f7ad31;--dsw-alias-state-success-primary:#4ed17e;--dsw-alias-interactive-bg-hover:rgba(255,255,255,.08);--dsw-alias-interactive-bg-active:rgba(255,255,255,.12);background:#232324;color:#f5f6f7}
${MULTILINE_CSS}
`;

    // Prototype-exact styles for the float card / right sidebar (ported verbatim from prototype/index.html, scoped under .dsh-todo-proto; .hov -> :hover).
    const PROTO_CSS = `
.dsh-todo-proto{--dsw-radius-lg:12px;--bg:#ffffff;--bg-sidebar:#f9f9fa;--bg-hover:#f0f1f3;--bg-active:#eceef1;--ring-left-text:#b8bec7;--ring-running:#8b929b;--bg-card:#f7f7f8;--bg-bubble:#eef2ff;--fg:#1d1d1f;--fg-secondary:#6b6f76;--fg-caption:#9aa0a8;--border:#e6e7ea;--border-strong:#d8d9dd;--accent:#4176e6;--accent-soft:#e8efff;--success:#22c55e;--warn:#f59e0b;--danger:#ec1313;--status-spinner:#81858c;--success-soft:#e6f6ee;--shadow:0 1px 2px rgba(0,0,0,.04),0 8px 30px rgba(0,0,0,.05);--bg-overlay:#ffffff;--border-soft:#eef0f3;--on-accent:#ffffff;--accent-hover:#3566d4;--danger-soft:#fdecec;--danger-fill:#ec1313;--danger-fill-hover:#cf3a3f;--check-done-bg:#e2e4e7;--smart-hint-border:#c7d7ff;--mix-base:#fff;--mask:rgba(0,0,0,.4);--tooltip-bg:#1d1d1f;--tooltip-fg:#ffffff;--shadow-menu:0 10px 30px rgba(0,0,0,.14);--shadow-dialog:0 20px 60px rgba(0,0,0,.25);--shadow-float-card:0 2px 10px rgba(0,0,0,.05),0 1px 2px rgba(0,0,0,.03);--shadow-overlay:0 0 0 .5px rgba(0,0,0,.10),0 3px 8px rgba(0,0,0,.04),0 0 20px rgba(0,0,0,.05);}
.dsh-todo-proto{background:var(--bg);color:var(--fg)}
.dsh-todo-proto,.dsh-todo-proto *{box-sizing:border-box}
.dsh-todo-proto .ws-head{display:flex;align-items:center;gap:8px;padding:0 6px 8px;color:var(--fg-secondary)}
.dsh-todo-proto .ws-head .label{font-size:12px;font-weight:500}
.dsh-todo-proto .ws-head .sp{flex:1}
.dsh-todo-proto .ws-head .ic{width:24px;height:24px;display:grid;place-items:center;border-radius:6px;color:var(--fg-secondary)}
.dsh-todo-proto .ws-head .ic:hover{background:var(--bg-hover)}
.dsh-todo-proto .ws-head .ic svg{width:15px;height:15px}
.dsh-todo-proto .ws-folder{display:flex;align-items:center;gap:8px;padding:6px 8px;font-size:13px;font-weight:500}
.dsh-todo-proto .ws-folder svg{width:16px;height:16px;color:var(--accent)}
.dsh-todo-proto .float-stack{position:absolute;top:12px;right:var(--dsh-chat-aside-inset);
    width:clamp(300px,calc(var(--dsh-chat-aside-gutter) - 48px),360px);
    max-height:calc(100% - var(--dsh-composer-height) - 24px);
    overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;
    display:flex;flex-direction:column;gap:10px;
    pointer-events:none; 
    transition:opacity .2s,transform .2s;}
.dsh-todo-proto .float-stack.hidden{opacity:0;transform:translateY(-8px) scale(.98);pointer-events:none}
.dsh-todo-proto .float-stack .float-card{pointer-events:auto}
.dsh-todo-proto .float-stack.hidden .float-card{pointer-events:none}
.dsh-todo-proto .workspace.narrow .float-stack{display:none}
.dsh-todo-proto .workspace.narrow.narrow-open .float-stack{display:flex;position:absolute;top:12px;right:8px;
    width:min(280px,calc(100% - 16px));
    max-height:calc(100% - var(--dsh-composer-height) - 24px);
    overflow-y:auto;overflow-x:hidden;pointer-events:auto;
    gap:0;padding:6px 8px;border-radius:12px;background:var(--bg);
    box-shadow:var(--shadow-overlay);}
.dsh-todo-proto .workspace.narrow.narrow-open .float-stack .float-card{border:0;border-radius:0;box-shadow:none;background:transparent;padding:6px 0;}
.dsh-todo-proto .workspace.narrow.narrow-open .float-stack .ws-tabs-row{margin-left:-8px;margin-right:-8px;padding:0 4px 0 8px}
.dsh-todo-proto .workspace.narrow .float-stack.hidden{display:none}
.dsh-todo-proto .float-card{background:var(--bg);border:1px solid var(--border);border-radius:12px;
    box-shadow:var(--shadow-float-card);
    padding:13px 14px;flex:none;}
.dsh-todo-proto .fc-head{display:flex;align-items:center;gap:1px}
.dsh-todo-proto .fc-head-actions{display:flex;align-items:center;gap:0;flex:none;margin-left:auto}
.dsh-todo-proto .fc-head-actions .expand{width:24px;height:24px}
.dsh-todo-proto .fc-head-wrap{flex:0 1 auto;min-width:0}
.dsh-todo-proto .fc-head .sp{flex:1}
.dsh-todo-proto .fc-head .expand{width:24px;height:24px;display:grid;place-items:center;border:0;background:transparent;border-radius:7px;color:var(--fg-secondary);font-size:14px}
.dsh-todo-proto .fc-head .skin-switch-btn{width:24px;height:24px}
.dsh-todo-proto .fc-head .expand:hover{background:var(--bg-hover);color:var(--accent)}
.dsh-todo-proto .fc-head .expand svg{width:15px;height:15px}
.dsh-todo-proto .fc-head-wrap{position:relative;min-width:0}
.dsh-todo-proto .ws-tabs-row{display:flex;align-items:center;gap:0;margin:11px -14px 0;padding:0 3px 0 14px}
.dsh-todo-proto .ws-tabs-row .ws-tabs{margin-top:0;flex:1;min-width:0}
.dsh-todo-proto .rp-body .ws-tabs-row{margin-left:-16px;margin-right:-16px;padding:0 4px 0 16px}
.dsh-todo-proto .ws-nav{flex:none;width:13px;height:20px;padding:0;border:0;border-radius:4px;background:transparent;color:var(--fg-secondary);font-size:12px;line-height:1;display:grid;place-items:center;cursor:pointer;font-family:inherit}
.dsh-todo-proto .ws-nav:hover:not(:disabled){background:var(--bg-hover);color:var(--accent)}
.dsh-todo-proto .ws-nav:disabled{opacity:.3;cursor:default}
.dsh-todo-proto .ws-nav.is-hidden{display:none}
.dsh-todo-proto .autolink-btn{line-height:1;color:var(--fg-caption)}
.dsh-todo-proto .autolink-btn svg{display:block}
.dsh-todo-proto .autolink-btn.on{color:var(--accent)}
.dsh-todo-proto .rm-chat{color:var(--accent);font-size:12px;line-height:1;opacity:.7}
.dsh-todo-proto .rm-chat:hover{opacity:1}
.dsh-todo-proto .ws-tabs{display:flex;align-items:center;gap:4px;margin-top:11px;flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;white-space:nowrap;scrollbar-width:none;-ms-overflow-style:none}
.dsh-todo-proto .ws-tabs::-webkit-scrollbar{display:none}
.dsh-todo-proto .ws-tab{border:0;background:transparent;border-radius:7px;padding:3px 7px;font-size:10.5px;color:var(--fg-secondary);cursor:pointer;font-family:inherit;white-space:nowrap;max-width:110px;overflow:hidden;text-overflow:ellipsis;flex:0 0 auto}
.dsh-todo-proto .ws-tab:hover{background:var(--bg-hover)}
.dsh-todo-proto .ws-tab.active{background:var(--accent-soft);color:var(--accent);font-weight:600}
.dsh-todo-proto .ts-summary{display:flex;align-items:center;gap:12px;margin-top:13px}
.dsh-todo-proto .ts-ring{position:relative;width:48px;height:48px;flex:none}
.dsh-todo-proto .ts-ring svg{transform:rotate(-90deg)}
.dsh-todo-proto .ts-ring .ts-seg{transition:stroke-dasharray .5s ease,stroke-dashoffset .5s ease}
.dsh-todo-proto .ts-ring .pct{position:absolute;inset:0;display:grid;place-items:center;font-size:12px;font-weight:700;color:var(--accent);font-variant-numeric:tabular-nums}
.dsh-todo-proto .ts-meta .l1{font-size:12px;font-weight:600;line-height:1.4}
.dsh-todo-proto .ts-meta .l2{font-size:11px;color:var(--fg-secondary);margin-top:3px}
.dsh-todo-proto .ts-meta .l2 span{font-weight:400}
.dsh-todo-proto .ts-meta .left-count{color:var(--ring-left-text)}
.dsh-todo-proto .ts-meta .running-count{color:var(--ring-running)}
.dsh-todo-proto .ts-meta .unread-count{color:var(--success)}
.dsh-todo-proto .ts-meta .wait-count{color:var(--warn)}
.dsh-todo-proto .ts-meta .fail-count{color:var(--danger)}
.dsh-todo-proto .ts-meta .l2 span.zero{color:var(--fg-caption)}
.dsh-todo-proto .ft-list{margin-top:0;padding-top:0;border-top:0}
.dsh-todo-proto .add-task{margin:0 0 6px;padding:2px 0 4px}
.dsh-todo-proto .add-task input{width:100%;box-sizing:border-box;border:0;border-radius:8px;padding:6px 9px;font-size:11.5px;font-family:inherit;color:var(--fg);background:color-mix(in srgb,var(--bg-active) 45%,var(--mix-base));outline:none}
.dsh-todo-proto .add-task input:focus{background:color-mix(in srgb,var(--bg-active) 45%,var(--mix-base))}
.dsh-todo-proto .add-task input::placeholder{color:var(--fg-caption)}
.dsh-todo-proto .ft-group + .ft-group{margin-top:2px}
.dsh-todo-proto .ft-ghead{display:flex;align-items:center;gap:8px;width:100%;text-align:left;border:0;background:transparent;
    border-radius:8px;padding:8px 6px;cursor:pointer;transition:background .15s;}
.dsh-todo-proto .ft-ghead .caret{width:11px;height:11px;color:var(--fg-caption);flex:none;transition:transform .2s}
.dsh-todo-proto .ft-group.open .ft-ghead .caret{transform:rotate(90deg)}
.dsh-todo-proto .ft-ghead .gt{font-size:12px;flex:1;min-width:0;line-height:1.35;transition:font-weight .15s}
.dsh-todo-proto .ft-ghead .gcount{font-size:10px;color:var(--fg-caption);flex:none;font-variant-numeric:tabular-nums}
.dsh-todo-proto .ft-subs{display:none;padding:2px 6px 8px 26px}
.dsh-todo-proto .ft-group.open .ft-subs{display:block}
.dsh-todo-proto .ft-sub{display:block;width:100%;text-align:left;border:0;background:transparent;border-radius:7px;transition:background .15s}
.dsh-todo-proto .ft-subrow{display:flex;align-items:center;gap:9px;width:100%;text-align:left;border:0;background:transparent;border-radius:7px;padding:5px 4px;cursor:pointer;transition:background .15s}
.dsh-todo-proto .ft-sub .tick{width:16px;height:16px;border-radius:4px;border:1.5px solid var(--border-strong);flex:none;
    display:grid;place-items:center;color:var(--on-accent);background:var(--bg);transition:all .15s;}
.dsh-todo-proto .ft-sub .tick svg{width:10px;height:10px;opacity:0;transform:scale(.6);transition:all .15s}
.dsh-todo-proto .ft-sub.done > .ft-subrow .tick{background:var(--check-done-bg);border-color:var(--check-done-bg)}
.dsh-todo-proto .ft-sub.done > .ft-subrow .tick svg{opacity:1;transform:scale(1)}
.dsh-todo-proto .ft-sub .st{flex:1;min-width:0;font-size:12px;color:var(--fg);line-height:1.45;transition:color .15s}
.dsh-todo-proto .ft-sub.done > .ft-subrow .st{color:var(--fg-caption)}
.dsh-todo-proto .ft-sub.done > .ft-subrow .st{color:var(--fg-caption)}
.dsh-todo-proto .ft-sub.p3:not(.done) > .ft-subrow .tick{border-color:var(--danger)}
.dsh-todo-proto .ft-sub.p2:not(.done) > .ft-subrow .tick{border-color:var(--warn)}
.dsh-todo-proto .ft-sub.p1:not(.done) > .ft-subrow .tick{border-color:var(--accent)}
.dsh-todo-proto .ft-bgroup + .ft-bgroup{margin-top:3px}
.dsh-todo-proto .ft-bhead{display:flex;align-items:center;gap:6px;width:100%;text-align:left;border:0;background:transparent;border-radius:6px;padding:4px 2px;cursor:pointer}
.dsh-todo-proto .ft-bhead, .dsh-todo-proto .ft-ghead{background-image:
      linear-gradient(color-mix(in srgb,var(--accent) 12%,var(--mix-base)),color-mix(in srgb,var(--accent) 12%,var(--mix-base))),
      linear-gradient(color-mix(in srgb,var(--bg-active) 45%,var(--mix-base)),color-mix(in srgb,var(--bg-active) 45%,var(--mix-base)));
    background-repeat:no-repeat;background-position:left top;background-size:var(--p,0%) 100%,100% 100%;
    /* Chromium does not interpolate linear-gradients: grow the completed layer's
       background-size instead (same look: accent 0..p, pending fill p..100%). */
    transition:background-size var(--ds-transition-duration-slow,.3s) var(--ds-ease-in-out,cubic-bezier(.4,0,.2,1)),background-color .15s ease;}
.dsh-todo-proto .ft-bhead .caret{width:10px;height:10px;color:var(--fg-caption);flex:none;transition:transform .2s}
.dsh-todo-proto .ft-bgroup.open .ft-bhead .caret{transform:rotate(90deg)}
.dsh-todo-proto .ft-bhead .bn{font-size:12px;font-weight:600;color:var(--fg-secondary);flex:1;min-width:0;line-height:1.35}
.dsh-todo-proto .ft-bhead .bc{font-size:9.5px;color:var(--fg-caption);font-variant-numeric:tabular-nums}
.dsh-todo-proto .ft-bsubs{display:none;padding-left:17px}
.dsh-todo-proto .ft-subkids{padding-left:22px;margin:2px 0 0}
.dsh-todo-proto .ft-bgroup.open .ft-bsubs{display:block}
.dsh-todo-proto .ft-bsubs .ft-subrow{padding:4px 2px}
.dsh-todo-proto .ft-bsubs .ft-sub .st, .dsh-todo-proto .ft-bsubs .ft-ghead .gt{font-size:12px}
.dsh-todo-proto .undo-wrap{display:flex;align-items:stretch;gap:6px;margin-top:8px}
.dsh-todo-proto .undo-wrap.hidden{display:none}
.dsh-todo-proto .undo-bar{position:relative;overflow:hidden;flex:1;min-width:0;border:1px solid var(--border);border-radius:8px;background:var(--bg-card);padding:8px 9px}
.dsh-todo-proto .undo-track{position:absolute;inset:0;height:auto;margin:0;border-radius:0;background:transparent;pointer-events:none;z-index:0}
.dsh-todo-proto .undo-track i{display:block;height:100%;width:100%;background:color-mix(in srgb,var(--warn) 16%,transparent);border-radius:0;transition:width .1s linear}
.dsh-todo-proto .undo-row{position:relative;z-index:1;display:flex;align-items:center;gap:6px}
.dsh-todo-proto .undo-txt{font-size:10.5px;color:var(--fg-secondary);flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsh-todo-proto .undo-btn{width:34px;flex:none;display:grid;place-items:center;color:var(--warn);cursor:pointer;border:1px solid var(--border);border-radius:8px;background:var(--bg-card)}
.dsh-todo-proto .undo-btn:hover{background:var(--bg-hover)}
.dsh-todo-proto .undo-btn svg{width:17px;height:17px;display:block}
.dsh-todo-proto .undo-count{font-size:13px;color:var(--warn);font-weight:700;font-variant-numeric:tabular-nums;flex:none;min-width:32px;text-align:right}
.dsh-todo-proto .ft-active{margin-top:6px;border-top:1px dashed var(--border);padding-top:4px}
.dsh-todo-proto .ft-active-head .caret, .dsh-todo-proto .ft-done-head .caret, .dsh-todo-proto .ft-trash-head .caret{width:13px;height:13px;color:var(--fg-caption);flex:none;transition:transform .2s}
.dsh-todo-proto .ft-active.open .ft-active-head .caret, .dsh-todo-proto .ft-done.open .ft-done-head .caret, .dsh-todo-proto .ft-trash.open .ft-trash-head .caret{transform:rotate(90deg)}
.dsh-todo-proto .ft-active-head{display:flex;align-items:center;gap:6px;width:100%;text-align:left;border:0;background:transparent;border-radius:6px;padding:4px 2px;cursor:pointer;color:var(--fg-secondary);font-family:inherit}
.dsh-todo-proto .ft-active-head:hover{background:var(--bg-hover)}
.dsh-todo-proto .ft-active-ico{width:14px;height:14px;color:var(--fg-caption);flex:none;display:block}
.dsh-todo-proto .ft-active-ttl{font-size:13px;font-weight:700}
.dsh-todo-proto .ft-active-count{font-size:10px;color:var(--fg-caption);font-variant-numeric:tabular-nums}
.dsh-todo-proto .ft-active-head .sp{flex:1}
.dsh-todo-proto .ft-active-tools{display:inline-grid;align-items:center;justify-items:end;flex:none}
.dsh-todo-proto .ft-active-tools > .ft-active-icons, .dsh-todo-proto .ft-active-tools > .ft-active-count{grid-area:1/1}
.dsh-todo-proto .ft-active-tools .rm-add{visibility:hidden}
.dsh-todo-proto .ft-active-head:hover .ft-active-tools .rm-add{visibility:visible}
.dsh-todo-proto .ft-active-head:hover .ft-active-tools .ft-active-count{visibility:hidden}
.dsh-todo-proto .ft-active-list{display:none}
.dsh-todo-proto .ft-active.open .ft-active-list{display:block}
.dsh-todo-proto .ft-done{margin-top:6px;border-top:1px dashed var(--border);padding-top:4px}
.dsh-todo-proto .ft-done-head{display:flex;align-items:center;gap:6px;width:100%;text-align:left;border:0;background:transparent;border-radius:6px;padding:4px 2px;cursor:pointer;color:var(--fg-secondary);font-family:inherit}
.dsh-todo-proto .ft-done-head:hover{background:var(--bg-hover)}
.dsh-todo-proto .ft-done-ico{width:14px;height:14px;color:var(--fg-caption);flex:none;display:block}
.dsh-todo-proto .ft-done-ttl{font-size:13px;font-weight:700}
.dsh-todo-proto .ft-done-count{font-size:10px;color:var(--fg-caption);font-variant-numeric:tabular-nums}
.dsh-todo-proto .ft-done-head .sp{flex:1}
.dsh-todo-proto .ft-done-list{display:none;padding:2px 6px 4px 24px}
.dsh-todo-proto .ft-done.open .ft-done-list{display:block}
.dsh-todo-proto .ft-done-item{display:flex;align-items:center;gap:6px;padding:3px 0;font-size:12px}
.dsh-todo-proto .ft-done-label{flex:1;min-width:0;color:var(--fg-caption);text-decoration:line-through;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-todo-proto .ft-done-empty{font-size:10.5px;color:var(--fg-caption);padding:4px 0}
.dsh-todo-proto .pt-check{width:16px;height:16px;border-radius:4px;border:1.5px solid var(--border-strong);flex:none;display:grid;place-items:center;color:var(--on-accent);background:var(--bg);transition:all .15s;cursor:pointer}
.dsh-todo-proto .ft-ghead .pt-check, .dsh-todo-proto .ft-bhead .pt-check{margin-left:0;margin-right:-2px}
.dsh-todo-proto .pt-check svg{width:10px;height:10px;opacity:0;transform:scale(.6);transition:all .15s}
.dsh-todo-proto .pt-check.done{background:var(--check-done-bg);border-color:var(--check-done-bg)}
.dsh-todo-proto .ft-group.p3 > .ft-ghead .pt-check, .dsh-todo-proto .ft-bgroup.p3 > .ft-bhead .pt-check{border-color:var(--danger)}
.dsh-todo-proto .ft-group.p2 > .ft-ghead .pt-check, .dsh-todo-proto .ft-bgroup.p2 > .ft-bhead .pt-check{border-color:var(--warn)}
.dsh-todo-proto .ft-group.p1 > .ft-ghead .pt-check, .dsh-todo-proto .ft-bgroup.p1 > .ft-bhead .pt-check{border-color:var(--accent)}
.dsh-todo-proto .pt-check.done svg{opacity:1;transform:scale(1)}
.dsh-todo-proto .rm-add{width:16px;height:16px;display:grid;place-items:center;flex:none;visibility:hidden;cursor:pointer;color:var(--fg-caption);border-radius:4px}
.dsh-todo-proto .rm-add svg{width:12px;height:12px;display:block}
.dsh-todo-proto .ft-ghead.hov .rm-add, .dsh-todo-proto .ft-bhead.hov .rm-add{visibility:visible}
.dsh-todo-proto .rm-add:hover{color:var(--accent);background:var(--bg-hover)}
.dsh-todo-proto .ft-trash{margin-top:6px;border-top:1px dashed var(--border);padding-top:4px}
.dsh-todo-proto .ft-trash-head{display:flex;align-items:center;gap:6px;width:100%;text-align:left;border:0;background:transparent;border-radius:6px;padding:4px 2px;cursor:pointer;color:var(--fg-secondary);font-family:inherit}
.dsh-todo-proto .ft-trash-head:hover{background:var(--bg-hover)}
.dsh-todo-proto .ft-trash-ico{width:14px;height:14px;color:var(--fg-caption);flex:none;display:block}
.dsh-todo-proto .ft-trash-ttl{font-size:13px;font-weight:700}
.dsh-todo-proto .ft-trash-count{font-size:10px;color:var(--fg-caption);font-variant-numeric:tabular-nums}
.dsh-todo-proto .ft-trash-head .sp{flex:1}
.dsh-todo-proto .ft-trash-clear{width:18px;height:18px;display:grid;place-items:center;color:var(--fg-caption);border-radius:5px;cursor:pointer;flex:none}
.dsh-todo-proto .ft-trash-clear:hover{color:var(--danger);background:var(--bg-hover)}
.dsh-todo-proto .ft-trash-clear.disabled{opacity:.4;cursor:default}
.dsh-todo-proto .ft-trash-clear.disabled:hover{color:var(--fg-caption);background:transparent}
.dsh-todo-proto .ft-trash-clear svg{width:14px;height:14px;display:block}
.dsh-todo-proto .ft-trash-list{display:none;padding:2px 6px 4px 24px}
.dsh-todo-proto .ft-trash.open .ft-trash-list{display:block}
.dsh-todo-proto .ft-trash-item{display:flex;align-items:center;gap:8px;padding:3px 0;font-size:12px}
.dsh-todo-proto .ft-trash-label{flex:1;min-width:0;color:var(--fg-caption);text-decoration:line-through;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-todo-proto .ft-trash-undo{border:1px solid var(--border-strong);background:var(--bg);border-radius:6px;padding:1px 7px;font-size:10.5px;color:var(--fg-secondary);cursor:pointer;font-family:inherit;flex:none}
.dsh-todo-proto .ft-trash-undo:hover{color:var(--accent);border-color:var(--accent)}
.dsh-todo-proto .ft-trash-empty{font-size:10.5px;color:var(--fg-caption);padding:4px 0}
.dsh-todo-proto .editable{border-radius:4px;padding:1px 2px;margin:-1px -2px;outline:none;transition:background .15s,box-shadow .15s;cursor:pointer}
.dsh-todo-proto .editable[contenteditable="true"]{cursor:text}
.dsh-todo-proto .editable.is-empty::before{content:attr(data-placeholder);color:var(--fg-caption);pointer-events:none}
.dsh-todo-proto .editable:focus{background:var(--bg);box-shadow:0 0 0 1.5px var(--accent)}
.dsh-todo-proto .right-panel{position:relative;
    width:372px;flex:none;border-left:1px solid var(--border);background:var(--bg);
    display:flex;flex-direction:column;transition:width .25s ease,opacity .2s;}
.dsh-todo-proto .right-panel .modal-mask{position:absolute;inset:0;z-index:60}
.dsh-todo-proto .right-panel #detailModal{padding:0;background:var(--bg)}
.dsh-todo-proto .right-panel #detailModal .modal{width:100%;height:100%;max-height:none;border-radius:0;box-shadow:none}
.dsh-todo-proto .right-panel.hidden{width:0;opacity:0;overflow:hidden;border-left:0}
.dsh-todo-proto .rp-head{position:relative;height:56px;flex:none;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:9px;padding:0 16px}
.dsh-todo-proto .rp-head .fc-head{flex:1;min-width:0}
.dsh-todo-proto .rp-head .sp{flex:1}
.dsh-todo-proto .rp-head .close{width:28px;height:28px;display:grid;place-items:center;border-radius:7px;color:var(--fg-secondary);font-size:16px}
.dsh-todo-proto .rp-head .close:hover{background:var(--bg-hover)}
.dsh-todo-proto .rp-body{flex:1;min-width:0;min-height:0;overflow:auto;padding:18px 16px}
.dsh-todo-proto .rp-foot{flex:none;border-top:1px solid var(--border);padding:12px 16px;display:flex;gap:8px;background:var(--bg-card)}
.dsh-todo-proto .rp-foot .btn{font-size:11.5px;border:1px solid var(--border-strong);background:var(--bg);padding:7px 10px;border-radius:8px;color:var(--fg);flex:1}
.dsh-todo-proto .rp-foot .btn:hover{background:var(--bg-hover)}
.dsh-todo-proto .rp-foot .btn.primary{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
.dsh-todo-proto .rp-foot .btn.primary:hover{background:var(--accent-hover)}
.dsh-todo-proto .rp-foot .btn svg{width:13px;height:13px;vertical-align:-2px;margin-right:4px}
.dsh-todo-proto .rm-bell{position:relative;width:16px;height:16px;flex:none;display:grid;place-items:center;border-radius:5px;color:var(--fg-caption);cursor:pointer;transition:background .15s,color .15s}
.dsh-todo-proto .rm-bell:hover{background:var(--bg-hover);color:var(--accent)}
.dsh-todo-proto .rm-bell svg{width:14px;height:14px;display:block}
.dsh-todo-proto .rm-bell.on{color:var(--accent)}
.dsh-todo-proto .rm-bell.on::after{content:"";position:absolute;top:2px;right:2px;width:5px;height:5px;border-radius:50%;background:var(--accent)}
.dsh-todo-proto .ft-bhead .rm-bell{width:16px;height:16px}
.dsh-todo-proto .rm-tools{display:inline-grid;align-items:center;justify-items:end;flex:none}
.dsh-todo-proto .ft-sub .rm-tools{margin-left:-4px}
.dsh-todo-proto .ft-ghead .rm-tools{margin-left:-2px}
.dsh-todo-proto .ft-bhead .rm-tools{margin-left:-2px}
.dsh-todo-proto .rm-icons{display:inline-flex;align-items:center;gap:0}
.dsh-todo-proto .rm-tools > .rm-icons, .dsh-todo-proto .rm-tools > .gcount, .dsh-todo-proto .rm-tools > .bc{grid-area:1/1}
.dsh-todo-proto .rm-prio{display:inline-flex;visibility:hidden;align-items:center;justify-content:center;gap:1px;width:16px;height:16px;flex:none;cursor:pointer;color:var(--fg-caption);opacity:.75}
.dsh-todo-proto .rm-prio svg{width:3px;height:14px;display:block;flex:none}
.dsh-todo-proto .ft-ghead.hov .rm-prio, .dsh-todo-proto .ft-bhead.hov .rm-prio, .dsh-todo-proto .ft-sub.hov > .ft-subrow .rm-prio{visibility:visible}
.dsh-todo-proto .rm-prio:hover{opacity:1;color:var(--accent)}
.dsh-todo-proto .rm-prio.on{opacity:1}
.dsh-todo-proto .rm-prio.p3{color:var(--danger)}
.dsh-todo-proto .rm-prio.p2{color:var(--warn)}
.dsh-todo-proto .rm-prio.p1{color:var(--accent)}
.dsh-todo-proto .ft-ghead, .dsh-todo-proto .ft-bhead, .dsh-todo-proto .ft-subrow{position:relative}
.dsh-todo-proto .rm-drag{position:absolute;left:-14px;top:0;bottom:0;width:14px;display:none;align-items:center;justify-content:center;color:var(--fg-caption);opacity:.6;cursor:grab;border-radius:4px;touch-action:none}
.dsh-todo-proto .ft-ghead.hov .rm-drag, .dsh-todo-proto .ft-bhead.hov .rm-drag, .dsh-todo-proto .ft-sub.hov > .ft-subrow .rm-drag{display:flex}
.dsh-todo-proto .ft-ghead.hov .st-icon, .dsh-todo-proto .ft-bhead.hov .st-icon, .dsh-todo-proto .ft-sub.hov > .ft-subrow .st-icon{display:none}
.dsh-todo-proto .rm-drag:hover{opacity:1;color:var(--accent)}
.dsh-todo-proto .rm-drag:active{cursor:grabbing}
.dsh-todo-proto .rm-drag svg{width:14px;height:14px;display:block}
.dsh-todo-proto .ft-sub .rm-drag svg{width:13px;height:13px}
.dsh-todo-proto .ft-group.dragging, .dsh-todo-proto .ft-bgroup.dragging, .dsh-todo-proto .ft-sub.dragging{pointer-events:none}
.dsh-todo-proto .ft-group.dragging > .ft-ghead > *:not(.rm-drag), .dsh-todo-proto .ft-group.dragging > .ft-subs{opacity:.45}
.dsh-todo-proto .ft-bgroup.dragging > .ft-bhead > *:not(.rm-drag), .dsh-todo-proto .ft-bgroup.dragging > .ft-bsubs{opacity:.45}
.dsh-todo-proto .ft-sub.dragging > .ft-subrow > *:not(.rm-drag), .dsh-todo-proto .ft-sub.dragging > .ft-subkids{opacity:.45}
.dsh-todo-proto .ft-group.dragging .rm-drag, .dsh-todo-proto .ft-bgroup.dragging .rm-drag, .dsh-todo-proto .ft-sub.dragging > .ft-subrow .rm-drag{color:var(--accent);opacity:1}
.dsh-todo-proto .drag-ph{flex:none;box-sizing:border-box;height:14px;border-radius:6px;background:var(--bg-active);border:1px dashed var(--border-strong);margin:1px 0}
.dsh-todo-proto .ft-ghead.drop-inside, .dsh-todo-proto .ft-bhead.drop-inside, .dsh-todo-proto .ft-subrow.drop-inside{background-color:var(--accent-soft);background-image:none;box-shadow:inset 0 0 0 1px var(--accent);border-radius:7px}
.dsh-todo-proto .drag-hint{position:fixed;z-index:400;pointer-events:none;background:var(--tooltip-bg);color:var(--tooltip-fg);font-size:11px;line-height:1.4;padding:4px 9px;border-radius:7px;white-space:nowrap;box-shadow:0 6px 18px rgba(0,0,0,.2);display:none}
.dsh-todo-proto .ft-ghead .rm-bell, .dsh-todo-proto .ft-bhead .rm-bell, .dsh-todo-proto .ft-sub .rm-bell, .dsh-todo-proto .ft-ghead .rm-del, .dsh-todo-proto .ft-bhead .rm-del, .dsh-todo-proto .ft-sub .rm-del{visibility:hidden}
.dsh-todo-proto .ft-ghead.hov .rm-bell, .dsh-todo-proto .ft-bhead.hov .rm-bell, .dsh-todo-proto .ft-sub.hov > .ft-subrow .rm-bell, .dsh-todo-proto .ft-ghead.hov .rm-del, .dsh-todo-proto .ft-bhead.hov .rm-del, .dsh-todo-proto .ft-sub.hov > .ft-subrow .rm-del{visibility:visible}
.dsh-todo-proto .ft-ghead.hov .gcount, .dsh-todo-proto .ft-bhead.hov .bc{visibility:hidden}
.dsh-todo-proto .rm-del{width:16px;height:16px;flex:none;display:grid;place-items:center;border-radius:5px;color:var(--fg-caption);cursor:pointer}
.dsh-todo-proto .rm-del:hover{background:var(--bg-hover);color:var(--danger)}
.dsh-todo-proto .rm-del svg{width:13px;height:13px;display:block}
.dsh-todo-proto .ft-bhead .rm-del{width:16px;height:16px}
.dsh-todo-proto .ft-bhead .rm-del svg{width:12px;height:12px}
.dsh-todo-proto .ft-sub .rm-del{width:16px;height:16px}
.dsh-todo-proto .ft-sub .rm-del svg{width:12px;height:12px}
.dsh-todo-proto .rm-when{display:inline-block;visibility:hidden;font-size:10px;color:var(--fg-caption);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:56px;flex:none;line-height:1.2}
.dsh-todo-proto .ft-ghead.hov .rm-when, .dsh-todo-proto .ft-bhead.hov .rm-when, .dsh-todo-proto .ft-sub.hov > .ft-subrow .rm-when{visibility:visible}
.dsh-todo-proto .rm-left{display:inline-block;visibility:hidden;font-size:10px;color:var(--warn);font-weight:600;white-space:nowrap;flex:none;font-variant-numeric:tabular-nums}
.dsh-todo-proto .rm-left.show{visibility:visible}
.dsh-todo-proto .ft-ghead.hov .rm-left.show, .dsh-todo-proto .ft-bhead.hov .rm-left.show, .dsh-todo-proto .ft-sub.hov > .ft-subrow .rm-left.show{visibility:hidden}
.dsh-todo-proto .ft-sub.done > .ft-subrow .rm-prio, .dsh-todo-proto .ft-sub.done > .ft-subrow .rm-bell, .dsh-todo-proto .ft-sub.done > .ft-subrow .rm-when, .dsh-todo-proto .ft-sub.done > .ft-subrow .rm-left{display:none}
.dsh-todo-proto .rm-tip{position:fixed;z-index:200;background:var(--tooltip-bg);color:var(--tooltip-fg);font-size:11px;line-height:1.4;padding:4px 8px;border-radius:6px;pointer-events:none;white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,.18)}
.dsh-todo-proto .rm-tip.hidden{display:none}
.dsh-todo-proto .smart-hint{position:fixed;z-index:200;background:var(--accent-soft);color:var(--accent);border:1px solid var(--smart-hint-border);border-radius:8px;padding:4px 9px;font-size:11px;pointer-events:none;white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,.08)}
.dsh-todo-proto .smart-hint.hidden{display:none}
.dsh-todo-proto .remind-repeat{display:flex;gap:6px;flex-wrap:wrap}
.dsh-todo-proto .remind-repeat button{border:1px solid var(--border-strong);background:var(--bg);border-radius:7px;padding:5px 9px;font-size:11.5px;color:var(--fg);cursor:pointer;font-family:inherit}
.dsh-todo-proto .remind-repeat button.on{background:var(--accent-soft);border-color:var(--accent);color:var(--accent);font-weight:600}
.dsh-todo-proto .remind-weekdays{display:flex;gap:4px;margin-top:6px}
.dsh-todo-proto .remind-weekdays.hidden{display:none}
.dsh-todo-proto .remind-weekdays button{width:26px;height:26px;border-radius:50%;border:1px solid var(--border-strong);background:var(--bg);font-size:11px;color:var(--fg-secondary);cursor:pointer;font-family:inherit;padding:0}
.dsh-todo-proto .remind-weekdays button:hover{background:var(--bg-hover)}
.dsh-todo-proto .remind-weekdays button.on{background:var(--accent);border-color:var(--accent);color:var(--on-accent);font-weight:600}
.dsh-todo-proto .ft-bhead .rm-bell svg{width:12.5px;height:12.5px}
.dsh-todo-proto .modal.remind-modal{width:min(360px,100%)}
.dsh-todo-proto .modal.confirm-modal{width:min(340px,100%)}
.dsh-todo-proto .confirm-body{padding:18px 20px 6px;text-align:center}
.dsh-todo-proto .confirm-ico{width:42px;height:42px;margin:0 auto 10px;display:grid;place-items:center;border-radius:12px;background:var(--danger-soft);color:var(--danger)}
.dsh-todo-proto .confirm-ico svg{width:22px;height:22px;display:block}
.dsh-todo-proto .confirm-title{font-size:16px;font-weight:700;color:var(--fg)}
.dsh-todo-proto .confirm-desc{font-size:12px;color:var(--fg-secondary);line-height:1.6;margin-top:6px}
.dsh-todo-proto .confirm-desc b{color:var(--danger)}
.dsh-todo-proto .confirm-foot{display:flex;gap:8px;padding:12px 20px 18px}
.dsh-todo-proto .confirm-foot .conv-btn{flex:1}
.dsh-todo-proto .conv-btn.danger{background:var(--danger-fill);border-color:var(--danger-fill);color:#fff}
.dsh-todo-proto .conv-btn.danger:hover{background:var(--danger-fill-hover)}
.dsh-todo-proto .remind-body{padding:14px 18px 4px}
.dsh-todo-proto .remind-task{font-size:12px;font-weight:600;line-height:1.45;margin-bottom:12px}
.dsh-todo-proto .remind-label{font-size:10.5px;color:var(--fg-caption);margin-bottom:6px}
.dsh-todo-proto .remind-presets{display:flex;flex-wrap:wrap;gap:6px}
.dsh-todo-proto .remind-presets button, .dsh-todo-proto .remind-custom button{border:1px solid var(--border-strong);background:var(--bg);border-radius:7px;padding:5px 9px;font-size:11.5px;color:var(--fg);cursor:pointer;font-family:inherit}
.dsh-todo-proto .remind-presets button:hover, .dsh-todo-proto .remind-custom button:hover{background:var(--bg-hover)}
.dsh-todo-proto .remind-custom{display:flex;gap:6px;margin-top:8px}
.dsh-todo-proto .remind-custom input{flex:1;min-width:0;border:1px solid var(--border-strong);border-radius:7px;padding:4px 8px;font-size:11.5px;font-family:inherit;color:var(--fg);background:var(--bg)}
.dsh-todo-proto .remind-state{margin-top:10px;font-size:11.5px;color:var(--accent);min-height:16px}
.dsh-todo-proto .remind-foot{display:flex;align-items:center;gap:8px;padding:10px 18px 14px}
.dsh-todo-proto .remind-foot .sp{flex:1}
.dsh-todo-proto .modal.remind-alert-modal{width:min(340px,100%)}
.dsh-todo-proto .ra-head{display:flex;align-items:center;gap:8px;padding:14px 18px 0}
.dsh-todo-proto .ra-bell{display:inline-flex;color:var(--accent)}
.dsh-todo-proto .ra-bell svg{width:16px;height:16px;display:block}
.dsh-todo-proto .ra-title{font-size:16px;font-weight:700}
.dsh-todo-proto .ra-time{margin-left:auto;font-size:11px;color:var(--fg-caption);font-variant-numeric:tabular-nums}
.dsh-todo-proto .ra-task{padding:8px 18px 0;font-size:12px;font-weight:600;line-height:1.45}
.dsh-todo-proto .ra-sub{padding:4px 18px 0;font-size:11.5px;color:var(--fg-secondary)}
.dsh-todo-proto .ra-actions{display:flex;justify-content:flex-end;gap:8px;padding:14px 18px}
.dsh-todo-proto .modal-mask{position:fixed;inset:0;background:var(--mask);z-index:80;display:none;align-items:center;justify-content:center;padding:20px}
.dsh-todo-proto .modal-mask.open{display:flex}
.dsh-todo-proto .modal{width:min(640px,100%);max-height:88vh;background:var(--bg-overlay);border-radius:14px;
    box-shadow:var(--shadow-dialog);display:flex;flex-direction:column;overflow:hidden;}
.dsh-todo-proto .modal-head{display:flex;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid var(--border)}
.dsh-todo-proto .modal-head .ttl{font-size:16px;font-weight:700;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-todo-proto .modal-head .close{border:0;background:transparent;font-size:20px;color:var(--fg-secondary);cursor:pointer;padding:2px 6px;border-radius:6px}
.dsh-todo-proto .modal-head .open-origin{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--border-strong);background:var(--bg);border-radius:7px;padding:4px 8px;font-size:11.5px;color:var(--fg-secondary);cursor:pointer;font-family:inherit;flex:none;white-space:nowrap}
.dsh-todo-proto .modal-head .open-origin:hover{background:var(--bg-hover);color:var(--accent)}
.dsh-todo-proto .modal-head .open-origin svg{width:13px;height:13px;display:block}
.dsh-todo-proto .modal-head .close:hover{background:var(--bg-hover)}
.dsh-todo-proto .conv-body{flex:1;min-height:180px;overflow:auto;padding:16px 18px;display:flex;flex-direction:column;gap:12px;background:var(--bg)}
.dsh-todo-proto .conv-msg{display:flex}
.dsh-todo-proto .conv-msg.user{justify-content:flex-end}
.dsh-todo-proto .conv-msg .bubble{max-width:82%;font-size:13px;line-height:1.65;padding:9px 13px;border-radius:14px;white-space:pre-wrap;word-break:break-word}
.dsh-todo-proto .conv-msg.user .bubble{background:var(--bg-bubble);border-radius:14px 14px 4px 14px;color:var(--fg)}
.dsh-todo-proto .conv-msg.assistant .bubble{background:var(--bg-card);border:1px solid var(--border);border-radius:14px 14px 14px 4px;color:var(--fg)}
.dsh-todo-proto .conv-empty{color:var(--fg-caption);font-size:12px;text-align:center;padding:34px 0}
.dsh-todo-proto .conv-composer{border-top:1px solid var(--border);padding:12px 18px;background:var(--bg);flex:none}
.dsh-todo-proto .conv-composer textarea{width:100%;box-sizing:border-box;border:1px solid var(--border-strong);border-radius:10px;padding:9px 12px;font-size:13px;line-height:1.6;color:var(--fg);background:var(--bg);resize:vertical;min-height:62px;outline:none;font-family:inherit;display:block}
.dsh-todo-proto .conv-composer textarea:focus{border-color:var(--accent)}
.dsh-todo-proto .conv-bar{display:flex;align-items:center;gap:8px;margin-top:8px}
.dsh-todo-proto .conv-hint{font-size:11px;color:var(--success);min-height:15px}
.dsh-todo-proto .conv-bar .sp{flex:1}
.dsh-todo-proto .conv-btn{border:1px solid var(--border-strong);background:var(--bg);border-radius:8px;padding:6px 12px;font-size:11.5px;color:var(--fg);cursor:pointer;font-family:inherit}
.dsh-todo-proto .conv-btn:hover{background:var(--bg-hover)}
.dsh-todo-proto .conv-btn.primary{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
.dsh-todo-proto .conv-btn.primary:hover{background:var(--accent-hover)}
.dsh-todo-proto .conv-subs{border-top:1px solid var(--border);padding:11px 18px 12px;background:var(--bg-card);max-height:200px;overflow:auto;flex:none}
.dsh-todo-proto .conv-subs-title{font-size:11.5px;font-weight:600;color:var(--fg-secondary);margin-bottom:5px}
.dsh-todo-proto .conv-sub{display:flex;align-items:center;gap:8px;padding:3px 0}
.dsh-todo-proto .conv-sub .tick{width:16px;height:16px;border-radius:4px;border:1.5px solid var(--border-strong);display:grid;place-items:center;flex:none;background:var(--bg);color:var(--on-accent);cursor:pointer}
.dsh-todo-proto .conv-sub .tick svg{width:10px;height:10px;opacity:0;transform:scale(.6);transition:all .15s}
.dsh-todo-proto .conv-sub.done .tick{background:var(--check-done-bg);border-color:var(--check-done-bg)}
.dsh-todo-proto .conv-sub.done .tick svg{opacity:1;transform:scale(1)}
.dsh-todo-proto .conv-sub .stxt{flex:1;font-size:12px;color:var(--fg);line-height:1.5;outline:none;border-radius:4px;padding:1px 3px}
.dsh-todo-proto .conv-sub .stxt:focus{box-shadow:0 0 0 1.5px var(--accent);background:var(--bg)}
.dsh-todo-proto .conv-sub.done .stxt{color:var(--fg-caption)}
.dsh-todo-proto .conv-add{margin-top:6px;border:1px dashed var(--border-strong);background:transparent;border-radius:7px;padding:4px 10px;font-size:11px;color:var(--fg-secondary);cursor:pointer;font-family:inherit}
.dsh-todo-proto .conv-add:hover{background:var(--bg-hover);color:var(--fg)}
.dsh-todo-proto .toast{position:fixed;bottom:26px;left:50%;transform:translateX(-50%) translateY(20px);
    background:var(--tooltip-bg);color:var(--tooltip-fg);font-size:12.5px;padding:10px 16px;border-radius:10px;
    box-shadow:var(--shadow);opacity:0;pointer-events:none;transition:all .3s;z-index:50;}
.dsh-todo-proto .toast.show{opacity:1;transform:translateX(-50%) translateY(0)}
.dsh-todo-proto .st-icon{position:absolute;left:-14px;top:50%;transform:translateY(-50%);width:14px;height:14px;display:none;place-items:center;pointer-events:none}
.dsh-todo-proto .st-icon.on{display:grid}
.dsh-todo-proto .st-icon[data-st="running"]{color:var(--status-spinner)}
.dsh-todo-proto .st-icon[data-st="attention"]{color:var(--warn)}
.dsh-todo-proto .st-icon[data-st="done"]{color:var(--success)}
.dsh-todo-proto .st-icon[data-st="failed"]{color:var(--danger)}
.dsh-todo-proto .dsh-dot{position:relative;width:10px;height:10px;display:inline-block}
.dsh-todo-proto .dsh-dot::after{content:"";position:absolute;inset:20%;border-radius:50%;background:currentColor}
.dsh-todo-proto .dsh-spinner-svg{width:8px;height:8px;display:block;overflow:visible}
.dsh-todo-proto .dsh-sp-arc{transform-origin:4px 4px;animation:st-spin 1.5s linear infinite}
@keyframes st-spin{to{transform:rotate(360deg)}}
.dsh-todo-proto .ft-ghead,.dsh-todo-proto .ft-bhead,.dsh-todo-proto .ft-subrow{position:relative}
.dsh-todo-proto .dsh-todo-inline-edit{flex:1;min-width:0;font:inherit;color:var(--fg);background:var(--bg);border:0;outline:none;border-radius:4px;padding:1px 2px;margin:-1px -2px;box-shadow:0 0 0 1.5px var(--accent)}
.dsh-todo-proto .dsh-todo-empty{padding:16px 8px;color:var(--fg-caption);font-size:11.5px;text-align:center}
.dsh-todo-proto img{max-width:100%}

.dsh-todo-proto .device-switch .dev-name{flex:0 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:118px}
.dsh-todo-proto .device-switch .dev-caret{font-size:9px;color:var(--fg-caption)}
.dsh-todo-proto .dev-ico-slot, .dsh-todo-proto .dev-ico{display:inline-flex;align-items:center;justify-content:center;flex:none}
.dsh-todo-proto .dev-ico{color:var(--success)}
.dsh-todo-proto .dev-ico.offline{color:var(--fg-caption)}
.dsh-todo-proto .dev-ico svg{width:16px;height:16px;display:block}
.dsh-todo-proto .device-menu .dm-title{font-size:10px;color:var(--fg-caption);padding:5px 8px 4px}
.dsh-todo-proto .dm-item{display:flex;align-items:center;gap:8px;width:100%;text-align:left;border:0;background:transparent;border-radius:8px;padding:7px 8px;cursor:pointer;font-family:inherit}
.dsh-todo-proto .dm-item:hover{background:var(--bg-hover)}
.dsh-todo-proto .dm-item.active{background:var(--accent-soft)}
.dsh-todo-proto .dm-item .dm-info{flex:1;min-width:0}
.dsh-todo-proto .dm-item .dm-name{display:block;font-size:11.5px;font-weight:600;color:var(--fg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsh-todo-proto .dm-item .dm-sub{display:block;font-size:10px;color:var(--fg-caption);margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsh-todo-proto .dm-add-device{display:flex;align-items:center;gap:8px;width:100%;border:0;border-top:1px solid var(--border-soft);margin-top:4px;padding:7px 8px;background:transparent;border-radius:0 0 8px 8px;text-align:left;font-family:inherit;font-size:11.5px;color:var(--accent-strong);cursor:pointer}
.dsh-todo-proto .dm-add-device:hover{background:var(--bg-hover)}
.dsh-todo-proto .dm-add-plus{font-size:13px;line-height:1;color:var(--accent)}
.dsh-todo-proto .dsh-dot{position:relative;width:10px;height:10px;display:inline-block}
.dsh-todo-proto .dsh-dot::after{content:"";position:absolute;inset:20%;border-radius:50%;background:currentColor}
.dsh-todo-proto .dsh-spinner-svg{width:8px;height:8px;display:block;overflow:visible}
.dsh-todo-proto .dsh-sp-arc{transform-origin:4px 4px;animation:st-spin 1.5s linear infinite}
.dsh-todo-proto body.rm-dragging{user-select:none;cursor:grabbing}
.dsh-todo-proto .device-switch{display:flex;align-items:center;gap:6px;height:26px;padding:0 6px;border:0;background:transparent;border-radius:7px;color:var(--fg);font-size:11.5px;font-weight:600;cursor:pointer;font-family:inherit;min-width:0;max-width:100%;overflow:hidden}
.dsh-todo-proto .device-switch:hover{background:var(--bg-hover)}
.dsh-todo-proto .device-switch .dev-name{flex:0 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:118px}
.dsh-todo-proto .device-switch .dev-caret{font-size:9px;color:var(--fg-caption)}
.dsh-todo-proto .device-menu{position:absolute;top:32px;left:0;width:252px;background:var(--bg-overlay);border:1px solid var(--border);border-radius:11px;box-shadow:var(--shadow-menu);padding:5px;z-index:40}
.dsh-todo-proto .device-menu.hidden{display:none}

.dsh-todo-proto.dsh-todo-proto-panel{height:100%;display:flex;flex-direction:column;overflow:hidden;color:var(--fg);background:var(--bg)}
.dsh-todo-proto.dsh-todo-proto-panel > .right-panel{width:100%;min-width:0;flex:1 1 auto;min-height:0;height:100%}
.dsh-todo-proto.dsh-todo-proto-page{height:100%;overflow-y:auto;background:var(--bg);color:var(--fg)}
.dsh-todo-proto-page .right-panel{width:100%;max-width:640px;margin:0 auto;border-left:0;min-height:100%}
.dsh-todo-proto-page .rp-head{border-bottom:1px solid var(--border)}
.dsh-todo-proto-page .rp-body{padding:18px 28px 26px}
.dsh-todo-float.is-overlay{padding:6px 8px;border-radius:12px;background:var(--bg);box-shadow:var(--shadow-overlay);gap:0}
.dsh-todo-float.is-overlay .dsh-todo-proto{background:transparent}
.dsh-todo-float.is-overlay .float-card{border:0;border-radius:0;box-shadow:none;background:transparent;padding:6px 0}
.dsh-todo-float.is-overlay .ws-tabs-row{margin-left:-8px;margin-right:-8px;padding:0 4px 0 8px}
/* Overlay has only 8px of horizontal inset, so its drag handle must sit 8px left of the row instead of 14px. */
.dsh-todo-float.is-overlay .dsh-todo-proto .rm-drag{left:-8px}
/* The overlay wrapper only pads 8px; let its 8px gutter reach the drag handle instead of clipping it. */
.dsh-todo-float.is-overlay .dsh-todo-proto,.dsh-todo-float.is-overlay .dsh-todo-proto .float-card{overflow:visible}
.dsh-todo-float.is-docked{background:var(--float-bg);border:1px solid var(--float-border);box-shadow:var(--float-card-shadow)}
.dsh-todo-float.is-docked .float-card{width:100%;border:0;border-radius:0;box-shadow:none;background:transparent}
/* Maximized float: still the floating card (same DSH shell tokens) laid over the conversation page. */
.dsh-todo-float.is-maximized{box-shadow:var(--float-shadow)}
.dsh-todo-proto .fc-head .expand.is-on{color:var(--accent)}
.dsh-todo-proto .fc-head .expand .dsh-todo-panel-left-ico{transform:scaleX(-1)}
/* Five header actions must still fit a 300px float: keep the device name whole. */
.dsh-todo-float .dsh-todo-proto .fc-head .device-switch{padding:0 4px;gap:4px}

.dsh-todo-proto .rp-head .close{border:0;background:transparent;cursor:pointer}
.dsh-todo-proto .modal-mask.inpanel{position:absolute;inset:0;z-index:60;padding:0;background:var(--bg)}
.dsh-todo-proto .modal-mask.inpanel .modal{width:100%;height:100%;max-height:none;border-radius:0;box-shadow:none}

/* Dark skin: remap todo-local semantic tokens only (never DSH globals). */
.dsh-todo-proto[data-dsh-todo-skin="dark"]{
  --bg:#232324;--bg-sidebar:#1b1b1c;--bg-hover:rgba(255,255,255,.08);--bg-active:#353638;
  --ring-left-text:#b8c0ca;--ring-running:#a8afb8;--bg-card:#1b1b1c;--bg-bubble:#25324a;
  --fg:#f5f6f7;--fg-secondary:#c7cbd0;--fg-caption:#a0a7b0;
  --border:#393a3e;--border-soft:#2d2e31;--border-strong:#51545c;
  --accent:#7aaaff;--accent-soft:#20304c;--accent-hover:#96bcff;--on-accent:#10141c;
  --success:#4ed17e;--warn:#f7ad31;--danger:#ff7474;--status-spinner:#a8afb8;--success-soft:#1d3528;
  --bg-overlay:#2c2c2e;--danger-soft:#422020;--danger-fill:#c93d3d;--danger-fill-hover:#b83232;
  --check-done-bg:var(--accent);--smart-hint-border:#45618f;--mix-base:var(--bg);--mask:rgba(0,0,0,.60);
  --tooltip-bg:#353638;--tooltip-fg:#f5f6f7;
  --shadow:0 2px 12px rgba(0,0,0,.38),0 1px 2px rgba(0,0,0,.28);
  --shadow-menu:0 2px 12px rgba(0,0,0,.38),0 1px 2px rgba(0,0,0,.28);
  --shadow-dialog:0 2px 12px rgba(0,0,0,.38),0 1px 2px rgba(0,0,0,.28);
  --shadow-float-card:0 2px 12px rgba(0,0,0,.38),0 1px 2px rgba(0,0,0,.28);
  --shadow-overlay:0 2px 12px rgba(0,0,0,.38),0 1px 2px rgba(0,0,0,.28);
  --float-bg:#232324;--float-shadow:0 2px 12px rgba(0,0,0,.38),0 1px 2px rgba(0,0,0,.28);
}
.dsh-todo-proto[data-dsh-todo-skin="light"],.dsh-todo-master[data-dsh-todo-skin="light"],.dsh-todo-float[data-dsh-todo-skin="light"],.dsh-todo-root[data-dsh-todo-skin="light"]{color-scheme:light}
.dsh-todo-proto[data-dsh-todo-skin="dark"],.dsh-todo-master[data-dsh-todo-skin="dark"],.dsh-todo-float[data-dsh-todo-skin="dark"],.dsh-todo-root[data-dsh-todo-skin="dark"]{color-scheme:dark}

/* Float shell owns its own outer surface tokens (the skin root is its child). */
.dsh-todo-float{--float-bg:#ffffff;--float-border:#e6e7ea;--float-card-shadow:0 2px 10px rgba(0,0,0,.05),0 1px 2px rgba(0,0,0,.03);--float-shadow:0 0 0 .5px rgba(0,0,0,.10),0 3px 8px rgba(0,0,0,.04),0 0 20px rgba(0,0,0,.05);}
.dsh-todo-float[data-dsh-todo-skin="dark"]{--float-bg:#232324;--float-border:#393a3e;--float-card-shadow:0 2px 12px rgba(0,0,0,.38),0 1px 2px rgba(0,0,0,.28);--float-shadow:0 2px 12px rgba(0,0,0,.38),0 1px 2px rgba(0,0,0,.28);}
.dsh-todo-float.is-overlay{background:var(--float-bg);box-shadow:var(--float-shadow)}

/* Skin switch: trigger + menu shared by master header, float card and right sidebar. */
.dsh-todo-proto .skin-switch,.dsh-todo-master .skin-switch{position:relative;display:inline-flex;align-items:center;flex:none}
.dsh-todo-proto .skin-switch-btn,.dsh-todo-master .skin-switch-btn{width:26px;height:26px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--fg-secondary);display:grid;place-items:center;flex:none;cursor:pointer;font-family:inherit}
.dsh-todo-proto .skin-switch-btn svg,.dsh-todo-master .skin-switch-btn svg{width:16px;height:16px;display:block}
.dsh-todo-proto .skin-switch-btn:hover,.dsh-todo-master .skin-switch-btn:hover{background:var(--bg-hover);color:var(--accent)}
.dsh-todo-proto .skin-switch-btn:focus-visible,.dsh-todo-master .skin-switch-btn:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
@media (prefers-reduced-motion:reduce){.dsh-todo-proto *,.dsh-todo-proto *::before,.dsh-todo-proto *::after{animation-duration:.001ms !important;animation-iteration-count:1 !important;transition-duration:.001ms !important}}
`;

    // -------------------------------------------------------------------- icons
    function svg(props, ...children) { return h('svg', props, ...children); }

    function TodoIcon(props) {
      const size = (props && props.size) || 16;
      return svg({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M4 6.5l1.6 1.6L8.5 5' }),
        h('path', { d: 'M11.5 7H20' }),
        h('path', { d: 'M4 12.5l1.6 1.6L8.5 11' }),
        h('path', { d: 'M11.5 13H20' }),
        h('path', { d: 'M4 18.5l1.6 1.6L8.5 17' }),
        h('path', { d: 'M11.5 19H20' })
      );
    }

    /**
     * Left-sidebar "待办" icon. When an update is detected and not yet seen,
     * show a 6px red dot at the icon's top-right corner — same geometry and
     * official `--dsw-alias-state-error-primary` token as DSH's badge dot.
     */
    function TodoNavIcon(props) {
      const size = (props && props.size) || 16;
      const ctx = props && props.ctx;
      const t = ctx && ctx.locale ? useLocaleTick(ctx) : ((key) => key);
      const u = useSyncExternalStore(subscribeUpdate, getUpdateSnap);
      const dot = hasUpdateDot(u);
      return h('span', {
        className: 'dsh-todo-nav-icon', 'data-dsh-todo-nav-icon': '',
        style: { position: 'relative', display: 'inline-flex', width: size + 'px', height: size + 'px', alignItems: 'center', justifyContent: 'center' }
      },
        h(TodoIcon, { size }),
        dot ? h('span', {
          className: 'dsh-todo-nav-dot', 'data-dsh-todo-update-dot': '',
          'aria-hidden': 'true', title: t('updateDotLabel'),
          style: { position: 'absolute', top: '-2px', right: '-2px', width: '6px', height: '6px', borderRadius: '50%', background: 'var(--dsw-alias-state-error-primary)' }
        }) : null
      );
    }

    /** Visually hidden a11y description for the sidebar panel button (official aria-describedby seat). */
    function TodoNavUpdateLabel(props) {
      const t = useLocaleTick(props.ctx);
      const u = useSyncExternalStore(subscribeUpdate, getUpdateSnap);
      if (!hasUpdateDot(u)) return null;
      return h('span', { className: 'dsh-todo-sr-only', 'data-dsh-todo-update-label': '' },
        t('updateDotLabel') + (u.version && u.version.version ? '：' + u.version.version : ''));
    }

    function caretSvg() { return svg({ width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M9 6l6 6-6 6' })); }
    function plusSvg() { return svg({ width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }, h('path', { d: 'M12 5v14M5 12h14' })); }
    function trashSvg() { return svg({ width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v6M14 11v6' })); }
    function dotsSvg() { return svg({ width: 12, height: 14, viewBox: '0 0 24 24', fill: 'currentColor' }, ...[6, 12, 18].flatMap((cy) => [h('circle', { key: 'a' + cy, cx: 9, cy, r: 1.7 }), h('circle', { key: 'b' + cy, cx: 15, cy, r: 1.7 })])); }
    function checkSvg() { return svg({ width: 11, height: 11, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 3.2, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M4 12.5l5 5L20 6.5' })); }
    function deviceGlyphSvg(kind, online) {
      const c = online ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-label-secondary)';
      const base = [h('rect', { key: 'r', x: 3, y: 4.5, width: 18, height: 12, rx: 2.2 }), h('path', { key: 'p', d: 'M9 19.5h6' })];
      if (kind === 'server') return svg({ width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: c, strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M6.5 18a4.5 4.5 0 0 1 .6-8.96A6 6 0 0 1 18.6 10a4 4 0 0 1 .4 8z' }));
      return svg({ width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: c, strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }, ...base,
        kind === 'remote' ? h('path', { key: 'c', d: 'M15 18a3.5 3.5 0 0 1 .4-6.97A4.6 4.6 0 0 1 21 13a3 3 0 0 1 .3 5z' }) : null);
    }

    function bellSvg() { return svg({ width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M6 16v-4a6 6 0 1 1 12 0v4l1.5 1.5h-15L6 16z' }), h('path', { d: 'M10 19.5a2 2 0 0 0 4 0' })); }
    function clockSvg() { return svg({ width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('circle', { cx: 12, cy: 12, r: 8.5 }), h('path', { d: 'M12 7.5V12l3 2' })); }
    function doneIconSvg() { return svg({ width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('circle', { cx: 12, cy: 12, r: 8.5 }), h('path', { d: 'M8.5 12.3l2.4 2.4 4.6-5' })); }
    function expandSvg() { return svg({ width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5' })); }
    function closeSvg() { return svg({ width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M6 6l12 12M18 6L6 18' })); }
    function collapseSvg() { return svg({ width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M4 5h16v14H4zM9 9l3 3-3 3' })); }
    function prioMarks(n) { return Array.from({ length: n }, (_, i) => svg({ key: i, width: 3, height: 14, viewBox: '0 0 4 24' }, h('path', { d: 'M2 4v9', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round', fill: 'none' }), h('circle', { cx: 2, cy: 18.5, r: 1.5, fill: 'currentColor' }))); }

    // ---------------------------------------------------------------------- API
    async function apiRequest(path, init) {
      const res = await fetch(API + path, Object.assign({ credentials: 'same-origin' }, init || {}));
      let data = null;
      try { data = await res.json(); } catch { /* non-JSON */ }
      if (!res.ok || !data || data.ok === false) {
        throw new Error((data && data.error) || ('HTTP ' + res.status));
      }
      return data;
    }
    function apiGet(path) { return apiRequest(path, { method: 'GET' }); }
    function apiPost(path, body) {
      return apiRequest(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) });
    }

    function fmtDate(iso) {
      if (!iso) return '';
      try {
        const d = new Date(iso);
        if (isNaN(d.getTime())) return iso;
        return d.toLocaleString();
      } catch { return iso; }
    }

    // ------------------------------------------------------------------- store
    // One host-backed tree shared by every view (main page, right-sidebar tab,
    // floating card) so a change in one shows in all.
    const store = {
      snap: { state: null, meta: null, error: '', saveError: '', loaded: false },
      listeners: new Set(),
      started: false,
      rev: 0,
      saveChainPending: 0,
      saveChain: Promise.resolve()
    };
    function getSnap() { return store.snap; }
    function subscribeStore(fn) { store.listeners.add(fn); return () => { store.listeners.delete(fn); }; }
    function setSnap(patch) {
      store.snap = Object.assign({}, store.snap, patch);
      store.listeners.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
    }
    function ensureStore() {
      if (store.started) return;
      store.started = true;
      apiGet('/state').then((d) => {
        setSnap({ state: d.state, meta: d.meta || null, error: '', loaded: true });
      }).catch((e) => setSnap({ error: String((e && e.message) || e), loaded: true }));
      // Poll for host-originated changes (chat → auto tasks, session activation),
      // but never clobber a local edit that is still queued to save.
      const poll = () => {
        if (!store.snap.loaded || store.saveChainPending) return;
        apiGet('/state').then((d) => {
          const cur = store.snap.state;
          if (!d.state || (cur && d.state.updatedAt === cur.updatedAt)) return;
          if (store.saveChainPending) return;
          setSnap({ state: d.state, meta: d.meta || store.snap.meta, error: '' });
        }).catch(() => { /* transient */ });
      };
      const timer = setInterval(poll, 2000);
      if (typeof timer.unref === 'function') timer.unref();
    }
    function mutateStore(fn) {
      const cur = store.snap.state;
      if (!cur) return null;
      const draft = clone(cur);
      const res = fn(draft);
      const next = res === undefined ? draft : res;
      if (!next) return null;
      setSnap({ state: next });
      store.rev += 1;
      const snapshot = next;
      store.saveChainPending += 1;
      store.saveChain = store.saveChain
        .then(() => apiPost('/state', { state: snapshot }))
        .then(() => { if (store.snap.saveError) setSnap({ saveError: '' }); })
      .catch((e) => setSnap({ saveError: String((e && e.message) || e) }))
      .then(() => { store.saveChainPending -= 1; });
      return next;
    }

    // --------------------------------------------------------- update notices
    // One shared update snapshot drives the settings dialog and the official
    // `sidebar.panellist` icon's top-right red dot. Checks delegate to the Host
    // /update/check endpoint, which asks DSH's pluginManager — never npm/GitHub
    // directly from the client.
    const UPDATE_INITIAL_DELAY_MS = 1500;
    const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000;
    const updateStore = {
      snap: { phase: 'idle', kind: null, version: null, installed: null, registry: null, count: 0, reason: '', error: '', problem: '', seen: false, steps: [] },
      listeners: new Set(),
      started: false,
      checking: null
    };
    function getUpdateSnap() { return updateStore.snap; }
    function subscribeUpdate(fn) { updateStore.listeners.add(fn); return () => { updateStore.listeners.delete(fn); }; }
    function setUpdateSnap(patch) {
      updateStore.snap = Object.assign({}, updateStore.snap, patch);
      updateStore.listeners.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
    }
    function hasUpdateDot(snap) {
      const u = snap || updateStore.snap;
      return !!(u && u.kind === 'available' && u.version && u.version.version && !u.seen);
    }
    function markUpdateSeen() {
      if (updateStore.snap.seen) return;
      setUpdateSnap({ seen: true });
    }
    function checkForUpdates() {
      if (updateStore.checking) return updateStore.checking;
      const task = (async () => {
        setUpdateSnap({ phase: 'checking', error: '' });
        try {
          const d = await apiGet('/update/check');
          const bundle = d && d.bundle;
          const result = d && d.result;
          if (!bundle || bundle.update !== 'registry') {
            setUpdateSnap({ phase: 'result', kind: 'local', bundle, result, version: null, installed: null, registry: null, count: 0, reason: '', error: '', problem: '', seen: true, steps: [] });
          } else if (result && result.status === 'listed') {
            const candidates = (result.versions || []).filter((v) => v && v.bundle && !v.deprecated && !v.prerelease && !v.incompatible);
            if (candidates.length) {
              setUpdateSnap({ phase: 'result', kind: 'available', version: candidates[0], installed: result.installed, registry: result.registry, bundle, result, count: 0, reason: '', error: '', problem: '', seen: false, steps: [] });
            } else if ((result.versions || []).length) {
              const blocked = (result.versions || []).find((v) => v && v.incompatible);
              setUpdateSnap({ phase: 'result', kind: blocked ? 'need-newer-dsh' : 'none-eligible', version: blocked || null, installed: result.installed, registry: result.registry, bundle, result, count: result.versions.length, reason: '', error: '', problem: '', seen: true, steps: [] });
            } else {
              setUpdateSnap({ phase: 'result', kind: 'latest', version: null, installed: result.installed, registry: result.registry, bundle, result, count: 0, reason: '', error: '', problem: '', seen: true, steps: [] });
            }
          } else {
            setUpdateSnap({ phase: 'result', kind: 'refused', bundle, result, version: null, reason: (result && result.reason) || 'unknown', problem: result && result.problem, error: '', seen: true, steps: [] });
          }
        } catch (e) {
          setUpdateSnap({ phase: 'result', kind: 'refused', version: null, reason: String((e && e.message) || e), error: '', seen: true, steps: [] });
        } finally {
          updateStore.checking = null;
        }
      })();
      updateStore.checking = task;
      return task;
    }
    async function applyUpdate() {
      const cur = updateStore.snap;
      const target = cur.version && cur.version.version;
      if (!target || cur.phase === 'updating') return;
      const requestId = 'dsh-todo-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
      setUpdateSnap({ phase: 'updating', error: '', steps: [] });
      const progressTimer = setInterval(() => {
        apiGet('/update/progress?requestId=' + encodeURIComponent(requestId))
          .then((d) => { if (updateStore.snap.phase === 'updating' && d && Array.isArray(d.steps)) setUpdateSnap({ steps: d.steps }); })
          .catch(() => { /* transient */ });
      }, 500);
      try {
        const d = await apiPost('/update', { version: target, registry: cur.registry, requestId });
        const res = (d && d.result) || {};
        const change = res.result || {};
        if (d && d.ok && change.application === 'applied') {
          setUpdateSnap({ phase: 'result', kind: 'updated', version: { version: res.to || target }, seen: true, error: '', steps: [] });
        } else {
          const err = change.error || {};
          const message = err.diagnostic || err.code || (d && d.error) || 'unknown';
          setUpdateSnap({ phase: 'result', kind: 'update-failed', error: String(message), steps: [] });
        }
      } catch (e) {
        setUpdateSnap({ phase: 'result', kind: 'update-failed', error: String((e && e.message) || e), steps: [] });
      } finally {
        clearInterval(progressTimer);
      }
    }
    function startUpdateChecks(ctx) {
      ctx.effect(() => {
        if (updateStore.started) return undefined;
        updateStore.started = true;
        const initial = setTimeout(() => { void checkForUpdates(); }, UPDATE_INITIAL_DELAY_MS);
        const interval = setInterval(() => { void checkForUpdates(); }, UPDATE_CHECK_INTERVAL_MS);
        if (typeof interval.unref === 'function') interval.unref();
        return () => { clearTimeout(initial); clearInterval(interval); updateStore.started = false; };
      }, 'dsh-todo: update check');
    }

    // ----------------------------------------------------------- float window
    function readFloatOpen() {
      try {
        const v = window.localStorage.getItem(FLOAT_KEY);
        return v === null ? true : v === '1';
      } catch { return true; }
    }
    let floatOpen = readFloatOpen();
    const floatListeners = new Set();
    function getFloatOpen() { return floatOpen; }
    function subscribeFloat(fn) { floatListeners.add(fn); return () => { floatListeners.delete(fn); }; }
    function setFloatOpen(next) {
      floatOpen = !!next;
      try { window.localStorage.setItem(FLOAT_KEY, floatOpen ? '1' : '0'); } catch { /* ignore */ }
      floatListeners.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
    }
    function toggleFloat() { setFloatOpen(!floatOpen); }

    function useLocaleTick(ctx) {
      const [, forceLocale] = useReducer((x) => x + 1, 0);
      useEffect(() => {
        const off = ctx.locale.subscribe(() => forceLocale());
        return typeof off === 'function' ? off : undefined;
      }, [ctx]);
      return ctx.locale.bind(NS);
    }

    // DSH stores the first-use workspace title as the literal
    // `default-workspace` and localizes it only when rendering, through
    // workspaceDisplayTitle(title, t('workspace.defaultName')) from
    // @deepseek-ai/dsh-api-workspace-controller/default-workspace.
    // Reuse the same common locale key (the locale runtime falls back to the
    // common namespace) so the todo tabs match DSH's sidebar in every language,
    // without rewriting the stored title. Other titles display verbatim.
    const DEFAULT_WORKSPACE_DIRECTORY = 'default-workspace';
    function workspaceDisplayTitle(title, t) {
      if (title !== DEFAULT_WORKSPACE_DIRECTORY) return title;
      let localized = '';
      try { localized = t('workspace.defaultName'); } catch { /* fall through */ }
      return localized && localized !== 'workspace.defaultName' ? localized : title;
    }

    // Live authoritative WorkspaceView list from DSH's official `workspaces`
    // service. A todo project's stored `name` can be a folder path segment
    // (created before the workspace was registered, or from a session cwd) or
    // stale after a DSH workspace rename; always prefer the official title
    // matched by dshWorkspaceId / dshCwd.
    let officialWorkspaces = [];
    const officialWorkspaceListeners = new Set();
    function getOfficialWorkspaces() { return officialWorkspaces; }
    function subscribeOfficialWorkspaces(fn) {
      officialWorkspaceListeners.add(fn);
      return () => { officialWorkspaceListeners.delete(fn); };
    }
    function setOfficialWorkspaces(items) {
      const next = Array.isArray(items) ? items : [];
      if (next === officialWorkspaces) return;
      officialWorkspaces = next;
      officialWorkspaceListeners.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
    }
    function officialWorkspaceFor(project) {
      if (!project) return null;
      const list = getOfficialWorkspaces();
      if (project.dshWorkspaceId) {
        const byId = list.find((w) => w && String(w.workspaceId) === String(project.dshWorkspaceId));
        if (byId) return byId;
      }
      if (project.dshCwd) {
        const byPath = list.find((w) => w && w.path === project.dshCwd);
        if (byPath) return byPath;
      }
      return null;
    }
    function workspaceTitleOf(project, t) {
      if (!project) return '';
      const official = officialWorkspaceFor(project);
      return workspaceDisplayTitle(official && official.title ? official.title : project.name, t);
    }

    // Persist official titles into the todo state so every surface (island
    // summary, icon dialog, toasts, todo_manage tool) agrees with DSH, even
    // before a host-originated sync has landed.
    function syncOfficialWorkspaceNames(items) {
      const cur = store.snap.state;
      if (!cur || !Array.isArray(items) || !items.length) return;
      const byId = new Map();
      const byPath = new Map();
      for (const w of items) {
        if (!w || typeof w.title !== 'string' || !w.title.trim()) continue;
        if (w.workspaceId) byId.set(String(w.workspaceId), w);
        if (w.path) byPath.set(w.path, w);
      }
      const matchOf = (p) => (p.dshWorkspaceId && byId.get(String(p.dshWorkspaceId)))
        || (p.dshCwd && byPath.get(p.dshCwd)) || null;
      let touched = false;
      for (const d of cur.devices || []) {
        for (const p of d.projects || []) {
          const w = matchOf(p);
          if (w && p.name !== w.title) { touched = true; break; }
        }
        if (touched) break;
      }
      if (!touched) return;
      mutateStore((s) => {
        for (const d of s.devices || []) {
          for (const p of d.projects || []) {
            const w = matchOf(p);
            if (w && p.name !== w.title) p.name = w.title;
          }
        }
      });
    }

    // Official SessionPanelToggle / Button.module.css code, copied for the top-right 待办 toggle:
    // Button base (sm/ghost), trigger aria-expanded colours, Collapse grid animation, island parts,
    // count typography and the border-glow ring (glow / track / beadHead / beadTail).
    // Shared badge used by the island and the workspace-icon dialog.
    const WORKSPACE_ICON_BASE_CSS = `
.dsh-todo-ws-icon{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;flex:none;border-radius:4px;overflow:hidden;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font-size:9px;font-weight:700;line-height:16px;letter-spacing:0;text-transform:uppercase;user-select:none}
.dsh-todo-ws-icon>img{display:block;width:100%;height:100%;object-fit:cover}`;

    const TOGGLE_CSS = `${WORKSPACE_ICON_BASE_CSS}
@keyframes dsh-todo-tgl-emphasize{0%{scale:1.25}}
.dsh-todo-tgl-button{box-sizing:border-box;border-radius:var(--dsw-radius-md);cursor:pointer;color:var(--dsw-alias-label-primary);background:0 0;border:none;justify-content:center;align-items:center;gap:4px;padding:0 14px;font-size:14px;line-height:22px;display:inline-flex}
.dsh-todo-tgl-button:disabled{cursor:not-allowed;opacity:.4}
.dsh-todo-tgl-sm{border-radius:var(--dsw-radius-sm);height:28px;padding:0 10px;font-size:12px;line-height:18px}
@media (hover:hover){.dsh-todo-tgl-ghost:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}}
.dsh-todo-tgl-ghost:active:not(:disabled){background:var(--dsw-alias-interactive-bg-active)}
.dsh-todo-tgl-trigger{--motion:.4s cubic-bezier(.2, 0, 0, 1);color:var(--dsw-alias-label-secondary);flex:none;gap:0;padding:0;position:relative}
.dsh-todo-tgl-trigger[aria-expanded=true]{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}
@media (hover:hover){.dsh-todo-tgl-trigger[aria-expanded=true]:hover:not(:disabled){color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-active)}}
.dsh-todo-tgl-glyph{display:grid;overflow-x:clip}
.dsh-todo-tgl-glyph>*{padding-inline:6px 0;display:flex;align-items:center}
.dsh-todo-tgl-name{padding-inline:5px 8px;font-size:13px;position:relative;white-space:nowrap}
.dsh-todo-tgl-collapse{transition:grid-template-columns var(--motion);grid-template-columns:1fr;display:grid;overflow-x:clip}
.dsh-todo-tgl-collapse>*{white-space:nowrap;min-width:0;transition:padding var(--motion), opacity var(--motion), visibility var(--motion);align-items:center;display:flex}
.dsh-todo-tgl-collapse>*>*{flex:none}
.dsh-todo-tgl-collapse[data-collapsed]{grid-template-columns:0fr}
.dsh-todo-tgl-collapse[data-collapsed]>*{opacity:0;visibility:hidden;padding-inline:0}
.dsh-todo-tgl-part>*{padding-inline:8px;font-size:13px;position:relative}
.dsh-todo-tgl-part>:before{content:"";background:var(--dsw-alias-border-l3);opacity:0;width:.5px;height:11px;transition:opacity var(--motion);position:absolute;left:0}
.dsh-todo-tgl-part:not([data-collapsed])~.dsh-todo-tgl-part>:before{opacity:1}
.dsh-todo-tgl-ws>*{padding-inline:8px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.dsh-todo-tgl-ws-row{display:flex;align-items:center;min-width:0}
.dsh-todo-tgl-ws-title{flex:none;min-width:0}
.dsh-todo-tgl-ws-title:not([data-collapsed])>*{padding-inline:5px 0}
.dsh-todo-tgl-ws-name{max-width:132px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-todo-tgl-ws .dsh-todo-tgl-count{color:var(--dsw-alias-label-primary);font-weight:600;margin-inline-start:5px;padding-inline:0}
.dsh-todo-tgl-count{width:calc(var(--digits) * 1ch);font-variant-numeric:tabular-nums;transition:width var(--motion), margin var(--motion);margin-inline-start:5px;font-size:12px;font-weight:500}
.dsh-todo-tgl-count:empty{margin-inline-start:0}
.dsh-todo-tgl-count:before{content:"\u200b"}
.dsh-todo-tgl-count>*{animation:.52s cubic-bezier(.3,1.6,.5,1) dsh-todo-tgl-emphasize;display:inline-block}
.dsh-todo-tgl-glow{border-radius:inherit;color:var(--dsw-alias-label-secondary);box-shadow:inset 0 0 0 var(--dsh-hairline-width,.5px) var(--dsw-alias-border-l3);pointer-events:none;opacity:0;transition:opacity var(--motion);position:absolute;inset:0;overflow:clip}
.dsh-todo-tgl-trigger[data-running] .dsh-todo-tgl-glow{opacity:1}
.dsh-todo-tgl-track{--ring:1px;box-sizing:border-box;padding:var(--ring);border-radius:inherit;opacity:.4;display:none;position:absolute;inset:0;overflow:clip;mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0)}
.dsh-todo-tgl-track[data-active]{display:block}
.dsh-todo-tgl-bead-head,.dsh-todo-tgl-bead-tail{aspect-ratio:1;corner-shape:round;border-radius:50%;position:absolute;top:0;left:0}
.dsh-todo-tgl-bead-head{background:currentColor}
.dsh-todo-tgl-bead-tail{background:radial-gradient(closest-side,currentColor 0%,#0000 100%)}
@media (prefers-reduced-motion:reduce){.dsh-todo-tgl-trigger{--motion:0s}.dsh-todo-tgl-count>*{animation:none}.dsh-todo-tgl-track[data-active]{display:none}}
`;

    // ------------------------------------------------------------ proto icons
    // All glyphs are the prototype's own constants (viewBox / stroke-width / caps).
    const ICON_CARET = 'm9 6 6 6-6 6';
    const ICON_TICK = 'm5 12 4 4L19 6';
    const ICON_BELL_A = 'M18 16v-5a6 6 0 1 0-12 0v5l-1.6 2h15.2L18 16z';
    const ICON_BELL_B = 'M10 20a2.2 2.2 0 0 0 4 0';
    const ICON_TRASH = 'M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v6M14 11v6';
    const ICON_BROOM = 'M868.266667 18.645333l29.269333 121.002667 110.933333 56.576-121.002666 29.269333-56.533334 110.933334-29.312-121.002667-110.933333-56.533333 121.002667-29.312 56.533333-110.933334z m152.661333 60.970667a32 32 0 1 1-64 0 32 32 0 0 1 64 0z m-390.954667 118.570667A118.058667 118.058667 0 0 0 512 82.005333h-1.962667a118.058667 118.058667 0 0 0-116.053333 118.144v149.162667H190.933333A64 64 0 0 0 128 413.397333v73.130667a64 64 0 0 0 64 63.018667h20.608L164.266667 855.893333l-0.128 1.024a64 64 0 0 0 63.36 73.088H797.568c2.986667-0.085333 5.973333-0.341333 8.96-0.810666l1.066667-0.170667a64.085333 64.085333 0 0 0 52.181333-73.130667l-48.384-306.346666h21.674667A64.042667 64.042667 0 0 0 896 485.461333V412.330667a64 64 0 0 0-64-63.018667h-201.984V198.186667z m-171.946666 1.066666A54.016 54.016 0 0 1 512 146.048h0.853333l0.938667 0.042667c29.013333 0.938667 52.224 24.746667 52.224 54.058666v149.162667h-108.032V199.253333zM192 413.397333h201.984v0.981334h236.032v-0.981334H832v72.106667h-640v-72.106667z m85.418667 136.106667h469.162666l49.962667 316.416H417.493333l26.88-169.642667a36.010667 36.010667 0 0 0-71.125333-11.264l-28.629333 180.906667H227.413333l49.962667-316.373333z';
    const ICON_UNDO = 'M396.8 200.533333l64 64L384 341.333333h298.666667c119.466667 0 213.333333 93.866667 213.333333 213.333334s-93.866667 213.333333-213.333333 213.333333H298.666667v-85.333333h384c72.533333 0 128-55.466667 128-128s-55.466667-128-128-128H170.666667l226.133333-226.133334z';
    const ICON_PROJECT_ADD_1 = 'M5.54492 2.06738C5.91034 2.06754 6.26318 2.20149 6.53711 2.44336L7.94043 3.68164V4.7998C7.71462 4.74105 7.50367 4.63139 7.32617 4.47461L5.87598 3.19238C5.78477 3.11185 5.66658 3.06754 5.54492 3.06738H2.94922C2.67322 3.06738 2.44946 3.29145 2.44922 3.56738V12.4326C2.44927 12.7087 2.67311 12.9326 2.94922 12.9326H12.9326C13.2086 12.9325 13.4326 12.7086 13.4326 12.4326V8.53613H14.4326V12.4326C14.4326 13.2609 13.7609 13.9325 12.9326 13.9326H2.94922C2.12083 13.9326 1.44927 13.261 1.44922 12.4326V3.56738C1.44946 2.73916 2.12094 2.06738 2.94922 2.06738H5.54492Z';

    // Auto-link glyph supplied by the user (viewBox 0 0 1218 1024): the A with sparkles.
    const ICON_AUTOLINK = 'M326.183722 206.500257c19.568414 0 36.788619 9.523295 47.529504 24.177863a41.528523 41.528523 0 0 1 17.394146 18.698707l1.348046 3.391858 249.910392 711.072687c8.088278 22.916787-6.348863 48.529667-32.17917 57.22674-24.525746 8.262219-50.529994 1.652444-60.009803-22.351478l-1.304561-3.348373-64.793194-184.247491H160.460996l-64.706223 184.247491c-8.088278 22.916787-35.527543 34.440409-61.314364 25.699851-24.569231-8.262219-38.788945-31.787802-33.222819-53.791396l1.000164-3.47883L252.08466 252.81217a43.267938 43.267938 0 0 1 30.439756-26.91744A58.574787 58.574787 0 0 1 326.140237 206.500257h0.043485z m459.553336 201.511181c25.960763 0 47.225106 12.958639 49.312404 29.396106l0.130456 2.609122v549.046217c0 17.698544-22.177536 32.005229-49.44286 32.005229-25.960763 0-47.225106-12.915153-49.268918-29.396107l-0.217427-2.609122V440.060152c0-17.698544 22.177536-32.005229 49.486345-32.005229zM322.226554 350.741212l-127.760002 363.494165h255.563489L322.226554 350.697727zM1038.430514 105.52724a14.958966 14.958966 0 0 1 9.697236 9.56678l38.658489 117.801853 120.889315 42.87657a14.958966 14.958966 0 0 1-0.869708 28.482914l-118.410648 33.266304-36.658163 116.018954a14.958966 14.958966 0 0 1-28.439428 0.130456l-38.701975-117.758368-117.323515-37.223473a14.958966 14.958966 0 0 1-0.217426-28.395943l115.975468-39.049858 36.658162-115.975468a14.958966 14.958966 0 0 1 18.742193-9.740721zM772.387051 0.553569a10.436488 10.436488 0 0 1 6.653261 6.827202l22.04708 70.489776 72.490103 24.569232a10.436488 10.436488 0 0 1-0.391368 19.959782l-72.185706 21.48177-23.569067 70.794174a10.436488 10.436488 0 0 1-19.872812-0.173941l-22.04708-70.489777-70.228865-21.220858a10.436488 10.436488 0 0 1-0.434853-19.872811l70.794174-24.873629 23.525582-70.881145a10.436488 10.436488 0 0 1 13.219551-6.609775z';

    function ProtoCaret() { return svg({ className: 'caret', viewBox: '0 0 24 24', fill: 'none' }, h('path', { d: ICON_CARET, stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' })); }
    function ProtoTick() { return svg({ viewBox: '0 0 24 24', fill: 'none' }, h('path', { d: ICON_TICK, stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' })); }
    function ProtoClock() { return svg({ className: 'ft-active-ico', viewBox: '0 0 24 24', fill: 'none' }, h('circle', { cx: 12, cy: 12, r: 9, stroke: 'currentColor', strokeWidth: 1.7 }), h('path', { d: 'M12 7v5l3.5 2', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' })); }
    function ProtoDoneIco() { return svg({ className: 'ft-done-ico', viewBox: '0 0 24 24', fill: 'none' }, h('path', { d: ICON_TICK, stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' })); }
    function ProtoTrashIco() { return svg({ className: 'ft-trash-ico', viewBox: '0 0 24 24', fill: 'none' }, h('path', { d: ICON_TRASH, stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' })); }
    function ProtoBell() { return svg({ viewBox: '0 0 24 24', fill: 'none' }, h('path', { d: ICON_BELL_A, stroke: 'currentColor', strokeWidth: 1.7, strokeLinejoin: 'round' }), h('path', { d: ICON_BELL_B, stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' })); }
    function ProtoBellBig() { return svg({ viewBox: '0 0 24 24', fill: 'none' }, h('path', { d: ICON_BELL_A, stroke: 'currentColor', strokeWidth: 1.7, strokeLinejoin: 'round' }), h('path', { d: ICON_BELL_B, stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' })); }
    // DSH right-sidebar fullscreen toggle glyphs (PanelChrome's own
    // FullscreenGlyph / ExitFullscreenGlyph; they are local to
    // dsh-client-ui-sidebar-right and not exported by ui-primitives).
    // Path data is copied verbatim from the installed DSH source.
    function FloatFullscreenGlyph() {
      return svg({ width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M2.33203 10.4054V13.1681C2.33229 13.444 2.55605 13.6681 2.83203 13.6681H5.49512V14.6681H2.83203C2.00376 14.6681 1.33229 13.9963 1.33203 13.1681V10.4054H2.33203ZM14.6689 13.1681C14.6687 13.996 13.9968 14.6676 13.1689 14.6681H10.4951V13.6681H13.1689C13.4445 13.6676 13.6687 13.4437 13.6689 13.1681V10.4054H14.6689V13.1681ZM13.1689 1.33118C13.9969 1.33163 14.6688 2.00315 14.6689 2.83118V5.4054H13.6689V2.83118C13.6688 2.55544 13.4446 2.33162 13.1689 2.33118H10.4951V1.33118H13.1689ZM5.49512 2.33118H2.83203C2.55598 2.33118 2.33218 2.55516 2.33203 2.83118V5.4054H1.33203V2.83118C1.33218 2.00288 2.00369 1.33118 2.83203 1.33118H5.49512V2.33118Z', fill: 'currentColor' }));
    }
    function FloatExitFullscreenGlyph() {
      return svg({ width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M9 2.5V6C9 6.26522 9.10536 6.51957 9.29289 6.70711C9.48043 6.89464 9.73478 7 10 7H13.5', stroke: 'currentColor' }),
        h('path', { d: 'M7 13.5V10C7 9.73478 6.89464 9.48043 6.70711 9.29289C6.51957 9.10536 6.26522 9 6 9H2.5', stroke: 'currentColor' }));
    }
    // DSH sidebar icon (panel-left-outline, regular 1px). The fallback path
    // data is the exact official ICON_ARTWORK for `panel-left-outline`; the
    // CSS mirrors it (like DSH does) for a right-sidebar toggle.
    function PanelLeftGlyph() {
      if (UIPanelLeftOutlineRegular) return h(UIPanelLeftOutlineRegular, { size: 16, className: 'dsh-todo-panel-left-ico' });
      return svg({ width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', strokeWidth: 1,
        className: 'dsh-todo-panel-left-ico', 'aria-hidden': true },
        h('path', { d: 'M13.5 1.5H2.5C1.94772 1.5 1.5 1.94772 1.5 2.5V13.5C1.5 14.0523 1.94772 14.5 2.5 14.5H13.5C14.0523 14.5 14.5 14.0523 14.5 13.5V2.5C14.5 1.94772 14.0523 1.5 13.5 1.5Z', vectorEffect: 'non-scaling-stroke', stroke: 'currentColor' }),
        h('path', { d: 'M5.5 1.5V14.5', vectorEffect: 'non-scaling-stroke', stroke: 'currentColor' }));
    }
    function ProtoPlus() { return svg({ viewBox: '0 0 24 24', fill: 'none' }, h('path', { d: 'M12 5v14M5 12h14', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' })); }
    function ProtoDrag() { return svg({ viewBox: '0 0 24 24', fill: 'currentColor' }, ...[6, 12, 18].flatMap((cy) => [h('circle', { key: 'a' + cy, cx: 9, cy, r: 1.7 }), h('circle', { key: 'b' + cy, cx: 15, cy, r: 1.7 })])); }
    function ProtoTrash() { return svg({ viewBox: '0 0 24 24', fill: 'none' }, h('path', { d: ICON_TRASH, stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' })); }
    function ProtoBroom() { return svg({ viewBox: '0 0 1024 1024', fill: 'currentColor' }, h('path', { d: ICON_BROOM })); }
    function ProtoUndo() { return svg({ viewBox: '0 0 1024 1024', fill: 'currentColor' }, h('path', { d: ICON_UNDO })); }
    function ProtoProjectAdd() {
      return svg({ viewBox: '0 0 16 16', width: 16, height: 16, fill: 'none', strokeWidth: 1, style: { width: '16px', height: '16px' }, 'aria-hidden': true },
        h('path', { d: ICON_PROJECT_ADD_1, fill: 'currentColor' }),
        h('path', { d: 'M9.75977 4.50208H14.5509', stroke: 'currentColor', 'vectorEffect': 'non-scaling-stroke' }),
        h('path', { d: 'M12.1492 6.89758L12.1492 2.10642', stroke: 'currentColor', 'vectorEffect': 'non-scaling-stroke' }));
    }
    function ProtoAutoLink() { return svg({ className: 'autolink-ico', viewBox: '0 0 1218 1024', fill: 'currentColor', 'aria-hidden': true }, h('path', { d: ICON_AUTOLINK })); }
    function ProtoPrioMarks(n) {
      return Array.from({ length: n }, (_, i) => svg({ key: i, viewBox: '0 0 4 24', fill: 'none' },
        h('path', { d: 'M2 4v9', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round' }),
        h('circle', { cx: 2, cy: 18.5, r: 1.5, fill: 'currentColor' })));
    }
    function ProtoDeviceGlyph(kind) {
      const attrs = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' };
      if (kind === 'server') return svg(attrs, h('path', { d: 'M7.3 19h9.4a4.1 4.1 0 0 0 .7-8.14 5.6 5.6 0 0 0-10.8-1.4A4.3 4.3 0 0 0 7.3 19z' }));
      if (kind === 'remote') return svg(attrs, h('rect', { x: 2.5, y: 3.5, width: 16, height: 11, rx: 2 }), h('path', { d: 'M7 20h5M9.5 14.5V20' }), h('path', { d: 'M15.2 21.5h5.1a2.1 2.1 0 0 0 .4-4.16 3.1 3.1 0 0 0-5.9-.9 2.6 2.6 0 0 0 .4 5.06z', fill: 'var(--bg)' }));
      return svg(attrs, h('rect', { x: 3, y: 4, width: 18, height: 12, rx: 2 }), h('path', { d: 'M8 20h8M12 16v4' }));
    }

    function centerActiveTab(el) {
      if (!el || el.clientWidth < 40) return;
      const act = el.querySelector('.ws-tab.is-active') || el.querySelector('.ws-tab.active');
      if (!act) return;
      const hr = el.getBoundingClientRect(), ar = act.getBoundingClientRect();
      const delta = (ar.left + ar.width / 2) - (hr.left + hr.width / 2);
      el.scrollLeft = Math.max(0, Math.min(el.scrollLeft + delta, el.scrollWidth - el.clientWidth));
    }

    // Per-direction scroll flags for the workspace tabs: hide ‹ when nothing to
    // scroll left, hide › when nothing to scroll right (1px tolerance).
    function wsScrollFlags(el) {
      if (!el) return { left: false, right: false };
      return {
        left: el.scrollLeft > 1,
        right: el.scrollLeft + el.clientWidth < el.scrollWidth - 1
      };
    }

    // Locate a node in any device / workspace (needed for cross-project openConv / reminders).
    function locateAcross(st, id) {
      if (!st) return null;
      for (const d of st.devices || []) {
        for (const p of d.projects || []) {
          const loc = findPath(p.roots, id);
          if (loc) return { dev: d, proj: p, loc, node: loc.node };
        }
      }
      return null;
    }

    function toLocalInput(ts) {
      const d = new Date(ts), p2 = (n) => String(n).padStart(2, '0');
      return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes());
    }

    const REPEAT_LABEL = { none: '不重复', daily: '每天', weekly: '每周', monthly: '每月' };
    const PRIO_LABEL = { 3: '高', 2: '中', 1: '低' };
    const SEG_COLORS = { completed: 'var(--accent)', running: 'var(--ring-running)', done: 'var(--success)', attention: 'var(--warn)', failed: 'var(--danger)', left: 'var(--bg-active)' };

    // ---------------------------------------------------------------- skin (PRD §21)
    // Todo's own display preference. It is local to the browser and independent
    // from the Host task state; DSH's resolved colorScheme is only read via the
    // official slot prop `useTheme` (see useDshSkinScheme).
    const SKIN_KEY = 'dsh.todo.skin.mode';
    const SKIN_MODES = ['follow', 'light', 'dark'];
    const SKIN_THEME_SELECTOR = (theme) => (
      theme && theme.active && theme.active.colorScheme === 'dark' ? 'dark' : 'light'
    );

    function normalizeSkinMode(value) {
      return value === 'light' || value === 'dark' || value === 'follow' ? value : 'follow';
    }
    function readStoredSkinMode() {
      try {
        if (typeof localStorage === 'undefined') return 'follow';
        const raw = localStorage.getItem(SKIN_KEY);
        return raw === 'light' || raw === 'dark' || raw === 'follow' ? raw : 'follow';
      } catch (e) { return 'follow'; }
    }
    let skinMode = readStoredSkinMode();
    const skinModeListeners = new Set();
    function getSkinMode() { return skinMode; }
    function subscribeSkinMode(listener) {
      skinModeListeners.add(listener);
      return () => { skinModeListeners.delete(listener); };
    }
    function setSkinMode(next) {
      const mode = normalizeSkinMode(next);
      if (mode === skinMode) return mode;
      skinMode = mode;
      try { if (typeof localStorage !== 'undefined') localStorage.setItem(SKIN_KEY, mode); } catch (e) { /* private mode / disabled storage */ }
      Array.from(skinModeListeners).forEach((listener) => { try { listener(); } catch (e) { /* keep other entries in sync */ } });
      return mode;
    }
    function resolveSkinColor(mode, dshScheme) {
      if (mode === 'light' || mode === 'dark') return mode;
      return dshScheme === 'dark' ? 'dark' : 'light';
    }
    function skinLabelText(t, mode, effective) {
      if (mode === 'follow') return effective === 'dark' ? t('skinFollowDark') : t('skinFollowLight');
      return mode === 'dark' ? t('skinDarkLabel') : t('skinLightLabel');
    }
    function skinModeText(t, mode) {
      return mode === 'follow' ? t('skinFollow') : mode === 'dark' ? t('skinDark') : t('skinLight');
    }
    // Direct click cycle (PRD §21.2, v1.5): follow -> the explicit mode that
    // flips the current appearance -> the other explicit mode -> follow.
    // For both DSH schemes the first click always changes the visible skin and
    // all three modes stay reachable (three clicks return to the start).
    function nextSkinMode(mode, dshScheme) {
      const m = normalizeSkinMode(mode);
      const dsh = dshScheme === 'dark' ? 'dark' : 'light';
      if (m === 'follow') return dsh === 'dark' ? 'light' : 'dark';
      if (m === dsh) return 'follow';
      return dsh;
    }
    function skinSwitchName(t, mode, effective, dshScheme) {
      return t('skinSwitchName', {
        label: skinLabelText(t, mode, effective),
        mode: skinModeText(t, nextSkinMode(mode, dshScheme))
      });
    }

    // Official DSH theme hook path: every mounted Todo entry calls the slot
    // prop `useTheme(selector)` itself. Missing/throwing readers fall back to
    // light so direct component use (tests) never crashes or blocks loading.
    function useDshSkinScheme(useTheme) {
      if (typeof useTheme !== 'function') return 'light';
      try {
        const value = useTheme(SKIN_THEME_SELECTOR);
        return value === 'dark' ? 'dark' : 'light';
      } catch (e) { return 'light'; }
    }

    // Skin icons reuse DSH's own appearance glyphs (Settings → 外观):
    //   light           → IconLightOutlineMedium      (glyph light-outline)
    //   dark            → IconDarkOutlineMedium       (glyph dark-outline)
    //   follow (system) → IconFollowsystemOutlineMedium (glyph followsystem-outline)
    // `__ui` is the official @deepseek-ai/dsh-client-ui-primitives client
    // export (dependency declared in package.json). SKIN_ICON_PATHS below is
    // only the fallback for unit tests / hosts without that module; the path
    // data (SKIN_FALLBACK_GLYPHS below) is copied verbatim from DSH
    // ICON_ARTWORK, medium weight (1.3px).
    const UIIconLightOutlineMedium = __ui.IconLightOutlineMedium || null;
    const UIIconDarkOutlineMedium = __ui.IconDarkOutlineMedium || null;
    const UIIconFollowsystemOutlineMedium = __ui.IconFollowsystemOutlineMedium || null;
    const UIIconSettingsOutlineMedium = __ui.IconSettingsOutlineMedium || null;
    // Fallback paths copied verbatim from DSH ICON_ARTWORK 'settings-outline'
    // (medium weight, 1.3px), used only when the official component is absent.
    const SETTINGS_ICON_PATHS = [
      'M8 9.75012C8.9665 9.75012 9.75 8.96662 9.75 8.00012C9.75 7.03362 8.9665 6.25012 8 6.25012C7.0335 6.25012 6.25 7.03362 6.25 8.00012C6.25 8.96662 7.0335 9.75012 8 9.75012Z',
      'M13.0107 7.79377C12.9505 7.89401 12.9205 7.94413 12.9205 7.99951C12.9205 8.0549 12.9505 8.10502 13.0106 8.20528L13.9849 9.83006C14.045 9.93029 14.0751 9.9804 14.0751 10.0358C14.0751 10.0911 14.045 10.1413 13.9849 10.2415L13.0037 11.8777C12.9468 11.9726 12.9184 12.0201 12.8725 12.0461C12.8267 12.072 12.7713 12.072 12.6607 12.072H10.6704C10.5598 12.072 10.5045 12.072 10.4586 12.098C10.4128 12.1239 10.3843 12.1714 10.3274 12.2662L9.33825 13.9142C9.28133 14.009 9.25287 14.0564 9.20703 14.0823C9.16118 14.1083 9.10588 14.1083 8.99529 14.1083H7.00486C6.89426 14.1083 6.83896 14.1083 6.79312 14.0823C6.74727 14.0564 6.71881 14.009 6.6619 13.9142L5.67273 12.2662C5.61581 12.1714 5.58735 12.1239 5.54151 12.098C5.49566 12.072 5.44036 12.072 5.32977 12.072H3.33945C3.2288 12.072 3.17347 12.072 3.12761 12.0461C3.08176 12.0201 3.0533 11.9726 2.9964 11.8777L2.0152 10.2415C1.9551 10.1413 1.92505 10.0911 1.92505 10.0358C1.92505 9.9804 1.9551 9.93029 2.0152 9.83006L2.98951 8.20528C3.04963 8.10502 3.07969 8.0549 3.07969 7.99951C3.07968 7.94413 3.04961 7.89401 2.98946 7.79377L2.01529 6.17011C1.95514 6.06987 1.92507 6.01975 1.92507 5.96437C1.92506 5.90899 1.95512 5.85886 2.01524 5.7586L2.9964 4.1224C3.0533 4.0275 3.08176 3.98005 3.12761 3.95408C3.17347 3.92811 3.2288 3.92811 3.33945 3.92811H5.32977C5.44036 3.92811 5.49566 3.92811 5.54151 3.90216C5.58735 3.87621 5.61581 3.82879 5.67273 3.73397L6.6619 2.08599C6.71881 1.99116 6.74727 1.94375 6.79312 1.9178C6.83896 1.89185 6.89426 1.89185 7.00486 1.89185H8.99529C9.10588 1.89185 9.16118 1.89185 9.20703 1.9178C9.25287 1.94375 9.28133 1.99116 9.33825 2.08599L10.3274 3.73397C10.3843 3.82879 10.4128 3.87621 10.4586 3.90216C10.5045 3.92811 10.5598 3.92811 10.6704 3.92811H12.6607C12.7713 3.92811 12.8267 3.92811 12.8725 3.95408C12.9184 3.98005 12.9468 4.0275 13.0037 4.1224L13.9849 5.7586C14.045 5.85886 14.0751 5.90899 14.0751 5.96437C14.0751 6.01975 14.045 6.06987 13.9849 6.17011L13.0107 7.79377Z',
    ];
    function SettingsGlyph() {
      if (UIIconSettingsOutlineMedium) return h(UIIconSettingsOutlineMedium, { size: 16 });
      return svg({ width: 16, height: 16, viewBox: '.5 .5 15 15', fill: 'none', strokeWidth: 1.3,
        'data-icon': 'dsw-icon-settings-outline-medium', 'aria-hidden': true, focusable: 'false' },
        ...SETTINGS_ICON_PATHS.map((d, i) => h('path', { key: i, d, vectorEffect: 'non-scaling-stroke', stroke: 'currentColor' })));
    }
    const SKIN_FALLBACK_GLYPHS = {
      light: { icon: 'dsw-icon-light-outline-medium', paths: [
        'M8.00007 11.8117C10.1052 11.8117 11.8117 10.1052 11.8117 8.00007C11.8117 5.89499 10.1052 4.18848 8.00007 4.18848C5.89499 4.18848 4.18848 5.89499 4.18848 8.00007C4.18848 10.1052 5.89499 11.8117 8.00007 11.8117Z', 'M13.3899 8H15.1499',
        'M11.8115 11.8115L13.0556 13.0556', 'M8 13.3901V15.1501',
        'M4.18868 11.8115L2.94458 13.0556', 'M2.6101 8H0.850098',
        'M4.18868 4.18856L2.94458 2.94446', 'M8 2.6101V0.850098',
        'M11.8115 4.18856L13.0556 2.94446',
      ] },
      dark: { icon: 'dsw-icon-dark-outline-medium', paths: [
        'M14.1127 8.70663C14.2576 8.60602 14.4627 8.71355 14.4386 8.88834C14.2901 9.96567 13.8731 10.9912 13.2229 11.8692C12.479 12.8735 11.4613 13.6421 10.2917 14.0829C9.1222 14.5236 7.85038 14.6179 6.62865 14.3543C5.40692 14.0907 4.28709 13.4805 3.40332 12.5967C2.51955 11.7129 1.90931 10.5931 1.64572 9.37135C1.38212 8.14962 1.47635 6.87779 1.91711 5.70825C2.35787 4.5387 3.12647 3.52103 4.13083 2.77714C5.00878 2.12689 6.03433 1.70994 7.11166 1.5614C7.28645 1.5373 7.39397 1.74238 7.29337 1.88734C6.68703 2.76099 6.37885 3.81241 6.42313 4.88345C6.47392 6.11194 6.98471 7.27645 7.85413 8.14587C8.72355 9.01529 9.88805 9.52608 11.1166 9.57687C12.1876 9.62114 13.239 9.31296 14.1127 8.70663Z',
      ] },
      follow: { icon: 'dsw-icon-followsystem-outline-medium', paths: [
        'M13.5 2.5H2.5C1.94772 2.5 1.5 2.94772 1.5 3.5V11.5C1.5 12.0523 1.94772 12.5 2.5 12.5H13.5C14.0523 12.5 14.5 12.0523 14.5 11.5V3.5C14.5 2.94772 14.0523 2.5 13.5 2.5Z', 'M5 14.5H11',
      ] },
    };
    function SkinFallbackIcon(props) {
      const glyph = SKIN_FALLBACK_GLYPHS[props.kind] || SKIN_FALLBACK_GLYPHS.light;
      return svg({ width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', strokeWidth: 1.3, 'data-icon': glyph.icon,
        'aria-hidden': true, focusable: 'false' },
        ...glyph.paths.map((d) => h('path', { key: d.slice(0, 24), d, vectorEffect: 'non-scaling-stroke', stroke: 'currentColor' })));
    }
    function SkinSunIcon() {
      return UIIconLightOutlineMedium ? h(UIIconLightOutlineMedium, { size: 16 }) : h(SkinFallbackIcon, { kind: 'light' });
    }
    function SkinMoonIcon() {
      return UIIconDarkOutlineMedium ? h(UIIconDarkOutlineMedium, { size: 16 }) : h(SkinFallbackIcon, { kind: 'dark' });
    }
    function SkinFollowIcon() {
      return UIIconFollowsystemOutlineMedium ? h(UIIconFollowsystemOutlineMedium, { size: 16 }) : h(SkinFallbackIcon, { kind: 'follow' });
    }
    // Direct switch: one real button, no menu/popup. `mode` and `effective` are
    // resolved by the entry root (one store + one theme subscription per
    // mounted entry); clicking (or Enter/Space on the focused button) advances
    // the shared store immediately. No local state, no document listeners.
    function SkinSwitch(props) {
      const t = props.t;
      const mode = normalizeSkinMode(props.mode);
      const effective = props.effective === 'dark' ? 'dark' : 'light';
      const dsh = props.dsh === 'dark' ? 'dark' : props.dsh === 'light' ? 'light' : effective;
      const name = skinSwitchName(t, mode, effective, dsh);
      const Icon = mode === 'follow' ? SkinFollowIcon : mode === 'dark' ? SkinMoonIcon : SkinSunIcon;
      return h('span', { className: 'skin-switch' },
        h('button', {
          type: 'button', className: 'skin-switch-btn',
          'data-dsh-todo-skin-switch': '',
          'aria-label': name, title: name,
          onClick: () => { setSkinMode(nextSkinMode(getSkinMode(), dsh)); }
        }, h(Icon)));
    }

    // --------------------------------------------------------------------- panel
    function TodoPanel(props) {
      const ctx = props.ctx;
      const variant = props.variant || 'page';
      const t = useLocaleTick(ctx);
      const skinMode = useSyncExternalStore(subscribeSkinMode, getSkinMode);
      const dshScheme = useDshSkinScheme(props.useTheme);
      const skin = resolveSkinColor(skinMode, dshScheme);
      const snap = useSyncExternalStore(subscribeStore, getSnap);
      const state = withDevices(snap.state);
      const meta = snap.meta;
      const loadError = snap.error;
      const saveError = snap.saveError;

      const [newTitle, setNewTitle] = useState('');
      const [editId, setEditId] = useState(null);
      const pendingRef = useRef(null);
      const [toast, setToast] = useState(null);
      const [dragView, setDragView] = useState(null);
      const [trashOpen, setTrashOpen] = useState(false);
      const [activeOpen, setActiveOpen] = useState(true);
      const [doneOpen, setDoneOpen] = useState(false);
      const [devMenu, setDevMenu] = useState(false);
      const [addDeviceOpen, setAddDeviceOpen] = useState(false);
      const [convId, setConvId] = useState(null);
      const [convText, setConvText] = useState('');
      const [convHint, setConvHint] = useState('');
      const [remindId, setRemindId] = useState(null);
      const [remindAtText, setRemindAtText] = useState('');
      const [remindState, setRemindState] = useState('');
      const [alertId, setAlertId] = useState(null);
      const [clearOpen, setClearOpen] = useState(false);
      const [undo, setUndo] = useState(null);
      const [, setUndoTick] = useState(0);
      const [smartHint, setSmartHint] = useState(null);
      const [rmTip, setRmTip] = useState(null);
      const [updateUi, setUpdateUi] = useState({ phase: 'idle' });
      const [, setSecTick] = useState(0);
      const [wsScroll, setWsScroll] = useState({ left: false, right: false });
      const [iconDialog, setIconDialog] = useState(null);

      const rootRef = useRef(null);
      const wsTabsRef = useRef(null);
      const iconReturnRef = useRef(null);
      const stateRef = useRef(state);
      stateRef.current = state;
      const dragRef = useRef(null);
      const justDraggedRef = useRef(false);
      const dragViewRef = useRef(null);
      dragViewRef.current = dragView;
      const toastTimer = useRef(null);
      const clickTimer = useRef(null);
      const draftTimer = useRef(null);
      const convTextRef = useRef('');
      convTextRef.current = convText;

      const mutate = useCallback((fn) => mutateStore(fn), []);
      const showToast = useCallback((text) => {
        clearTimeout(toastTimer.current);
        setToast(text);
        toastTimer.current = setTimeout(() => setToast(null), 1500);
      }, []);

      useEffect(() => () => {
        clearTimeout(toastTimer.current); clearTimeout(clickTimer.current); clearTimeout(draftTimer.current);
        document.body.classList.remove('dsh-todo-dragging');
      }, []);
      useEffect(() => {
        if (iconDialog) return undefined;
        const el = iconReturnRef.current;
        if (!el) return undefined;
        iconReturnRef.current = null;
        try { if (typeof el.focus === 'function' && el.isConnected !== false) el.focus({ preventScroll: true }); } catch { /* ignore */ }
        return undefined;
      }, [iconDialog]);

      // -------------------------------------------------------- devices / projects
      const device = curDevice(state);
      const project = curProject(state);

      // Hide each ‹/› arrow independently when that side cannot scroll.
      // Must stay above TodoPanel's early returns so the hook order is stable
      // between the loading render and the loaded render.
      const measureWsTabs = useCallback((el) => {
        if (!el) return;
        const next = wsScrollFlags(el);
        setWsScroll((prev) => (prev.left === next.left && prev.right === next.right ? prev : next));
      }, []);
      useEffect(() => {
        const el = wsTabsRef.current;
        if (!el) return undefined;
        measureWsTabs(el);
        if (typeof ResizeObserver !== 'function') return undefined;
        const ro = new ResizeObserver(() => measureWsTabs(el));
        ro.observe(el);
        return () => ro.disconnect();
      }, [measureWsTabs, project && project.id, device && device.projects ? device.projects.length : 0]);

      const rightbar = () => { try { return ctx.get ? ctx.get('sidebarRight') : null; } catch { return null; } };

      const switchDevice = (dev) => {
        setDevMenu(false);
        if (!dev.online) { showToast(t('deviceOfflineToast', { name: dev.name })); return; }
        if (dev.id === state.activeDeviceId) return;
        mutate((s) => { s.activeDeviceId = dev.id; s.activeProjectId = (dev.projects && dev.projects[0] && dev.projects[0].id) || null; });
        showToast((dev.kind === 'remote' ? t('deviceConnected') : t('deviceSwitched')) + dev.name);
      };
      const switchProject = (proj) => {
        if (!proj || proj.id === state.activeProjectId) return;
        mutate((s) => { s.activeProjectId = proj.id; });
        showToast(t('workspaceSwitched', { name: workspaceTitleOf(proj, t) }));
      };
      const openWorkspaceIconDialog = (proj, e) => {
        if (e) { if (e.preventDefault) e.preventDefault(); if (e.stopPropagation) e.stopPropagation(); }
        const d = curDevice(state);
        if (!d || !proj) return;
        iconReturnRef.current = (e && e.currentTarget) || null;
        setIconDialog({ deviceId: d.id, projectId: proj.id });
      };
      const addProject = () => {
        const dev = curDevice(state);
        if (!dev) return;
        if (!dev.online) { showToast(t('deviceOfflineAdd')); return; }
        const n = (dev.projects || []).length + 1;
        const name = t('newProjectName', { n });
        const proj = {
          id: 'p' + Date.now().toString(36), name,
          roots: [], trash: []
        };
        mutate((s) => { const d = curDevice(s); if (d) { d.projects.push(proj); s.activeProjectId = proj.id; } });
        showToast(dev.kind === 'remote' ? t('projectAddedRemote', { dev: dev.name, name }) : t('projectAdded', { name }));
      };

      // Auto-link chat → tasks toggle (persisted in the host state).
      const toggleAutoLink = () => {
        const next = state.autoLink === false;
        mutate((s) => { s.autoLink = next; });
        showToast(next ? t('autoLinkOn') : t('autoLinkOff'));
      };

      // The right sidebar is an independent full todo page: opening or
      // collapsing it never changes the floating card's own visibility.
      const openInSidebar = () => {
        const right = rightbar();
        if (!right || typeof right.openTab !== 'function') return;
        try { right.openTab(TAB_KIND); } catch { /* ignore */ }
      };
      const collapseSidebar = () => {
        const right = rightbar();
        if (right && typeof right.toggleExpanded === 'function') { try { right.toggleExpanded(); } catch { /* ignore */ } }
      };

      // -------------------------------------------------------------- conversation
      const convLoc = convId ? locateAcross(state, convId) : null;
      const convNode = convLoc ? convLoc.node : null;

      const markReadObj = (node) => {
        if ('unread' in node) node.unread = false;
        leavesOf(node).forEach((s) => { if ('unread' in s) s.unread = false; });
      };
      const expandRelated = (id) => {
        mutate((s) => {
          const r = locateAcross(s, id); if (!r) return;
          // open every ancestor of the node in its workspace
          const walk = (nodes) => {
            for (const n of nodes) {
              if (n.id === id) return true;
              if (n.subs && walk(n.subs)) { n.open = true; return true; }
            }
            return false;
          };
          walk(r.proj.roots);
          if (r.node) r.node.open = true;
        });
      };
      const openConv = (node) => {
        if (!node) return;
        let targetId = node.id;
        // locate the node in the current snapshot's workspaces; switch workspace if needed
        const loc = locateAcross(state, targetId);
        if (loc && (loc.proj.id !== state.activeProjectId || loc.dev.id !== state.activeDeviceId)) {
          mutate((s) => { s.activeDeviceId = loc.dev.id; s.activeProjectId = loc.proj.id; });
          showToast(t('workspaceSwitchedInline', { name: workspaceTitleOf(loc.proj, t) }));
        }
        expandRelated(targetId);
        mutate((s) => { const r = locateAcross(s, targetId); if (r) markReadObj(r.node); });
        clearTimeout(draftTimer.current);
        setConvId(targetId);
        setConvText(typeof node.draft === 'string' ? node.draft : '');
        setConvHint('');
      };
      const closeConv = () => {
        if (convId) saveDraft(false);
        clearTimeout(draftTimer.current);
        setConvId(null);
        setConvHint('');
      };
      const saveDraft = (withToast) => {
        const id = convId; if (!id) return;
        const text = convTextRef.current || '';
        mutate((s) => { const r = locateAcross(s, id); if (r) r.node.draft = text || undefined; });
        setConvHint('草稿保存成功');
        if (withToast) showToast('草稿保存成功');
      };
      const onConvInput = (e) => {
        const v = e.target.value;
        setConvText(v);
        setConvHint('');
        clearTimeout(draftTimer.current);
        draftTimer.current = setTimeout(() => { saveDraftRef.current(true); }, 3000);
      };
      const saveDraftRef = useRef(saveDraft);
      saveDraftRef.current = saveDraft;
      const sendConv = () => {
        const text = (convText || '').trim();
        if (!text || !convId) return;
        const loc = locateAcross(state, convId);
        const node = loc ? loc.node : null;
        if (!node) return;
        const name = node.title || node.name || node.t || '任务';
        const reply = '好的，已收到。我会按这个继续处理「' + name + '」。';
        const isSession = !!(loc && loc.loc.parentId === null);
        let created = null;
        mutate((s) => {
          const r = locateAcross(s, convId); if (!r) return;
          const n = r.node;
          n.conv = Array.isArray(n.conv) ? n.conv : [];
          n.conv.push({ role: 'user', text }, { role: 'assistant', text: reply });
          delete n.draft;
          n.unread = false;
          if (!n.convId && !isSession) {
            const sid = 's-' + Date.now();
            const title = name;
            r.proj.roots.push({ id: sid, title, titleSource: 'user', open: true, done: false, prio: 0, subs: [], conv: n.conv });
            n.convId = sid;
            created = { title, dev: r.dev, proj: r.proj };
          }
        });
        setConvText('');
        setConvHint('');
        clearTimeout(draftTimer.current);
        if (created) {
          const where = created.dev.kind === 'remote'
            ? '远程 DSH「' + created.dev.name + '」的工作区「' + workspaceTitleOf(created.proj, t) + '」'
            : '工作区「' + workspaceTitleOf(created.proj, t) + '」';
          showToast('已在' + where + '创建会话：' + created.title);
        }
      };

      const openOriginalSession = () => {
        if (!convId) return;
        const loc = locateAcross(state, convId);
        if (!loc) return;
        // walk up to the root session of this node in its workspace
        let sess = null;
        for (const r of loc.proj.roots) {
          if (r.id === convId) { sess = r; break; }
          if (leavesOf(r).some((x) => x.id === convId)) { sess = r; break; }
        }
        closeConv();
        if (sess) {
          mutate((s) => { const r = locateAcross(s, sess.id); if (r) r.node.open = true; });
          showToast('已切换到对话：' + (sess.title || '任务对话'));
        }
      };

      // -------------------------------------------------------------- reminders
      const remindLoc = remindId ? locateAcross(state, remindId) : null;
      const remindNode = remindLoc ? remindLoc.node : null;
      const openRemind = (node) => {
        setRemindId(node.id);
        setRemindAtText(toLocalInput(node.remindAt || (Date.now() + 30 * 60000)));
        setRemindState(node.remindAt ? ('已设提醒：' + remindWhenText(node)) : '');
      };
      // The composer dock's bell asks this panel to open the shared reminder
      // dialog. While the float card is closed the request waits here until
      // the panel mounts (the dock also opens the float card for that).
      useEffect(() => {
        const handle = (id) => {
          const r = locateAcross(stateRef.current, id);
          if (!r) return false;
          openRemind(r.node);
          return true;
        };
        dockRemindHandlers.add(handle);
        return () => { dockRemindHandlers.delete(handle); };
      }, []);
      useEffect(() => {
        if (!pendingDockRemindId) return;
        const r = locateAcross(state, pendingDockRemindId);
        if (r) { pendingDockRemindId = null; openRemind(r.node); }
      }, [state]);
      const closeRemind = () => setRemindId(null);
      const applyRemind = (at) => {
        if (!remindId || !at || isNaN(at)) return;
        let when = '';
        mutate((s) => {
          const r = locateAcross(s, remindId); if (!r) return;
          const n = r.node;
          n.remindAt = at; n.remindFired = false;
          alignWeeklyDays(n);
          when = remindWhenText(n);
        });
        if (!when) return;
        showToast('已设置任务提醒：' + when);
        setRemindId(null);
      };
      const setRepeat = (rep) => {
        if (!remindId) return;
        mutate((s) => {
          const r = locateAcross(s, remindId); if (!r) return;
          const n = r.node;
          n.remindRepeat = rep;
          if (rep === 'weekly' && (!Array.isArray(n.remindDays) || !n.remindDays.length)) {
            n.remindDays = [new Date(n.remindAt || Date.now()).getDay()];
          }
        });
        showToast('重复提醒：' + REPEAT_LABEL[rep]);
      };
      const toggleWeekday = (wd) => {
        if (!remindId) return;
        mutate((s) => {
          const r = locateAcross(s, remindId); if (!r) return;
          const n = r.node;
          let days = (n.remindRepeat === 'weekly' && Array.isArray(n.remindDays)) ? n.remindDays.slice() : [];
          const i = days.indexOf(wd);
          if (i >= 0) days.splice(i, 1); else days.push(wd);
          n.remindRepeat = 'weekly';
          n.remindDays = days.slice().sort((a, b) => a - b);
          if (days.length) alignWeeklyDays(n);
        });
      };
      const clearRemind = () => {
        if (!remindId) return;
        mutate((s) => {
          const r = locateAcross(s, remindId); if (!r) return;
          const n = r.node;
          n.remindAt = 0; n.remindRepeat = 'none'; n.remindFired = false;
        });
        showToast('已清除任务提醒');
        setRemindId(null);
      };
      const progressTextOf = (id) => {
        const r = locateAcross(state, id);
        if (!r) return '';
        const n = r.node;
        const hasKids = Array.isArray(n.subs) && n.subs.length > 0;
        if (!hasKids) return '子任务' + (n.done ? ' · 已完成' : '');
        const stt = subStatsOf(n);
        return '已完成 ' + stt.done + '/' + stt.total + ' · 还有 ' + (stt.total - stt.done) + ' 项待完成';
      };
      const ackRemind = () => {
        if (alertId) {
          mutate((s) => {
            const r = locateAcross(s, alertId); if (!r) return;
            const n = r.node;
            if (n.remindRepeat && n.remindRepeat !== 'none') n.remindAt = nextRepeatAt(n.remindAt, n.remindRepeat, n.remindDays);
            else n.remindAt = 0;
            n.remindFired = false;
          });
        }
        setAlertId(null);
        setSecTick((x) => x + 1);
      };
      const snoozeRemind = () => {
        if (alertId) {
          mutate((s) => {
            const r = locateAcross(s, alertId); if (!r) return;
            const n = r.node;
            n.remindAt = Date.now() + 10 * 60000; n.remindFired = false;
          });
          showToast('已稍后提醒：10 分钟后');
        }
        setAlertId(null);
      };

      // one-second tick: countdowns + due reminder check across ALL devices/workspaces
      // Auto-expand the task linked to the currently active DSH session so the
      // user can see which workspace/task the conversation belongs to.
      const expandedSessionRef = useRef(null);
      useEffect(() => {
        const sid = state && state.activeSessionId;
        if (!sid || expandedSessionRef.current === sid) return;
        const st = store.snap.state;
        if (!st) return;
        let found = null;
        for (const d of st.devices || []) {
          for (const p of d.projects || []) {
            for (const r of p.roots || []) {
              if (r && r.sessionId === sid) { found = { dev: d, proj: p, root: r }; break; }
            }
            if (found) break;
          }
          if (found) break;
        }
        if (!found) return;
        expandedSessionRef.current = sid;
        if (found.dev.id !== st.activeDeviceId || found.proj.id !== st.activeProjectId) {
          mutateStore((s) => { s.activeDeviceId = found.dev.id; s.activeProjectId = found.proj.id; });
        }
        setActiveOpen(true);
        mutateStore((s) => {
          const r = locateAcross(s, found.root.id);
          if (r) r.node.open = true;
        });
      }, [state && state.activeSessionId, snap.loaded]);

      // one-second tick: countdowns + due reminder check across ALL devices/workspaces
      useEffect(() => {
        const tick = () => {
          setSecTick((x) => x + 1);
          const st = store.snap.state;
          if (!st) return;
          const now = Date.now();
          let due = null;
          for (const d of st.devices || []) {
            for (const p of d.projects || []) {
              (function walk(list) {
                for (const n of list || []) {
                  if (!due && n.remindAt && !n.remindFired && n.remindAt <= now) due = n;
                  walk(n.subs);
                }
              })(p.roots);
              if (due) break;
            }
            if (due) break;
          }
          if (due) {
            const id = due.id;
            mutateStore((s) => {
              const r = locateAcross(s, id);
              if (r) r.node.remindFired = true;
            });
            setAlertId(id);
          }
        };
        const id = setInterval(tick, 1000);
        return () => clearInterval(id);
      }, []);

      // undo countdown (100ms) — hide after the deadline
      useEffect(() => {
        if (!undo) return undefined;
        setUndoTick((x) => x + 1);
        const id = setInterval(() => {
          if (Date.now() >= undo.deadline) setUndo(null);
          else setUndoTick((x) => x + 1);
        }, 100);
        return () => clearInterval(id);
      }, [undo]);

      // close the device menu on an outside click
      useEffect(() => {
        if (!devMenu) return undefined;
        const onDoc = () => setDevMenu(false);
        document.addEventListener('click', onDoc);
        return () => document.removeEventListener('click', onDoc);
      }, [devMenu]);

      // ------------------------------------------------------------ tasks: actions
      const toggleDone = (id) => {
        let title = '', nowDone = false;
        mutate((s) => {
          const r = locateAcross(s, id); if (!r) return;
          r.node.done = !r.node.done;
          title = r.node.title || '';
          nowDone = r.node.done;
        });
        setDoneOpen(false); // do not auto-expand the completed section
        if (title) showToast((nowDone ? '已完成：' : '已恢复：') + title);
      };
      const toggleOpen = (id) => mutate((s) => { const r = locateAcross(s, id); if (r) r.node.open = !r.node.open; });
      const cyclePriority = (id) => {
        let next = 0;
        mutate((s) => {
          const r = locateAcross(s, id); if (!r) return;
          r.node.prio = cyclePrio(r.node.prio || 0); next = r.node.prio;
        });
        showToast(next ? ('优先级：' + PRIO_LABEL[next]) : '已清除优先级');
      };
      const addRoot = () => {
        const title = newTitle.trim();
        if (!title) return;
        const node = { id: newId(), title, titleSource: 'user', done: false, open: true, prio: 0, subs: [] };
        mutate((s) => { const p = curProject(s); if (p) p.roots.unshift(node); });
        setNewTitle('');
        showToast('已添加任务：' + title);
      };
      const addPendingAt = (id) => { pendingRef.current = id; setEditId(id); showToast('输入任务名后回车确认'); };
      const addTopTaskFromSection = () => {
        const node = { id: newId(), title: '', done: false, open: true, prio: 0, subs: [], __pendingAdd: true };
        mutate((s) => { const p = curProject(s); if (p) p.roots.unshift(node); });
        setActiveOpen(true);
        addPendingAt(node.id);
      };
      const addSubtask = (parentId) => {
        const node = { id: newId(), title: '', done: false, open: true, prio: 0, subs: [], __pendingAdd: true };
        mutate((s) => {
          const r = locateAcross(s, parentId); if (!r) return;
          r.node.open = true;
          r.node.subs = Array.isArray(r.node.subs) ? r.node.subs : [];
          if (r.node.shared) {
            // shared session: its children are 大任务 groups; add a new 大任务 with one empty subtask
            r.node.subs.push({ id: newId(), title: '', done: false, open: true, prio: 0, subs: [node] });
          } else {
            r.node.subs.push(node);
          }
        });
        addPendingAt(node.id);
      };
      const removePendingObj = (id) => {
        mutate((s) => {
          const r = locateAcross(s, id); if (!r) return;
          r.loc.arr.splice(r.loc.index, 1);
        });
      };
      const cancelPending = (id) => {
        pendingRef.current = null;
        removePendingObj(id);
        setEditId(null);
        showToast('已取消添加');
      };
      const deleteNode = (id) => {
        let entry = null;
        mutate((s) => {
          const r = locateAcross(s, id); if (!r) return;
          const node = r.loc.arr.splice(r.loc.index, 1)[0];
          entry = { label: node.title || '任务', at: Date.now(), parentId: r.loc.parentId, index: r.loc.index, node };
          r.proj.trash.push(entry);
        });
        setTrashOpen(false);
        if (entry) setUndo({ entry, deadline: Date.now() + 5000 });
      };
      const restoreTrash = (entry) => {
        mutate((s) => {
          for (const d of s.devices || []) {
            for (const p of d.projects || []) {
              const idx = p.trash.findIndex((e) => e.at === entry.at && e.node && e.node.id === entry.node.id);
              if (idx < 0) continue;
              const e = p.trash.splice(idx, 1)[0];
              const parent = e.parentId ? findPath(p.roots, e.parentId) : null;
              if (parent && parent.node) {
                parent.node.subs = Array.isArray(parent.node.subs) ? parent.node.subs : [];
                parent.node.subs.splice(Math.min(e.index, parent.node.subs.length), 0, e.node);
                parent.node.open = true;
              } else {
                p.roots.splice(Math.min(e.index, p.roots.length), 0, e.node);
              }
              return;
            }
          }
        });
        showToast('已撤销删除：' + (entry.label || ''));
        setUndo(null);
      };

      // -------------------------------------------------------------- title editing
      const commitNodeValue = (id, rawValue) => {
        const value = String(rawValue == null ? '' : rawValue).trim();
        let parsed = null;
        mutate((s) => {
          const r = locateAcross(s, id); if (!r) return;
          const before = r.node.title || '';
          r.node.title = value;
          if (value !== before) r.node.titleSource = 'user';
          delete r.node.__pendingAdd;
          if (value) {
            const p = parseDateText(value);
            if (p) {
              r.node.remindAt = p.at;
              r.node.remindRepeat = p.repeat;
              r.node.remindDays = p.days || [];
              r.node.remindFired = false;
              if (p.repeat === 'weekly') alignWeeklyDays(r.node);
              parsed = r.node;
            }
          }
        });
        if (parsed) showToast('已识别时间 ' + remindWhenText(parsed) + '，已设置提醒');
      };
      const isPending = (id) => pendingRef.current === id;

      const onTitleKeyDown = (e, node) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          if (isPending(node.id)) cancelPending(node.id);
          else { e.currentTarget.blur(); }
          return;
        }
        if (e.key !== 'Enter') return;
        e.preventDefault();
        setSmartHint(null);
        const val = (e.currentTarget.textContent || '').trim();
        if (isPending(node.id)) {
          pendingRef.current = null;
          commitNodeValue(node.id, val);
          setEditId(null);
          showToast('已添加任务');
          return;
        }
        // commit the current value, then add a single empty sibling after this node
        commitNodeValue(node.id, val);
        const newObj = { id: newId(), title: '', done: false, open: true, prio: 0, subs: [], __pendingAdd: true };
        mutate((s) => {
          const r = locateAcross(s, node.id); if (!r) return;
          r.loc.arr.splice(r.loc.index + 1, 0, newObj);
        });
        pendingRef.current = newObj.id;
        setEditId(newObj.id);
      };
      const onTitleBlur = (e, node) => {
        setSmartHint(null);
        const val = (e.currentTarget.textContent || '').trim();
        if (isPending(node.id)) { cancelPending(node.id); return; }
        commitNodeValue(node.id, val);
        setEditId(null);
      };
      const onTitleInput = (e, node) => {
        const el = e.currentTarget;
        const text = el.textContent || '';
        el.classList.toggle('is-empty', !text.trim());
        const p = parseDateText(text);
        if (p) {
          const r = el.getBoundingClientRect();
          const repTxt = p.repeat !== 'none' ? ' · ' + REPEAT_LABEL[p.repeat] + '重复' : '';
          setSmartHint({ left: Math.round(r.left), top: Math.round(r.bottom + 4), text: '已识别时间：' + fmtRemind(p.at) + repTxt + ' → 松开后设为提醒' });
        } else setSmartHint(null);
      };

      useEffect(() => {
        if (!editId || !rootRef.current) return;
        const el = rootRef.current.querySelector('.editable[contenteditable="true"]');
        if (!el) return;
        try {
          el.focus();
          const range = document.createRange(); range.selectNodeContents(el);
          const sel = window.getSelection(); if (sel) { sel.removeAllRanges(); sel.addRange(range); }
        } catch { /* ignore */ }
      }, [editId]);

      // --------------------------------------------------------------- drag & drop
      function findHit(x, y, dragId) {
        const rootEl = rootRef.current;
        if (!rootEl) return null;
        const hr = rootEl.querySelector('.ft-list') || rootEl;
        const rr = hr.getBoundingClientRect();
        if (x < rr.left - 28 || x > rr.right + 16) return null;
        const st = stateRef.current;
        const r0 = locateAcross(st, dragId);
        const loc0 = r0 ? r0.loc : null;
        if (!loc0) return null;
        const excluded = new Set(subtreeIds(loc0.node));
        const blocks = rootEl.querySelectorAll('.ft-group,.ft-sub');
        let hit = null, best = Infinity;
        for (const block of blocks) {
          const uid = block.getAttribute('data-id');
          if (!uid || excluded.has(uid)) continue;
          const row = block.classList.contains('ft-group') ? block.querySelector(':scope > .ft-ghead') : block.querySelector(':scope > .ft-subrow');
          if (!row) continue;
          const r = row.getBoundingClientRect();
          if (r.height <= 0) continue;
          if (y >= r.top && y <= r.bottom) {
            const d = Math.abs(y - (r.top + r.height / 2));
            if (d < best) { best = d; hit = { id: uid, r }; }
          }
        }
        if (!hit) {
          let nd = Infinity, near = null;
          for (const block of blocks) {
            const uid = block.getAttribute('data-id');
            if (!uid || excluded.has(uid)) continue;
            const row = block.classList.contains('ft-group') ? block.querySelector(':scope > .ft-ghead') : block.querySelector(':scope > .ft-subrow');
            if (!row) continue;
            const r = row.getBoundingClientRect();
            if (r.height <= 0) continue;
            const d = Math.abs(y - (r.top + r.height / 2));
            if (d < nd) { nd = d; near = { id: uid, r }; }
          }
          if (near && nd <= 16) hit = near;
        }
        if (!hit) return null;
        const rel = (y - hit.r.top) / hit.r.height;
        const zone = rel < 0.28 ? 'before' : (rel > 0.72 ? 'after' : 'inside');
        return { id: hit.id, zone };
      }

      function updateDragAt(x, y) {
        const st = dragRef.current;
        if (!st) return;
        st.lx = x; st.ly = y;
        const hit = findHit(x, y, st.id);
        const view = { id: st.id, targetId: hit ? hit.id : null, zone: hit ? hit.zone : null, x, y };
        dragViewRef.current = view;
        setDragView(view);
        if (hit && hit.zone === 'inside') {
          const r0 = locateAcross(stateRef.current, hit.id);
          const node = r0 && r0.node;
          const canExpand = node && !node.open && node.subs && node.subs.length > 0;
          if (canExpand && st.dwellId !== hit.id) {
            clearTimeout(st.timer);
            st.dwellId = hit.id;
            st.timer = setTimeout(() => {
              const cur = dragRef.current;
              if (!cur || cur.dwellId !== hit.id) return;
              cur.dwellId = null; cur.timer = null;
              mutate((s) => { const r = locateAcross(s, hit.id); if (r) r.node.open = true; });
              updateDragAt(cur.lx, cur.ly);
            }, 450);
          }
        } else if (st.timer) {
          clearTimeout(st.timer); st.timer = null; st.dwellId = null;
        }
      }

      function autoScrollTick() {
        const st = dragRef.current;
        if (!st || !st.moved) return;
        st.raf = 0;
        const sc = (rootRef.current && (rootRef.current.closest('.dsh-todo-float')
          ? rootRef.current.querySelector('.float-list')
          : rootRef.current.querySelector('.rp-body'))) || null;
        if (!sc) return;
        const r = sc.getBoundingClientRect();
        let dy = 0;
        if (st.ly < r.top + 30) dy = -Math.min(18, (r.top + 30 - st.ly) / 2 + 2);
        else if (st.ly > r.bottom - 30) dy = Math.min(18, (st.ly - (r.bottom - 30)) / 2 + 2);
        if (dy) {
          const before = sc.scrollTop;
          sc.scrollTop += dy;
          if (sc.scrollTop !== before) updateDragAt(st.lx, st.ly);
          st.raf = requestAnimationFrame(autoScrollTick);
        }
      }

      function beginDrag(e, id) {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const st = { id, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, timer: null, dwellId: null, raf: 0 };
        dragRef.current = st;
        dragViewRef.current = { id, targetId: null, zone: null, x: e.clientX, y: e.clientY };
        const onMove = (ev) => {
          st.lx = ev.clientX; st.ly = ev.clientY;
          if (!st.moved) {
            if (Math.hypot(ev.clientX - st.sx, ev.clientY - st.sy) < 4) return;
            st.moved = true;
            document.body.classList.add('dsh-todo-dragging');
            setDragView({ id: st.id, targetId: null, zone: null, x: ev.clientX, y: ev.clientY });
          }
          updateDragAt(ev.clientX, ev.clientY);
          if (!st.raf) st.raf = requestAnimationFrame(autoScrollTick);
        };
        const onUp = () => {
          window.removeEventListener('mousemove', onMove, true);
          window.removeEventListener('mouseup', onUp, true);
          clearTimeout(st.timer);
          if (st.raf) cancelAnimationFrame(st.raf);
          document.body.classList.remove('dsh-todo-dragging');
          const view = dragViewRef.current;
          dragRef.current = null;
          dragViewRef.current = null;
          setDragView(null);
          if (!st.moved || !view || !view.targetId) return;
          const next = mutate((s) => {
            const proj = curProject(s); if (!proj) return null;
            const roots = applyDrop(proj.roots, st.id, view.targetId, view.zone);
            if (!roots) return null;
            proj.roots = roots;
          });
          if (!next) return;
          stateRef.current = next;
          justDraggedRef.current = true;
          setTimeout(() => { justDraggedRef.current = false; }, 150);
          if (view.zone === 'inside') {
            const r = locateAcross(next, view.targetId);
            const name = r && r.node.title ? r.node.title : '任务';
            showToast(t('movedUnder', { name }));
          } else {
            showToast(t('reorder'));
          }
        };
        window.addEventListener('mousemove', onMove, true);
        window.addEventListener('mouseup', onUp, true);
      }

      // hover state machine (.hov): DOM event delegation + re-sync after each render
      const pointerRef = useRef({ x: -1, y: -1 });
      useEffect(() => {
        const onMove = (e) => { pointerRef.current = { x: e.clientX, y: e.clientY }; };
        document.addEventListener('mousemove', onMove, true);
        return () => document.removeEventListener('mousemove', onMove, true);
      }, []);
      useEffect(() => {
        const root = rootRef.current; if (!root) return undefined;
        const rowOf = (el) => (el && el.closest ? el.closest('.ft-ghead,.ft-bhead,.ft-sub') : null);
        const onOver = (e) => {
          const row = rowOf(e.target);
          root.querySelectorAll('.ft-ghead.hov,.ft-bhead.hov,.ft-sub.hov').forEach((x) => { if (x !== row) x.classList.remove('hov'); });
          if (row) row.classList.add('hov');
        };
        const onOut = (e) => {
          const row = rowOf(e.target);
          if (!row) return;
          if (!e.relatedTarget || !row.contains(e.relatedTarget)) row.classList.remove('hov');
        };
        const onClickCapture = (e) => {
          if (!justDraggedRef.current) return;
          justDraggedRef.current = false;
          e.stopPropagation(); e.preventDefault();
        };
        root.addEventListener('mouseover', onOver);
        root.addEventListener('mouseout', onOut);
        root.addEventListener('click', onClickCapture, true);
        return () => {
          root.removeEventListener('mouseover', onOver);
          root.removeEventListener('mouseout', onOut);
          root.removeEventListener('click', onClickCapture, true);
        };
      });
      // after every render: put .hov back on the row under the pointer
      useEffect(() => {
        const p = pointerRef.current;
        if (p.x < 0) return;
        let el = null;
        try { el = document.elementFromPoint(p.x, p.y); } catch { el = null; }
        const row = el && el.closest ? el.closest('.ft-ghead,.ft-bhead,.ft-sub') : null;
        document.querySelectorAll('.ft-ghead.hov,.ft-bhead.hov,.ft-sub.hov').forEach((x) => { if (x !== row) x.classList.remove('hov'); });
        if (row && rootRef.current && rootRef.current.contains(row)) row.classList.add('hov');
      });

      // ------------------------------------------------------------------ update
      const runCheck = async () => {
        setUpdateUi({ phase: 'checking' });
        try {
          const d = await apiGet('/update/check');
          const bundle = d.bundle;
          const result = d.result;
          if (!bundle || bundle.update !== 'registry') { setUpdateUi({ phase: 'result', kind: 'local', bundle, result }); return; }
          if (result && result.status === 'listed') {
            const candidates = (result.versions || []).filter((v) => v.bundle && !v.deprecated && !v.prerelease && !v.incompatible);
            if (candidates.length) setUpdateUi({ phase: 'result', kind: 'available', version: candidates[0], installed: result.installed, registry: result.registry, bundle });
            else if ((result.versions || []).length) {
              const blocked = (result.versions || []).find((v) => v.incompatible);
              setUpdateUi({ phase: 'result', kind: blocked ? 'need-newer-dsh' : 'none-eligible', count: result.versions.length, version: blocked || null, bundle, result });
            } else setUpdateUi({ phase: 'result', kind: 'latest', bundle });
          } else setUpdateUi({ phase: 'result', kind: 'refused', reason: (result && result.reason) || 'unknown', problem: result && result.problem, bundle });
        } catch (e) {
          setUpdateUi({ phase: 'result', kind: 'refused', reason: String((e && e.message) || e) });
        }
      };

      // ------------------------------------------------------------------ render
      if (loadError) {
        return h('div', { className: 'dsh-todo-root', ref: rootRef, 'data-dsh-todo-skin': skin, 'data-dsh-todo-skin-mode': skinMode, style: { colorScheme: skin } }, h('style', null, CSS),
          h('div', { className: 'dsh-todo-page' }, h('div', { className: 'dsh-todo-empty' }, t('loadFailed', { message: loadError }))));
      }
      if (!state) {
        return h('div', { className: 'dsh-todo-root', ref: rootRef, 'data-dsh-todo-skin': skin, 'data-dsh-todo-skin-mode': skinMode, style: { colorScheme: skin } }, h('style', null, CSS),
          h('div', { className: 'dsh-todo-page' }, h('div', { className: 'dsh-todo-empty' }, t('loading'))));
      }

      const version = (meta && meta.version) || '0.1.0';
      const sum = summaryOf(viewRoots(state));
      const segs = ringSegments(sum);
      const roots = viewRoots(state);
      const activeRoots = roots.filter((n) => !n.done);
      const doneRoots = roots.filter((n) => n.done);
      const trashList = viewTrash(state).slice();
      const dev = curDevice(state) || { projects: [] };
      const devs = state.devices || [];
      const projects = dev.projects || [];
      const activeIdx = projects.findIndex((pr) => pr.id === (project && project.id));

      // title span (contenteditable only while editing)
      const titleEl = (n, cls) => {
        const editing = editId === n.id;
        const empty = !(n.title || '').trim();
        const attrs = {
          className: cls + ' editable' + (empty ? ' is-empty' : ''),
          'data-placeholder': t('newTaskTitle'),
          'data-edit-id': n.id,
          contentEditable: editing,
          suppressContentEditableWarning: true,
          spellcheck: false,
          onClick: (e) => {
            e.stopPropagation();
            if (editing) return;
            clearTimeout(clickTimer.current);
            clickTimer.current = setTimeout(() => {
              const r = locateAcross(stateRef.current, n.id);
              if (r) openAiConv(r.node);
            }, 240);
          },
          onDoubleClick: (e) => { e.stopPropagation(); clearTimeout(clickTimer.current); setEditId(n.id); },
          onKeyDown: (e) => onTitleKeyDown(e, n),
          onBlur: (e) => onTitleBlur(e, n),
          onInput: (e) => onTitleInput(e, n)
        };
        return h('span', attrs, n.title || '');
      };

      const stIconEl = (n) => {
        if (!n.status) return null;
        return h('span', { className: 'st-icon on' + (n.status === 'running' ? ' running' : ''), 'data-st': n.status, title: n.status },
          n.status === 'running'
            ? h('svg', { className: 'dsh-spinner-svg', viewBox: '0 0 8 8' },
                h('circle', { className: 'dsh-sp-track', cx: 4, cy: 4, r: 2.5, fill: 'none', stroke: 'currentColor', strokeWidth: 0.6, opacity: 0.25 }),
                h('circle', { className: 'dsh-sp-arc', cx: 4, cy: 4, r: 2.5, fill: 'none', stroke: 'currentColor', strokeWidth: 0.6, strokeLinecap: 'round', strokeDasharray: '4.5 16' }))
            : h('span', { className: 'dsh-dot' }));
      };

      const remindLeftText = (at) => {
        const diff = at - Date.now();
        if (diff <= 0 || diff > 3600000) return '';
        return t('remindLeft', { n: Math.ceil(diff / 60000) });
      };

      const toolsEl = (n, isSub, countCls) => {
        const pr = n.prio || 0;
        const on = !!n.remindAt;
        const when = on ? remindWhenText(n) : '';
        const left = on ? remindLeftText(n.remindAt) : '';
        const prioLabel = pr ? ('优先级：' + PRIO_LABEL[pr]) : '设置优先级';
        const bellLabel = on ? ('提醒：' + when + '（点击修改）') : '设置任务提醒';
        const bellEnter = (e) => {
          const icons = e.currentTarget.parentElement;
          const w = icons ? icons.querySelector('.rm-when') : null;
          if (!w || w.scrollWidth <= w.clientWidth + 1) return;
          const r = e.currentTarget.getBoundingClientRect();
          setRmTip({ left: Math.round(r.left), top: Math.round(r.top - 28), text: '提醒：' + w.textContent });
        };
        const gs = subStatsOf(n);
        return h('span', { className: 'rm-tools' },
          h('span', { className: 'rm-icons' },
            isSub ? null : h('span', { key: 'add', className: 'rm-add', role: 'button', title: '添加子任务', onClick: (e) => { e.stopPropagation(); addSubtask(n.id); } }, ProtoPlus()),
            h('span', { key: 'prio', className: 'rm-prio' + (pr ? ' on p' + pr : ''), role: 'button', tabIndex: 0, title: prioLabel + '（点击修改）', 'aria-label': prioLabel, onClick: (e) => { e.stopPropagation(); cyclePriority(n.id); } }, ...ProtoPrioMarks(pr === 0 ? 1 : pr)),
            h('span', { key: 'bell', className: 'rm-bell' + (on ? ' on' : ''), role: 'button', tabIndex: 0, 'aria-label': bellLabel, onClick: (e) => { e.stopPropagation(); openRemind(n); }, onMouseEnter: bellEnter, onMouseLeave: () => setRmTip(null) }, ProtoBell()),
            on ? h('span', { key: 'when', className: 'rm-when' }, when) : null,
            on ? h('span', { key: 'left', className: 'rm-left' + (left ? ' show' : ''), 'data-at': n.remindAt }, left) : null,
            h('span', { key: 'del', className: 'rm-del', role: 'button', title: '删除任务', 'aria-label': '删除任务', onClick: (e) => { e.stopPropagation(); deleteNode(n.id); } }, ProtoTrash())
          ),
          isSub ? null : h('span', { key: 'cnt', className: countCls || 'gcount' }, gs.done + '/' + gs.total)
        );
      };

      const blockClass = (n) => (dragView && dragView.id === n.id ? ' dragging' : '');

      const renderSub = (n, parentEff) => {
        const kids = n.subs || [];
        const pp = n.prio || parentEff || 0;
        const unread = leafUnread(n);
        const inside = dragView && dragView.targetId === n.id && dragView.zone === 'inside';
        const block = h('div', {
          key: n.id, className: 'ft-sub' + (n.done ? ' done' : '') + (unread ? ' unread' : '') + (pp ? ' p' + pp : '') + blockClass(n),
          'data-id': n.id, 'data-uid': n.id, 'data-block': n.id
        },
          h('div', { className: 'ft-subrow' + (inside ? ' drop-inside' : ''), 'data-id': n.id, onClick: (e) => {
            if (e.target.closest && e.target.closest('.rm-drag,.rm-tools,.editable,.tick')) return;
            toggleDone(n.id);
          } },
            h('span', { className: 'rm-drag', role: 'button', title: '拖动排序', 'aria-label': '拖动排序', onMouseDown: (e) => beginDrag(e, n.id) }, ProtoDrag()),
            stIconEl(n),
            h('span', { className: 'tick', onClick: (e) => { e.stopPropagation(); toggleDone(n.id); } }, ProtoTick()),
            titleEl(n, 'st'),
            toolsEl(n, true)
          ),
          kids.length ? h('div', { className: 'ft-subkids' }, kids.map((k) => renderSub(k, pp))) : null
        );
        return withPlaceholder(n.id, block);
      };

      const withPlaceholder = (id, el) => {
        if (!dragView || dragView.targetId !== id || dragView.zone === 'inside') return el;
        const before = dragView.zone === 'before' ? h('div', { key: 'ph-b-' + id, className: 'drag-ph' }) : null;
        const after = dragView.zone === 'after' ? h('div', { key: 'ph-a-' + id, className: 'drag-ph' }) : null;
        return h(React.Fragment, { key: 'phf-' + id }, before, el, after);
      };

      const renderBig = (g, parentPrio) => {
        const kids = g.subs || [];
        const ds = subStatsOf(g);
        const gp = ds.total ? Math.round((ds.done / ds.total) * 100) : 0;
        const pr = g.prio || 0;
        const bold = !g.open && hasUnreadOf(g);
        const inside = dragView && dragView.targetId === g.id && dragView.zone === 'inside';
        const block = h('div', {
          key: g.id, className: 'ft-bgroup' + (g.open ? ' open' : '') + (bold ? ' unread' : '') + (pr ? ' p' + pr : '') + blockClass(g),
          'data-id': g.id, 'data-uid': g.id, 'data-block': g.id
        },
          h('button', {
            type: 'button', className: 'ft-bhead' + (inside ? ' drop-inside' : ''), 'data-id': g.id, style: { '--p': gp + '%' },
            onClick: (e) => { if (e.target.closest && e.target.closest('.editable,.rm-tools,.rm-drag,.pt-check,.caret')) return; toggleOpen(g.id); }
          },
            h('span', { className: 'rm-drag', role: 'button', title: '拖动排序', 'aria-label': '拖动排序', onMouseDown: (e) => beginDrag(e, g.id) }, ProtoDrag()),
            stIconEl(g),
            kids.length ? ProtoCaret() : null,
            h('span', { className: 'pt-check' + (g.done ? ' done' : ''), role: 'button', title: '标记完成', onClick: (e) => { e.stopPropagation(); toggleDone(g.id); } }, ProtoTick()),
            titleEl(g, 'bn'),
            toolsEl(g, false, 'bc')
          ),
          kids.length ? h('div', { className: 'ft-bsubs' }, kids.map((k) => renderSub(k, g.prio || parentPrio || 0))) : null
        );
        return withPlaceholder(g.id, block);
      };

      const renderGroup = (n) => {
        const kids = n.subs || [];
        const ds = subStatsOf(n);
        const gp = ds.total ? Math.round((ds.done / ds.total) * 100) : 0;
        const pr = n.prio || 0;
        const bold = !n.open && hasUnreadOf(n);
        const unread = bold ? ' unread' : '';
        const inside = dragView && dragView.targetId === n.id && dragView.zone === 'inside';
        const block = h('div', {
          key: n.id, className: 'ft-group' + (n.open ? ' open' : '') + unread + (pr ? ' p' + pr : '') + blockClass(n),
          'data-id': n.id, 'data-uid': n.id, 'data-block': n.id
        },
          h('button', {
            type: 'button', className: 'ft-ghead' + (inside ? ' drop-inside' : ''), 'data-id': n.id, style: { '--p': gp + '%' },
            onClick: (e) => { if (e.target.closest && e.target.closest('.editable,.rm-tools,.rm-drag,.pt-check,.caret')) return; toggleOpen(n.id); }
          },
            h('span', { className: 'rm-drag', role: 'button', title: '拖动排序', 'aria-label': '拖动排序', onMouseDown: (e) => beginDrag(e, n.id) }, ProtoDrag()),
            stIconEl(n),
            kids.length ? ProtoCaret() : null,
            h('span', { className: 'pt-check' + (n.done ? ' done' : ''), role: 'button', title: '标记完成', onClick: (e) => { e.stopPropagation(); toggleDone(n.id); } }, ProtoTick()),
            titleEl(n, 'gt'),
            toolsEl(n, false)
          ),
          kids.length ? h('div', { className: 'ft-subs' }, kids.map((k) => (n.shared ? renderBig(k, pr) : renderSub(k, pr)))) : null
        );
        return withPlaceholder(n.id, block);
      };

      const protoWS = h('div', { className: 'ws-tabs-row' },
        h('button', { type: 'button', className: 'ws-nav' + (wsScroll.left ? '' : ' is-hidden'), title: t('prevWorkspace'), disabled: activeIdx <= 0, onClick: () => { if (activeIdx > 0) switchProject(projects[activeIdx - 1]); } }, '‹'),
        h('div', { className: 'ws-tabs', role: 'tablist', onWheel: (e) => {
          const el = e.currentTarget;
          if (el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { el.scrollLeft += e.deltaY; e.preventDefault(); }
        }, onScroll: (e) => measureWsTabs(e.currentTarget), ref: (el) => {
          wsTabsRef.current = el;
          if (el) {
            measureWsTabs(el);
            if (el.dataset.centeredFor !== project.id) { el.dataset.centeredFor = project.id; centerActiveTab(el); }
          }
        } }, projects.map((pr) => {
          const label = workspaceTitleOf(pr, t);
          return h('button', {
            key: pr.id, type: 'button', role: 'tab', className: 'ws-tab' + (pr.id === (project && project.id) ? ' active' : ''),
            'aria-selected': pr.id === (project && project.id) ? 'true' : 'false', title: label, onClick: () => switchProject(pr),
            onContextMenu: (e) => openWorkspaceIconDialog(pr, e), 'aria-haspopup': 'dialog', 'data-ws-tab': pr.id
          }, label);
        })),
        h('button', { type: 'button', className: 'ws-nav' + (wsScroll.right ? '' : ' is-hidden'), title: t('nextWorkspace'), disabled: activeIdx < 0 || activeIdx >= projects.length - 1, onClick: () => { if (activeIdx >= 0 && activeIdx < projects.length - 1) switchProject(projects[activeIdx + 1]); } }, '›')
      );

      const protoSummary = h('div', { className: 'ts-summary' },
        h('div', { className: 'ts-ring' },
          h('svg', { width: 48, height: 48, viewBox: '0 0 48 48' },
            h('circle', { cx: 24, cy: 24, r: 20, fill: 'none', stroke: 'var(--bg-active)', strokeWidth: 4 }),
            ...segs.map((seg) => h('circle', {
              key: seg.key, className: 'ts-seg', 'data-seg': seg.key, cx: 24, cy: 24, r: 20, fill: 'none',
              stroke: SEG_COLORS[seg.key] || seg.color, strokeWidth: 4,
              strokeDasharray: seg.dash.toFixed(2) + ' ' + (seg.C - seg.dash).toFixed(2), strokeDashoffset: seg.offset.toFixed(2)
            }))
          ),
          h('span', { className: 'pct' }, sum.pct + '%')
        ),
        h('div', { className: 'ts-meta' },
          h('div', { className: 'l1' }, t('summaryTasksShort', { tasks: sum.tasks, subs: sum.allTotal })),
          h('div', { className: 'l2' },
            h('span', { className: 'running-count' + (sum.runningN ? '' : ' zero') }, t('inConversation') + ' ' + sum.runningN), ' · ',
            h('span', { className: 'unread-count' + (sum.unreadN ? '' : ' zero') }, t('unread') + ' ' + sum.unreadN), ' · ',
            h('span', { className: 'wait-count' + (sum.waitingN ? '' : ' zero') }, t('waitReply') + ' ' + sum.waitingN), ' · ',
            h('span', { className: 'fail-count' + (sum.failedN ? '' : ' zero') }, t('failedLabel') + ' ' + sum.failedN), ' · ',
            h('span', { className: 'left-count' + (sum.leftN ? '' : ' zero') }, t('leftCount') + ' ' + sum.leftN)
          )
        )
      );

      const protoAdd = h('div', { className: 'add-task' },
        h('input', {
          type: 'text', value: newTitle, placeholder: t('addPlaceholder'), 'aria-label': t('addPlaceholder'), autoComplete: 'off',
          onChange: (e) => setNewTitle(e.target.value),
          onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addRoot(); } }
        })
      );

      const protoActive = h('div', { className: 'ft-active' + (activeOpen ? ' open' : '') },
        h('button', { type: 'button', className: 'ft-active-head', onClick: () => setActiveOpen(!activeOpen) },
          ProtoClock(),
          h('span', { className: 'ft-active-ttl' }, t('activeSection')),
          h('span', { className: 'sp' }),
          h('span', { className: 'ft-active-tools' },
            h('span', { className: 'ft-active-icons' }, h('span', { className: 'rm-add', role: 'button', title: '添加任务', onClick: (e) => { e.stopPropagation(); addTopTaskFromSection(); } }, ProtoPlus())),
            h('span', { className: 'ft-active-count' }, String(activeRoots.length))
          ),
          ProtoCaret()
        ),
        h('div', { className: 'ft-active-list' },
          protoAdd,
          activeRoots.length ? activeRoots.map(renderGroup) : h('div', { className: 'dsh-todo-empty' }, '')
        )
      );

      const protoDone = h('div', { className: 'ft-done' + (doneOpen ? ' open' : '') },
        h('button', { type: 'button', className: 'ft-done-head', onClick: () => setDoneOpen(!doneOpen) },
          ProtoDoneIco(),
          h('span', { className: 'ft-done-ttl' }, t('doneSection')),
          h('span', { className: 'sp' }),
          h('span', { className: 'ft-done-count' }, String(doneRoots.length)),
          ProtoCaret()
        ),
        h('div', { className: 'ft-done-list' },
          doneRoots.length ? doneRoots.map((n) => h('div', { key: n.id, className: 'ft-done-item' },
            h('span', { className: 'pt-check done', role: 'button', title: '标记完成', onClick: (e) => { e.stopPropagation(); toggleDone(n.id); } }, ProtoTick()),
            h('span', { className: 'ft-done-label' }, n.title || '')
          )) : h('div', { className: 'ft-done-empty' }, t('doneEmpty')))
      );

      const protoTrash = h('div', { className: 'ft-trash' + (trashOpen ? ' open' : '') },
        h('button', { type: 'button', className: 'ft-trash-head', onClick: (e) => {
          if (e.target.closest && e.target.closest('.ft-trash-clear')) return;
          setTrashOpen(!trashOpen);
        } },
          ProtoTrashIco(),
          h('span', { className: 'ft-trash-ttl' }, t('trash')),
          h('span', { className: 'sp' }),
          h('span', { className: 'ft-trash-clear' + (trashList.length ? '' : ' disabled'), role: 'button', title: '一键清空', onClick: (e) => { e.stopPropagation(); if (trashList.length) setClearOpen(true); } }, ProtoBroom()),
          h('span', { className: 'ft-trash-count' }, String(trashList.length)),
          ProtoCaret()
        ),
        h('div', { className: 'ft-trash-list' },
          trashList.length ? trashList.map((e) => h('div', { key: e.at + ':' + e.node.id, className: 'ft-trash-item' },
            h('span', { className: 'ft-trash-label' }, e.label || ''),
            h('button', { type: 'button', className: 'ft-trash-undo', onClick: (ev) => { ev.stopPropagation(); restoreTrash(e); } }, '撤销')
          )) : h('div', { className: 'ft-trash-empty' }, t('trashEmpty')))
      );

      const undoT = undo ? Math.max(0, undo.deadline - Date.now()) : 0;
      const undoEl = h('div', { className: 'undo-wrap' + (undo ? '' : ' hidden') },
        undo ? h('div', { className: 'undo-bar' },
          h('div', { className: 'undo-row' },
            h('span', { className: 'undo-txt' }, '任务已被删除' + (undo.entry.label ? '：' + undo.entry.label : '')),
            h('span', { className: 'undo-count' }, Math.ceil(undoT / 1000) + ' 秒')
          ),
          h('div', { className: 'undo-track' }, h('i', { style: { width: (undoT / 5000 * 100) + '%' } }))
        ) : null,
        undo ? h('button', { className: 'undo-btn', role: 'button', title: '撤销删除', onClick: () => { const e = undo.entry; restoreTrash(e); } }, ProtoUndo()) : null
      );

      // device menu
      const deviceStats = (d) => {
        let sessions = 0, tasks = 0;
        (d.projects || []).forEach((p) => {
          sessions += (p.roots || []).length;
          (p.roots || []).forEach((r) => { tasks += subStatsOf(r).total; });
        });
        return { sessions, tasks };
      };
      const protoDevMenu = devMenu ? h('div', { className: 'device-menu' },
        h('div', { className: 'dm-title' }, '切换 DSH 电脑（远程管理对应电脑的本地会话）'),
        devs.map((d) => {
          const stt = deviceStats(d);
          return h('button', { key: d.id, type: 'button', className: 'dm-item' + (d.id === state.activeDeviceId ? ' active' : ''), onClick: (e) => { e.stopPropagation(); switchDevice(d); } },
            h('span', { className: 'dev-ico' + (d.online ? '' : ' offline') }, ProtoDeviceGlyph(d.kind)),
            h('span', { className: 'dm-info' },
              h('span', { className: 'dm-name' }, d.name),
              h('span', { className: 'dm-sub' }, (d.online ? '在线' : '离线') + ' · ' + (d.projects || []).length + ' 个工作区 · ' + stt.sessions + ' 个会话' + (d.lastSync ? ' · 已同步 ' + d.lastSync : ''))
            )
          );
        }),
        h('button', { key: '__add_device', type: 'button', className: 'dm-add-device', 'aria-label': t('addDevice'),
          onClick: (e) => { e.stopPropagation(); setAddDeviceOpen(true); } },
          h('span', { className: 'dm-add-plus', 'aria-hidden': true }, '＋'),
          h('span', null, t('addDevice'))
        )
      ) : null;

      const devSwitch = h('div', { className: 'fc-head-wrap' },
        h('button', { type: 'button', className: 'device-switch', id: variant === 'float' ? 'deviceSwitch' : 'deviceSwitchRp', title: t('switchDevice'), onClick: (e) => { e.stopPropagation(); setDevMenu(!devMenu); } },
          h('span', { className: 'dev-ico-slot' }, h('span', { className: 'dev-ico' + (dev.online ? '' : ' offline') }, ProtoDeviceGlyph(dev.kind))),
          h('span', { className: 'dev-name' }, dev.name || ''),
          h('span', { className: 'dev-caret' }, '▾')
        ),
        protoDevMenu
      );

      const headActions = h('div', { className: 'fc-head-actions' },
        h(SkinSwitch, { key: 'skin', t, mode: skinMode, effective: skin, dsh: dshScheme }),
        h('button', { type: 'button', className: 'expand autolink-btn' + (state.autoLink === false ? '' : ' on'), id: variant === 'float' ? 'autoLinkBtn' : 'autoLinkBtnRp',
          title: t('autoLink'), 'aria-label': t('autoLink'), 'aria-pressed': state.autoLink !== false, onClick: toggleAutoLink }, ProtoAutoLink()),
        dev.kind === 'remote' ? h('button', { type: 'button', className: 'expand', title: '同步远程任务', onClick: () => {
          const dcur = curDevice(state);
          if (!dcur || dcur.kind !== 'remote') { showToast('本机无需同步'); return; }
          const now = new Date();
          const hh = String(now.getHours()).padStart(2, '0'), mm = String(now.getMinutes()).padStart(2, '0');
          let tasks = 0, sessions = 0;
          (dcur.projects || []).forEach((p) => { sessions += (p.roots || []).length; (p.roots || []).forEach((r) => { tasks += subStatsOf(r).total; }); });
          mutate((s) => { const d2 = curDevice(s); if (d2) d2.lastSync = hh + ':' + mm; });
          showToast('已从远程 DSH「' + dcur.name + '」同步 ' + tasks + ' 个子任务 · ' + sessions + ' 个会话');
        } }, '↻') : null,
        h('button', { type: 'button', className: 'expand', id: variant === 'float' ? 'addProjectBtn' : 'addProjectBtnRp', title: '新建工作区', 'aria-label': '新建工作区', onClick: addProject }, ProtoProjectAdd()),
        variant === 'float'
          ? h('button', {
              type: 'button', className: 'expand' + (props.maximized ? ' is-on' : ''), id: 'ftMaximize',
              title: props.maximized ? '还原待办浮窗' : '放大待办浮窗',
              'aria-label': props.maximized ? '还原待办浮窗' : '放大待办浮窗',
              'aria-pressed': !!props.maximized, 'data-dsh-todo-maximize': '',
              onClick: props.onToggleMaximize || undefined
            }, props.maximized ? h(FloatExitFullscreenGlyph) : h(FloatFullscreenGlyph))
          : null,
        variant === 'float'
          ? h('button', { type: 'button', className: 'expand', id: 'ftExpandAll', title: '展开完整侧边栏', 'aria-label': '展开完整侧边栏', onClick: openInSidebar }, h(PanelLeftGlyph))
          : h('button', { type: 'button', className: 'expand', id: 'rpCollapseBtn', title: '收起侧边栏', 'aria-label': '收起侧边栏', onClick: collapseSidebar }, h(PanelLeftGlyph))
      );
      const protoHead = h('div', { className: 'fc-head' }, devSwitch, h('span', { className: 'sp' }), headActions);

      // ---------------------------------------------------------------- dialogs
      const dialogList = [];
      if (iconDialog) {
        dialogList.push(h(WorkspaceIconDialog, {
          key: 'ws-icon', deviceId: iconDialog.deviceId, projectId: iconDialog.projectId, t,
          onClose: () => setIconDialog(null), onToast: showToast
        }));
      }

      if (convNode) {
        const msgs = Array.isArray(convNode.conv) ? convNode.conv : [];
        const subs = leavesOf(convNode);
        dialogList.push(h('div', { key: 'conv', id: 'detailModal', className: 'modal-mask open' + (variant !== 'float' && variant !== 'page' ? ' inpanel' : ''), onClick: (e) => { if (e.target === e.currentTarget) closeConv(); } },
          h('div', { className: 'modal conv-modal', role: 'dialog', 'aria-modal': 'true' },
            h('div', { className: 'modal-head' },
              h('span', { className: 'ttl', id: 'detailTitle' }, convNode.title || convNode.name || convNode.t || '任务对话'),
              h('button', { type: 'button', className: 'open-origin', id: 'openOriginBtn', title: '打开原会话', onClick: openOriginalSession },
                h('svg', { viewBox: '0 0 24 24', fill: 'none' }, h('path', { d: 'M14 4h6v6M20 4l-9 9M10 5H5v14h14v-5', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' })),
                h('span', null, '打开原会话')
              ),
              h('button', { type: 'button', className: 'close', id: 'detailClose', title: '关闭', onClick: closeConv }, '×')
            ),
            h('div', { className: 'conv-body', id: 'convBody', ref: (el) => { if (el) { try { el.scrollTop = el.scrollHeight; } catch { /* ignore */ } } } },
              msgs.length ? msgs.map((m, i) => h('div', { key: i, className: 'conv-msg ' + (m.role === 'user' ? 'user' : 'assistant') }, h('div', { className: 'bubble' }, m.text)))
                : h('div', { className: 'conv-empty' }, t('convEmpty'))
            ),
            h('div', { className: 'conv-composer' },
              h('textarea', {
                id: 'convInput', value: convText, placeholder: t('convPlaceholder'),
                onChange: onConvInput,
                onBlur: () => { clearTimeout(draftTimer.current); saveDraft(true); },
                onKeyDown: (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); sendConv(); } }
              }),
              h('div', { className: 'conv-bar' },
                h('span', { className: 'conv-hint', id: 'convHint' }, convHint),
                h('span', { className: 'sp' }),
                h('button', { type: 'button', className: 'conv-btn', id: 'saveDraftBtn', title: '保存草稿', onClick: () => { clearTimeout(draftTimer.current); saveDraft(true); } }, t('convDraft')),
                h('button', { type: 'button', className: 'conv-btn primary', id: 'sendBtn', title: '发送', onClick: sendConv }, t('convSend'))
              )
            ),
            h('div', { className: 'conv-subs' },
              h('div', { className: 'conv-subs-title' }, t('convSubs')),
              h('div', { className: 'conv-subs-list', id: 'convSubs' },
                subs.length ? subs.map((s, i) => h('div', { key: s.id, className: 'conv-sub' + (s.done ? ' done' : ''), 'data-i': i },
                  h('span', { className: 'tick', onClick: () => toggleDone(s.id) }, ProtoTick()),
                  h('span', {
                    className: 'stxt', contentEditable: true, suppressContentEditableWarning: true, spellcheck: false, 'data-i': i,
                    onKeyDown: (e) => {
                      if (e.key !== 'Enter') return;
                      e.preventDefault();
                      const v = (e.currentTarget.textContent || '').trim();
                      const newObj = { id: newId(), title: '新子任务', titleSource: 'user', done: false, open: true, prio: 0, subs: [] };
                      mutate((stx) => {
                        const r = locateAcross(stx, s.id); if (!r) return;
                        if (v && v !== r.node.title) { r.node.title = v; r.node.titleSource = 'user'; }
                        r.loc.arr.splice(r.loc.index + 1, 0, newObj);
                      });
                    },
                    onBlur: (e) => { const v = (e.currentTarget.textContent || '').trim(); if (v) mutate((stx) => { const r = locateAcross(stx, s.id); if (r && v !== r.node.title) { r.node.title = v; r.node.titleSource = 'user'; } }); }
                  }, s.title || '')
                )) : h('div', { className: 'conv-empty', style: { padding: '4px 0' } }, '暂无子任务')
              ),
              h('button', { type: 'button', className: 'conv-add', id: 'convAddSub', onClick: () => {
                const newObj = { id: newId(), title: '新子任务', titleSource: 'user', done: false, open: true, prio: 0, subs: [] };
                mutate((stx) => { const r = locateAcross(stx, convId); if (r) { r.node.subs = Array.isArray(r.node.subs) ? r.node.subs : []; r.node.subs.push(newObj); } });
              } }, '＋ 添加子任务')
            )
          )
        ));
      }

      if (remindNode) {
        const rep = remindNode.remindRepeat || 'none';
        const days = Array.isArray(remindNode.remindDays) ? remindNode.remindDays : [];
        const inpanel = variant !== 'float' && variant !== 'page';
        dialogList.push(h('div', { key: 'remind', id: 'remindDialog', className: 'modal-mask open' + (inpanel ? ' inpanel' : ''), onClick: (e) => { if (e.target === e.currentTarget) closeRemind(); } },
          h('div', { className: 'modal remind-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': '设置任务提醒' },
            h('div', { className: 'modal-head' },
              h('span', { className: 'ttl' }, t('remind')),
              h('button', { type: 'button', className: 'close', id: 'remindClose', title: '关闭', onClick: closeRemind }, '×')
            ),
            h('div', { className: 'remind-body' },
              h('div', { className: 'remind-task', id: 'remindTaskTitle' }, remindNode.title || remindNode.name || remindNode.t || '任务'),
              h('div', { className: 'remind-label' }, '提醒时间'),
              h('div', { className: 'remind-presets' },
                [5, 30, 60].map((min) => h('button', { key: min, 'data-min': min, onClick: () => applyRemind(Date.now() + min * 60000) }, t('remindQuick' + min))),
                h('button', { key: 'tomorrow', 'data-when': 'tomorrow9', onClick: () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); applyRemind(d.getTime()); } }, t('remindTomorrow'))
              ),
              h('div', { className: 'remind-custom' },
                h('input', { type: 'datetime-local', id: 'remindAtInput', value: remindAtText, onChange: (e) => setRemindAtText(e.target.value) }),
                h('button', { type: 'button', id: 'remindSetBtn', onClick: () => {
                  const v = remindAtText;
                  if (!v) { setRemindState('请选择时间'); return; }
                  applyRemind(new Date(v).getTime());
                } }, '自定义')
              ),
              h('div', { className: 'remind-label', style: { marginTop: '10px' } }, '重复提醒'),
              h('div', { className: 'remind-repeat' },
                [['none', 'repeatNone'], ['daily', 'repeatDaily'], ['weekly', 'repeatWeekly'], ['monthly', 'repeatMonthly']].map(([rp, key]) => h('button', {
                  key: rp, type: 'button', 'data-rep': rp, className: rep === rp ? 'on' : '', onClick: () => setRepeat(rp)
                }, t(key)))
              ),
              rep === 'weekly' ? h('div', { className: 'remind-weekdays', id: 'remindWeekdays' },
                [1, 2, 3, 4, 5, 6, 0].map((d) => h('button', {
                  key: d, type: 'button', 'data-wd': d, className: days.includes(d) ? 'on' : '', onClick: () => toggleWeekday(d)
                }, t('wd' + d)))
              ) : null,
              h('div', { className: 'remind-state', id: 'remindState' }, remindState)
            ),
            h('div', { className: 'remind-foot' },
              remindNode.remindAt ? h('button', { type: 'button', className: 'conv-btn', id: 'remindClear', onClick: clearRemind }, t('remindClear')) : null,
              h('span', { className: 'sp' }),
              h('button', { type: 'button', className: 'conv-btn primary', id: 'remindDone', onClick: closeRemind }, '完成')
            )
          )
        ));
      }

      const alertLoc = alertId ? locateAcross(state, alertId) : null;
      const alertNode = alertLoc ? alertLoc.node : null;
      if (alertNode) {
        const inpanel = variant !== 'float' && variant !== 'page';
        const rep = alertNode.remindRepeat || 'none';
        const progress = progressTextOf(alertId);
        dialogList.push(h('div', { key: 'alert', id: 'remindAlert', className: 'modal-mask open' + (inpanel ? ' inpanel' : ''), onClick: (e) => { if (e.target === e.currentTarget) ackRemind(); } },
          h('div', { className: 'modal remind-alert-modal', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': '任务提醒' },
            h('div', { className: 'ra-head' },
              h('span', { className: 'ra-bell' }, ProtoBellBig()),
              h('span', { className: 'ra-title' }, '任务提醒'),
              h('span', { className: 'ra-time', id: 'raTime' }, fmtRemind(Date.now()))
            ),
            h('div', { className: 'ra-task', id: 'raTask' }, alertNode.title || alertNode.name || alertNode.t || '任务'),
            h('div', { className: 'ra-sub', id: 'raSub' }, progress + (rep !== 'none' ? ' · ' + REPEAT_LABEL[rep] + '重复' : '')),
            h('div', { className: 'ra-actions' },
              h('button', { type: 'button', className: 'conv-btn', id: 'raSnooze', onClick: snoozeRemind }, t('remindSnooze')),
              h('button', { type: 'button', className: 'conv-btn primary', id: 'raOk', onClick: ackRemind }, t('remindOk'))
            )
          )
        ));
      }

      if (clearOpen) {
        const inpanel = variant !== 'float' && variant !== 'page';
        dialogList.push(h('div', { key: 'clear', id: 'clearTrashDialog', className: 'modal-mask open' + (inpanel ? ' inpanel' : ''), onClick: (e) => { if (e.target === e.currentTarget) setClearOpen(false); } },
          h('div', { className: 'modal confirm-modal', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': '清空回收站' },
            h('div', { className: 'modal-head' },
              h('span', { className: 'ttl' }, t('clearTrash')),
              h('button', { type: 'button', className: 'close', id: 'clearTrashCancelX', title: '关闭', onClick: () => setClearOpen(false) }, '×')
            ),
            h('div', { className: 'confirm-body' },
              h('div', { className: 'confirm-ico' }, ProtoBroom()),
              h('div', { className: 'confirm-title' }, '确定清空回收站吗？'),
              h('div', { className: 'confirm-desc' }, '回收站内的 ', h('b', { id: 'clearTrashCount' }, String(trashList.length)), ' 个任务将被永久删除，', h('b', null, '清空后无法恢复'), '。')
            ),
            h('div', { className: 'confirm-foot' },
              h('button', { type: 'button', className: 'conv-btn', id: 'clearTrashCancel', onClick: () => setClearOpen(false) }, '取消'),
              h('button', { type: 'button', className: 'conv-btn danger', id: 'clearTrashConfirm', onClick: () => {
                mutate((s) => { const p = curProject(s); if (p) p.trash.length = 0; });
                setUndo(null);
                setClearOpen(false);
                showToast('回收站已清空，任务无法恢复');
              } }, '清空')
            )
          )
        ));
      }

      const hintEl = (dragView && dragView.targetId) ? (() => {
        const rx = locateAcross(state, dragView.targetId);
        const name = rx && rx.node ? (rx.node.title || '任务') : '任务';
        const text = dragView.zone === 'inside' ? t('hintInside', { name }) : dragView.zone === 'before' ? t('hintBefore', { name }) : t('hintAfter', { name });
        const maxW = 360;
        const left = Math.max(4, Math.min(window.innerWidth - maxW - 8, dragView.x + 14));
        const top = (dragView.y + 16 + 22 > window.innerHeight) ? dragView.y - 26 : dragView.y + 16;
        return h('div', { className: 'drag-hint', style: { display: 'block', left: left + 'px', top: top + 'px' } }, text);
      })() : null;

      dialogList.push(comingSoonDialogEl({ open: addDeviceOpen, onClose: () => setAddDeviceOpen(false), t }));

      const smartEl = smartHint ? h('div', { className: 'smart-hint', style: { left: smartHint.left + 'px', top: smartHint.top + 'px' } }, smartHint.text) : null;
      const tipEl = rmTip ? h('div', { className: 'rm-tip', style: { left: rmTip.left + 'px', top: rmTip.top + 'px' } }, rmTip.text) : null;
      const toastEl = h('div', { className: 'toast' + (toast ? ' show' : '') }, toast || '');
      const dialogsEl = dialogList;

      // page-only about / update footer (left-sidebar main page)
      let pageFooter = null;
      if (variant === 'page') {
        let updateBody = null;
        if (updateUi.phase === 'checking') updateBody = h('span', null, t('checking'));
        else if (updateUi.phase === 'result') {
          const kind = updateUi.kind;
          if (kind === 'local') updateBody = h('span', null, t('localInstall'));
          else if (kind === 'latest') updateBody = h('span', null, t('upToDate'));
          else if (kind === 'available') updateBody = h('span', null, t('foundUpdate', { v: updateUi.version && updateUi.version.version }));
          else if (kind === 'need-newer-dsh') updateBody = h('span', null, t('needNewerDsh', { v: updateUi.version && updateUi.version.version }));
          else if (kind === 'none-eligible') updateBody = h('span', null, t('noneEligible', { n: updateUi.count }));
          else updateBody = h('span', null, t('refused', { reason: updateUi.reason || '' }));
        }
        pageFooter = h('div', { className: 'dsh-todo-about' },
          h('div', { className: 'dsh-todo-about-row' },
            h('span', null, t('about')),
            h('span', null, t('version', { v: version })),
            h('button', { type: 'button', className: 'dsh-todo-btn', disabled: updateUi.phase === 'checking', onClick: runCheck }, t('checkUpdate'))
          ),
          updateBody,
          saveError ? h('span', null, t('saveFailed', { message: saveError })) : null
        );
      }

      if (variant === 'float') {
        return h('div', { className: 'dsh-todo-proto', ref: rootRef, 'data-dsh-todo-skin': skin, 'data-dsh-todo-skin-mode': skinMode, style: { colorScheme: skin } },
          h('style', null, PROTO_CSS), h('style', null, CSS),
          h('div', { className: 'float-card', id: 'floatTasks' },
            protoHead, protoWS, protoSummary,
            h('div', { className: 'float-list' }, protoActive, protoDone, protoTrash),
            undoEl
          ),
          dialogsEl, hintEl, smartEl, tipEl, toastEl
        );
      }
      // right sidebar tab + left-sidebar main page share the same panel DOM
      return h('div', { className: 'dsh-todo-proto ' + (variant === 'page' ? 'dsh-todo-proto-page' : 'dsh-todo-proto-panel'), ref: rootRef, 'data-dsh-todo-skin': skin, 'data-dsh-todo-skin-mode': skinMode, style: { colorScheme: skin } },
        h('style', null, PROTO_CSS), h('style', null, CSS),
        h('div', { className: 'right-panel', id: 'rightPanel' },
          h('div', { className: 'rp-head' }, protoHead, h('span', { className: 'close', id: 'panelClose', title: '关闭面板', role: 'button', onClick: collapseSidebar }, '×')),
          h('div', { className: 'rp-body' }, protoWS, protoSummary, protoActive, protoDone, protoTrash, undoEl, pageFooter),
          dialogsEl
        ),
        hintEl, smartEl, tipEl, toastEl
      );
    }

    // ---- official border-glow animation (ported verbatim from dsh-client-ui-session-panel) ----
    const GLOW_SPEED_PX_PER_SECOND = 48;
    const GLOW_MIN_DURATION_MS = 3600;
    const GLOW_MAX_DURATION_MS = 6750;
    const GLOW_ARC_SHARE = 0.3;
    const GLOW_MIN_ARC_LENGTH_PX = 30;
    const GLOW_HEAD_SHARE = 0.2;
    const GLOW_MIN_HEAD_PX = 6;
    const GLOW_MAX_HEAD_PX = 12;
    const GLOW_TAIL_MIN_RADIUS_RATIO = 0.92;
    const GLOW_TAIL_OPPOSITE_CLEARANCE_PX = 4;
    const GLOW_TAIL_LAG_RADIUS_RATIO = 0.72;
    const GLOW_TAIL_STEP_RATIO = 0.82;
    const GLOW_TAIL_FINAL_MERGE_RATIO = 0.35;
    const GLOW_TAIL_DECAY_SPAN = 0.92;
    const GLOW_TAIL_DECAY_EXPONENT = 1.5;
    const GLOW_TAIL_DECAY_SCALE = 0.92;
    const GLOW_TAIL_OPACITY_FIT_STEPS = 8;
    const GLOW_TAIL_MIN_OPACITY = 0.02;
    const CORNER_SEGMENTS = 3;
    const RESIZE_EPSILON_PX = 0.05;
    const FADE_FALLBACK_EXTRA_MS = 50;

    function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
    function wrapDistance(distance, perimeter) { return (distance % perimeter + perimeter) % perimeter; }

    function glowBeadSpecs(perimeter, minSide) {
      const totalLength = Math.max(30, perimeter * GLOW_ARC_SHARE);
      const headDiameter = clamp(totalLength * GLOW_HEAD_SHARE, GLOW_MIN_HEAD_PX, GLOW_MAX_HEAD_PX);
      const minTailRadius = headDiameter * GLOW_TAIL_MIN_RADIUS_RATIO;
      const maxTailRadius = Math.max(minTailRadius, minSide - GLOW_TAIL_OPPOSITE_CLEARANCE_PX);
      const tailSpan = totalLength - headDiameter;
      let previous = { lag: headDiameter, radius: minTailRadius, target: 1, opacity: 1 };
      const tails = [previous];
      const makeTail = (beadLag, beadRadius) => {
        const target = Math.pow(1 - clamp((beadLag - headDiameter) / tailSpan, 0, 1) * GLOW_TAIL_DECAY_SPAN, GLOW_TAIL_DECAY_EXPONENT) * GLOW_TAIL_DECAY_SCALE;
        return { lag: beadLag, radius: beadRadius, target, opacity: target };
      };
      let lag = headDiameter + minTailRadius * GLOW_TAIL_STEP_RATIO;
      while (true) {
        const radius = Math.min(maxTailRadius, Math.max(minTailRadius, lag * GLOW_TAIL_LAG_RADIUS_RATIO));
        if (lag + radius >= totalLength - 0.5) {
          const finalRadius = clamp(totalLength * (GLOW_TAIL_LAG_RADIUS_RATIO / 1.72), minTailRadius, maxTailRadius);
          const finalLag = totalLength - finalRadius;
          const cap = makeTail(finalLag, finalRadius);
          if (finalLag - previous.lag > finalRadius * GLOW_TAIL_FINAL_MERGE_RATIO) tails.push(cap);
          else { previous.lag = cap.lag; previous.radius = cap.radius; previous.target = cap.target; previous.opacity = cap.opacity; }
          break;
        }
        previous = makeTail(lag, radius);
        tails.push(previous);
        lag += radius * GLOW_TAIL_STEP_RATIO;
      }
      const backToFront = tails.slice().reverse();
      for (let iter = 0; iter < GLOW_TAIL_OPACITY_FIT_STEPS; iter += 1) {
        for (const [index, bead] of tails.entries()) {
          if (index === 0) continue;
          let alpha = 0;
          for (const other of backToFront) {
            const weight = Math.max(0, 1 - Math.abs(bead.lag - other.lag) / other.radius);
            if (weight > 0) alpha += other.opacity * weight * (1 - alpha);
          }
          bead.opacity = clamp(bead.opacity * (bead.target / alpha), GLOW_TAIL_MIN_OPACITY, 1);
        }
      }
      const specs = backToFront.map((bead) => ({ kind: 'tail', lag: bead.lag, diameter: bead.radius * 2, opacity: bead.opacity }));
      specs.push({ kind: 'head', lag: headDiameter / 2, diameter: headDiameter, opacity: 1 });
      return specs;
    }

    function buildGlowTrack(width, height, radius) {
      if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
      const r = Number.isFinite(radius) ? clamp(radius, 0, Math.min(width, height) / 2) : 0;
      const top = Math.max(0, width - 2 * r);
      const side = Math.max(0, height - 2 * r);
      const arc = Math.PI / 2 * r;
      const perimeter = 2 * top + 2 * side + 4 * arc;
      const keyframes = [];
      let distance = 0;
      const push = (x, y, at) => { keyframes.push({ offset: at / perimeter, transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)` }); };
      const pushArc = (cx, cy, startAngle, endAngle, isFinal = false) => {
        if (arc === 0) return;
        const limit = isFinal ? CORNER_SEGMENTS - 1 : CORNER_SEGMENTS;
        for (let step = 1; step <= limit; step += 1) {
          const fraction = step / CORNER_SEGMENTS;
          const angle = startAngle + (endAngle - startAngle) * fraction;
          push(cx + r * Math.cos(angle), cy + r * Math.sin(angle), distance + arc * fraction);
        }
        distance += arc;
      };
      push(r, 0, 0);
      if (top > 0) { distance += top; push(width - r, 0, distance); }
      pushArc(width - r, r, -Math.PI / 2, 0);
      if (side > 0) { distance += side; push(width, height - r, distance); }
      pushArc(width - r, height - r, 0, Math.PI / 2);
      if (top > 0) { distance += top; push(r, height, distance); }
      pushArc(r, height - r, Math.PI / 2, Math.PI);
      if (side > 0) { distance += side; if (arc > 0) push(0, r, distance); }
      pushArc(r, r, Math.PI, Math.PI * 1.5, true);
      keyframes.push({ offset: 1, transform: `translate3d(${r.toFixed(2)}px, 0.00px, 0)` });
      return { width, height, radius: r, top, side, arc, perimeter, duration: clamp(perimeter / GLOW_SPEED_PX_PER_SECOND * 1000, GLOW_MIN_DURATION_MS, GLOW_MAX_DURATION_MS), keyframes };
    }

    function remapGlowDistance(previous, distance, next) {
      const s = wrapDistance(distance, previous.perimeter);
      if (s < previous.top) return s / previous.top * next.top;
      let base = previous.top;
      if (s < base + previous.arc) return next.top + (s - base) / previous.arc * next.arc;
      base += previous.arc;
      if (s < base + previous.side) return next.top + next.arc + (s - base) / previous.side * next.side;
      base += previous.side;
      if (s < base + previous.arc) return next.top + next.arc + next.side + (s - base) / previous.arc * next.arc;
      base += previous.arc;
      if (s < base + previous.top) return next.top + 2 * next.arc + next.side + (s - base) / previous.top * next.top;
      base += previous.top;
      if (s < base + previous.arc) return 2 * next.top + 2 * next.arc + next.side + (s - base) / previous.arc * next.arc;
      base += previous.arc;
      if (s < base + previous.side) return 2 * next.top + 3 * next.arc + next.side + (s - base) / previous.side * next.side;
      base += previous.side;
      const fraction = previous.arc > 0 ? (s - base) / previous.arc : 0;
      return 2 * next.top + 3 * next.arc + 2 * next.side + fraction * next.arc;
    }

    function readTransitionDurationMs(element) {
      const match = /^\s*([0-9]*\.?[0-9]+)\s*(m?s)/.exec(getComputedStyle(element).transitionDuration);
      if (match === null) return 0;
      const value = Number(match[1]);
      return match[2] === 'ms' ? value : value * 1000;
    }

    function applyBeadSpec(element, spec, classes) {
      element.className = (spec.kind === 'head' ? classes.head : classes.tail) || '';
      const radius = spec.diameter / 2;
      element.style.width = `${spec.diameter.toFixed(2)}px`;
      element.style.margin = `${(-radius).toFixed(2)}px`;
      element.style.opacity = spec.opacity === 1 ? '' : spec.opacity.toFixed(3);
    }

    function createBorderGlowController(glow, track, beadClasses) {
      let entries = [];
      let currentTrack = null;
      let currentHeadLag = 0;
      let observer = null;
      let active = false;
      let clearFadeWait = null;
      const clearPendingFade = () => { if (clearFadeWait) clearFadeWait(); clearFadeWait = null; };
      const cancel = () => {
        clearPendingFade();
        for (const entry of entries) { entry.animation.cancel(); entry.element.remove(); }
        entries = [];
        if (observer) observer.disconnect();
        observer = null;
        track.removeAttribute('data-active');
        currentTrack = null;
        currentHeadLag = 0;
      };
      const sync = () => {
        const rect = glow.getBoundingClientRect();
        const radius = parseFloat(getComputedStyle(glow).borderTopLeftRadius) || 0;
        const next = buildGlowTrack(rect.width, rect.height, radius);
        if (next === null) return;
        if (currentTrack !== null && Math.abs(next.width - currentTrack.width) < RESIZE_EPSILON_PX && Math.abs(next.height - currentTrack.height) < RESIZE_EPSILON_PX && Math.abs(next.radius - currentTrack.radius) < RESIZE_EPSILON_PX) return;
        const specs = glowBeadSpecs(next.perimeter, Math.min(next.width, next.height));
        let tipDistance = 0;
        const headEntry = entries.at(-1);
        if (headEntry === undefined || currentTrack === null) {
          if (typeof track.animate !== 'function') return;
          track.setAttribute('data-active', '');
        } else {
          const oldTip = wrapDistance((typeof headEntry.animation.currentTime === 'number' ? headEntry.animation.currentTime : 0) % currentTrack.duration / currentTrack.duration * currentTrack.perimeter + currentHeadLag, currentTrack.perimeter);
          tipDistance = remapGlowDistance(currentTrack, oldTip, next);
        }
        for (const removed of entries.splice(specs.length)) { removed.animation.cancel(); removed.element.remove(); }
        const doc = track.ownerDocument;
        for (const [index, spec] of specs.entries()) {
          const beadTime = wrapDistance(tipDistance - spec.lag, next.perimeter) / next.perimeter * next.duration;
          const existing = entries[index];
          if (existing !== undefined) {
            applyBeadSpec(existing.element, spec, beadClasses);
            const effect = existing.animation.effect;
            effect.setKeyframes(next.keyframes);
            effect.updateTiming({ duration: next.duration });
            existing.animation.currentTime = beadTime;
          } else {
            const element = doc.createElement('span');
            applyBeadSpec(element, spec, beadClasses);
            track.append(element);
            const animation = element.animate(next.keyframes, { duration: next.duration, iterations: Infinity, easing: 'linear' });
            animation.currentTime = beadTime;
            if (!active) animation.pause();
            entries.push({ element, animation });
          }
          currentHeadLag = spec.lag;
        }
        currentTrack = next;
      };
      return {
        setActive(nextActive, immediate) {
          active = nextActive;
          clearPendingFade();
          if (nextActive) {
            for (const entry of entries) entry.animation.play();
            sync();
            if (observer === null && typeof ResizeObserver === 'function') { observer = new ResizeObserver(() => { sync(); }); observer.observe(glow); }
            return;
          }
          if (entries.length === 0) { cancel(); return; }
          const fadeMs = immediate ? 0 : readTransitionDurationMs(glow);
          if (fadeMs <= 0 || getComputedStyle(glow).opacity === '0') { cancel(); return; }
          for (const entry of entries) entry.animation.pause();
          const onTransitionEnd = (event) => { if (event.target === glow && event.propertyName === 'opacity' && !active) cancel(); };
          const timer = setTimeout(() => { if (!active) cancel(); }, fadeMs + FADE_FALLBACK_EXTRA_MS);
          glow.addEventListener('transitionend', onTransitionEnd);
          clearFadeWait = () => { glow.removeEventListener('transitionend', onTransitionEnd); clearTimeout(timer); };
        },
        dispose() { active = false; cancel(); }
      };
    }

    // Official Collapse: grid-template-columns 1fr ↔ 0fr (slides closed to the right and disappears).
    function TglCollapse({ shown, className, children }) {
      return h('span', {
        className: 'dsh-todo-tgl-collapse' + (className ? ' ' + className : ''),
        'data-collapsed': shown ? undefined : '',
        'aria-hidden': 'true'
      }, h('span', null, children));
    }

    // The workspace badge: the uploaded raster icon, or the workspace title's
    // first letter (the fallback when no icon was uploaded).
    function WorkspaceIconBadge({ icon, name }) {
      const src = sanitizeWorkspaceIcon(icon);
      return h('span', { className: 'dsh-todo-ws-icon', 'aria-hidden': 'true' },
        src
          ? h('img', { src, alt: '', draggable: false })
          : h('span', { className: 'dsh-todo-ws-icon-letter' }, workspaceIconLetter(name)));
    }

    // ------------------------------------------------------- workspace icon UI
    // Uploading resizes the picture through a 64×64 canvas (PNG data URL) and
    // stores it on project.icon, which is what the island reads. SVG is
    // rasterized locally too, so only png/jpeg/webp data URLs are persisted.
    const WORKSPACE_ICON_FILE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
    const WORKSPACE_ICON_MAX_BYTES = 4 * 1024 * 1024;
    const WORKSPACE_ICON_SIZE = 64;

    function workspaceIconFromImage(img) {
      const doc = typeof document !== 'undefined' ? document : null;
      if (!doc || typeof doc.createElement !== 'function') throw new Error('decode');
      const canvas = doc.createElement('canvas');
      if (!canvas || typeof canvas.getContext !== 'function') throw new Error('decode');
      const sw = Number(img && (img.naturalWidth || img.width)) || 0;
      const sh = Number(img && (img.naturalHeight || img.height)) || 0;
      if (!sw || !sh) throw new Error('decode');
      canvas.width = WORKSPACE_ICON_SIZE;
      canvas.height = WORKSPACE_ICON_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx || typeof ctx.drawImage !== 'function') throw new Error('decode');
      const scale = Math.max(WORKSPACE_ICON_SIZE / sw, WORKSPACE_ICON_SIZE / sh);
      const dw = sw * scale, dh = sh * scale;
      if (ctx.imageSmoothingEnabled !== undefined) ctx.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
      if (typeof ctx.clearRect === 'function') ctx.clearRect(0, 0, WORKSPACE_ICON_SIZE, WORKSPACE_ICON_SIZE);
      ctx.drawImage(img, (WORKSPACE_ICON_SIZE - dw) / 2, (WORKSPACE_ICON_SIZE - dh) / 2, dw, dh);
      const out = typeof canvas.toDataURL === 'function' ? canvas.toDataURL('image/png') : '';
      return sanitizeWorkspaceIcon(out);
    }

    function readWorkspaceIconFile(file) {
      return new Promise((resolve, reject) => {
        if (!file) { reject(new Error('type')); return; }
        const mime = String(file.type || '').toLowerCase();
        const byExt = /\.(?:png|jpe?g|webp|svg)$/i.test(String(file.name || ''));
        if (WORKSPACE_ICON_FILE_TYPES.indexOf(mime) < 0 && !byExt) { reject(new Error('type')); return; }
        if (Number(file.size) > WORKSPACE_ICON_MAX_BYTES) { reject(new Error('size')); return; }
        const Reader = typeof FileReader !== 'undefined' ? FileReader : null;
        const ImageCtor = typeof Image !== 'undefined' ? Image : null;
        if (!Reader || !ImageCtor) { reject(new Error('decode')); return; }
        const reader = new Reader();
        reader.onerror = () => reject(new Error('read'));
        reader.onload = () => {
          const img = new ImageCtor();
          img.onerror = () => reject(new Error('decode'));
          img.onload = () => {
            try {
              const out = workspaceIconFromImage(img);
              if (!out) reject(new Error('decode')); else resolve(out);
            } catch (err) { reject(err); }
          };
          img.src = String(reader.result || '');
        };
        reader.readAsDataURL(file);
      });
    }

    function workspaceIconErrorText(err, t) {
      const code = err && err.message;
      if (code === 'size') return t('wsIconTooLarge');
      if (code === 'type') return t('wsIconBadType');
      return t('wsIconBadFile');
    }

    function findWorkspaceById(st, deviceId, projectId) {
      for (const dev of (st && st.devices) || []) {
        if (!dev || dev.id !== deviceId) continue;
        for (const proj of dev.projects || []) if (proj && proj.id === projectId) return proj;
      }
      return null;
    }

    const WORKSPACE_ICON_CSS = `${WORKSPACE_ICON_BASE_CSS}
.dsh-todo-ws-icon-body{display:flex;flex-direction:column;min-width:0}
.dsh-todo-ws-icon-preview{display:flex;align-items:center;gap:12px;padding:12px;border-radius:12px;background:var(--dsw-alias-interactive-bg-hover);min-width:0}
.dsh-todo-ws-icon-preview>.dsh-todo-ws-icon{width:48px;height:48px;border-radius:12px;font-size:22px;line-height:48px;background:var(--dsw-alias-interactive-bg-active)}
.dsh-todo-ws-icon-preview-txt{display:flex;flex-direction:column;gap:2px;min-width:0}
.dsh-todo-ws-icon-preview-name{font-size:14px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-todo-ws-icon-preview-state{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.dsh-todo-ws-icon-hint{margin:10px 0 0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.dsh-todo-ws-icon-error{margin:8px 0 0;font-size:12px;line-height:18px;color:var(--dsw-alias-state-error-primary,#ec1313)}
.dsh-todo-ws-icon-pick{margin-top:12px}
.dsh-todo-proto .modal.ws-icon-modal{width:min(420px,100%)}
.dsh-todo-proto .ws-icon-modal-body{padding:16px 18px 0;display:flex;flex-direction:column}
.dsh-todo-proto .ws-icon-modal-body .dsh-todo-ws-icon-preview{background:var(--bg-active);color:var(--fg-secondary)}
.dsh-todo-proto .ws-icon-modal-body .dsh-todo-ws-icon-preview>.dsh-todo-ws-icon{background:var(--bg-card);color:var(--fg-secondary);border:1px solid var(--border-strong)}
.dsh-todo-proto .ws-icon-modal-body .dsh-todo-ws-icon-preview-name{color:var(--fg)}
.dsh-todo-proto .ws-icon-modal-body .dsh-todo-ws-icon-preview-state,
.dsh-todo-proto .ws-icon-modal-body .dsh-todo-ws-icon-hint{color:var(--fg-secondary)}
.dsh-todo-proto .ws-icon-modal-foot{display:flex;justify-content:flex-end;gap:8px;padding:12px 18px 16px;border-top:1px solid var(--border);margin-top:14px}`;

    // Opened by right-clicking a workspace tab (main page, float card and
    // right sidebar). Uses the official DSH Modal for focus trap / Escape /
    // mask semantics when it is available, with a matching local fallback.
    function WorkspaceIconDialog({ deviceId, projectId, t, onClose, onToast }) {
      const snap = useSyncExternalStore(subscribeStore, getSnap);
      const [error, setError] = useState('');
      const [busy, setBusy] = useState(false);
      const fileRef = useRef(null);
      const project = findWorkspaceById(snap.state, deviceId, projectId);
      const missing = !project;
      useEffect(() => { if (missing) onClose(); }, [missing]);
      if (missing) return null;

      const name = workspaceTitleOf(project, t) || '';
      const icon = sanitizeWorkspaceIcon(project.icon);
      const hasIcon = !!icon;

      const applyIcon = (nextIcon, message) => {
        mutateStore((s) => {
          const p = findWorkspaceById(s, deviceId, projectId);
          if (!p) return;
          if (nextIcon) p.icon = nextIcon; else delete p.icon;
        });
        if (onToast) onToast(message);
      };

      const pick = () => { if (fileRef.current && typeof fileRef.current.click === 'function') fileRef.current.click(); };
      const onFile = (event) => {
        const input = event.currentTarget || event.target;
        const file = input && input.files && input.files[0];
        if (input) { try { input.value = ''; } catch { /* ignore */ } }
        if (!file) return;
        setError('');
        setBusy(true);
        readWorkspaceIconFile(file).then((dataUrl) => {
          if (!dataUrl) throw new Error('decode');
          setBusy(false);
          applyIcon(dataUrl, t('wsIconUpdated', { name }));
        }).catch((err) => {
          setBusy(false);
          setError(workspaceIconErrorText(err, t));
        });
      };
      const onRemove = () => {
        setError('');
        applyIcon('', t('wsIconRemoved'));
      };

      const pickLabel = hasIcon ? t('wsIconReplace') : t('wsIconUpload');
      const pickBtn = UIButton
        ? h(UIButton, {
            variant: 'outline', size: 'sm', id: 'wsIconPickBtn', 'data-modal-autofocus': true,
            onClick: pick, disabled: busy
          }, pickLabel)
        : h('button', {
            type: 'button', id: 'wsIconPickBtn', className: 'conv-btn',
            onClick: pick, disabled: busy, 'data-modal-autofocus': true
          }, pickLabel);
      const removeBtn = hasIcon
        ? (UIButton
            ? h(UIButton, { variant: 'ghost', size: 'sm', id: 'wsIconRemoveBtn', onClick: onRemove }, t('wsIconRemove'))
            : h('button', { type: 'button', id: 'wsIconRemoveBtn', className: 'conv-btn', onClick: onRemove }, t('wsIconRemove')))
        : null;
      const doneBtn = UIButton
        ? h(UIButton, { variant: 'primary', size: 'sm', id: 'wsIconDoneBtn', onClick: onClose }, t('wsIconDone'))
        : h('button', { type: 'button', id: 'wsIconDoneBtn', className: 'conv-btn primary', onClick: onClose }, t('wsIconDone'));

      const body = h('div', { className: 'dsh-todo-ws-icon-body' },
        h('style', null, WORKSPACE_ICON_CSS),
        h('div', { className: 'dsh-todo-ws-icon-preview' },
          h(WorkspaceIconBadge, { icon, name }),
          h('div', { className: 'dsh-todo-ws-icon-preview-txt' },
            h('div', { className: 'dsh-todo-ws-icon-preview-name' }, name),
            h('div', { className: 'dsh-todo-ws-icon-preview-state' }, hasIcon ? t('wsIconCustom') : t('wsIconDefault')))),
        h('p', { className: 'dsh-todo-ws-icon-hint' }, t('wsIconHint')),
        error ? h('p', { className: 'dsh-todo-ws-icon-error', role: 'alert' }, error) : null,
        h('div', { className: 'dsh-todo-ws-icon-pick' },
          h('input', {
            ref: fileRef, type: 'file', accept: 'image/png,image/jpeg,image/webp,image/svg+xml',
            style: { display: 'none' }, onChange: onFile, 'aria-hidden': 'true', tabIndex: -1
          }),
          pickBtn));

      if (UIModal) {
        return h(UIModal, {
          open: true, onClose, title: t('wsIconTitle'), closeLabel: t('close'),
          description: t('wsIconDesc'), footer: [removeBtn, doneBtn].filter(Boolean)
        }, body);
      }
      return h('div', {
        className: 'modal-mask open',
        onClick: (e) => { if (e.target === e.currentTarget) onClose(); }
      }, h('div', {
        className: 'modal ws-icon-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('wsIconTitle'),
        onKeyDown: (e) => { if (e.key === 'Escape') { if (e.stopPropagation) e.stopPropagation(); onClose(); } }
      },
        h('div', { className: 'modal-head' },
          h('span', { className: 'ttl' }, t('wsIconTitle')),
          h('button', { type: 'button', className: 'close', title: t('close'), 'aria-label': t('close'), onClick: onClose }, '×')),
        h('div', { className: 'ws-icon-modal-body' }, body),
        h('div', { className: 'ws-icon-modal-foot' }, removeBtn, doneBtn)));
    }

    // ------------------------------------------------------------------ header
    // ------------------------------------------------ workspace island hover card
    // Native-first check (DSH 0.3.0-rc.4): `@deepseek-ai/dsh-client-ui-primitives`
    // exports HoverCard, Modal, Checkbox, Button, Tooltip and StateDot. Task
    // title clicks reuse the existing `openAiConv(node)` entry point (the same
    // official AI conversation dialog the Todo float window opens). Official
    // Checkbox and StateDot are used for the rows (with token-matching local
    // fallbacks when the primitives are unavailable). Official `HoverCard` cannot satisfy the
    // approved placement: `variant="preview"` sizes itself to
    // `widthAnchorRef.width - 48` at `left = bounds.left + 24`, and `inline`
    // caps at 300px on the anchor's left edge; neither can place a fixed 330px
    // card that follows the pointer with viewport-edge clamping. The fallback below copies the official
    // HoverCard behavior and material from HoverCard.tsx, HoverCard.module.css
    // (.card/.preview) and pointer-grace.ts: 500ms dwell, 180ms pointer grace,
    // Escape dismissal, 100ms opacity fade, --dsw-radius-lg,
    // --dsw-elevation-panel and --dsw-alias-bg-layer-1.
    const ISLAND_HOVER_OPEN_DELAY_MS = 500;
    const ISLAND_HOVER_GRACE_MS = 180;
    const ISLAND_HOVER_CARD_WIDTH = 330;
    const ISLAND_HOVER_MAX_HEIGHT = 420;
    const ISLAND_HOVER_PREVIEW_FADE_MS = 100;

    const ISLAND_HOVER_CSS = `
.dsh-todo-hc{position:fixed;z-index:100;box-sizing:border-box;display:flex;flex-direction:column;max-height:420px;padding:0;overflow:hidden;border:0;border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-elevation-panel);opacity:1;transition:opacity var(--dsh-hover-preview-fade,100ms) linear;-webkit-app-region:no-drag}
.dsh-todo-hc::before{content:"";position:absolute;top:-8px;left:0;right:0;height:8px;background:transparent}
@media(prefers-reduced-motion:reduce){.dsh-todo-hc{transition:none}}
.dsh-todo-hc-head{display:flex;align-items:center;gap:8px;padding:12px 14px 9px;border-bottom:.5px solid var(--dsw-alias-border-l3);flex:none}
.dsh-todo-hc-head .dsh-todo-ws-icon{width:20px;height:20px;font-size:10px;border-radius:var(--dsw-radius-xs)}
.dsh-todo-hc-wsname{font-size:12.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
.dsh-todo-hc-count{font-size:10.5px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;font-variant-numeric:tabular-nums}
.dsh-todo-hc-sub{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 14px;font-size:10.5px;color:var(--dsw-alias-label-tertiary);background:var(--dsw-alias-bg-module-platform);flex:none;white-space:nowrap}
.dsh-todo-hc-list{flex:1;overflow:auto;padding:6px 8px}
.dsh-todo-hc-row{display:flex;align-items:center;gap:9px;min-height:38px;padding:6px 8px;border-radius:var(--dsw-radius-sm);font-size:12.5px;line-height:18px}
@media(hover:hover){.dsh-todo-hc-row:hover{background:var(--dsw-alias-interactive-bg-hover)}}
.dsh-todo-hc-dot{flex:none}
.dsh-todo-hc-dot-fallback{flex:none;width:7px;height:7px;border-radius:50%;background:currentColor}
.dsh-todo-hc-dot[data-status="running"],.dsh-todo-hc-dot-fallback[data-status="running"]{color:var(--dsw-alias-state-idle-primary)}
.dsh-todo-hc-dot[data-status="attention"],.dsh-todo-hc-dot-fallback[data-status="attention"]{color:var(--dsw-alias-state-warn-primary)}
.dsh-todo-hc-dot[data-status="failed"],.dsh-todo-hc-dot-fallback[data-status="failed"]{color:var(--dsw-alias-state-error-primary)}
.dsh-todo-hc-dot[data-status="done"],.dsh-todo-hc-dot-fallback[data-status="done"]{color:var(--dsw-alias-state-success-primary)}
.dsh-todo-hc-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer;text-align:left;border:0;background:transparent;padding:0;font-size:12px;color:inherit}
.dsh-todo-hc-title:hover{text-decoration:underline;text-underline-offset:2px}
.dsh-todo-hc-title:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dsh-todo-hc-row.done .dsh-todo-hc-title{text-decoration:line-through;color:var(--dsw-alias-label-tertiary)}
.dsh-todo-hc-chk{position:relative;flex:none}
.dsh-todo-hc-chk>span:last-child{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.dsh-todo-hc-chk-native{appearance:none;box-sizing:border-box;flex:0 0 auto;width:16px;height:16px;margin:0;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-xs);background:var(--dsw-alias-bg-layer-1);cursor:pointer;display:inline-grid;place-content:center;padding:0}
.dsh-todo-hc-chk-native:checked{border-color:var(--dsw-alias-button-primary-fill);background:var(--dsw-alias-button-primary-fill)}
.dsh-todo-hc-chk-native:checked::after{content:"";width:8px;height:5px;border-left:1.6px solid var(--dsw-alias-label-primary-foreground);border-bottom:1.6px solid var(--dsw-alias-label-primary-foreground);transform:rotate(-45deg) translate(1px,-1px)}
.dsh-todo-hc-chk-native:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dsh-todo-hc-foot{padding:8px 14px;border-top:.5px solid var(--dsw-alias-border-l3);font-size:10.5px;color:var(--dsw-alias-label-tertiary);line-height:1.5;flex:none}
.dsh-todo-hc-donehead{font-size:10.5px;color:var(--dsw-alias-label-tertiary);padding:8px 8px 2px}
.dsh-todo-hc-empty{padding:24px 14px;text-align:center;font-size:12px;color:var(--dsw-alias-label-tertiary)}
`;

    const islandHover = { snap: Object.freeze({ key: '', anchor: null, pointer: null, frozen: false }), listeners: new Set() };
    let islandHoverPointer = null;
    let islandHoverRaf = 0;
    let islandHoverPending = null;
    function getIslandHover() { return islandHover.snap; }
    function subscribeIslandHover(fn) { islandHover.listeners.add(fn); return () => islandHover.listeners.delete(fn); }
    function setIslandHover(next) {
      const cur = islandHover.snap;
      const pointer = next.pointer || null;
      const frozen = !!next.frozen;
      if (cur.key === next.key && cur.anchor === (next.anchor || null)
        && cur.pointer === pointer && cur.frozen === frozen) return;
      islandHover.snap = Object.freeze({ key: next.key, anchor: next.anchor || null, pointer, frozen });
      islandHover.listeners.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
    }
    /** Throttled pointer tracking (one rAF per frame); frozen cards ignore moves. */
    function trackIslandHoverPointer(x, y, immediate = false) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      islandHoverPointer = { x, y };
      const cur = islandHover.snap;
      if (!cur.key || cur.frozen) return;
      if (cur.pointer && cur.pointer.x === x && cur.pointer.y === y) return;
      islandHoverPending = { x, y };
      const apply = () => {
        islandHoverRaf = 0;
        const p = islandHoverPending;
        islandHoverPending = null;
        if (!p) return;
        const s = islandHover.snap;
        if (!s.key || s.frozen) return;
        setIslandHover({ key: s.key, anchor: s.anchor, pointer: { x: p.x, y: p.y }, frozen: false });
      };
      if (immediate || typeof requestAnimationFrame !== 'function') apply();
      else if (!islandHoverRaf) islandHoverRaf = requestAnimationFrame(apply);
    }
    function resumeIslandHoverPointer(key, anchor) {
      const s = islandHover.snap;
      if (s.key === key && s.frozen) setIslandHover({ key, anchor, pointer: s.pointer, frozen: false });
    }
    let islandHoverOpenTimer = null;
    let islandHoverCloseTimer = null;
    function clearIslandHoverTimers() {
      if (islandHoverOpenTimer !== null) { clearTimeout(islandHoverOpenTimer); islandHoverOpenTimer = null; }
      if (islandHoverCloseTimer !== null) { clearTimeout(islandHoverCloseTimer); islandHoverCloseTimer = null; }
    }
    function scheduleIslandHover(key, anchor, delay = ISLAND_HOVER_OPEN_DELAY_MS, pointer = null) {
      clearIslandHoverTimers();
      if (!key) return;
      if (delay <= 0) { setIslandHover({ key, anchor, pointer: pointer || islandHoverPointer, frozen: false }); return; }
      islandHoverOpenTimer = setTimeout(() => {
        islandHoverOpenTimer = null;
        setIslandHover({ key, anchor, pointer: islandHoverPointer, frozen: false });
      }, delay);
    }
    function cancelIslandHover() {
      clearIslandHoverTimers();
      if (!islandHover.snap.key) return;
      islandHoverCloseTimer = setTimeout(() => {
        islandHoverCloseTimer = null;
        setIslandHover({ key: '', anchor: null, pointer: null, frozen: false });
      }, ISLAND_HOVER_GRACE_MS);
    }
    function dismissIslandHover() {
      clearIslandHoverTimers();
      if (islandHoverRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(islandHoverRaf);
      islandHoverRaf = 0;
      islandHoverPending = null;
      setIslandHover({ key: '', anchor: null, pointer: null, frozen: false });
    }
    /** Freeze the current coordinates once the pointer enters the card (or focus moves into it). */
    function keepIslandHover() {
      clearIslandHoverTimers();
      const s = islandHover.snap;
      if (s.key && !s.frozen) setIslandHover({ key: s.key, anchor: s.anchor, pointer: s.pointer, frozen: true });
    }

    const justDoneIsland = { ids: Object.freeze({}), listeners: new Set() };
    function getJustDoneIsland() { return justDoneIsland.ids; }
    function subscribeJustDoneIsland(fn) { justDoneIsland.listeners.add(fn); return () => justDoneIsland.listeners.delete(fn); }
    /** Persist a root's `done` flag through mutateStore and track this session's check-offs. */
    function toggleIslandTaskDone(id, done) {
      if (!id || !store.snap.state) return null;
      const next = mutateStore((s) => {
        const r = locateAcross(s, id);
        if (r) r.node.done = !!done;
      });
      const ids = Object.assign({}, justDoneIsland.ids);
      if (done) ids[id] = true; else delete ids[id];
      justDoneIsland.ids = Object.freeze(ids);
      justDoneIsland.listeners.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
      return next ? locateAcross(next, id) : null;
    }

    function islandStatusDotState(status) {
      if (status === 'running') return 'ongoing';
      if (status === 'attention') return 'warning';
      if (status === 'failed') return 'error';
      return 'done';
    }
    function IslandHoverOverlay({ ctx }) {
      const t = useLocaleTick(ctx);
      const hover = useSyncExternalStore(subscribeIslandHover, getIslandHover);
      const snap = useSyncExternalStore(subscribeStore, getSnap);
      const justDone = useSyncExternalStore(subscribeJustDoneIsland, getJustDoneIsland);
      const cardRef = useRef(null);
      const [measuredHeight, setMeasuredHeight] = useState(0);
      const state = snap.state ? withDevices(snap.state) : null;
      const key = hover.key || '';
      const rows = state && key ? onIslandTaskRowsOf(state, key, justDone) : { active: [], done: [] };
      let workspace = null;
      if (key && state) {
        for (const dev of state.devices || []) {
          for (const proj of dev.projects || []) {
            if (String(dev.id == null ? '' : dev.id) + '/' + String(proj.id == null ? '' : proj.id) === key) {
              workspace = { name: workspaceTitleOf(proj, t), icon: proj.icon };
              break;
            }
          }
          if (workspace) break;
        }
      }
      useEffect(() => {
        if (!key || typeof window === 'undefined' || typeof document === 'undefined') { setMeasuredHeight(0); return undefined; }
        const measure = () => {
          const el = cardRef.current;
          const h = el && typeof el.offsetHeight === 'number' ? el.offsetHeight : 0;
          const next = h > 0 ? Math.min(ISLAND_HOVER_MAX_HEIGHT, h) : 0;
          setMeasuredHeight((prev) => (prev === next ? prev : next));
        };
        measure();
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
        if (ro && cardRef.current) ro.observe(cardRef.current);
        window.addEventListener('resize', measure);
        return () => { if (ro) ro.disconnect(); window.removeEventListener('resize', measure); };
      }, [key, rows.active.length, rows.done.length]);
      useEffect(() => {
        if (typeof document === 'undefined') return undefined;
        const onKey = (e) => { if (e.key === 'Escape') dismissIslandHover(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
      }, []);
      const viewport = typeof window !== 'undefined'
        ? { width: window.innerWidth || 0, height: window.innerHeight || 0 }
        : { width: 0, height: 0 };
      const placement = key && workspace
        ? islandHoverPlacementOf(hover.pointer, viewport, ISLAND_HOVER_CARD_WIDTH, measuredHeight || ISLAND_HOVER_MAX_HEIGHT)
        : null;

      const renderRow = (root, isDone) => {
        const title = root.title || t('untitled');
        const status = dshStatus.snap[root.sessionId] || '';
        const chkLabel = isDone ? t('hoverUncheckTask', { title }) : t('hoverMarkDoneTask', { title });
        return h('div', { key: root.id, className: 'dsh-todo-hc-row' + (isDone ? ' done' : ''), 'data-task-id': root.id },
          !isDone ? (UIStateDot
            ? h(UIStateDot, { state: islandStatusDotState(status), className: 'dsh-todo-hc-dot', 'data-status': status })
            : h('span', { className: 'dsh-todo-hc-dot-fallback', 'data-status': status, 'aria-hidden': true })) : null,
          h('button', { type: 'button', className: 'dsh-todo-hc-title',
            title: t('hoverTitleHint'),
            onClick: () => { dismissIslandHover(); openAiConv(root); } }, title),
          UICheckbox
            ? h(UICheckbox, { checked: isDone, onChange: (next) => toggleIslandTaskDone(root.id, next), label: chkLabel, className: 'dsh-todo-hc-chk' })
            : h('input', { type: 'checkbox', className: 'dsh-todo-hc-chk-native', checked: isDone, 'aria-label': chkLabel,
                onChange: (e) => toggleIslandTaskDone(root.id, e.target.checked) })
        );
      };
      const card = key && workspace && placement
        ? h('div', {
            className: 'dsh-todo-hc', role: 'region', 'aria-label': t('hoverCardLabel'),
            ref: cardRef,
            'data-dsh-todo-hover-card': key,
            style: { left: placement.left + 'px', top: placement.top + 'px', width: placement.width + 'px',
              '--dsh-hover-preview-fade': ISLAND_HOVER_PREVIEW_FADE_MS + 'ms' },
            onPointerEnter: keepIslandHover, onPointerLeave: cancelIslandHover,
            onFocus: keepIslandHover,
            onBlur: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) cancelIslandHover(); }
          },
            h('div', { className: 'dsh-todo-hc-head' },
              h(WorkspaceIconBadge, { icon: workspace.icon, name: workspace.name }),
              h('span', { className: 'dsh-todo-hc-wsname', title: workspace.name }, workspace.name),
              h('span', { className: 'dsh-todo-hc-count' },
                t('hoverIslandCount', { active: rows.active.length, total: rows.active.length + rows.done.length }))),
            h('div', { className: 'dsh-todo-hc-sub' },
              h('span', null, t('hoverScopeHint')), h('span', null, t('hoverActionHint'))),
            h('div', { className: 'dsh-todo-hc-list' },
              rows.active.length === 0
                ? h('div', { className: 'dsh-todo-hc-empty' }, t('hoverEmpty')) : null,
              rows.active.map((root) => renderRow(root, false)),
              rows.done.length ? h('div', { className: 'dsh-todo-hc-donehead' },
                t('hoverJustDone', { count: rows.done.length })) : null,
              rows.done.map((root) => renderRow(root, true))),
            h('div', { className: 'dsh-todo-hc-foot' }, t('hoverCoexistHint')))
        : null;
      return h(React.Fragment, null,
        h('style', null, ISLAND_HOVER_CSS),
        createPortal && typeof document !== 'undefined' ? createPortal(card, document.body) : card
      );
    }

    // Modeled on the official SessionPanelToggle (dsh-client-ui-session-panel):
    // the same primitive Button size="sm" + Tooltip, aria-expanded, glyph + name + count,
    // and the hairline glow ring when there is pending activity.
    function TodoHeaderButton(props) {
      const ctx = props.ctx;
      const t = useLocaleTick(ctx);
      const shown = useSyncExternalStore(subscribeFloat, getFloatOpen);
      const snap = useSyncExternalStore(subscribeStore, getSnap);
      const state = snap.state ? withDevices(snap.state) : null;
      const titleTitles = useSyncExternalStore(subscribeIslandTitles, getIslandTitles);
      // The island shows one `工作区名 N` part per workspace that has any DSH
      // status, where N is that workspace's total count of status-bearing tasks.
      const summary = state ? islandSummaryOf(state, t) : null;
      const parts = summary ? summary.workspaces : [];
      const hasPending = parts.some((p) => p.count > 0);
      const islandSig = parts.map((p) => p.key + ':' + p.count).join('|');
      useEffect(() => { syncIslandTitles(parts); }, [islandSig]);
      // The top-right button only mirrors and toggles the floating window;
      // DSH's right sidebar has its own native toggle and is never affected.
      const active = shown;
      const label = t('title');
      const onClick = (e) => { if (e && e.stopPropagation) e.stopPropagation(); toggleFloat(); };

      const glowRef = useRef(null);
      const trackRef = useRef(null);
      const glowController = useRef(null);
      useEffect(() => {
        const glow = glowRef.current;
        const track = trackRef.current;
        if (!glow || !track) return undefined;
        const controller = createBorderGlowController(glow, track, {
          head: 'dsh-todo-tgl-bead-head', tail: 'dsh-todo-tgl-bead-tail'
        });
        glowController.current = controller;
        return () => { controller.dispose(); glowController.current = null; };
      }, []);
      useEffect(() => {
        let reduced = false;
        try { reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch { /* ignore */ }
        if (glowController.current) glowController.current.setActive(hasPending && !reduced, reduced);
      }, [hasPending]);

      // Island parts lead so they never come between the glyph and 待办.
      // The label keeps the official island's 5px gap after the 16px icon.
      const children = [];
      for (const part of parts) {
        // If the count just grew, show the title on this very render (the
        // effect below records the 3s deadline right after commit) so a new
        // task never flashes a collapsed title for a frame.
        const titleShown = (titleTitles.until[part.key] || 0) > Date.now()
          || part.count > (titleTitles.counts[part.key] || 0);
        children.push(h('span', {
          key: 'ws-' + part.key,
          className: 'dsh-todo-tgl-part dsh-todo-tgl-ws',
          'data-island-key': part.key,
          tabIndex: 0,
          role: 'button',
          'aria-label': t('hoverIslandLabel', { name: part.name, count: part.count }),
          onPointerEnter: (e) => {
            if (e && e.pointerType === 'touch') return;
            if (e && Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
              trackIslandHoverPointer(e.clientX, e.clientY, true);
            }
            resumeIslandHoverPointer(part.key, e.currentTarget);
            scheduleIslandHover(part.key, e.currentTarget);
          },
          onPointerMove: (e) => {
            if (!e || e.pointerType === 'touch') return;
            trackIslandHoverPointer(e.clientX, e.clientY);
          },
          onPointerLeave: () => cancelIslandHover(),
          onFocus: (e) => {
            const r = e && e.currentTarget && typeof e.currentTarget.getBoundingClientRect === 'function'
              ? e.currentTarget.getBoundingClientRect() : null;
            scheduleIslandHover(part.key, e.currentTarget, 0, r ? { x: r.right, y: r.bottom } : islandHoverPointer);
          },
          onBlur: () => cancelIslandHover()
        },
          h('span', { className: 'dsh-todo-tgl-ws-row' },
            h(WorkspaceIconBadge, { icon: part.icon, name: part.name }),
            h(TglCollapse, { className: 'dsh-todo-tgl-ws-title', shown: titleShown },
              h('span', { className: 'dsh-todo-tgl-ws-name', title: part.name }, part.name)),
            h('span', { className: 'dsh-todo-tgl-count', 'aria-hidden': true, style: { '--digits': String(part.count).length } },
              h('span', null, String(part.count)))
          )
        ));
      }
      children.push(h('span', { key: 'glyph', className: 'dsh-todo-tgl-glyph' },
        UIFlatListIcon ? h(UIFlatListIcon, { size: 16 }) : h(TodoIcon, { size: 16 })));
      children.push(h('span', { key: 'name', className: 'dsh-todo-tgl-name' }, label));
      children.push(h('span', { key: 'glow', className: 'dsh-todo-tgl-glow', ref: glowRef, 'aria-hidden': true },
        h('span', { className: 'dsh-todo-tgl-track', ref: trackRef })));

      const a11yParts = parts.map((p) => p.name + ' ' + p.count).join(' · ');
      const rest = {
        id: 'todoToggle',
        className: 'dsh-todo-tgl-button dsh-todo-tgl-sm dsh-todo-tgl-ghost dsh-todo-tgl-trigger',
        'aria-label': label + (a11yParts ? ' · ' + a11yParts : ''),
        'aria-expanded': active,
        'aria-controls': active ? 'floatTasks' : undefined,
        'data-dsh-todo-toggle': '1',
        onClick
      };
      if (hasPending) rest['data-running'] = '';
      const btn = UIButton
        ? h(UIButton, Object.assign({ variant: 'ghost', size: 'sm' }, rest), ...children)
        : h('button', Object.assign({ type: 'button' }, rest), ...children);
      const wrapped = UITooltip
        ? h(UITooltip, { label: '开关待办浮动窗口', side: 'bottom', delayMs: 500 }, btn)
        : btn;
      return h(React.Fragment, null, h('style', null, TOGGLE_CSS), wrapped);
    }

    /**
     * DSH hides `conversation.session.header.utilities` on blank/new sessions,
     * which would hide both the official SessionPanelToggle and our 待办 entry.
     * `conversation.header.leading` is the official root-scoped seat that stays
     * mounted there; this component portals the same 待办 toggle into the hero
     * header's official `[data-conversation-header-corner]` seat so it sits in
     * the same top-right position without shadowing any official control.
     */
    function BlankSessionTodoToggle({ ctx, useSessions }) {
      const main = useSessions ? useSessions((s) => {
        const byId = (s && s.byId) || {};
        return Object.values(byId).find((row) => row && (row.retainedBy && row.retainedBy.mainView || 0) > 0) || null;
      }) : null;
      const blank = !main || main.blank === true;
      const [corner, setCorner] = useState(null);
      useEffect(() => {
        if (!blank || !createPortal || typeof document === 'undefined') return undefined;
        const find = () => {
          const root = document.querySelector && document.querySelector('[data-phase="hero"] [data-conversation-header-corner]');
          const el = root || (document.querySelector && document.querySelector('[data-conversation-header-corner]'));
          if (el) setCorner((prev) => (prev === el ? prev : el));
        };
        find();
        const obs = typeof MutationObserver === 'function' && document.body
          ? new MutationObserver(find) : null;
        if (obs) obs.observe(document.body, { childList: true, subtree: true });
        const timer = setInterval(find, 1000);
        return () => { if (obs) obs.disconnect(); clearInterval(timer); };
      }, [blank]);
      if (!blank || !corner || !createPortal) return null;
      return createPortal(
        h('span', { className: 'dsh-todo-blank-toggle', 'data-dsh-todo-blank-toggle': '1', style: { order: '-1', marginRight: '8px', display: 'inline-flex', alignItems: 'center' } },
          h(TodoHeaderButton, { ctx })),
        corner
      );
    }

    // ------------------------------------------------- conversation input dock
    // One session-scoped row above DSH's native composer (official
    // `conversation.input.dock` list slot). It shows the root task linked to
    // the current Session (`root.sessionId === sessionId`) with the same
    // count / ＋ / priority / reminder / delete / expand behaviour as the
    // task tree rows. The list is collapsed by default and expands in place.
    const DOCK_CSS = `
.dsh-todo-dock{box-sizing:border-box;flex:none;overflow:hidden;margin:0 auto;
  width:calc(100% - var(--dsh-composer-side-clearance,16px) - var(--dsh-composer-side-clearance,16px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px));
  max-width:calc(var(--dsh-composer-card-max-width,792px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px));
  border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-alias-bg-base,#fff);
  --dsw-elevation-stroke-color:transparent;
  box-shadow:var(--dsw-elevation-panel,0 3px 8px rgba(0,0,0,.03),0 0 16px rgba(0,0,0,.02));
  color:var(--dsw-alias-label-primary,#1d1d1f);font-family:var(--dsw-font-family,inherit);}
.dsh-todo-dock *{box-sizing:border-box}
.dsh-todo-dock button{font-family:inherit}
.dsh-todo-dock-head{display:flex;align-items:center;gap:8px;min-height:42px;padding:11px 14px 11px 6px;
  background-image:linear-gradient(var(--dsw-specific-bubble,#eef2ff),var(--dsw-specific-bubble,#eef2ff));background-repeat:no-repeat;
  background-size:var(--p,0%) 100%;
  transition:background-size var(--ds-transition-duration-slow,.3s) var(--ds-ease-in-out,cubic-bezier(.4,0,.2,1));}
.dsh-todo-dock-head.is-done .dsh-todo-dock-title{color:var(--dsw-alias-label-tertiary,#9aa0a8);text-decoration:line-through}
.dsh-todo-dock-caret{appearance:none;border:0;background:transparent;padding:0;width:19px;height:19px;margin:-4px;flex:none;display:grid;place-items:center;border-radius:5px;cursor:pointer;color:var(--dsw-alias-label-tertiary,#9aa0a8)}
.dsh-todo-dock-caret:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary,#1d1d1f)}
.dsh-todo-dock-caret svg{width:11px;height:11px;display:block;transition:transform .2s}
.dsh-todo-dock-caret[aria-expanded="true"] svg{transform:rotate(90deg)}
.dsh-todo-dock-check{appearance:none;width:16px;height:16px;border-radius:4px;border:1.5px solid var(--dsw-alias-border-l3,#d8d9dd);flex:none;display:grid;place-items:center;padding:0;background:transparent;cursor:pointer;color:transparent;transition:background .15s,border-color .15s}
.dsh-todo-dock-check svg{width:10px;height:10px;opacity:0;transform:scale(.6);transition:all .15s;display:block}
.dsh-todo-dock-check[aria-pressed="true"]{background:var(--dsw-alias-interactive-bg-active,#e2e4e7);border-color:transparent;color:var(--dsw-alias-bg-base,#fff)}
.dsh-todo-dock-check[aria-pressed="true"] svg{opacity:1;transform:scale(1)}
.dsh-todo-dock-head.p3 .dsh-todo-dock-check{border-color:var(--dsw-alias-state-error-primary,#ec1313)}
.dsh-todo-dock-head.p2 .dsh-todo-dock-check{border-color:var(--dsw-alias-state-warn-primary,#f59e0b)}
.dsh-todo-dock-head.p1 .dsh-todo-dock-check{border-color:var(--dsw-alias-brand-primary,#4176e6)}
.dsh-todo-dock-title{flex:1;min-width:0;font-size:12px;line-height:20px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsh-todo-dock-edit{flex:1;min-width:0;width:100%;font:inherit;font-size:12px;line-height:20px;font-weight:500;color:var(--dsw-alias-label-primary,#1d1d1f);background:var(--dsw-alias-bg-base,#fff);border:0;border-radius:4px;outline:2px solid var(--dsw-alias-brand-primary,#4176e6);outline-offset:0;padding:0 2px;margin:0}
.dsh-todo-dock-tools{display:inline-grid;align-items:center;justify-items:end;flex:none}
.dsh-todo-dock-tools>.dsh-todo-dock-icons,.dsh-todo-dock-tools>.dsh-todo-dock-count{grid-area:1/1}
.dsh-todo-dock-count{font-size:12px;line-height:20px;color:var(--dsw-alias-label-tertiary,#9aa0a8);font-variant-numeric:tabular-nums;pointer-events:none}
.dsh-todo-dock-icons{display:inline-flex;align-items:center;flex-wrap:nowrap;gap:0;opacity:0;transition:opacity .12s}
.dsh-todo-dock-head:hover .dsh-todo-dock-icons,.dsh-todo-dock-head:focus-within .dsh-todo-dock-icons{opacity:1}
.dsh-todo-dock-head:hover .dsh-todo-dock-count,.dsh-todo-dock-head:focus-within .dsh-todo-dock-count{opacity:0}
.dsh-todo-dock-icon{appearance:none;border:0;background:transparent;padding:0;width:16px;height:16px;display:grid;place-items:center;flex:none;border-radius:4px;cursor:pointer;color:var(--dsw-alias-label-tertiary,#9aa0a8);opacity:.8}
.dsh-todo-dock-icon:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-brand-primary,#4176e6);opacity:1}
.dsh-todo-dock-icon svg{display:block;width:13px;height:13px}
.dsh-todo-dock-icon.dsh-todo-dock-add svg{width:12px;height:12px}
.dsh-todo-dock-icon.dsh-todo-dock-prio{display:inline-flex;align-items:center;justify-content:center;gap:1px}
.dsh-todo-dock-icon.dsh-todo-dock-prio svg{width:3px;height:14px;display:block;flex:none}
.dsh-todo-dock-icon.dsh-todo-dock-prio.p3{color:var(--dsw-alias-state-error-primary,#ec1313);opacity:1}
.dsh-todo-dock-icon.dsh-todo-dock-prio.p2{color:var(--dsw-alias-state-warn-primary,#f59e0b);opacity:1}
.dsh-todo-dock-icon.dsh-todo-dock-prio.p1{color:var(--dsw-alias-brand-primary,#4176e6);opacity:1}
.dsh-todo-dock-icon.is-on{color:var(--dsw-alias-brand-primary,#4176e6);opacity:1}
.dsh-todo-dock-list{border-top:1px solid var(--dsw-alias-border-l1,#e6e7ea);padding:5px 6px 6px 39px;display:flex;flex-direction:column;gap:1px;max-height:200px;overflow-y:auto}
.dsh-todo-dock-subrow{display:flex;align-items:center;gap:9px;padding:5px 8px;min-height:28px;cursor:default}
.dsh-todo-dock-subtitle{flex:1;min-width:0;font-size:12px;line-height:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:default}
.dsh-todo-dock-sub.is-empty .dsh-todo-dock-subtitle{color:var(--dsw-alias-label-tertiary,#9aa0a8)}
.dsh-todo-dock-sub.is-done .dsh-todo-dock-subtitle{color:var(--dsw-alias-label-tertiary,#9aa0a8);text-decoration:line-through}
.dsh-todo-dock-sub .dsh-todo-dock-edit{font-size:12px;line-height:20px;font-weight:400}
.dsh-todo-dock button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4176e6);outline-offset:1px}
.dsh-todo-dock-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:1200;max-width:70vw;padding:6px 14px;border-radius:10px;background:#1d1d1f;color:#fff;font-size:12px;line-height:20px;box-shadow:0 6px 20px rgba(0,0,0,.18);pointer-events:none}
.dsh-todo-dock-undo{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:1200;max-width:70vw;display:flex;align-items:center;gap:10px;padding:8px 12px;border-radius:10px;background:#1d1d1f;color:#fff;font-size:12px;line-height:20px;box-shadow:0 6px 20px rgba(0,0,0,.18)}
.dsh-todo-dock-undo-txt{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsh-todo-dock-undo-count{flex:none;opacity:.65;font-variant-numeric:tabular-nums}
.dsh-todo-dock-undo-btn{appearance:none;border:0;background:transparent;padding:0;margin:0;flex:none;color:#9ec1ff;font:inherit;font-weight:600;cursor:pointer}
.dsh-todo-dock-undo-btn:hover{text-decoration:underline}
.dsh-todo-dock-undo-btn:focus-visible{outline:2px solid #9ec1ff;outline-offset:2px;border-radius:3px}
@media (prefers-reduced-motion:reduce){.dsh-todo-proto *,.dsh-todo-proto *::before,.dsh-todo-proto *::after,.dsh-todo-dock *,.dsh-todo-dock *::before,.dsh-todo-dock *::after{animation-duration:.001ms !important;animation-iteration-count:1 !important;transition-duration:.001ms !important}}
${MULTILINE_CSS}
    `;

    /** The todo root linked to one DSH Session (any device / workspace), or null. */
    function findSessionTask(st, sessionId) {
      if (!st || !sessionId) return null;
      for (const d of st.devices || []) {
        for (const p of d.projects || []) {
          for (const r of p.roots || []) {
            if (r && r.sessionId === sessionId) return { dev: d, proj: p, root: r };
          }
        }
      }
      return null;
    }

    /**
     * Whether the current conversation is still on the new-session (hero/blank)
     * page. DSH keeps `SessionSnapshot.blank` true until the first accepted
     * user prompt and never re-blanks it, so this is the canonical reactive
     * signal. The todo bar belongs to an active conversation and must not be
     * shown above the centered input on a blank page — even when a task has
     * already been linked to that blank session (e.g. clicking a task with no
     * session creates a blank DSH session and writes its id back to the task).
     * Once the first message is sent (`blank === false`) or a prompt is in
     * flight (`promptAttempted` / `awaitingFirstTurn`), the bar may show again.
     */
     function isNewSessionPage(sessionSnap) {
       if (!sessionSnap) return false;
       if (sessionSnap.blank !== true) return false;
       if (sessionSnap.promptAttempted || sessionSnap.awaitingFirstTurn) return false;
       return true;
     }

    /** Every node counted by subStatsOf(root), in reading order (direct children first). */
    function dockSubsOf(root) {
      const out = [];
      if (!root) return out;
      (function walk(n) {
        (n.subs || []).forEach((c) => {
          if (!c) return;
          if (!n.shared) out.push(c);
          walk(c);
        });
      })(root);
      return out;
    }

    // ------------------------------------------------------- official AI dialog
    // The popup chrome is the official DSH Modal (mask, focus trap, Escape,
    // aria-label, portal); the body is the official conversation.content
    // factory bound to a retained DSH Session via SessionProvider. No custom
    // message bubbles or fake composer: the entire conversation is DSH-native.
    const AI_CONV_CSS = `
.dsh-todo-ai-conv.dsh-todo-ai-conv{width:min(860px,100%);height:min(760px,calc(100dvh - 48px));max-height:none;padding:0;gap:0;background:var(--dsw-alias-bg-base);border-radius:var(--dsw-radius-panel)}
.dsh-todo-ai-conv .dsh-todo-ai-head{display:flex;align-items:center;gap:8px;flex:none;min-height:48px;padding:0 16px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dsh-todo-ai-conv .dsh-todo-ai-head .dsh-todo-ai-ttl{flex:1;min-width:0;font-size:12px;font-weight:500;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-todo-ai-conv .dsh-todo-ai-head .dsh-todo-ai-status{font-size:11.5px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-todo-ai-conv .dsh-todo-ai-head .dsh-todo-ai-btn{flex:none;display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer}
.dsh-todo-ai-conv .dsh-todo-ai-head .dsh-todo-ai-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dsh-todo-ai-conv .dsh-todo-ai-head .dsh-todo-ai-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4176e6);outline-offset:1px}
.dsh-todo-ai-conv .dsh-todo-ai-body{flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden}
.dsh-todo-ai-conv .dsh-todo-ai-body:focus{outline:none}
.dsh-todo-ai-conv .dsh-todo-ai-content{flex:1;min-height:0;display:flex;flex-direction:column}
.dsh-todo-ai-conv .dsh-todo-ai-content [data-conversation-content]{flex:1;min-height:0}
.dsh-todo-ai-conv .dsh-todo-ai-msg{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:24px;font-size:13px;color:var(--dsw-alias-label-secondary);text-align:center}
/* The dialog auto-loads older pages in the background; never show the official "加载更早" control here. */
.dsh-todo-ai-conv [data-chat-history]{display:none}
/* Dialog todo sits at the very top, below the header; the official composer/dock is untouched. */
.dsh-todo-ai-conv .dsh-todo-dock-dialog{width:100%;max-width:none;border-radius:0;background:var(--dsw-alias-bg-base);
  border-bottom:1px solid var(--dsw-alias-border-l1);box-shadow:none;--dsw-elevation-stroke-color:transparent}
.dsh-todo-ai-conv .dsh-todo-ai-content .dsh-todo-dock{display:none!important}
${MULTILINE_CSS}
    `;

    const aiConvListeners = new Set();
    const aiConvState = { request: null, workspaces: [] };
    // Tasks whose title was seeded into the dialog's native composer; cleared
    // when an unsent dialog closes so DSH's official New-Session input stays empty.
    const aiConvPrefilled = new Set();
    // Seeds written into an already-used parent conversation (sessionId →
    // seeded subtask title). They still have to be cleared on an unsent close
    // even though `hasSent` is true, but only while the draft is untouched.
    const aiConvInheritedPrefilled = new Map();
    function emitAiConv() {
      aiConvListeners.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
    }
    function subscribeAiConv(fn) { aiConvListeners.add(fn); return () => { aiConvListeners.delete(fn); }; }
    function getAiConvRequest() { return aiConvState.request; }
    function getAiConvWorkspaces() { return aiConvState.workspaces; }
    function setAiConvWorkspaces(items) {
      const next = Array.isArray(items) ? items : [];
      if (next.length === aiConvState.workspaces.length
        && next.every((w, i) => w.workspaceId === aiConvState.workspaces[i]?.workspaceId
          && w.path === aiConvState.workspaces[i]?.path)) return;
      aiConvState.workspaces = next;
      emitAiConv();
    }
    function closeAiConv() {
      if (!aiConvState.request) return;
      aiConvState.request = null;
      emitAiConv();
    }
    /**
     * Which DSH session a task should open: its own durable `sessionId`
     * first; otherwise the nearest ancestor task that is already linked to a
     * conversation (subtasks reuse their parent's conversation).
     */
    function resolveAiConvSession(st, loc) {
      const node = loc && loc.node;
      if (node && typeof node.sessionId === 'string' && node.sessionId) {
        return { sessionId: node.sessionId, inherited: false };
      }
      const roots = loc && loc.proj ? loc.proj.roots : null;
      if (!node || !Array.isArray(roots)) return { sessionId: null, inherited: false };
      let found = null;
      (function walk(nodes, trail) {
        for (const n of nodes) {
          if (found) return true;
          if (n && n.id === node.id) {
            for (let i = trail.length - 1; i >= 0; i--) {
              const a = trail[i];
              if (a && typeof a.sessionId === 'string' && a.sessionId) {
                found = { sessionId: a.sessionId, inherited: true };
                break;
              }
            }
            return true;
          }
          if (n && Array.isArray(n.subs) && n.subs.length) {
            if (walk(n.subs, trail.concat(n))) return true;
          }
        }
        return false;
      })(roots, []);
      return found || { sessionId: null, inherited: false };
    }

    /** Single entry point used by every task title click / chat icon. */
    function openAiConv(node) {
      if (!node) return;
      const st = store.snap.state;
      const loc = st ? locateAcross(st, node.id) : null;
      if (!loc) return;
      const title = String(node.title || node.name || node.t || '').trim();
      // Follow the task to its device / workspace so auto-link and the todo
      // tree line up with the conversation we are about to open.
      mutateStore((s) => {
        if (s.activeDeviceId !== loc.dev.id || s.activeProjectId !== loc.proj.id) {
          s.activeDeviceId = loc.dev.id;
          s.activeProjectId = loc.proj.id;
        }
        expandRelatedInState(s, node.id);
        const r = locateAcross(s, node.id);
        if (r) markReadObj(r.node);
      });
      const session = resolveAiConvSession(st, loc);
      const request = {
        nodeId: node.id,
        title,
        sessionId: session.sessionId,
        dshWorkspaceId: loc.proj.dshWorkspaceId || '',
        dshCwd: loc.proj.dshCwd || ''
      };
      // Subtasks open their parent task's conversation and still prefill their
      // own title, even when that conversation has already been sent to.
      if (session.inherited) request.inheritedSession = true;
      aiConvState.request = request;
      emitAiConv();
    }
    function expandRelatedInState(s, id) {
      const r = locateAcross(s, id);
      if (!r) return;
      (function walk(nodes) {
        for (const n of nodes) {
          if (n.id === id) return true;
          if (n.subs && walk(n.subs)) { n.open = true; return true; }
        }
        return false;
      })(r.proj.roots);
      if (r.node) r.node.open = true;
    }
    function markReadObj(node) {
      if ('unread' in node) node.unread = false;
      leavesOf(node).forEach((s) => { if ('unread' in s) s.unread = false; });
    }
    function aiConvWorkspaceIdFor(req, workspaces) {
      if (!req) return '';
      if (req.dshWorkspaceId && workspaces.some((w) => w.workspaceId === req.dshWorkspaceId)) return req.dshWorkspaceId;
      if (req.dshCwd) {
        const byPath = workspaces.find((w) => w.path === req.dshCwd);
        if (byPath) return byPath.workspaceId;
      }
      return workspaces.length ? workspaces[0].workspaceId : '';
    }
    /**
     * Whether this DSH Session has already carried a user prompt. DSH marks a
     * Session `blank` until the first accepted prompt and never re-blanks it
     * (SessionSnapshot.blank / promptAttempted / awaitingFirstTurn); the tail
     * event window is checked as well so a session whose list summary has not
     * synced yet is still recognised by its durable user/turn events.
     */
    function aiConvSessionHasSent(ctx, sessionId, retained) {
      const binding = (retained && retained.binding)
        || (typeof ctx.sessions.binding === 'function' ? ctx.sessions.binding(sessionId) : null);
      if (!binding) return false;
      const snap = binding.session && typeof binding.session.getSnapshot === 'function'
        ? binding.session.getSnapshot() : null;
      if (snap && (snap.blank === false || snap.promptAttempted || snap.awaitingFirstTurn)) return true;
      const source = binding.eventSource;
      if (source && typeof source.getSnapshot === 'function') {
        const win = source.getSnapshot();
        const entries = win && win.entries;
        if (Array.isArray(entries) && entries.some((entry) => {
          const ev = entry && entry.type === 'event' ? entry.event : null;
          return ev && (ev.type === 'user/message' || ev.type === 'turn/start'
            || ev.type === 'assistant/message' || ev.type === 'turn/end');
        })) return true;
      }
      return false;
    }
    /**
     * Load every older history page of one DSH Session in the background,
     * AFTER the native conversation is already mounted. First paint therefore
     * matches DSH native open speed (retain + tail page only); the remaining
     * pages are pulled by the official jump loader (one coalesced prepend)
     * and fall back to `loadOlder()`/`consumeOlder()` when it is busy.
     * The official "加载更早" control is hidden by CSS in the dialog, so the
     * full history simply appears without a manual load-more click.
     */
    async function loadFullAiConvHistory(ctx, sessionId, retained, isCurrent) {
      const binding = (retained && retained.binding)
        || (typeof ctx.sessions.binding === 'function' ? ctx.sessions.binding(sessionId) : null);
      const session = binding && binding.session;
      if (!session || typeof session.loadOlder !== 'function') return;
      const alive = typeof isCurrent === 'function' ? isCurrent : () => true;
      if (typeof session.loadThrough === 'function') {
        try { await session.loadThrough(0); } catch { /* fall through to page loop */ }
        if (!alive()) return;
      }
      const source = binding.eventSource;
      for (let i = 0; i < 80; i++) {
        if (!alive()) return;
        const snap = typeof session.getSnapshot === 'function' ? session.getSnapshot() : null;
        if (!snap || !snap.hasMore || snap.historyLoadStatus === 'error') break;
        const beforeRev = source && typeof source.getSnapshot === 'function'
          ? source.getSnapshot().revision : undefined;
        await session.loadOlder();
        if (!alive()) return;
        if (typeof session.consumeOlder === 'function') session.consumeOlder();
        const after = typeof session.getSnapshot === 'function' ? session.getSnapshot() : null;
        if (!after || !after.hasMore || after.historyLoadStatus === 'error') break;
        const afterRev = source && typeof source.getSnapshot === 'function'
          ? source.getSnapshot().revision : undefined;
        if (beforeRev !== undefined && afterRev === beforeRev) break;
      }
    }

    function AiConvChatOnlyView({ renderSlot }) { return renderSlot('conversation.session', { view: 'chat' }); }
    function AiConvNoWidthControls() { return null; }
    function AiConvEmbedded(props) {
      const { renderFactorySlot, headline, onWorkspaceSelected } = props;
      return renderFactorySlot('conversation.content', {
        // `embedded` is the official embedded layout: its `.embeddedBody`
        // rules pin the composer seat (sticky bottom) and size the column to
        // the dialog frame instead of the full-page conversation column.
        // The dialog always uses the active (transcript + floating composer)
        // phase — including a blank task session, which otherwise would show
        // the centered New-Session hero instead of a bottom-floating composer.
        variant: 'embedded', phase: 'active', hero: false, headline, onWorkspaceSelected
      }, { slots: { views: AiConvChatOnlyView, widthControls: AiConvNoWidthControls } });
    }

    function TodoAiConvDialog(props) {
      const ctx = props.ctx;
      const t = useLocaleTick(ctx);
      const req = useSyncExternalStore(subscribeAiConv, getAiConvRequest);
      const workspaces = useSyncExternalStore(subscribeAiConv, getAiConvWorkspaces);
      const [ref, setRef] = useState(null);
      const [error, setError] = useState('');
      const [busy, setBusy] = useState(false);
      const refObj = useRef(null);
      const historyJob = useRef(0);
      const reqRef = useRef(req);
      reqRef.current = req;
      // Set only when the user explicitly clicks "在主对话打开" so that session
      // (and its seeded draft) is kept instead of being archived on dialog close.
      const keepDialogSession = useRef(false);
      // Session created by this dialog (not the task's durable session): retired
      // on an unsent close so official New-Session never reuses it.
      const dialogOwnedRef = useRef(null);

      const bindSession = useCallback(async (sessionId) => {
        // `conversation` facet is required for the UI Conversation assembler to
        // follow the Session event feed (without it the native transcript is
        // empty), and it also keeps older history pages from being buffered away.
        const retained = ctx.sessions.retain(sessionId, {
          source: 'controllerOperation', facets: { conversation: true }
        });
        await retained.ready;
        // Mount the native conversation right after the tail page is ready —
        // the same first-paint path as DSH's own session switch. Older pages
        // are then loaded in the background (no manual "加载更早" click).
        refObj.current?.release?.();
        refObj.current = retained;
        setRef(retained);
        setError('');
        const job = ++historyJob.current;
        void loadFullAiConvHistory(ctx, sessionId, retained, () => refObj.current === retained && historyJob.current === job)
          .catch(() => { /* background history load is best-effort */ });
        return retained;
      }, [ctx]);

      const inputForSession = useCallback((sessionId) => {
        try {
          const scope = ctx.sessions.scope(sessionId);
          const conv = scope && scope.get('conversation');
          return conv && conv.input.for(scope);
        } catch { return null; }
      }, [ctx]);

      /**
       * Seed the task title into the dialog's own composer. A task's own
       * session only receives the seed while still blank; an inherited
       * parent conversation (`force`) always gets the subtask title when its
       * composer is empty, regardless of its existing history.
       */
      const fillDialogDraft = useCallback((sessionId, title, retained, force) => {
        if (!title || aiConvPrefilled.has(sessionId)) return;
        if (!force && aiConvSessionHasSent(ctx, sessionId, retained)) return;
        const input = inputForSession(sessionId);
        if (!input || String(input.state.getSnapshot().draft).trim() !== '') return;
        input.setDraft(title);
        input.focus();
        aiConvPrefilled.add(sessionId);
        if (force) aiConvInheritedPrefilled.set(sessionId, title);
      }, [ctx, inputForSession]);

      /**
       * Clear the seed when an unsent dialog closes, and retire the dialog's
       * blank session so official New-Session cannot reuse it with old content.
       */
      const clearDialogDraft = useCallback((sessionId, retire) => {
        if (!aiConvPrefilled.delete(sessionId)) return;
        const input = inputForSession(sessionId);
        if (input) input.setDraft('');
        // Official draft persistence is bound to the mounted composer; clear
        // the stored draft directly as well in case unbinding happened first.
        try {
          const key = 'dsh.conversation.' + sessionId;
          const raw = window.localStorage.getItem(key);
          if (raw) {
            const obj = JSON.parse(raw);
            if (obj && typeof obj === 'object') {
              obj.draft = '';
              window.localStorage.setItem(key, JSON.stringify(obj));
            }
          }
        } catch { /* storage is best-effort */ }
        if (retire && ctx.uiWorkspace && typeof ctx.uiWorkspace.archiveSession === 'function') {
          try { void ctx.uiWorkspace.archiveSession(sessionId).catch(() => {}); } catch { /* best-effort */ }
        }
      }, [ctx, inputForSession]);

      const releaseRef = useCallback(() => {
        try { refObj.current?.release?.(); } catch { /* ignore */ }
        refObj.current = null;
        setRef(null);
      }, []);

      /** Open a session for this dialog only: never reuse the official New-Session blank. */
      const createDialogSession = useCallback(async (workspaceId) => {
        if (ctx.sessions && typeof ctx.sessions.create === 'function') {
          try { return await ctx.sessions.create({ workspaceId }); } catch { /* fall back */ }
        }
        return ctx.uiWorkspace.connectWorkspace(workspaceId);
      }, [ctx]);

      useEffect(() => {
        if (!req) { historyJob.current += 1; releaseRef(); setError(''); setBusy(false); return undefined; }
        let active = true;
        let bound = null;
        setBusy(true);
        setError('');
        (async () => {
          try {
            if (req.sessionId) {
              try {
                bound = { sessionId: req.sessionId, nodeId: req.nodeId };
                await bindSession(req.sessionId);
                fillDialogDraft(req.sessionId, req.title, refObj.current, req.inheritedSession === true);
                return;
              }
              catch { bound = null; /* stale session id: fall through and create a fresh one */ }
            }
            const wid = aiConvWorkspaceIdFor(req, workspaces);
            if (!wid) throw new Error(t('aiConvNoWorkspace'));
            const sid = await createDialogSession(wid);
            if (!active) return;
            await bindSession(sid);
            bound = { sessionId: sid, nodeId: req.nodeId };
            dialogOwnedRef.current = sid;
            fillDialogDraft(sid, req.title, refObj.current);
            // Register a transient dialog→task handshake instead of writing
            // sessionId onto the task. Only the first sent user message
            // (applyChatMessage on Host) turns this into a durable link, so an
            // unsent dialog session never inherits or leaks a task association.
            mutateStore((s) => {
              s.pendingDialogSession = { sessionId: sid, nodeId: req.nodeId };
              return s;
            });
          } catch (e) {
            if (active) setError(String((e && e.message) || e) || t('aiConvStartFailed', { message: '' }));
          } finally {
            if (active) setBusy(false);
          }
        })();
        return () => {
          active = false;
          if (!bound) return;
          const { sessionId: sid, nodeId } = bound;
          const retained = refObj.current && refObj.current.sessionId === sid ? refObj.current : null;
          let sent = false;
          try { sent = aiConvSessionHasSent(ctx, sid, retained); } catch { /* best-effort */ }
          const keep = keepDialogSession.current;
          keepDialogSession.current = false;
          const owned = dialogOwnedRef.current === sid;
          if (owned) dialogOwnedRef.current = null;
          const seededTitle = aiConvInheritedPrefilled.get(sid);
          const inheritedSeed = seededTitle !== undefined;
          if (inheritedSeed) aiConvInheritedPrefilled.delete(sid);
          if (inheritedSeed) {
            // The seed belongs to the parent's already-sent conversation:
            // never archive it, but clear the unsent subtask title.
            if (keep) aiConvPrefilled.delete(sid);
            else {
              const input = inputForSession(sid);
              const draft = input ? String(input.state.getSnapshot().draft) : '';
              if (!input || draft.trim() === String(seededTitle).trim()) clearDialogDraft(sid, owned);
              else aiConvPrefilled.delete(sid);
            }
          } else if (sent || keep) aiConvPrefilled.delete(sid);
          else clearDialogDraft(sid, owned);
          mutateStore((s) => {
            let changed = false;
            if (s.pendingDialogSession && s.pendingDialogSession.sessionId === sid) {
              delete s.pendingDialogSession;
              changed = true;
            }
            for (const d of s.devices || []) {
              for (const p of d.projects || []) {
                for (const r of p.roots || []) {
                  if (!r || r.id !== nodeId || r.sessionId !== sid) continue;
                  if (r.dialogLinked === true) { delete r.dialogLinked; changed = true; }
                  // Legacy cleanup: an unsent blank session reusable by DSH's
                  // official New-Session page must not stay bound to this task.
                  if (!sent) { delete r.sessionId; changed = true; }
                }
              }
            }
            return changed ? s : null;
          });
        };
      }, [req && req.nodeId, req && req.sessionId, workspaces]);

      useEffect(() => () => {
        try { refObj.current?.release?.(); } catch { /* ignore */ }
        refObj.current = null;
      }, []);

      // Return the keyboard to the native composer once the conversation is
      // mounted (the Modal's initial focus lands on its header button first).
      useEffect(() => {
        if (!ref) return;
        try {
          const scope = ctx.sessions.scope(ref.sessionId);
          const conv = scope && scope.get('conversation');
          const input = conv && conv.input.for(scope);
          if (input) input.focus();
        } catch { /* focus is best-effort */ }
      }, [ref, ctx]);

      const onWorkspaceSelected = useCallback(async (workspaceId, adopt) => {
        const current = reqRef.current;
        if (!current) return;
        const sid = await createDialogSession(workspaceId);
        const retained = await bindSession(sid);
        dialogOwnedRef.current = sid;
        adopt(sid);
        mutateStore((s) => {
          s.pendingDialogSession = { sessionId: sid, nodeId: current.nodeId };
          return s;
        });
        return retained;
      }, [ctx, bindSession, createDialogSession]);

      if (!req || !UIModal) return null;
      const title = req.title || t('aiConvTitle');
      const closeDialog = () => {
        // Clear the seeded draft while the composer is still mounted so the
        // official draft persistence records the empty value (before unmount
        // unbinds its writer). The cleanup below then finds nothing to clear.
        const r = refObj.current;
        if (r) {
          let sent = false;
          try { sent = aiConvSessionHasSent(ctx, r.sessionId, r); } catch { /* best-effort */ }
          if (!sent) {
            const owned = dialogOwnedRef.current === r.sessionId;
            if (owned) dialogOwnedRef.current = null;
            clearDialogDraft(r.sessionId, owned);
          }
        }
        keepDialogSession.current = false;
        closeAiConv();
      };
      return h(UIModal, {
        open: true,
        onClose: closeDialog,
        title,
        closeLabel: t('close'),
        headless: true,
        className: 'dsh-todo-ai-conv'
      },
        h('style', null, AI_CONV_CSS),
        h('div', { className: 'dsh-todo-ai-head' },
          h('span', { className: 'dsh-todo-ai-ttl', title }, title),
          ref ? h('button', {
            type: 'button', className: 'dsh-todo-ai-btn',
            onClick: () => { keepDialogSession.current = true; ctx.uiWorkspace.openSession(ref.sessionId); closeAiConv(); }
          }, t('aiConvOpenMain')) : null,
          h('button', { type: 'button', className: 'dsh-todo-ai-btn', onClick: closeDialog }, t('close'))
        ),
        ref ? h(TodoDock, { ctx, sessionId: ref.sessionId, variant: 'dialog' }) : null,
        h('div', {
          className: 'dsh-todo-ai-body', tabIndex: 0, 'data-modal-autofocus': true,
          'aria-label': title
        },
          busy || error || !ref
            ? h('div', { className: 'dsh-todo-ai-msg', role: error ? 'alert' : 'status' }, error || (busy ? t('aiConvOpening') : '…'))
            : h(props.SessionProvider, { session: ref },
              h('div', { className: 'dsh-todo-ai-content' },
                props.renderSlot('dsh-todo-ai-conv', {
                  headline: title,
                  onWorkspaceSelected
                })
              )
            )
        )
      );
    }

    // Reminder dialog lives inside TodoPanel's reminder section; the dock only
    // wires the request. If the panel is not mounted we open the float card and
    // let TodoPanel consume the pending request on mount.
    const dockRemindHandlers = new Set();
    let pendingDockRemindId = null;
    function requestDockRemind(id) {
      let handled = false;
      for (const fn of Array.from(dockRemindHandlers)) {
        try { if (fn(id)) handled = true; } catch { /* ignore */ }
      }
      if (!handled) { pendingDockRemindId = id; setFloatOpen(true); }
    }

    function TodoDock(props) {
      const ctx = props.ctx;
      const t = useLocaleTick(ctx);
      const sessionId = props.sessionId;
      // The slot is session-scoped; DSH passes the current SessionSnapshot
      // through `useSession`. On a new-session (blank) page the task bar must
      // stay hidden above the centered input, even if a root task is linked.
      const useSession = props.useSession || (() => null);
      const sessionSnap = useSession((s) => s);
      const snap = useSyncExternalStore(subscribeStore, getSnap);
      const state = snap.state ? withDevices(snap.state) : null;
      const found = state ? findSessionTask(state, sessionId) : null;
      const root = found ? found.root : null;

      const [expandedSession, setExpandedSession] = useState(null);
      const [editId, setEditId] = useState(null);
      const [draft, setDraft] = useState('');
      const [pendingId, setPendingId] = useState(null);
      const [toast, setToast] = useState('');
      const [undo, setUndo] = useState(null);
      const [, setUndoTick] = useState(0);
      const rootRef = useRef(null);
      const toastTimer = useRef(null);
      const editIdRef = useRef(null);
      const pendingIdRef = useRef(null);
      editIdRef.current = editId;
      pendingIdRef.current = pendingId;

      const showDockToast = useCallback((text) => {
        clearTimeout(toastTimer.current);
        setToast(text);
        toastTimer.current = setTimeout(() => setToast(''), 1500);
      }, []);
      useEffect(() => () => { clearTimeout(toastTimer.current); }, []);
      useEffect(() => {
        if (!editId || !rootRef.current) return undefined;
        let el = null;
        try { el = rootRef.current.querySelector('input[data-dsh-todo-dock-edit]'); } catch { el = null; }
        if (el) { try { el.focus(); el.select(); } catch { /* ignore */ } }
        return undefined;
      }, [editId]);
      useEffect(() => {
        if (!undo) return undefined;
        const timer = setInterval(() => {
          if (Date.now() >= undo.deadline) setUndo(null);
          else setUndoTick((x) => x + 1);
        }, 100);
        return () => clearInterval(timer);
      }, [undo]);
      useEffect(() => {
        setUndo((cur) => (cur && cur.sessionId !== sessionId ? null : cur));
      }, [sessionId]);

      const renderUndoPrompt = () => {
        if (!undo || undo.sessionId !== sessionId) return null;
        const remaining = Math.max(0, undo.deadline - Date.now());
        const node = h(React.Fragment, null,
          h('style', { key: 'undo-css' }, DOCK_CSS),
          h('div', {
            key: 'undo', className: 'dsh-todo-dock-undo'
          },
            h('span', { className: 'dsh-todo-dock-undo-txt', role: 'status', 'aria-live': 'polite' },
              t('taskDeleted') + (undo.entry && undo.entry.label ? '：' + undo.entry.label : '')),
            h('span', { className: 'dsh-todo-dock-undo-count', 'aria-hidden': 'true' },
              Math.ceil(remaining / 1000) + ' ' + t('secondsShort')),
            h('button', {
              type: 'button', className: 'dsh-todo-dock-undo-btn',
              onClick: () => restoreDockUndo(undo.entry)
            }, t('undo'))
          )
        );
        return createPortal && typeof document !== 'undefined' ? createPortal(node, document.body) : node;
      };

      if (!root || isNewSessionPage(sessionSnap)) return renderUndoPrompt();

      const title = root.title || t('untitled');
      const subs = dockSubsOf(root);
      const stats = subStatsOf(root);
      const pct = stats.total ? Math.round((stats.done / stats.total) * 100) : 0;
      const canExpand = subs.length > 0;
      const expanded = canExpand && expandedSession === sessionId;
      const pr = root.prio || 0;

      const endEdit = () => { editIdRef.current = null; setEditId(null); setDraft(''); };
      const startEdit = (node) => {
        editIdRef.current = node.id;
        pendingIdRef.current = null; setPendingId(null);
        setDraft(node.title || '');
        setEditId(node.id);
      };
      const commitTitle = (id, raw) => {
        const v = String(raw == null ? '' : raw).trim();
        let changed = false;
        mutateStore((s) => {
          const r = locateAcross(s, id); if (!r) return;
          const before = r.node.title || '';
          delete r.node.__pendingAdd;
          if (before !== v) { r.node.title = v; r.node.titleSource = 'user'; changed = true; }
        });
        return changed;
      };
      const removeNode = (id) => {
        mutateStore((s) => { const r = locateAcross(s, id); if (r) r.loc.arr.splice(r.loc.index, 1); });
      };
      const addSubtask = (parentId, afterId) => {
        const node = { id: newId(), title: '', done: false, open: true, prio: 0, subs: [], __pendingAdd: true };
        mutateStore((s) => {
          const rootLoc = locateAcross(s, parentId);
          if (rootLoc) rootLoc.node.open = true;
          if (afterId) {
            const a = locateAcross(s, afterId); if (!a) return;
            a.loc.arr.splice(a.loc.index + 1, 0, node);
            return;
          }
          if (!rootLoc) return;
          rootLoc.node.subs = Array.isArray(rootLoc.node.subs) ? rootLoc.node.subs : [];
          rootLoc.node.subs.push(node);
        });
        setExpandedSession(sessionId);
        editIdRef.current = node.id; pendingIdRef.current = node.id;
        setPendingId(node.id); setEditId(node.id); setDraft('');
        showDockToast(t('mdTypeThenEnter'));
      };
      const toggleDoneNode = (id) => {
        let nodeTitle = ''; let nowDone = false;
        mutateStore((s) => {
          const r = locateAcross(s, id); if (!r) return;
          r.node.done = !r.node.done; nodeTitle = r.node.title || ''; nowDone = r.node.done;
        });
        if (nodeTitle) showDockToast(t(nowDone ? 'dockDoneToast' : 'dockRestoreToast', { title: nodeTitle }));
      };
      const cyclePrioNode = (id) => {
        let next = 0;
        mutateStore((s) => {
          const r = locateAcross(s, id); if (!r) return;
          r.node.prio = cyclePrio(r.node.prio || 0); next = r.node.prio;
        });
        showDockToast(next ? ('优先级：' + PRIO_LABEL[next]) : '已清除优先级');
      };
      function restoreDockUndo(entry) {
        let restored = false;
        mutateStore((s) => {
          for (const d of s.devices || []) {
            for (const p of d.projects || []) {
              const res = restoreEntryInProject(p, entry);
              if (res.ok) { restored = true; return; }
              if (res.orphan) return;
            }
          }
        });
        setUndo(null);
        if (restored) {
          showDockToast(t('dockRestoreToast', { title: entry.label || t('untitled') }));
        }
      }
      const deleteNodeById = (id) => {
        let entry = null;
        mutateStore((s) => {
          const r = locateAcross(s, id); if (!r) return;
          const node = r.loc.arr.splice(r.loc.index, 1)[0];
          const label = node.title || '';
          r.proj.trash = Array.isArray(r.proj.trash) ? r.proj.trash : [];
          entry = { label: label || '任务', at: Date.now(), parentId: r.loc.parentId, index: r.loc.index, node };
          r.proj.trash.push(entry);
        });
        if (editIdRef.current === id) endEdit();
        if (entry) setUndo({ entry, deadline: Date.now() + 5000, sessionId });
      };
      const onTitleKeyDown = (e, node, isRoot) => {
        if (e.key === 'Escape') {
          e.preventDefault(); if (e.stopPropagation) e.stopPropagation();
          if (!isRoot && pendingIdRef.current === node.id) {
            removeNode(node.id);
            pendingIdRef.current = null; setPendingId(null);
          }
          endEdit();
          return;
        }
        if (e.key !== 'Enter') return;
        e.preventDefault(); if (e.stopPropagation) e.stopPropagation();
        const v = draft.trim();
        if (!isRoot && pendingIdRef.current === node.id) {
          if (v) commitTitle(node.id, v); else removeNode(node.id);
          pendingIdRef.current = null; setPendingId(null);
          endEdit();
          return;
        }
        commitTitle(node.id, v);
        if (isRoot) {
          // Parent Enter: save the title, then add a child subtask and edit it.
          addSubtask(root.id, null);
        } else {
          endEdit();
          addSubtask(root.id, node.id);
        }
      };
      const onTitleBlur = (node, isRoot) => {
        if (editIdRef.current !== node.id) return;
        if (!isRoot && pendingIdRef.current === node.id) {
          const v = draft.trim();
          if (v) commitTitle(node.id, v); else removeNode(node.id);
          pendingIdRef.current = null; setPendingId(null);
          endEdit();
          return;
        }
        const changed = commitTitle(node.id, draft.trim());
        if (changed) showDockToast(t(isRoot ? 'dockTitleSaved' : 'dockSubTitleSaved', { title: draft.trim() }));
        endEdit();
      };

      const checkButton = (node) => h('button', {
        type: 'button', className: 'dsh-todo-dock-check',
        'data-dsh-todo-dock-check': node.id,
        'aria-pressed': node.done ? 'true' : 'false',
        'aria-label': (node.done ? t('markUndone') : t('markDone')) + '：' + (node.title || t('untitled')),
        onClick: (e) => { if (e && e.stopPropagation) e.stopPropagation(); toggleDoneNode(node.id); }
      }, h(ProtoTick, null));

      const editInput = (node, isRoot) => h('input', {
        key: 'edit-' + node.id,
        type: 'text', className: 'dsh-todo-dock-edit', 'data-dsh-todo-dock-edit': node.id,
        value: draft, 'aria-label': t('dockTitleInput'), spellCheck: false,
        onChange: (e) => setDraft(e.target.value),
        onKeyDown: (e) => onTitleKeyDown(e, node, isRoot),
        onBlur: () => onTitleBlur(node, isRoot)
      });

      const head = h('div', {
        className: 'dsh-todo-dock-head' + (root.done ? ' is-done' : '') + (pr ? ' p' + pr : ''),
        style: { '--p': pct + '%' }
      },
        canExpand ? h('button', {
          type: 'button', className: 'dsh-todo-dock-caret', 'data-dsh-todo-dock-caret': '1',
          'aria-expanded': expanded ? 'true' : 'false',
          'aria-label': (expanded ? t('dockCollapse') : t('dockExpand')) + '：' + title,
          title: expanded ? t('dockCollapse') : t('dockExpand'),
          onClick: (e) => {
            if (e && e.stopPropagation) e.stopPropagation();
            setExpandedSession(expanded ? null : sessionId);
          }
        }, h(ProtoCaret, null)) : null,
        checkButton(root),
        editId === root.id ? editInput(root, true) : h('span', {
          className: 'dsh-todo-dock-title', title,
          onDoubleClick: (e) => { if (e && e.stopPropagation) e.stopPropagation(); startEdit(root); }
        }, title),
        h('span', { className: 'dsh-todo-dock-tools' },
          h('span', { className: 'dsh-todo-dock-icons' },
            h('button', {
              type: 'button', className: 'dsh-todo-dock-icon dsh-todo-dock-add', 'data-dsh-todo-dock-add': '1',
              title: t('addSub'), 'aria-label': t('addSub'),
              onClick: (e) => { if (e && e.stopPropagation) e.stopPropagation(); addSubtask(root.id, null); }
            }, h(ProtoPlus, null)),
            h('button', {
              type: 'button', className: 'dsh-todo-dock-icon dsh-todo-dock-prio' + (pr ? ' p' + pr : ''),
              title: (pr ? t('mdPriorityLabel', { label: PRIO_LABEL[pr] }) : t('prioNone')) + '（' + t('clickToEdit') + '）',
              'aria-label': pr ? t('mdPriorityLabel', { label: PRIO_LABEL[pr] }) : t('prioNone'),
              onClick: (e) => { if (e && e.stopPropagation) e.stopPropagation(); cyclePrioNode(root.id); }
            }, ...ProtoPrioMarks(pr === 0 ? 1 : pr)),
            h('button', {
              type: 'button', className: 'dsh-todo-dock-icon dsh-todo-dock-bell' + (root.remindAt ? ' is-on' : ''),
              title: root.remindAt ? t('mdRemindLabel', { when: remindWhenText(root) }) : t('remindFor'),
              'aria-label': root.remindAt ? t('mdRemindLabel', { when: remindWhenText(root) }) : t('remindFor'),
              onClick: (e) => { if (e && e.stopPropagation) e.stopPropagation(); requestDockRemind(root.id); }
            }, h(ProtoBell, null)),
            h('button', {
              type: 'button', className: 'dsh-todo-dock-icon dsh-todo-dock-del',
              title: t('del'), 'aria-label': t('del'),
              onClick: (e) => { if (e && e.stopPropagation) e.stopPropagation(); deleteNodeById(root.id); }
            }, h(ProtoTrash, null))
          ),
          h('span', { className: 'dsh-todo-dock-count' }, stats.done + '/' + stats.total)
        )
      );

      const list = expanded ? h('div', { className: 'dsh-todo-dock-list', role: 'group', 'aria-label': t('dockSubList') },
        ...subs.map((c) => {
          const ct = c.title || '';
          const ctName = ct || t('newTaskTitle');
          return h('div', {
            key: c.id, className: 'dsh-todo-dock-sub' + (c.done ? ' is-done' : '') + (ct ? '' : ' is-empty'),
            'data-dsh-todo-dock-sub': c.id
          },
            h('div', { className: 'dsh-todo-dock-subrow' },
              checkButton(c),
              editId === c.id ? editInput(c, false) : h('span', {
                className: 'dsh-todo-dock-subtitle', title: ctName,
                onDoubleClick: (e) => { if (e && e.stopPropagation) e.stopPropagation(); startEdit(c); }
              }, ctName)
            )
          );
        })) : null;

      return h('section', {
        className: 'dsh-todo-dock' + (props.variant === 'dialog' ? ' dsh-todo-dock-dialog' : ''),
        'data-dsh-todo-dock': sessionId || '', 'aria-label': t('dockLabel'), ref: rootRef
      },
        h('style', null, DOCK_CSS),
        head,
        list,
        toast ? h('div', { className: 'dsh-todo-dock-toast', role: 'status', 'aria-live': 'polite' }, toast) : null
      );
    }

    // ------------------------------------------------------------- float card
    // Official docking rule (PRD §4.2 / §4.3):
    //   frame width >= 1108 → docked (gutter 348 = 40 clear + 300 min width + 8 edge)
    //   frame width <  1108 → narrow: no gutter, default collapsed, press 待办 for the overlay.
    const DOCK_CLEAR = 40;
    const DOCK_EDGE = 8;
    const DOCK_MIN = 300;
    const DOCK_MAX = 360;
    const DOCK_RESERVE = 348;
    const NARROW_MAX = 1108;
    // The maximized float covers the conversation page body with a 12px inset
    // (same breathing room as the docked card's top offset).
    const FLOAT_MAX_INSET = 12;

    function readPx(style, name, fallback) {
      const v = parseFloat(style.getPropertyValue(name));
      return isFinite(v) && v > 0 ? v : fallback;
    }

    /** Dock when the conversation frame is wide enough (760 content + 348 gutter = 1108). */
    function floatDockMode(gutter, mainWidth) {
      return mainWidth >= NARROW_MAX ? 'docked' : 'overlay';
    }

    function measureFloatLayout() {
      if (typeof document === 'undefined') return null;
      const content = document.querySelector('[data-conversation-content]:not([data-conversation-variant="embedded"])')
        || document.querySelector('[data-conversation-content]');
      if (!content) return null;
      const aside = content.querySelector('[data-chat-aside]');
      const scroller = content.querySelector('[data-conversation-scroll]');
      if (!scroller) return null;
      // A brand-new / blank session has no Chat View mounted, so the official
      // aside layer ([data-chat-aside]) is absent. The conversation body stays
      // resident in every phase; use it as the geometry anchor so the todo
      // float still docks while the new-session hero is showing.
      const anchor = aside || content;
      const ar = anchor.getBoundingClientRect();
      if (ar.width <= 0) return null;

      // hidden probes resolve the custom properties the official aside layer publishes
      let probe = anchor.querySelector('[data-dsh-todo-gutter]');
      if (!probe) {
        probe = document.createElement('div');
        probe.setAttribute('data-dsh-todo-gutter', '');
        probe.style.cssText = 'position:absolute;top:0;right:0;height:0;visibility:hidden;pointer-events:none;width:var(--dsh-chat-aside-gutter,0px)';
        anchor.appendChild(probe);
      }

      const narrow = floatDockMode(probe.getBoundingClientRect().width, ar.width) === 'overlay';
      const docked = !narrow;
      if (docked) content.style.setProperty('--dsh-chat-end-reserve', DOCK_RESERVE + 'px');
      else content.style.removeProperty('--dsh-chat-end-reserve');
      const gutter0 = probe.getBoundingClientRect().width;
      const gutter = docked ? Math.max(gutter0, DOCK_RESERVE) : gutter0;

      const cs = getComputedStyle(scroller);
      const viewportHeight = readPx(cs, '--dsh-conversation-viewport-height', scroller.clientHeight || window.innerHeight);
      const composerHeight = readPx(cs, '--dsh-composer-height', 152);
      let bottom = ar.top + 12 + viewportHeight - composerHeight - 24;
      // A brand-new / blank session renders the composer as a centered Hero:
      // its card grows upward with the draft, so its top edge is not a stable
      // anchor. In that phase the float follows the conversation page height
      // instead of the composer card. Once a real chat view exists (active),
      // anchor the float's bottom to the native composer card's top edge so
      // dock rows above the dialog (todo dock, queue dock, ...) never resize
      // it. --dsh-composer-height is only the fallback when no card exists.
      const phase = content.getAttribute ? content.getAttribute('data-content-phase') : null;
      const centeredComposer = phase === 'hero' || phase === 'settling';
      if (centeredComposer) {
        bottom = ar.top + 12 + viewportHeight - 24;
      } else {
        const composerCard = typeof scroller.querySelector === 'function'
          ? scroller.querySelector('[data-composer-card]')
          : null;
        if (composerCard) {
          const cr = composerCard.getBoundingClientRect();
          if (cr.width > 0 && cr.height > 0) bottom = cr.top - 12;
        }
      }

      // Stack below the official Session panel when that one is showing.
      let top = ar.top + 12;
      const official = content.querySelector('[data-session-panel]');
      if (official) {
        const or = official.getBoundingClientRect();
        if (or.width > 0 && or.height > 0) top = Math.max(top, or.bottom + 8);
      }

      const width = docked
        ? Math.min(DOCK_MAX, Math.max(DOCK_MIN, gutter - DOCK_CLEAR - DOCK_EDGE))
        : Math.min(280, ar.width - 16);
      const right = document.documentElement.clientWidth - ar.right + DOCK_EDGE;
      const maxHeight = Math.max(160, bottom - top);
      // Enlarge-in-place geometry: cover the conversation page body itself
      // (never the left sidebar or the DSH right sidebar), regardless of
      // whether the normal card is docked or in narrow overlay mode.
      const contentRect = content.getBoundingClientRect();
      const maxWidth = contentRect.width - FLOAT_MAX_INSET * 2;
      const maxBoxHeight = contentRect.height - FLOAT_MAX_INSET * 2;
      const maximize = maxWidth > 0 && maxBoxHeight > 0
        ? {
          top: contentRect.top + FLOAT_MAX_INSET,
          left: contentRect.right - contentRect.width + FLOAT_MAX_INSET,
          width: maxWidth,
          height: maxBoxHeight
        }
        : null;
      return { docked, narrow, top, right, width, maxHeight, maximize };
    }

    function sameLayout(a, b) {
      if (!a || !b) return a === b;
      const am = a.maximize, bm = b.maximize;
      const sameMax = am === bm || (!!am && !!bm
        && Math.abs(am.top - bm.top) < 0.5
        && Math.abs(am.left - bm.left) < 0.5
        && Math.abs(am.width - bm.width) < 0.5
        && Math.abs(am.height - bm.height) < 0.5);
      return a.docked === b.docked
        && a.narrow === b.narrow
        && Math.abs(a.top - b.top) < 0.5
        && Math.abs(a.right - b.right) < 0.5
        && Math.abs(a.width - b.width) < 0.5
        && Math.abs(a.maxHeight - b.maxHeight) < 0.5
        && sameMax;
    }

    function TodoFloat(props) {
      const ctx = props.ctx;
      const t = useLocaleTick(ctx);
      const skinMode = useSyncExternalStore(subscribeSkinMode, getSkinMode);
      const floatSkin = resolveSkinColor(skinMode, useDshSkinScheme(props.useTheme));
      const open = useSyncExternalStore(subscribeFloat, getFloatOpen);
      const conversation = props.usePanelInfo ? props.usePanelInfo((info) => info.activePanelId === null) : true;
      const [layout, setLayout] = useState(null);
      const [maximized, setMaximized] = useState(false);
      const prevNarrow = useRef(null);

      // always measure (even when hidden) — window width decides docked vs narrow
      useEffect(() => {
        if (!conversation) { setLayout(null); return undefined; }
        let raf = 0;
        let stopped = false;
        const run = () => {
          raf = 0;
          if (stopped) return;
          const next = measureFloatLayout();
          if (!next) { setLayout(null); return; }
          setLayout((prev) => (sameLayout(prev, next) ? prev : next));
          const was = prevNarrow.current;
          // Only collapse on the very first narrow measurement (default state).
          // Once the user has opened the float, a layout change (e.g. opening the
          // DSH right sidebar) must not silently hide it.
          if (next.narrow && was === null) setFloatOpen(false);
          if (!next.narrow && was === true) setFloatOpen(true);        // wide again: auto re-dock
          prevNarrow.current = next.narrow;
        };
        const schedule = () => { if (!raf && !stopped) raf = requestAnimationFrame(run); };
        schedule();
        const timer = setInterval(schedule, 250);
        window.addEventListener('resize', schedule);
        let ro = null;
        const content = document.querySelector('[data-conversation-content]');
        if (content && typeof ResizeObserver !== 'undefined') {
          ro = new ResizeObserver(schedule);
          ro.observe(content);
        }
        return () => {
          stopped = true;
          clearInterval(timer);
          window.removeEventListener('resize', schedule);
          if (ro) ro.disconnect();
          if (raf) cancelAnimationFrame(raf);
          if (content) content.style.removeProperty('--dsh-chat-end-reserve');
          // The probe may live on the aside (active chat) or on the resident
          // body (new/blank session); remove every one so a later transition
          // cannot leave a stale probe behind.
          document.querySelectorAll('[data-dsh-todo-gutter]').forEach((p) => p.remove());
        };
      }, [conversation]);

      // Maximizing only changes the float's footprint. Closing the float
      // returns the next float to docked, independently of the right sidebar.
      useEffect(() => {
        if (!open) setMaximized(false);
      }, [open]);

      // A maximized float behaves as an in-place overlay: Esc restores the
      // normal card (it does not close the float).
      useEffect(() => {
        if (!maximized) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') setMaximized(false); };
        document.addEventListener('keydown', onKey, true);
        return () => document.removeEventListener('keydown', onKey, true);
      }, [maximized]);

      // overlay: click outside / Esc closes; pointer inside the overlay does not
      const overlayOpen = !!(open && layout && layout.narrow && conversation && !maximized);
      useEffect(() => {
        if (!overlayOpen) return undefined;
        const onDown = (e) => {
          const path = e.composedPath ? e.composedPath() : [];
          if (path.some((el) => el && el.classList && el.classList.contains('dsh-todo-float'))) return;
          if (path.some((el) => el && el.getAttribute && el.getAttribute('data-dsh-todo-toggle'))) return;
          // DSH's right sidebar is an independent surface: interacting with or
          // collapsing it must never dismiss the floating card.
          if (path.some((el) => el && typeof el.hasAttribute === 'function'
            && (el.hasAttribute('data-sidebar-right-panel') || el.hasAttribute('data-sidebar-right-toggle')))) return;
          setFloatOpen(false);
        };
        const onKey = (e) => {
          if (e.key !== 'Escape') return;
          const target = e.target;
          if (target && typeof target.closest === 'function' && target.closest('[data-sidebar-right-panel]')) return;
          setFloatOpen(false);
        };
        document.addEventListener('mousedown', onDown, true);
        document.addEventListener('keydown', onKey, true);
        return () => {
          document.removeEventListener('mousedown', onDown, true);
          document.removeEventListener('keydown', onKey, true);
        };
      }, [overlayOpen]);

      if (!open || !conversation || !layout) return null;
      const maxed = !!(maximized && layout.maximize);
      const style = maxed
        ? {
          top: layout.maximize.top + 'px',
          left: layout.maximize.left + 'px',
          width: layout.maximize.width + 'px',
          height: layout.maximize.height + 'px',
          colorScheme: floatSkin
        }
        : {
          top: layout.top + 'px',
          right: layout.right + 'px',
          width: layout.width + 'px',
          maxHeight: layout.maxHeight + 'px',
          colorScheme: floatSkin
        };
      return h('div', {
        className: 'dsh-todo-float ' + (maxed ? 'is-docked is-maximized' : layout.docked ? 'is-docked' : 'is-overlay'),
        style,
        role: 'complementary',
        'aria-label': t('heading'),
        'data-dsh-todo-skin': floatSkin,
        'data-dsh-todo-skin-mode': skinMode,
        'data-dsh-todo-maximized': maxed ? 'true' : undefined
      }, h(TodoPanel, { ctx, variant: 'float', useTheme: props.useTheme, maximized: maxed, onToggleMaximize: () => setMaximized((v) => !v) }));
    }

    // ---------------------------------------------------- main page (PRD §19)
    const MASTER_CSS = `
  .dsh-todo-master{
    --dsw-font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Hiragino Sans GB','Microsoft YaHei','Helvetica Neue',Helvetica,Arial,sans-serif;
    --bg:#ffffff;--bg-hover:#f0f1f3;--bg-active:#eceef1;--fg:#1d1d1f;--fg-secondary:#636973;--fg-caption:#626a77;
    --border:#e6e7ea;--border-soft:#eef0f3;--border-strong:#d8d9dd;
    --accent:#4176e6;--accent-strong:#3362c8;--accent-soft:#edf3ff;
    --success:#18a058;--success-soft:#eaf7ef;--warn:#935900;--warn-soft:#fff4de;--danger:#dc2626;
    --shadow-card:0 1px 2px rgba(15,23,42,.03),0 12px 28px rgba(15,23,42,.035);
    position:relative;height:100%;min-height:0;display:flex;flex-direction:column;overflow:hidden;
    background:var(--bg);color:var(--fg);font-family:var(--dsw-font-family);font-size:16px;
    -webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;
  }
  .dsh-todo-master *{box-sizing:border-box}
  .dsh-todo-master button{font-family:inherit;color:inherit;cursor:pointer}
  .dsh-todo-master input{color:inherit}
  .dsh-todo-master :focus-visible{outline:2px solid var(--accent);outline-offset:2px}
  .dsh-todo-master .dm-state{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}
  .dsh-todo-master .parent-item.is-complete .mini-bar i{background:#16a34a}
  .dsh-todo-master .md-loading{flex:1;display:grid;place-items:center;color:var(--fg-caption);font-size:12px}
.dsh-todo-master .main-head{
    height:56px;flex:none;display:flex;align-items:center;gap:11px;padding:0 24px;
    border-bottom:1px solid var(--border);background:var(--bg);min-width:0;position:relative;
  }
.dsh-todo-master .main-head .ttl{font-size:20px;line-height:28px;font-weight:700;letter-spacing:.005em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:360px}
.dsh-todo-master .head-tabs{display:flex;align-items:stretch;gap:15px;height:100%;margin-left:6px}
.dsh-todo-master .htab{position:relative;display:flex;align-items:center;font-size:12.5px;color:var(--fg-caption)}
.dsh-todo-master .htab.active{color:var(--accent-strong);font-weight:600}
.dsh-todo-master .htab.active::after{content:"";position:absolute;left:0;right:0;bottom:0;height:2px;border-radius:2px 2px 0 0;background:var(--accent)}
.dsh-todo-master .head-divider{width:1px;height:15px;background:var(--border);flex:none}
.dsh-todo-master .workspace-label{font-size:12px;color:var(--fg-caption);white-space:nowrap}
.dsh-todo-master .sp{flex:1;min-width:0}
.dsh-todo-master .head-ic{width:28px;height:28px;border-radius:7px;display:grid;place-items:center;color:#7e8590;flex:none;border:0;background:transparent;padding:0;cursor:pointer}
.dsh-todo-master .head-ic svg{width:17px;height:17px}
.dsh-todo-master .head-ic:hover{background:#f0f2f5;color:var(--fg)}
.dsh-todo-master .device-wrap{position:relative;flex:none}
.dsh-todo-master .device-switch{
    height:30px;display:flex;align-items:center;gap:6px;padding:0 8px;
    border:1px solid var(--border);border-radius:8px;background:#fff;
    color:var(--fg);font-size:11.5px;font-weight:550;white-space:nowrap;
  }
.dsh-todo-master .device-switch:hover{background:#f6f8fb;border-color:#cdd8ea}
.dsh-todo-master .device-switch svg{width:14px;height:14px;flex:none}
.dsh-todo-master .device-switch .device-chev{color:#626a77;font-size:10px;line-height:1;margin-left:1px}
.dsh-todo-master .device-menu{
    position:absolute;top:36px;left:0;width:262px;z-index:45;padding:5px;
    background:#fff;border:1px solid var(--border);border-radius:11px;
    box-shadow:0 12px 32px rgba(15,23,42,.16);
  }
.dsh-todo-master .dm-title{padding:6px 8px 5px;font-size:10px;font-weight:600;color:#626a77;letter-spacing:.03em}
.dsh-todo-master .dm-item{
    display:flex;align-items:center;gap:8px;width:100%;height:36px;padding:0 8px;
    border:0;border-radius:8px;background:transparent;text-align:left;color:var(--fg);font:inherit;font-size:11.5px;
  }
.dsh-todo-master .dm-item:hover{background:#f2f5fa}
.dsh-todo-master .dm-item svg{width:15px;height:15px;flex:none;color:#626a77}
.dsh-todo-master .dm-item.is-active{background:var(--accent-soft);color:var(--accent-strong);font-weight:600}
.dsh-todo-master .dm-item.is-active svg{color:var(--accent)}
.dsh-todo-master .dm-status{width:6px;height:6px;border-radius:50%;flex:none;background:#16a34a}
.dsh-todo-master .dm-status.offline{background:#a0a7b1}
.dsh-todo-master .dm-check{margin-left:auto;color:var(--accent);font-size:12px;font-weight:700}
.dsh-todo-master .dm-foot{border-top:1px solid var(--border-soft);margin-top:4px;padding:7px 8px 4px;font-size:10px;line-height:1.5;color:#626a77}
.dsh-todo-master .dm-add-device{display:flex;align-items:center;gap:8px;width:100%;height:36px;padding:0 8px;border:0;border-top:1px solid var(--border-soft);margin-top:4px;background:transparent;text-align:left;color:var(--accent-strong);font:inherit;font-size:11.5px;cursor:pointer}
.dsh-todo-master .dm-add-device:hover{background:#f2f5fa}
.dsh-todo-master .dm-add-plus{font-size:14px;line-height:1;color:var(--accent)}
.dsh-todo-master .overall-stats{display:flex;align-items:center;gap:7px;font-size:11.5px;color:var(--fg-secondary);white-space:nowrap}
.dsh-todo-master .overall-stats b{color:var(--fg);font-weight:600;font-variant-numeric:tabular-nums}
.dsh-todo-master .overall-stats .stat-dot{font-style:normal;color:#c0c5cd}
.dsh-todo-master .overall-stats .overall-done b{color:var(--accent-strong)}
.dsh-todo-master .todo-page{
    flex:1;min-height:0;padding:20px 22px 22px;display:flex;flex-direction:column;overflow:hidden;
    background:
      radial-gradient(720px 340px at 96% -10%, rgba(65,118,230,.075), transparent 68%),
      linear-gradient(180deg,#f8f9fb 0%,#f3f5f8 100%);
  }
.dsh-todo-master .master-detail{
    flex:1;min-height:0;width:100%;max-width:1240px;margin:0 auto;
    display:flex;gap:16px;
  }
.dsh-todo-master .parent-pane,.dsh-todo-master .child-pane{
    background:var(--bg);border:1px solid rgba(23,32,51,.075);border-radius:14px;
    box-shadow:var(--shadow-card);display:flex;flex-direction:column;min-height:0;overflow:hidden;
  }
.dsh-todo-master .parent-pane{flex:0 0 366px;min-width:0}
.dsh-todo-master .parent-pane:focus,.dsh-todo-master .child-pane:focus{outline:none}
.dsh-todo-master .child-pane{flex:1;min-width:0;position:relative}
.dsh-todo-master .pane-head{display:flex;align-items:center;gap:10px;padding:17px 17px 11px;flex:none}
.dsh-todo-master .pane-ico{width:34px;height:34px;flex:none;border-radius:9px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent)}
.dsh-todo-master .pane-ico svg{width:18px;height:18px}
.dsh-todo-master .pane-head h2{margin:0;font-size:16px;font-weight:700;line-height:1.3;letter-spacing:.005em}
.dsh-todo-master .pane-sub{margin:3px 0 0;font-size:11px;line-height:1.45;color:var(--fg-caption);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsh-todo-master .pane-count{
    margin-left:auto;flex:none;min-width:26px;height:24px;padding:0 8px;border-radius:999px;
    display:grid;place-items:center;background:#f2f4f7;color:#606773;
    font-size:11px;font-weight:600;font-variant-numeric:tabular-nums;
  }
.dsh-todo-master .add-form{
    display:flex;align-items:center;gap:5px;height:40px;padding:0 5px 0 10px;
    background:#f6f7fa;border:1px solid transparent;border-radius:10px;
    transition:background .16s ease,border-color .16s ease,box-shadow .16s ease;
  }
.dsh-todo-master .parent-pane > .add-form{margin:0 14px;flex:none}
.dsh-todo-master .child-detail .add-form{margin-top:16px}
.dsh-todo-master .add-form:focus-within{background:#fff;border-color:rgba(65,118,230,.55);box-shadow:0 0 0 3px rgba(65,118,230,.11)}
.dsh-todo-master .add-ico{width:16px;height:16px;flex:none;display:grid;place-items:center;color:#8c94a1}
.dsh-todo-master .add-ico svg{width:16px;height:16px}
.dsh-todo-master .add-form input{
    flex:1;min-width:0;height:100%;border:0;background:transparent;outline:none;
    font-size:12.5px;color:var(--fg);padding:0 2px;
  }
.dsh-todo-master .add-form input::placeholder{color:#929aa6}
.dsh-todo-master .add-btn{
    flex:none;height:28px;padding:0 11px;border:0;border-radius:7px;
    font-size:11.5px;font-weight:600;background:var(--accent-strong);color:#fff;
    transition:background .15s ease,color .15s ease;
  }
.dsh-todo-master .add-btn:not(:disabled):hover{background:#2a53b0}
.dsh-todo-master .add-btn:disabled{cursor:default;background:transparent;color:#a0a7b1}
.dsh-todo-master .ws-tabs-row{
    flex:none;display:flex;align-items:center;gap:5px;margin:0 0 11px;padding:0 2px;
  }
.dsh-todo-master .ws-tabs{
    flex:1;min-width:0;display:flex;align-items:center;gap:4px;
    overflow-x:auto;scrollbar-width:none;scroll-behavior:smooth;
  }
.dsh-todo-master .ws-tabs::-webkit-scrollbar{display:none}
.dsh-todo-master .ws-tab{
    flex:none;height:30px;max-width:180px;padding:0 10px;border:1px solid transparent;border-radius:8px;
    background:transparent;color:#626a77;font-size:11.5px;font-weight:500;white-space:nowrap;
    display:inline-flex;align-items:center;gap:6px;overflow:hidden;
    transition:background .15s ease,border-color .15s ease,color .15s ease;
  }
.dsh-todo-master .ws-tab-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-todo-master .ws-tab:hover{background:#eef0f4;color:var(--fg)}
.dsh-todo-master .ws-tab.is-active{
    background:#fff;border-color:rgba(65,118,230,.3);color:var(--accent-strong);font-weight:600;
    box-shadow:0 1px 2px rgba(15,23,42,.07);
  }
.dsh-todo-master .ws-tab-count{
    flex:none;min-width:17px;height:17px;padding:0 5px;border-radius:999px;display:grid;place-items:center;
    background:#e9ecf1;color:#5d6572;font-size:10px;font-weight:600;font-variant-numeric:tabular-nums;
  }
.dsh-todo-master .ws-tab.is-active .ws-tab-count{background:var(--accent-soft);color:var(--accent-strong)}
.dsh-todo-master .ws-nav,.dsh-todo-master .ws-add{
    flex:none;width:26px;height:26px;padding:0;border:1px solid var(--border);border-radius:7px;
    background:#fff;color:#626a77;display:grid;place-items:center;font-size:14px;line-height:1;
  }
.dsh-todo-master .ws-nav:hover:not(:disabled),.dsh-todo-master .ws-add:hover{background:#f2f5fa;border-color:#cdd8ea;color:var(--accent-strong)}
.dsh-todo-master .ws-nav:disabled{opacity:.35;cursor:default}
.dsh-todo-master .ws-add{color:var(--accent);border-color:rgba(65,118,230,.32);font-size:15px}
.dsh-todo-master .filter-tabs{
    flex:none;display:flex;gap:2px;margin:12px 14px 6px;padding:3px;height:34px;
    background:#f2f4f7;border-radius:9px;
  }
.dsh-todo-master .filter-tab{
    flex:1;min-width:0;border:0;background:transparent;border-radius:7px;
    display:flex;align-items:center;justify-content:center;gap:5px;
    color:#626a77;font-size:11.5px;font-weight:500;white-space:nowrap;
    transition:background .15s ease,color .15s ease,box-shadow .15s ease;
  }
.dsh-todo-master .filter-tab span{font-size:10.5px;color:#8a919d;font-variant-numeric:tabular-nums}
.dsh-todo-master .filter-tab:hover{background:rgba(255,255,255,.6);color:var(--fg)}
.dsh-todo-master .filter-tab[aria-pressed="true"]{
    background:#fff;color:var(--fg);font-weight:600;
    box-shadow:0 1px 2px rgba(15,23,42,.08),0 0 0 1px rgba(15,23,42,.04);
  }
.dsh-todo-master .filter-tab[aria-pressed="true"] span{color:var(--fg-secondary)}
.dsh-todo-master .parent-list{
    flex:1;min-height:0;overflow-y:auto;padding:2px 8px 12px 10px;
    display:flex;flex-direction:column;gap:3px;scrollbar-width:thin;scrollbar-color:rgba(0,0,0,.12) transparent;
  }
.dsh-todo-master .parent-item{
    position:relative;display:flex;align-items:flex-start;gap:1px;flex:none;
    padding:9px 8px 9px 3px;border:1px solid transparent;border-radius:10px;
    transition:background .15s ease,border-color .15s ease;
  }
.dsh-todo-master .parent-item::before{
    content:"";position:absolute;left:0;top:13px;bottom:13px;width:3px;border-radius:3px;
    background:transparent;transition:background .15s ease;
  }
.dsh-todo-master .parent-item:hover{background:#f8f9fb}
.dsh-todo-master .parent-item.is-selected{background:#f2f6ff;border-color:rgba(65,118,230,.22)}
.dsh-todo-master .parent-item.is-selected::before{background:var(--accent)}
.dsh-todo-master .parent-item.is-selected:hover{background:#eff4ff}
.dsh-todo-master .parent-check{
    flex:none;width:28px;height:28px;padding:0;border:0;border-radius:7px;background:transparent;
    display:grid;place-items:center;margin-top:-1px;
  }
.dsh-todo-master .parent-check .box{
    width:17px;height:17px;border-radius:5px;border:1.5px solid #c7cdd7;background:#fff;
    display:grid;place-items:center;color:#fff;transition:background .15s ease,border-color .15s ease;
  }
.dsh-todo-master .parent-check:hover .box{border-color:var(--accent)}
.dsh-todo-master .parent-check .box svg{width:12px;height:12px;opacity:0}
.dsh-todo-master .parent-item.is-done .parent-check .box{background:#6b7381;border-color:#6b7381}
.dsh-todo-master .parent-item.is-done .parent-check .box svg{opacity:1}
.dsh-todo-master .parent-main{
    flex:1;min-width:0;border:0;background:transparent;padding:0 2px;border-radius:6px;
    text-align:left;display:block;font:inherit;color:inherit;
  }
.dsh-todo-master .parent-row-top{display:flex;align-items:flex-start;gap:7px}
.dsh-todo-master .parent-title{
    flex:1;min-width:0;font-size:12px;line-height:1.4;font-weight:550;color:var(--fg);
    overflow-wrap:anywhere;transition:color .15s ease;
  }
.dsh-todo-master .parent-item.is-selected .parent-title{font-weight:650;color:#193a76}
.dsh-todo-master .parent-item.is-done .parent-title{color:#646b77;font-weight:500}
.dsh-todo-master .parent-item.is-done.is-selected .parent-title{color:#4e5f7d}
.dsh-todo-master .parent-chev{
    flex:none;width:16px;height:18px;display:grid;place-items:center;color:#adb4bf;
    transition:transform .16s ease,color .16s ease;
  }
.dsh-todo-master .parent-chev svg{width:15px;height:15px}
.dsh-todo-master .parent-item:hover .parent-chev,.dsh-todo-master .parent-item.is-selected .parent-chev{transform:translateX(2px);color:var(--accent)}
.dsh-todo-master .parent-item.is-done .parent-chev{color:#b8bec8}
.dsh-todo-master .parent-meta{display:flex;align-items:center;gap:6px;margin-top:6px;min-height:14px;color:#626a77;font-size:10.5px;line-height:1;white-space:nowrap}
.dsh-todo-master .mini-bar{width:58px;height:4px;flex:none;border-radius:999px;background:#e9ecf1;overflow:hidden}
.dsh-todo-master .mini-bar i{display:block;height:100%;border-radius:inherit;background:var(--accent);
    transition:width var(--ds-transition-duration-slow,.3s) var(--ds-ease-in-out,cubic-bezier(.4,0,.2,1)),
      background-color var(--ds-transition-duration-slow,.3s) var(--ds-ease-in-out,cubic-bezier(.4,0,.2,1))}
.dsh-todo-master .parent-item.is-done .mini-bar i{background:#aeb6c2}
.dsh-todo-master .pmeta-count{font-variant-numeric:tabular-nums;letter-spacing:.005em}
.dsh-todo-master .pmeta-due{
    margin-left:auto;display:inline-flex;align-items:center;gap:3px;height:18px;padding:0 6px;
    border-radius:999px;background:var(--warn-soft);color:var(--warn);font-size:10px;font-weight:550;
  }
.dsh-todo-master .pmeta-due svg{width:11px;height:11px}
.dsh-todo-master .parent-item.is-done .pmeta-due{display:none}
.dsh-todo-master .parent-del{
    flex:none;width:22px;height:22px;margin:-2px -3px 0 0;padding:0;border:0;border-radius:6px;
    display:grid;place-items:center;background:transparent;color:#939ba7;opacity:0;
    transition:opacity .15s ease,background .15s ease,color .15s ease;
  }
.dsh-todo-master .parent-del svg{width:14px;height:14px}
.dsh-todo-master .parent-item:hover .parent-del,.dsh-todo-master .parent-item:focus-within .parent-del,.dsh-todo-master .parent-del:focus-visible{opacity:1}
.dsh-todo-master .parent-del:hover{background:#fff0f0;color:var(--danger)}
.dsh-todo-master .trash-tools{
    flex:none;display:flex;align-items:center;gap:8px;margin:0 14px 4px;
    padding:6px 9px;border-radius:8px;background:#f4f6f9;
    font-size:10.5px;line-height:1.4;color:#626a77;
  }
.dsh-todo-master .trash-tools .sp{flex:1}
.dsh-todo-master .trash-clear{
    flex:none;height:24px;padding:0 8px;border:1px solid #d9dee6;border-radius:6px;
    background:#fff;color:#626a77;font-size:10.5px;font-weight:600;
  }
.dsh-todo-master .trash-clear:not(:disabled):hover{background:#fff0f0;border-color:#f0c4c4;color:var(--danger)}
.dsh-todo-master .trash-clear:disabled{opacity:.45;cursor:default}
.dsh-todo-master .parent-item.is-trash .parent-title{color:#646b77;font-weight:500}
.dsh-todo-master .parent-item.is-trash .parent-chev{display:none}
.dsh-todo-master .parent-item.is-trash .parent-check{color:var(--accent)}
.dsh-todo-master .parent-item.is-trash .parent-check .box{border-color:#b9cbf1;background:#f6f9ff;color:var(--accent)}
.dsh-todo-master .parent-item.is-trash .parent-check:hover .box{border-color:var(--accent);background:#edf3ff}
.dsh-todo-master .parent-item.is-trash .parent-check .box svg{width:13px;height:13px;opacity:1}
.dsh-todo-master .parent-item.is-trash .pmeta-due{display:none}
.dsh-todo-master .parent-empty{
    padding:36px 18px 30px;display:flex;flex-direction:column;align-items:center;gap:10px;
    text-align:center;color:var(--fg-caption);font-size:12px;
  }
.dsh-todo-master .parent-empty .pe-ico{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:#f2f4f7;color:#97a0ad}
.dsh-todo-master .parent-empty .pe-ico svg{width:20px;height:20px}
.dsh-todo-master .parent-empty p{margin:0}
.dsh-todo-master .child-head{
    height:51px;flex:none;display:flex;align-items:center;gap:8px;padding:0 16px 0 20px;
    border-bottom:1px solid var(--border-soft);min-width:0;
  }
.dsh-todo-master .child-head .head-ico{
    width:26px;height:26px;border-radius:8px;display:grid;place-items:center;
    background:var(--accent-soft);color:var(--accent);flex:none;
  }
.dsh-todo-master .child-head .head-ico svg{width:16px;height:16px}
.dsh-todo-master .child-head h3{margin:0;font-size:16px;font-weight:700;line-height:1.3;white-space:nowrap;flex:none}
.dsh-todo-master .child-context{
    min-width:0;font-size:11.5px;color:var(--fg-caption);
    overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  }
.dsh-todo-master .child-context.has-parent{color:#646b77}
.dsh-todo-master .collapse-btn{
    margin-left:auto;flex:none;width:28px;height:28px;padding:0;border:0;border-radius:7px;
    display:grid;place-items:center;background:transparent;color:#858d99;transition:background .15s ease,color .15s ease;
  }
.dsh-todo-master .collapse-btn:hover{background:#f0f2f5;color:var(--fg)}
.dsh-todo-master .collapse-btn svg{width:15px;height:15px}
.dsh-todo-master .child-empty{
    flex:1;min-height:0;position:relative;display:flex;flex-direction:column;
    align-items:center;justify-content:center;text-align:center;padding:24px 32px 46px;
  }
.dsh-todo-master .child-empty::before{
    content:"";position:absolute;inset:0;pointer-events:none;
    background-image:radial-gradient(rgba(23,32,51,.085) 1px, transparent 1.2px);
    background-size:18px 18px;
    -webkit-mask-image:radial-gradient(ellipse 72% 64% at 50% 42%, #000 0%, transparent 76%);
    mask-image:radial-gradient(ellipse 72% 64% at 50% 42%, #000 0%, transparent 76%);
  }
.dsh-todo-master .child-empty > *{position:relative}
.dsh-todo-master .empty-art{width:280px;max-width:100%;margin-bottom:14px;filter:drop-shadow(0 10px 18px rgba(28,48,88,.06))}
.dsh-todo-master .empty-art svg{display:block;width:100%;height:auto}
.dsh-todo-master .empty-title{margin:0 0 8px;font-size:22px;font-weight:700;letter-spacing:-.01em;color:var(--fg)}
.dsh-todo-master .empty-copy{margin:0;max-width:335px;font-size:12.5px;line-height:1.72;color:var(--fg-secondary);text-align:center}
.dsh-todo-master .empty-tips{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:22px}
.dsh-todo-master .tip-chip{
    display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 9px;
    background:#f4f6f9;border-radius:8px;color:#626a77;font-size:10.5px;white-space:nowrap;
  }
.dsh-todo-master .tip-chip kbd{
    min-width:18px;height:18px;padding:0 4px;display:inline-grid;place-items:center;
    background:#fff;border:1px solid #d8dee7;border-radius:4px;box-shadow:0 1px 0 #d8dee7;
    font-family:inherit;font-size:10px;font-weight:600;color:#586170;line-height:1;
  }
.dsh-todo-master .child-detail{flex:1;min-height:0;display:flex;flex-direction:column}
.dsh-todo-master .detail-body{
    flex:1;min-height:0;overflow-y:auto;padding:20px 24px 16px;display:flex;flex-direction:column;
    scrollbar-width:thin;scrollbar-color:rgba(0,0,0,.12) transparent;
  }
.dsh-todo-master .detail-body.swap-in > *{animation:detailIn .2s ease-out both}
@keyframes detailIn{from{opacity:.35;transform:translateY(4px)}to{opacity:1;transform:none}}
.dsh-todo-master .detail-hero{display:flex;align-items:flex-start;justify-content:space-between;gap:18px}
.dsh-todo-master .detail-heading{min-width:0}
.dsh-todo-master .detail-title{
    margin:0 0 8px;font-size:22px;font-weight:700;line-height:1.38;letter-spacing:-.012em;
    color:var(--fg);overflow-wrap:anywhere;
  }
.dsh-todo-master .detail-tags{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-height:23px}
.dsh-todo-master .tag{
    display:inline-flex;align-items:center;gap:5px;height:23px;padding:0 8px;border-radius:999px;
    font-size:10.5px;font-weight:550;line-height:1;white-space:nowrap;
    background:#f2f4f7;color:#5c6471;
  }
.dsh-todo-master .tag-dot{width:5px;height:5px;border-radius:50%;background:currentColor;flex:none}
.dsh-todo-master .tag.status{background:#edf3ff;color:#315aae}
.dsh-todo-master .tag.ready,.dsh-todo-master .tag.done{background:var(--success-soft);color:#177347}
.dsh-todo-master .tag.due{background:var(--warn-soft);color:var(--warn)}
.dsh-todo-master .tag svg{width:11px;height:11px}
.dsh-todo-master .ring-wrap{flex:none;position:relative;width:54px;height:54px;display:grid;place-items:center}
.dsh-todo-master .ring-wrap svg{width:54px;height:54px;display:block}
.dsh-todo-master .ring-bg{fill:none;stroke:#edf0f4;stroke-width:4.5}
.dsh-todo-master .ring-fg{fill:none;stroke:var(--accent);stroke-width:4.5;stroke-linecap:round;
    transition:stroke-dasharray var(--ds-transition-duration-slow,.3s) var(--ds-ease-in-out,cubic-bezier(.4,0,.2,1)),
      stroke var(--ds-transition-duration-slow,.3s) var(--ds-ease-in-out,cubic-bezier(.4,0,.2,1)),
      opacity .12s linear}
.dsh-todo-master .ring-fg.all-done{stroke:#16a34a}
.dsh-todo-master .ring-val{position:absolute;font-size:11.5px;font-weight:650;color:var(--fg);font-variant-numeric:tabular-nums;letter-spacing:-.01em}
.dsh-todo-master .bar-track{height:6px;border-radius:999px;background:#edf0f4;overflow:hidden;margin-top:15px}
.dsh-todo-master .bar-fill{display:block;height:100%;border-radius:inherit;background:var(--accent);
    transition:width var(--ds-transition-duration-slow,.3s) var(--ds-ease-in-out,cubic-bezier(.4,0,.2,1)),
      background-color var(--ds-transition-duration-slow,.3s) var(--ds-ease-in-out,cubic-bezier(.4,0,.2,1))}
.dsh-todo-master .bar-fill.all-done{background:#16a34a}
.dsh-todo-master .bar-meta{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:7px;font-size:11.5px;line-height:1.4;color:#626a77}
.dsh-todo-master .bar-meta b{color:var(--fg-secondary);font-weight:600;font-variant-numeric:tabular-nums}
.dsh-todo-master .bar-meta span:last-child{white-space:nowrap;color:#626a77}
.dsh-todo-master .sub-list-head{
    display:flex;align-items:center;gap:6px;margin:16px 4px 6px;
    font-size:13px;color:#6f7784;font-weight:650;
  }
.dsh-todo-master .sub-list-head .count{
    min-width:20px;height:20px;padding:0 6px;border-radius:999px;display:grid;place-items:center;
    background:#eff2f6;color:#5e6673;font-size:10.5px;font-weight:600;font-variant-numeric:tabular-nums;
  }
.dsh-todo-master .sub-list-head .list-hint{margin-left:auto;font-size:10.5px;font-weight:400;color:#626a77;letter-spacing:.01em}
.dsh-todo-master .subtask-list{display:flex;flex-direction:column;gap:2px;padding-bottom:2px}
.dsh-todo-master .subtask-row{
    display:flex;align-items:flex-start;gap:5px;padding:5px 5px 5px 2px;margin:0 -3px;
    border-radius:9px;transition:background .15s ease;
  }
.dsh-todo-master .subtask-row:hover{background:#f8f9fb}
.dsh-todo-master .sub-check{
    flex:none;width:28px;height:28px;padding:0;border:0;border-radius:7px;background:transparent;
    display:grid;place-items:center;
  }
.dsh-todo-master .sub-check .sbox{
    width:18px;height:18px;border-radius:5.5px;border:1.5px solid #c5ccd7;background:#fff;
    display:grid;place-items:center;color:#fff;
    transition:background .15s ease,border-color .15s ease,transform .15s ease;
  }
.dsh-todo-master .sub-check:hover .sbox{border-color:var(--accent);background:#f2f7ff}
.dsh-todo-master .sub-check .sbox svg{width:12px;height:12px;opacity:0;transform:scale(.65);transition:opacity .15s ease,transform .15s ease}
.dsh-todo-master .subtask-row.is-done .sub-check .sbox{background:#6d7582;border-color:#6d7582}
.dsh-todo-master .subtask-row.is-done .sub-check .sbox svg{opacity:1;transform:scale(1)}
.dsh-todo-master .subtask-row.is-done .sub-check:hover .sbox{background:#646c79;border-color:#646c79}
.dsh-todo-master .sub-title{
    flex:1;min-width:0;padding-top:4px;font-size:12px;line-height:1.5;color:var(--fg);
    overflow-wrap:anywhere;transition:color .15s ease;
  }
.dsh-todo-master .subtask-row.is-done .sub-title{color:#646b77}
.dsh-todo-master .subtask-row.just-added .sub-title{animation:addedGlow 1.25s ease-out both}
@keyframes addedGlow{0%{background:rgba(65,118,230,.16);border-radius:5px;box-shadow:0 0 0 4px rgba(65,118,230,.12)}100%{background:transparent;box-shadow:0 0 0 12px rgba(65,118,230,0)}}
.dsh-todo-master .sub-del{
    flex:none;width:28px;height:28px;padding:0;border:0;border-radius:7px;background:transparent;
    display:grid;place-items:center;color:#939ba7;opacity:0;
    transition:opacity .15s ease,background .15s ease,color .15s ease;
  }
.dsh-todo-master .sub-del svg{width:15px;height:15px}
.dsh-todo-master .subtask-row:hover .sub-del,.dsh-todo-master .subtask-row:focus-within .sub-del,.dsh-todo-master .sub-del:focus-visible{opacity:1}
.dsh-todo-master .sub-del:hover{background:#fff0f0;color:var(--danger)}
@media (hover:none){.dsh-todo-master .sub-del,.dsh-todo-master .parent-del{opacity:.55}}
.dsh-todo-master .sub-empty{
    display:flex;flex-direction:column;align-items:center;gap:5px;text-align:center;
    padding:34px 14px 28px;color:var(--fg-secondary);
  }
.dsh-todo-master .sub-empty .empty-mini-ico{
    width:44px;height:44px;margin-bottom:5px;border-radius:13px;display:grid;place-items:center;
    background:#f2f5fa;color:#7e8897;border:1px dashed #d4dae4;
  }
.dsh-todo-master .sub-empty .empty-mini-ico svg{width:19px;height:19px}
.dsh-todo-master .sub-empty h4{margin:0;font-size:13px;font-weight:600;color:var(--fg)}
.dsh-todo-master .sub-empty p{margin:0;font-size:11.5px;line-height:1.65;color:var(--fg-caption)}
.dsh-todo-master .detail-foot{
    display:flex;align-items:flex-start;gap:6px;margin-top:12px;padding:9px 0 2px;
    border-top:1px solid var(--border-soft);font-size:10.5px;line-height:1.55;color:#626a77;
  }
.dsh-todo-master .detail-foot:empty{display:none}
.dsh-todo-master .detail-foot svg{width:14px;height:14px;flex:none;margin-top:1px;color:#9aa3af}
.dsh-todo-master .toast{
    position:absolute;left:50%;bottom:18px;z-index:90;max-width:420px;
    transform:translate(-50%,8px);opacity:0;pointer-events:none;
    background:#1e2127;color:#fff;font-size:12px;line-height:1.5;padding:8px 14px;border-radius:10px;
    box-shadow:0 8px 28px rgba(15,23,42,.22);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
    transition:opacity .18s ease,transform .18s ease;
  }
.dsh-todo-master .toast.show{opacity:1;transform:translate(-50%,0)}
@media (max-width:1180px){.dsh-todo-master body{padding:12px 14px}
.dsh-todo-master .window{width:calc(100vw - 28px)}
.dsh-todo-master .sidebar{width:218px}
.dsh-todo-master .parent-pane{flex-basis:326px}
.dsh-todo-master .overall-stats{display:none}
.dsh-todo-master .chat-scroll,.dsh-todo-master .composer-wrap{padding-left:28px;padding-right:28px}}
@media (max-width:980px){.dsh-todo-master body{overflow:auto;justify-content:flex-start}
.dsh-todo-master .window{height:auto;min-height:calc(100vh - 92px)}
.dsh-todo-master .sidebar{width:188px}
.dsh-todo-master .brand .badge{display:none}
.dsh-todo-master .pane-sub{display:none}
.dsh-todo-master .parent-pane{flex-basis:288px}
.dsh-todo-master .todo-page{padding:14px}
.dsh-todo-master .master-detail{gap:10px}
.dsh-todo-master .head-divider,.dsh-todo-master .workspace-label{display:none}
.dsh-todo-master .user-bubble{max-width:100%}
.dsh-todo-master .chip:nth-of-type(2),.dsh-todo-master .cmodel{display:none}}
@media (max-width:760px){.dsh-todo-master body{padding:8px}
.dsh-todo-master .demo-bar{font-size:11px;overflow-x:auto;max-width:calc(100vw - 16px)}
.dsh-todo-master .demo-arrow{display:none}
.dsh-todo-master .window{width:calc(100vw - 16px);height:calc(100vh - 84px);min-height:0}
.dsh-todo-master .sidebar{width:172px}
.dsh-todo-master .brand{padding:12px 12px 6px}
.dsh-todo-master .brand .name{font-size:13.5px}
.dsh-todo-master .brand .collapse{display:none}
.dsh-todo-master .side-pad,.dsh-todo-master .workspaces,.dsh-todo-master .nav-item.static{display:none}
.dsh-todo-master .nav{padding:12px 8px 4px}
.dsh-todo-master .nav-item{height:36px}
.dsh-todo-master .side-foot{justify-content:center;padding:9px}
.dsh-todo-master .side-foot > div:not(.avatar){display:none}
.dsh-todo-master .main-head{padding:0 14px}
.dsh-todo-master .todo-page{padding:10px;overflow-y:auto}
.dsh-todo-master .master-detail{flex-direction:column;flex:none;min-height:0;gap:10px}
.dsh-todo-master .parent-pane{flex:none;height:330px}
.dsh-todo-master .child-pane{flex:none;height:430px}}
@media (max-height:840px) and (min-width:761px){.dsh-todo-master body{padding:10px 24px;gap:8px}
.dsh-todo-master .window{height:calc(100vh - 80px);min-height:0}
.dsh-todo-master .pane-head{padding:12px 16px 8px}
.dsh-todo-master .pane-ico{width:30px;height:30px}
.dsh-todo-master .pane-head h2{font-size:15px}
.dsh-todo-master .pane-sub{font-size:10.5px;margin-top:2px}
.dsh-todo-master .parent-pane > .add-form{margin:0 12px}
.dsh-todo-master .add-form{height:36px}
.dsh-todo-master .filter-tabs{margin:8px 12px 4px;height:32px}
.dsh-todo-master .parent-list{padding:2px 8px 8px 10px;gap:2px}
.dsh-todo-master .parent-item{padding:7px 8px 7px 3px}
.dsh-todo-master .parent-title{font-size:12px}
.dsh-todo-master .parent-meta{margin-top:4px}
.dsh-todo-master .parent-chev{height:17px}
.dsh-todo-master .child-head{height:46px}
.dsh-todo-master .detail-body{padding:15px 22px 12px}
.dsh-todo-master .detail-title{font-size:20px;margin-bottom:6px}
.dsh-todo-master .ring-wrap,.dsh-todo-master .ring-wrap svg{width:48px;height:48px}
.dsh-todo-master .ring-val{font-size:10.5px}
.dsh-todo-master .bar-track{margin-top:10px}
.dsh-todo-master .child-detail .add-form{margin-top:12px}
.dsh-todo-master .sub-list-head{margin:11px 4px 4px}
.dsh-todo-master .subtask-row{padding:4px 5px 4px 2px}
.dsh-todo-master .sub-check{width:26px;height:26px}
.dsh-todo-master .sub-title{padding-top:3px;font-size:12px}
.dsh-todo-master .sub-del{width:26px;height:26px}
.dsh-todo-master .detail-foot{margin-top:8px;padding-top:7px}}
@media (prefers-reduced-motion:reduce){.dsh-todo-master *,.dsh-todo-master *::before,.dsh-todo-master *::after{animation-duration:.001ms !important;animation-iteration-count:1 !important;transition-duration:.001ms !important}}

/* Product row actions and recursive task tree on the master-detail surface. */
.dsh-todo-master .parent-item,.dsh-todo-master .subtask-row{position:relative}
.dsh-todo-master .md-task-node{min-width:0}
.dsh-todo-master .md-task-kids{margin:1px 0 2px 18px;padding-left:12px;border-left:1px solid var(--border);display:flex;flex-direction:column;gap:1px}
.dsh-todo-master .parent-item .rm-drag,.dsh-todo-master .subtask-row .rm-drag{display:none}
.dsh-todo-master .parent-item:hover .rm-drag,.dsh-todo-master .parent-item:focus-within .rm-drag,.dsh-todo-master .subtask-row:hover .rm-drag,.dsh-todo-master .subtask-row:focus-within .rm-drag{display:flex}
.dsh-todo-master .parent-item > .rm-drag{left:-9px;width:11px}
.dsh-todo-master .parent-item .rm-bell,.dsh-todo-master .subtask-row .rm-bell,.dsh-todo-master .parent-item .rm-add,.dsh-todo-master .subtask-row .rm-add,.dsh-todo-master .parent-item .rm-chat,.dsh-todo-master .subtask-row .rm-chat,.dsh-todo-master .parent-item .rm-prio,.dsh-todo-master .subtask-row .rm-prio{visibility:hidden}
.dsh-todo-master .parent-item:hover .rm-bell,.dsh-todo-master .parent-item:hover .rm-add,.dsh-todo-master .parent-item:hover .rm-chat,.dsh-todo-master .parent-item:hover .rm-prio,.dsh-todo-master .parent-item:focus-within .rm-bell,.dsh-todo-master .parent-item:focus-within .rm-add,.dsh-todo-master .parent-item:focus-within .rm-chat,.dsh-todo-master .parent-item:focus-within .rm-prio,.dsh-todo-master .subtask-row:hover .rm-bell,.dsh-todo-master .subtask-row:hover .rm-add,.dsh-todo-master .subtask-row:hover .rm-chat,.dsh-todo-master .subtask-row:hover .rm-prio,.dsh-todo-master .subtask-row:focus-within .rm-bell,.dsh-todo-master .subtask-row:focus-within .rm-add,.dsh-todo-master .subtask-row:focus-within .rm-chat,.dsh-todo-master .subtask-row:focus-within .rm-prio{visibility:visible}
.dsh-todo-master .parent-item .rm-prio.on,.dsh-todo-master .subtask-row .rm-prio.on{visibility:visible}
.dsh-todo-master .parent-item .rm-when,.dsh-todo-master .subtask-row .rm-when{visibility:hidden}
.dsh-todo-master .parent-item:hover .rm-when,.dsh-todo-master .parent-item:focus-within .rm-when,.dsh-todo-master .subtask-row:hover .rm-when,.dsh-todo-master .subtask-row:focus-within .rm-when{visibility:visible}
.dsh-todo-master .parent-item.dragging,.dsh-todo-master .md-task-node.dragging{opacity:.45}
.dsh-todo-master .parent-item.drop-inside,.dsh-todo-master .subtask-row.drop-inside,.dsh-todo-master .subtask-group.drop-inside{background:var(--accent-soft);box-shadow:inset 0 0 0 1px var(--accent)}
.dsh-todo-master .subtask-row{padding-left:1px;padding-right:1px}
.dsh-todo-master .subtask-row .rm-tools{margin-left:-3px}
.dsh-todo-master .subtask-row .rm-when{max-width:70px}
.dsh-todo-master .subtask-row .rm-del{display:grid}
.dsh-todo-master .subtask-row .md-mini-caret{width:14px;height:18px;padding:0;border:0;background:transparent;color:var(--fg-caption);display:grid;place-items:center;flex:none;cursor:pointer;border-radius:4px}
.dsh-todo-master .subtask-row .md-mini-caret svg{width:11px;height:11px;transition:transform .15s}
.dsh-todo-master .subtask-group.open .md-mini-caret svg{transform:rotate(90deg)}
.dsh-todo-master .subtask-row.subtask-group{font-weight:600}
.dsh-todo-master .md-task-node.unread > .subtask-row .sub-title{font-weight:650}
.dsh-todo-master [contenteditable="true"]{outline:1px solid var(--accent);border-radius:4px;background:var(--bg);cursor:text;min-width:20px;padding:0 2px;margin:0 -2px}
.dsh-todo-master .editable.is-empty::before{content:attr(data-placeholder);color:var(--fg-caption);font-weight:400;pointer-events:none}
.dsh-todo-master .parent-item.p3 .parent-check .box,.dsh-todo-master .md-task-node.p3 .subtask-row .sbox{border-color:var(--danger)}
.dsh-todo-master .parent-item.p2 .parent-check .box,.dsh-todo-master .md-task-node.p2 .subtask-row .sbox{border-color:var(--warn)}
.dsh-todo-master .parent-item.p1 .parent-check .box,.dsh-todo-master .md-task-node.p1 .subtask-row .sbox{border-color:var(--accent)}
.dsh-todo-master .md-shared-summary{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:11px;color:var(--fg-secondary);padding:2px 0 8px}
.dsh-todo-master .md-shared-summary .run{color:var(--fg-caption)}
.dsh-todo-master .md-shared-summary .unread{color:var(--success)}
.dsh-todo-master .md-shared-summary .wait{color:var(--warn)}
.dsh-todo-master .md-shared-summary .fail{color:var(--danger)}
.dsh-todo-master .md-shared-summary .zero{color:var(--fg-caption)}
.dsh-todo-master .subtask-row.done .sub-title{color:var(--fg-caption);text-decoration:line-through}
.dsh-todo-master .detail-foot{display:none}
.dsh-todo-master .parent-item:hover .st-icon,.dsh-todo-master .parent-item:focus-within .st-icon,.dsh-todo-master .subtask-row:hover .st-icon,.dsh-todo-master .subtask-row:focus-within .st-icon{display:none}
.dsh-todo-master .subtask-row:hover .rm-tools > .gcount,.dsh-todo-master .subtask-row:focus-within .rm-tools > .gcount{visibility:hidden}
.dsh-todo-master .toast{z-index:80}
@media (hover:none){.dsh-todo-master .parent-item .rm-drag,.dsh-todo-master .subtask-row .rm-drag{display:flex}.dsh-todo-master .parent-item .rm-bell,.dsh-todo-master .parent-item .rm-add,.dsh-todo-master .parent-item .rm-chat,.dsh-todo-master .parent-item .rm-prio,.dsh-todo-master .subtask-row .rm-bell,.dsh-todo-master .subtask-row .rm-add,.dsh-todo-master .subtask-row .rm-chat,.dsh-todo-master .subtask-row .rm-prio{visibility:visible}}

.dsh-todo-master .skin-switch-btn{width:28px;height:28px}
.dsh-todo-master .autolink-btn{width:28px;height:28px;border-radius:7px;display:grid;place-items:center;border:0;background:transparent;padding:0;color:#7e8590}
.dsh-todo-master .autolink-btn svg{width:17px;height:17px;display:block}
.dsh-todo-master .autolink-btn:hover{background:#f0f2f5;color:var(--accent)}
.dsh-todo-master .autolink-btn.on{color:var(--accent)}
.dsh-todo-master .settings-btn{color:#7e8590}
.dsh-todo-master .settings-btn:hover{background:#f0f2f5;color:var(--accent)}
.dsh-todo-master .settings-btn svg{width:17px;height:17px;display:block}

/* Todo settings dialog (main page header → gear). Uses the todo-local tokens so it follows the todo skin. */
.dsh-todo-proto .modal.settings-modal{width:min(420px,100%)}
.dsh-todo-proto .settings-body{padding:4px 18px 0;display:flex;flex-direction:column}
.dsh-todo-proto .settings-section{padding:14px 0;border-bottom:1px solid var(--border)}
.dsh-todo-proto .settings-section:last-child{border-bottom:0}
.dsh-todo-proto .settings-label{font-size:12.5px;font-weight:600;color:var(--fg)}
.dsh-todo-proto .settings-desc{font-size:11px;line-height:1.55;color:var(--fg-secondary);margin-top:4px}
.dsh-todo-proto .settings-skin-opts{display:flex;gap:6px;margin-top:10px}
.dsh-todo-proto .settings-skin-opt{flex:1;min-width:0;display:flex;align-items:center;justify-content:center;gap:5px;height:32px;padding:0 6px;border:1px solid var(--border-strong);border-radius:8px;background:var(--bg);color:var(--fg-secondary);font-size:11.5px;font-family:inherit;cursor:pointer;white-space:nowrap}
.dsh-todo-proto .settings-skin-opt:hover{background:var(--bg-hover);color:var(--fg)}
.dsh-todo-proto .settings-skin-opt.on{border-color:var(--accent);background:var(--accent-soft);color:var(--accent);font-weight:600}
.dsh-todo-proto .settings-skin-opt svg{width:15px;height:15px;flex:none}
.dsh-todo-proto .settings-row{display:flex;align-items:flex-start;gap:14px}
.dsh-todo-proto .settings-row .settings-text{flex:1;min-width:0}
.dsh-todo-proto .settings-switch{position:relative;flex:none;width:36px;height:20px;margin-top:1px;border-radius:999px;border:1px solid var(--border-strong);background:var(--bg-card);padding:0;cursor:pointer;transition:background .15s,border-color .15s}
.dsh-todo-proto .settings-switch-thumb{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--fg-secondary);transition:transform .15s,background .15s}
.dsh-todo-proto .settings-switch.on{background:var(--accent);border-color:var(--accent)}
.dsh-todo-proto .settings-switch.on .settings-switch-thumb{transform:translateX(16px);background:var(--on-accent)}
.dsh-todo-proto .settings-foot{display:flex;align-items:center;gap:10px;padding:12px 18px 16px;border-top:1px solid var(--border)}
.dsh-todo-proto .settings-note{flex:1;min-width:0;font-size:10.5px;line-height:1.5;color:var(--fg-caption)}
.dsh-todo-proto .settings-version-row{display:flex;align-items:center;gap:10px;margin-top:10px;flex-wrap:wrap}
.dsh-todo-proto .settings-version-current{font-size:12px;font-weight:600;color:var(--fg);font-variant-numeric:tabular-nums}
.dsh-todo-proto .settings-update-status{flex:1;min-width:0;font-size:11.5px;line-height:1.5;color:var(--fg-secondary)}
.dsh-todo-proto .settings-update-status.has-update{color:var(--accent);font-weight:600}
.dsh-todo-proto .settings-update-status.is-error{color:var(--danger)}
.dsh-todo-proto .settings-update-actions{display:flex;gap:8px;margin-top:10px}
.dsh-todo-proto .settings-update-actions .conv-btn{min-height:30px;padding:0 12px;font-size:11.5px}
.dsh-todo-sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}

/* Dark skin for the main page (PRD §21.4): todo-local token remap + dark overrides for fixed light utility colors. */
.dsh-todo-master[data-dsh-todo-skin="dark"]{
  --bg:#232324;--bg-hover:rgba(255,255,255,.08);--bg-active:#353638;
  --fg:#f5f6f7;--fg-secondary:#c7cbd0;--fg-caption:#a0a7b0;
  --border:#393a3e;--border-soft:#2d2e31;--border-strong:#51545c;
  --accent:#7aaaff;--accent-strong:#a7c6ff;--accent-soft:#20304c;--accent-hover:#96bcff;--on-accent:#10141c;
  --success:#4ed17e;--success-soft:#1d3528;--warn:#f7ad31;--warn-soft:#3e2c12;--danger:#ff7474;
  --danger-soft:#422020;--danger-fill:#c93d3d;--danger-fill-hover:#b83232;
  --bg-overlay:#2c2c2e;--shadow-menu:0 2px 12px rgba(0,0,0,.38),0 1px 2px rgba(0,0,0,.28);
  --shadow-card:0 2px 12px rgba(0,0,0,.38),0 1px 2px rgba(0,0,0,.28);
  --art-offset:#1b1b1c;--art-card:#2c2c2e;--art-card-border:#51545c;--art-heading:#7d8590;--art-heading-2:#7d8590;
  --art-line:#4a4d53;--art-line-2:#353638;--art-line-3:#353638;--art-pill-bg:#20304c;--art-pill-border:#3d5a8a;
  --art-pill-text:#a7c6ff;--art-text-strong:#51545c;--art-check-ring:#51545c;--art-check-fill:#2c2c2e;
  --art-on-accent:#10141c;--art-text:#393a3e;
}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-item.is-complete .mini-bar i{background:var(--success)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .head-ic{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .head-ic:hover{background:var(--bg-hover)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .autolink-btn:hover,
.dsh-todo-master[data-dsh-todo-skin="dark"] .autolink-btn.on,
.dsh-todo-master[data-dsh-todo-skin="dark"] .settings-btn:hover{color:var(--accent)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .device-switch{background:var(--bg-overlay)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .device-switch:hover{background:var(--bg-hover);border-color:var(--border-strong)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .device-switch .device-chev{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .device-menu{background:var(--bg-overlay);box-shadow:var(--shadow-menu)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .dm-title,.dsh-todo-master[data-dsh-todo-skin="dark"] .dm-foot{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .dm-item:hover{background:var(--bg-hover)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .dm-item svg{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .dm-status{background:var(--success)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .dm-status.offline{background:#7d8590}
.dsh-todo-master[data-dsh-todo-skin="dark"] .overall-stats .stat-dot{color:var(--border-strong)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .todo-page{background:radial-gradient(720px 340px at 96% -10%, rgba(122,170,255,.10), transparent 68%),linear-gradient(180deg,#1b1b1c 0%,#151517 100%)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-pane,.dsh-todo-master[data-dsh-todo-skin="dark"] .child-pane{border-color:rgba(255,255,255,.08)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .pane-count{background:#2c2c2e;color:var(--fg-secondary)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .add-form{background:#1b1b1c}
.dsh-todo-master[data-dsh-todo-skin="dark"] .add-form:focus-within{background:#232324;border-color:var(--accent);box-shadow:0 0 0 3px rgba(122,170,255,.18)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .add-ico{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .add-form input::placeholder{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .add-btn{color:var(--on-accent)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .add-btn:not(:disabled):hover{background:var(--accent-hover)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .add-btn:disabled{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .ws-tab{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .ws-tab:hover{background:var(--bg-hover)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .ws-tab.is-active{background:var(--accent-soft);border-color:var(--accent);color:var(--accent-strong);box-shadow:none}
.dsh-todo-master[data-dsh-todo-skin="dark"] .ws-tab-count{background:#353638;color:var(--fg-secondary)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .ws-tab.is-active .ws-tab-count{background:rgba(122,170,255,.22);color:var(--accent-strong)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .ws-nav,.dsh-todo-master[data-dsh-todo-skin="dark"] .ws-add{background:#2c2c2e;color:var(--fg-secondary)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .ws-nav:hover:not(:disabled),.dsh-todo-master[data-dsh-todo-skin="dark"] .ws-add:hover{background:var(--bg-hover);border-color:var(--border-strong)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .ws-add{color:var(--accent);border-color:var(--accent)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .filter-tabs{background:#1b1b1c}
.dsh-todo-master[data-dsh-todo-skin="dark"] .filter-tab{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .filter-tab span{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .filter-tab:hover{background:var(--bg-hover)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .filter-tab[aria-pressed="true"]{background:#353638;box-shadow:0 1px 2px rgba(0,0,0,.25)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-list,.dsh-todo-master[data-dsh-todo-skin="dark"] .detail-body{scrollbar-color:rgba(255,255,255,.18) transparent}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-item:hover{background:var(--bg-hover)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-item.is-selected{background:var(--accent-soft);border-color:rgba(122,170,255,.45)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-item.is-selected:hover{background:#263a5a}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-check .box{border-color:var(--border-strong);background:#2c2c2e;color:var(--on-accent)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-item.is-done .parent-check .box{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-item.is-selected .parent-title{color:var(--accent-strong)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-item.is-done .parent-title{color:var(--fg-secondary)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-item.is-done.is-selected .parent-title{color:var(--accent-strong)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-chev{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-item.is-done .parent-chev{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-meta{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .mini-bar{background:#353638}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-item.is-done .mini-bar i{background:var(--success)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-del,.dsh-todo-master[data-dsh-todo-skin="dark"] .sub-del{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-del:hover,.dsh-todo-master[data-dsh-todo-skin="dark"] .sub-del:hover{background:var(--danger-soft);color:var(--danger)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .trash-tools{background:#1b1b1c;color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .trash-clear{border-color:var(--border-strong);background:#2c2c2e;color:var(--fg-secondary)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .trash-clear:not(:disabled):hover{background:var(--danger-soft);border-color:#7a3a3a;color:var(--danger)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-item.is-trash .parent-title{color:var(--fg-secondary)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-item.is-trash .parent-check .box{border-color:var(--accent);background:var(--accent-soft)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-item.is-trash .parent-check:hover .box{border-color:var(--accent);background:#263a5a}
.dsh-todo-master[data-dsh-todo-skin="dark"] .parent-empty .pe-ico{background:#2c2c2e;color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .child-context.has-parent{color:var(--fg-secondary)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .collapse-btn{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .collapse-btn:hover{background:var(--bg-hover)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .child-empty::before{background-image:radial-gradient(rgba(255,255,255,.10) 1px, transparent 1.2px)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .empty-art{filter:drop-shadow(0 10px 18px rgba(0,0,0,.35))}
.dsh-todo-master[data-dsh-todo-skin="dark"] .tip-chip{background:#1b1b1c;color:var(--fg-secondary)}
.dsh-todo-master[data-dsh-todo-skin="dark"] kbd{background:#2c2c2e;border-color:var(--border-strong);box-shadow:0 1px 0 var(--border-strong);color:var(--fg-secondary)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .tag{background:#353638;color:var(--fg-secondary)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .tag.status{background:var(--accent-soft);color:var(--accent-strong)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .tag.ready,.dsh-todo-master[data-dsh-todo-skin="dark"] .tag.done{background:var(--success-soft);color:var(--success)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .ring-bg{stroke:#353638}
.dsh-todo-master[data-dsh-todo-skin="dark"] .ring-fg.all-done{stroke:var(--success)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .bar-track{background:#353638}
.dsh-todo-master[data-dsh-todo-skin="dark"] .bar-fill.all-done{background:var(--success)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .bar-meta,.dsh-todo-master[data-dsh-todo-skin="dark"] .bar-meta span:last-child{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .sub-list-head{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .sub-list-head .count{background:#353638;color:var(--fg-secondary)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .sub-list-head .list-hint{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .subtask-row:hover{background:var(--bg-hover)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .sub-check .sbox{border-color:var(--border-strong);background:#2c2c2e;color:var(--on-accent)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .sub-check:hover .sbox{border-color:var(--accent);background:var(--accent-soft)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .subtask-row.is-done .sub-check .sbox{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .subtask-row.is-done .sub-check:hover .sbox{background:var(--accent-hover);border-color:var(--accent-hover)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .subtask-row.is-done .sub-title{color:var(--fg-secondary)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .sub-empty .empty-mini-ico{background:#1b1b1c;color:var(--fg-caption);border-color:var(--border-strong)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .detail-foot{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .detail-foot svg{color:var(--fg-caption)}
.dsh-todo-master[data-dsh-todo-skin="dark"] .toast{background:#353638;color:#f5f6f7;box-shadow:0 2px 12px rgba(0,0,0,.38),0 1px 2px rgba(0,0,0,.28)}
`;

    function masterIcon(strokeWidth, ...children) {
      return svg({
        viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: strokeWidth || 1.8,
        strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true
      }, ...children);
    }

    function MasterPlusIcon() { return masterIcon(1.8, h('path', { d: 'M12 5v14M5 12h14' })); }
    function MasterTickIcon() { return masterIcon(2.2, h('path', { d: 'm5 12.5 4.6 4.6L19 7.5' })); }
    function MasterChevronIcon() { return masterIcon(1.8, h('path', { d: 'm9 6 6 6-6 6' })); }
    function MasterCloseIcon() { return masterIcon(1.8, h('path', { d: 'm6 6 12 12M18 6 6 18' })); }
    function MasterTrashIcon() {
      return masterIcon(1.6, h('path', { d: 'M4 7h16M9 7V4.8c0-.4.3-.8.8-.8h4.4c.5 0 .8.4.8.8V7M6.5 7l.8 12c0 .6.5 1 1.1 1h7.2c.6 0 1.1-.4 1.1-1l.8-12M10 11v5M14 11v5' }));
    }
    function MasterListIcon() {
      return masterIcon(1.8, h('rect', { x: 4, y: 4.5, width: 16, height: 15, rx: 4 }), h('path', { d: 'M8 9h8M8 12.5h8M8 16h5' }));
    }
    function MasterListSmallIcon() {
      return masterIcon(2, h('path', { d: 'M8 6h12M8 12h12M8 18h12' }), h('path', { d: 'M4 6h.01M4 12h.01M4 18h.01' }));
    }
    function MasterBranchIcon() {
      return masterIcon(1.8,
        h('path', { d: 'M7 6v7.5c0 1.8 1.4 3.2 3.2 3.2H17' }),
        h('circle', { cx: 7, cy: 5, r: 2 }), h('circle', { cx: 17, cy: 16.5, r: 2 }));
    }
    function MasterLayoutIcon() {
      return masterIcon(1.8, h('rect', { x: 3, y: 4, width: 18, height: 16, rx: 2.5 }), h('path', { d: 'M14 4v16' }));
    }
    function MasterClockIcon() {
      return masterIcon(1.8, h('circle', { cx: 12, cy: 12, r: 8.5 }), h('path', { d: 'M12 7.5v5l3 1.8' }));
    }
    function MasterBulbIcon() {
      return masterIcon(1.8, h('path', { d: 'M9.2 18h5.6M10.2 21h3.6M8.5 15.5a6.2 6.2 0 1 1 7 0c-.7.6-1.1 1.4-1.1 2.2h-4.8c0-.8-.4-1.6-1.1-2.2Z' }));
    }
    function MasterUndoIcon() {
      return masterIcon(1.8, h('path', { d: 'M9 7H5V3' }), h('path', { d: 'M5.6 7.2A7.5 7.5 0 1 1 5 16.4' }));
    }
    function MasterSyncIcon() {
      return masterIcon(1.7, h('path', { d: 'M20 11a8 8 0 1 0-2.3 6.5' }), h('path', { d: 'M20 5v6h-6' }));
    }
    function MasterDeviceGlyph(kind) {
      if (kind === 'server') return masterIcon(1.6, h('path', { d: 'M7.5 18.5h9a4 4 0 0 0 .3-8 5.5 5.5 0 0 0-10.6-1A3.6 3.6 0 0 0 7.5 18.5Z' }));
      if (kind === 'remote') return masterIcon(1.5,
        h('rect', { x: 3, y: 5, width: 13, height: 9, rx: 1.8 }),
        h('path', { d: 'M6 17h7' }),
        h('path', { d: 'M15.5 17.5a2.6 2.6 0 0 1 .2-5.2 3.6 3.6 0 0 1 6.5 1.2 2 2 0 0 1-.6 4Z' }));
      return masterIcon(1.6, h('rect', { x: 3, y: 4.5, width: 18, height: 12, rx: 2 }), h('path', { d: 'M8 20h8M12 16.5V20' }));
    }

    // Prototype emptyIllustration(): decorative SVG from prototype/todo-master-detail.html.
    function MasterEmptyIllustration() {
      return svg({ viewBox: '0 0 280 132', fill: 'none', xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true },
        h('rect', { x: 23, y: 30, width: 98, height: 82, rx: 12, fill: 'var(--art-offset,#E9EDF3)', opacity: 0.5 }),
        h('rect', { x: 20, y: 24, width: 102, height: 84, rx: 12, fill: 'var(--art-card,#FFFFFF)', stroke: 'var(--art-card-border,#DDE3EC)' }),
        h('rect', { x: 32, y: 39, width: 36, height: 7, rx: 3.5, fill: 'var(--art-heading,#B9C4D4)' }),
        h('rect', { x: 32, y: 57, width: 56, height: 5, rx: 2.5, fill: 'var(--art-line,#E3E8F0)' }),
        h('rect', { x: 32, y: 70, width: 44, height: 5, rx: 2.5, fill: 'var(--art-line,#E3E8F0)' }),
        h('rect', { x: 32, y: 83, width: 52, height: 5, rx: 2.5, fill: 'var(--art-line-2,#E9EDF3)' }),
        h('rect', { x: 28, y: 96, width: 46, height: 5, rx: 2.5, fill: 'var(--art-line-3,#EEF1F5)' }),
        h('rect', { x: 29, y: 54, width: 60, height: 17, rx: 6, fill: 'var(--art-pill-bg,#EEF4FF)', stroke: 'var(--art-pill-border,#CBDBFF)' }),
        h('circle', { cx: 38, cy: 62.5, r: 3, fill: 'var(--accent)' }),
        h('rect', { x: 45, y: 60.5, width: 35, height: 4, rx: 2, fill: 'var(--art-pill-text,#8DAEEC)' }),
        h('path', { d: 'M132 66H154M148 60L154 66L148 72', stroke: 'var(--accent)', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('rect', { x: 170, y: 22, width: 91, height: 100, rx: 13, fill: 'var(--art-offset,#E9EDF3)', opacity: 0.45 }),
        h('rect', { x: 166, y: 15, width: 96, height: 103, rx: 14, fill: 'var(--art-card,#FFFFFF)', stroke: 'var(--art-card-border,#DDE3EC)' }),
        h('rect', { x: 180, y: 30, width: 44, height: 7, rx: 3.5, fill: 'var(--art-heading-2,#AAB5C6)' }),
        h('circle', { cx: 187, cy: 54, r: 6, fill: 'var(--accent)' }),
        h('path', { d: 'M184.4 54.2L186.3 56.1L189.6 52.5', stroke: 'var(--art-on-accent,#FFFFFF)', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('rect', { x: 199, y: 50.5, width: 43, height: 6, rx: 3, fill: 'var(--art-text-strong,#D7DFEA)' }),
        h('circle', { cx: 187, cy: 72, r: 5.5, stroke: 'var(--art-check-ring,#C5CEDB)', strokeWidth: 1.5, fill: 'var(--art-check-fill,#FFFFFF)' }),
        h('rect', { x: 199, y: 68.5, width: 50, height: 6, rx: 3, fill: 'var(--art-text,#E6EBF2)' }),
        h('circle', { cx: 187, cy: 90, r: 5.5, stroke: 'var(--art-check-ring,#C5CEDB)', strokeWidth: 1.5, fill: 'var(--art-check-fill,#FFFFFF)' }),
        h('rect', { x: 199, y: 86.5, width: 36, height: 6, rx: 3, fill: 'var(--art-text,#E6EBF2)' }),
        h('rect', { x: 174, y: 107, width: 0, height: 0 }),
        h('path', { d: 'M180 107H198M230 107H244', stroke: 'var(--art-line-3,#EEF1F5)', strokeWidth: 2, strokeLinecap: 'round' }));
    }

    function MasterRing(props) {
      const done = Number(props.done) || 0;
      const total = Number(props.total) || 0;
      const pct = total > 0 ? Math.round((done / total) * 100) : 0;
      const circumference = 2 * Math.PI * 23;
      const allDone = total > 0 && done === total;
      const dash = total > 0 ? (circumference * Math.min(done, total)) / total : 0;
      return h('div', {
        className: 'ring-wrap',
        role: 'progressbar', 'aria-label': props.label,
        'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100
      },
        svg({ viewBox: '0 0 54 54', 'aria-hidden': true },
          h('circle', { className: 'ring-bg', cx: 27, cy: 27, r: 23 }),
          // Always mounted so the arc can grow from / shrink to zero with the
          // same CSS transition; an empty ring is invisible (no 0-length dot).
          h('circle', {
            className: 'ring-fg' + (allDone ? ' all-done' : ''), cx: 27, cy: 27, r: 23,
            style: {
              strokeDasharray: dash.toFixed(2) + ' ' + circumference.toFixed(2),
              opacity: pct > 0 ? 1 : 0
            },
            transform: 'rotate(-90 27 27)'
          })),
        h('span', { className: 'ring-val' }, pct + '%'));
    }

    function TodoMasterDetail(props) {
      const ctx = props.ctx;
      const t = useLocaleTick(ctx);
      const skinMode = useSyncExternalStore(subscribeSkinMode, getSkinMode);
      const dshScheme = useDshSkinScheme(props.useTheme);
      const masterSkin = resolveSkinColor(skinMode, dshScheme);
      const snap = useSyncExternalStore(subscribeStore, getSnap);
      const updateSnap = useSyncExternalStore(subscribeUpdate, getUpdateSnap);

      // Every hook is declared before any value derived from them (no TDZ).
      const [parentDraft, setParentDraft] = useState('');
      const [subDraft, setSubDraft] = useState('');
      const [filter, setFilter] = useState('all');
      const [selectedId, setSelectedId] = useState(null);
      const [devMenu, setDevMenu] = useState(false);
      const [devMenuIndex, setDevMenuIndex] = useState(0);
      const [addDeviceOpen, setAddDeviceOpen] = useState(false);
      const [toast, setToast] = useState('');
      const [wsFlags, setWsFlags] = useState({ left: false, right: false });
      const [focusTarget, setFocusTarget] = useState(null);
      const [editId, setEditId] = useState(null);
      const [dragView, setDragView] = useState(null);
      const [convId, setConvId] = useState(null);
      const [convText, setConvText] = useState('');
      const [convHint, setConvHint] = useState('');
      const [remindId, setRemindId] = useState(null);
      const [remindAtText, setRemindAtText] = useState('');
      const [remindState, setRemindState] = useState('');
      const [alertId, setAlertId] = useState(null);
      const [clearOpen, setClearOpen] = useState(false);
      const [settingsOpen, setSettingsOpen] = useState(false);
      const [iconDialog, setIconDialog] = useState(null);
      const [undo, setUndo] = useState(null);
      const [, setUndoTick] = useState(0);
      const [smartHint, setSmartHint] = useState(null);
      const [rmTip, setRmTip] = useState(null);
      const [, setSecTick] = useState(0);
      const rootRef = useRef(null);
      const wsRef = useRef(null);
      const toastTimer = useRef(null);
      const deviceButtonRef = useRef(null);
      const settingsBtnRef = useRef(null);
      const settingsOpenedRef = useRef(false);
      const iconReturnRef = useRef(null);
      const pendingRef = useRef(null);
      const stateRef = useRef(null);
      const dragRef = useRef(null);
      const dragViewRef = useRef(null);
      const justDraggedRef = useRef(false);
      const draftTimer = useRef(null);
      const convTextRef = useRef('');
      const saveDraftRef = useRef(null);
      const clickTimer = useRef(null);
      const mutate = useCallback((fn) => mutateStore(fn), []);
      const showToast = useCallback((text) => {
        clearTimeout(toastTimer.current);
        setToast(text);
        toastTimer.current = setTimeout(() => setToast(''), 1900);
      }, []);
      // Opening the settings dialog acknowledges the sidebar red dot; the
      // available version stays visible inside the dialog for one-click update.
      useEffect(() => { if (settingsOpen) markUpdateSeen(); }, [settingsOpen]);

      const state = withDevices(snap.state);
      // Same persisted auto-link switch as the floating card / right sidebar.
      const setAutoLink = (next) => {
        if ((!state || state.autoLink !== false) === next) return;
        mutate((s) => { s.autoLink = next; });
        showToast(next ? t('autoLinkOn') : t('autoLinkOff'));
      };
      const toggleAutoLink = () => setAutoLink(!state || state.autoLink === false);
      const roots = viewRoots(state);
      const trash = viewTrash(state);
      const device = curDevice(state);
      const project = curProject(state);
      const projects = device && Array.isArray(device.projects) ? device.projects : [];
      const overview = masterOverview(roots);
      const counts = { all: roots.length, open: overview.open, done: overview.done, trash: trash.length };
      const filters = ['all', 'open', 'done', 'trash'];
      const filterLabels = { all: t('mdFilterAll'), open: t('mdFilterOpen'), done: t('mdFilterDone'), trash: t('trash') };
      const visible = filterRoots(roots, filter);
      const selected = filter === 'trash' ? null : roots.find((r) => r.id === selectedId) || null;

      // Shared task behavior with the floating card: the same recursive store,
      // the same reminders, drafts, conversation messages and drag semantics.
      stateRef.current = state;
      convTextRef.current = convText;
      const convLoc = convId && state ? locateAcross(state, convId) : null;
      const convNode = convLoc ? convLoc.node : null;
      const remindLoc = remindId && state ? locateAcross(state, remindId) : null;
      const remindNode = remindLoc ? remindLoc.node : null;
      const alertLoc = alertId && state ? locateAcross(state, alertId) : null;
      const alertNode = alertLoc ? alertLoc.node : null;

      useEffect(() => () => {
        clearTimeout(toastTimer.current); clearTimeout(draftTimer.current); clearTimeout(clickTimer.current);
        if (document.body && document.body.classList) document.body.classList.remove('dsh-todo-dragging');
      }, []);
      useEffect(() => {
        if (iconDialog) return undefined;
        const el = iconReturnRef.current;
        if (!el) return undefined;
        iconReturnRef.current = null;
        try { if (typeof el.focus === 'function' && el.isConnected !== false) el.focus({ preventScroll: true }); } catch { /* ignore */ }
        return undefined;
      }, [iconDialog]);

      useEffect(() => {
        const tick = () => {
          setSecTick((x) => x + 1);
          const st = store.snap.state;
          if (!st) return;
          const now = Date.now();
          let due = null;
          for (const d of st.devices || []) {
            for (const p of d.projects || []) {
              (function walk(list) {
                for (const n of list || []) {
                  if (!due && n.remindAt && !n.remindFired && n.remindAt <= now) due = n;
                  walk(n.subs);
                }
              })(p.roots);
              if (due) break;
            }
            if (due) break;
          }
          if (due) {
            const id = due.id;
            mutateStore((s) => { const r = locateAcross(s, id); if (r) r.node.remindFired = true; });
            setAlertId(id);
          }
        };
        const id = setInterval(tick, 1000);
        return () => clearInterval(id);
      }, []);

      useEffect(() => {
        if (!undo) return undefined;
        setUndoTick((x) => x + 1);
        const id = setInterval(() => {
          if (Date.now() >= undo.deadline) setUndo(null);
          else setUndoTick((x) => x + 1);
        }, 100);
        return () => clearInterval(id);
      }, [undo]);

      useEffect(() => {
        if (!editId || !rootRef.current) return;
        const el = rootRef.current.querySelector('.editable[contenteditable="true"]');
        if (!el) return;
        try {
          el.focus();
          const range = document.createRange(); range.selectNodeContents(el);
          const sel = window.getSelection(); if (sel) { sel.removeAllRanges(); sel.addRange(range); }
        } catch { /* ignore */ }
      }, [editId]);

      // -------------------------------------------------------------- conversation
      function markReadObj(node) {
        if ('unread' in node) node.unread = false;
        leavesOf(node).forEach((s) => { if ('unread' in s) s.unread = false; });
      }
      function expandRelated(id) {
        mutate((s) => {
          const r = locateAcross(s, id); if (!r) return;
          const walk = (nodes) => {
            for (const n of nodes) {
              if (n.id === id) return true;
              if (n.subs && walk(n.subs)) { n.open = true; return true; }
            }
            return false;
          };
          walk(r.proj.roots);
          if (r.node) r.node.open = true;
        });
      }
      function saveDraft(withToast) {
        const id = convId; if (!id) return;
        const text = convTextRef.current || '';
        mutate((s) => { const r = locateAcross(s, id); if (r) r.node.draft = text || undefined; });
        setConvHint(t('convDraftSaved'));
        if (withToast) showToast(t('convDraftSaved'));
      }
      saveDraftRef.current = saveDraft;
      function openConv(node) {
        if (!node) return;
        const targetId = node.id;
        const loc = state ? locateAcross(state, targetId) : null;
        if (loc && (loc.proj.id !== state.activeProjectId || loc.dev.id !== state.activeDeviceId)) {
          mutate((s) => { s.activeDeviceId = loc.dev.id; s.activeProjectId = loc.proj.id; });
          showToast(t('workspaceSwitchedInline', { name: workspaceTitleOf(loc.proj, t) }));
        }
        expandRelated(targetId);
        mutate((s) => { const r = locateAcross(s, targetId); if (r) markReadObj(r.node); });
        clearTimeout(draftTimer.current);
        setConvId(targetId);
        setConvText(typeof node.draft === 'string' ? node.draft : '');
        setConvHint('');
      }
      function closeConv() {
        if (convId) saveDraft(false);
        clearTimeout(draftTimer.current);
        setConvId(null); setConvHint('');
      }
      function onConvInput(e) {
        const v = e.target.value;
        setConvText(v); setConvHint('');
        clearTimeout(draftTimer.current);
        draftTimer.current = setTimeout(() => { if (saveDraftRef.current) saveDraftRef.current(true); }, 3000);
      }
      function sendConv() {
        const text = (convText || '').trim();
        if (!text || !convId) return;
        const loc = state ? locateAcross(state, convId) : null;
        const node = loc ? loc.node : null;
        if (!node) return;
        const name = node.title || node.name || node.t || t('untitled');
        const reply = t('convReply', { name });
        const isSession = !!(loc && loc.loc.parentId === null);
        let created = null;
        mutate((s) => {
          const r = locateAcross(s, convId); if (!r) return;
          const n = r.node;
          n.conv = Array.isArray(n.conv) ? n.conv : [];
          n.conv.push({ role: 'user', text }, { role: 'assistant', text: reply });
          delete n.draft; n.unread = false;
          if (!n.convId && !isSession) {
            const sid = 's-' + Date.now();
            r.proj.roots.push({ id: sid, title: name, titleSource: 'user', open: true, done: false, prio: 0, subs: [], conv: n.conv });
            n.convId = sid;
            created = { title: name, dev: r.dev, proj: r.proj };
          }
        });
        setConvText(''); setConvHint(''); clearTimeout(draftTimer.current);
        if (created) showToast(t('mdSessionCreated', { name: created.title }));
      }
      function openOriginalSession() {
        if (!convId) return;
        const loc = state ? locateAcross(state, convId) : null;
        if (!loc) return;
        let sess = null;
        for (const r of loc.proj.roots) {
          if (r.id === convId || leavesOf(r).some((x) => x.id === convId)) { sess = r; break; }
        }
        closeConv();
        if (sess) {
          mutate((s) => { const r = locateAcross(s, sess.id); if (r) r.node.open = true; });
          showToast(t('mdSwitchedSession', { name: sess.title || t('convTitle') }));
        }
      }

      // -------------------------------------------------------------- reminders
      function openRemind(node) {
        setRemindId(node.id);
        setRemindAtText(toLocalInput(node.remindAt || Date.now() + 30 * 60000));
        setRemindState(node.remindAt ? t('mdRemindSetNow', { when: remindWhenText(node) }) : '');
      }
      function closeRemind() { setRemindId(null); }
      function applyRemind(at) {
        if (!remindId || !at || isNaN(at)) return;
        let when = '';
        mutate((s) => {
          const r = locateAcross(s, remindId); if (!r) return;
          const n = r.node; n.remindAt = at; n.remindFired = false; alignWeeklyDays(n); when = remindWhenText(n);
        });
        if (!when) return;
        showToast(t('remindSaved') + '：' + when);
        setRemindId(null);
      }
      function setRepeat(rep) {
        if (!remindId) return;
        mutate((s) => {
          const r = locateAcross(s, remindId); if (!r) return;
          const n = r.node; n.remindRepeat = rep;
          if (rep === 'weekly' && (!Array.isArray(n.remindDays) || !n.remindDays.length)) n.remindDays = [new Date(n.remindAt || Date.now()).getDay()];
        });
        showToast(t('mdRepeatToast', { label: t('repeat' + rep.charAt(0).toUpperCase() + rep.slice(1)) }));
      }
      function toggleWeekday(wd) {
        if (!remindId) return;
        mutate((s) => {
          const r = locateAcross(s, remindId); if (!r) return;
          const n = r.node;
          const days = (n.remindRepeat === 'weekly' && Array.isArray(n.remindDays)) ? n.remindDays.slice() : [];
          const i = days.indexOf(wd);
          if (i >= 0) days.splice(i, 1); else days.push(wd);
          n.remindRepeat = 'weekly'; n.remindDays = days.slice().sort((a, b) => a - b);
          if (days.length) alignWeeklyDays(n);
        });
      }
      function clearRemind() {
        if (!remindId) return;
        mutate((s) => { const r = locateAcross(s, remindId); if (!r) return; const n = r.node; n.remindAt = 0; n.remindRepeat = 'none'; n.remindFired = false; });
        showToast(t('remindCleared')); setRemindId(null);
      }
      function progressTextOf(id) {
        const r = state ? locateAcross(state, id) : null;
        if (!r) return '';
        const n = r.node; const hasKids = Array.isArray(n.subs) && n.subs.length > 0;
        if (!hasKids) return t('mdSubCount', { n: 0 }) + (n.done ? ' · ' + t('mdStatusDone') : '');
        const stt = subStatsOf(n);
        return t('mdDoneProgress', { done: stt.done, total: stt.total }) + ' · ' + t('mdRemain', { n: stt.total - stt.done });
      }
      function ackRemind() {
        if (alertId) mutate((s) => {
          const r = locateAcross(s, alertId); if (!r) return;
          const n = r.node;
          n.remindAt = n.remindRepeat && n.remindRepeat !== 'none' ? nextRepeatAt(n.remindAt, n.remindRepeat, n.remindDays) : 0;
          n.remindFired = false;
        });
        setAlertId(null); setSecTick((x) => x + 1);
      }
      function snoozeRemind() {
        if (alertId) mutate((s) => { const r = locateAcross(s, alertId); if (!r) return; const n = r.node; n.remindAt = Date.now() + 10 * 60000; n.remindFired = false; });
        setAlertId(null); setSecTick((x) => x + 1);
      }

      // -------------------------------------------------------------- task actions
      function cyclePriority(id) {
        let next = 0;
        mutate((s) => { const r = locateAcross(s, id); if (!r) return; r.node.prio = cyclePrio(r.node.prio || 0); next = r.node.prio; });
        showToast(next ? t('mdPrioritySet', { label: PRIO_LABEL[next] }) : t('prioNone'));
      }
      function toggleOpen(id) { mutate((s) => { const r = locateAcross(s, id); if (r) r.node.open = !r.node.open; }); }
      function commitNodeValue(id, rawValue) {
        const value = String(rawValue == null ? '' : rawValue).trim();
        let parsed = null;
        mutate((s) => {
          const r = locateAcross(s, id); if (!r) return;
          const before = r.node.title || '';
          r.node.title = value; delete r.node.__pendingAdd;
          if (value !== before) r.node.titleSource = 'user';
          if (value) {
            const p = parseDateText(value);
            if (p) {
              r.node.remindAt = p.at; r.node.remindRepeat = p.repeat; r.node.remindDays = p.days || []; r.node.remindFired = false;
              if (p.repeat === 'weekly') alignWeeklyDays(r.node);
              parsed = r.node;
            }
          }
        });
        if (parsed) showToast(t('mdSmartSet', { when: remindWhenText(parsed) }));
      }
      function isPending(id) { return pendingRef.current === id; }
      function removePendingObj(id) { mutate((s) => { const r = locateAcross(s, id); if (r) r.loc.arr.splice(r.loc.index, 1); }); }
      function cancelPending(id) { pendingRef.current = null; removePendingObj(id); setEditId(null); showToast(t('mdAddCancelled')); }
      function onTitleKeyDown(e, node) {
        if (e.key !== 'Enter' && e.key !== 'Escape') { e.stopPropagation(); return; }
        if (e.key === 'Escape') {
          e.preventDefault(); e.stopPropagation();
          if (isPending(node.id)) cancelPending(node.id); else { e.currentTarget.blur(); setEditId(null); }
          return;
        }
        if (e.key !== 'Enter') return;
        e.preventDefault(); e.stopPropagation();
        setSmartHint(null);
        const val = (e.currentTarget.textContent || '').trim();
        if (isPending(node.id)) { pendingRef.current = null; commitNodeValue(node.id, val); setEditId(null); showToast(t('mdTaskAdded')); return; }
        commitNodeValue(node.id, val);
        const newObj = { id: newId(), title: '', done: false, open: true, prio: 0, subs: [], __pendingAdd: true };
        mutate((s) => { const r = locateAcross(s, node.id); if (!r) return; r.loc.arr.splice(r.loc.index + 1, 0, newObj); });
        pendingRef.current = newObj.id; setEditId(newObj.id);
      }
      function onTitleBlur(e, node) {
        setSmartHint(null);
        const val = (e.currentTarget.textContent || '').trim();
        if (isPending(node.id)) { cancelPending(node.id); return; }
        commitNodeValue(node.id, val); setEditId(null);
      }
      function onTitleInput(e) {
        const el = e.currentTarget; const text = el.textContent || '';
        el.classList.toggle('is-empty', !text.trim());
        const p = parseDateText(text);
        if (p) {
          const r = el.getBoundingClientRect();
          const repTxt = p.repeat !== 'none' ? ' · ' + REPEAT_LABEL[p.repeat] + t('mdRepeatSuffix') : '';
          setSmartHint({ left: Math.round(r.left), top: Math.round(r.bottom + 4), text: t('mdSmartHint', { when: fmtRemind(p.at) }) + repTxt });
        } else setSmartHint(null);
      }
      function addPendingAt(id) { pendingRef.current = id; setEditId(id); showToast(t('mdTypeThenEnter')); }
      function addSubtask(parentId) {
        const node = { id: newId(), title: '', done: false, open: true, prio: 0, subs: [], __pendingAdd: true };
        mutate((s) => {
          const r = locateAcross(s, parentId); if (!r) return;
          r.node.open = true; r.node.subs = Array.isArray(r.node.subs) ? r.node.subs : [];
          if (r.node.shared) r.node.subs.push({ id: newId(), title: '', done: false, open: true, prio: 0, subs: [node] });
          else r.node.subs.push(node);
        });
        // A root row's + must reveal the new child in the right pane, even when another parent was selected.
        if (roots.some((r) => r.id === parentId)) setSelectedId(parentId);
        addPendingAt(node.id);
      }
      function deleteNode(id) {
        let entry = null;
        let selectedGone = false;
        mutate((s) => {
          const r = locateAcross(s, id); if (!r) return;
          const node = r.loc.arr.splice(r.loc.index, 1)[0];
          const parent = r.loc.parentId ? findPath(r.proj.roots, r.loc.parentId) : null;
          entry = { label: node.title || t('untitled'), at: Date.now(), parentId: r.loc.parentId, parentTitle: parent && parent.node ? parent.node.title || '' : '', index: r.loc.index, node, kind: r.loc.parentId ? 'sub' : 'parent' };
          r.proj.trash = Array.isArray(r.proj.trash) ? r.proj.trash : [];
          r.proj.trash.push(entry);
          const sel = selectedId ? findPath(r.proj.roots, selectedId) : null;
          selectedGone = selectedId === id || !sel;
        });
        if (entry) { setUndo({ entry, deadline: Date.now() + 5000 }); setUndoTick((x) => x + 1); }
        if (selectedGone) { setSelectedId(null); setSubDraft(''); }
      }
      function restUndoEntry(entry) {
        if (!entry) return;
        setUndo(null);
        restoreTrashEntry(entry);
      }
      function beginDrag(e, id) {
        if (e.button !== 0) return;
        e.preventDefault(); e.stopPropagation();
        const st = { id, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, timer: null, dwellId: null, raf: 0 };
        dragRef.current = st;
        dragViewRef.current = { id, targetId: null, zone: null, x: e.clientX, y: e.clientY };
        const onMove = (ev) => {
          st.lx = ev.clientX; st.ly = ev.clientY;
          if (!st.moved) {
            if (Math.hypot(ev.clientX - st.sx, ev.clientY - st.sy) < 4) return;
            st.moved = true;
            document.body.classList.add('dsh-todo-dragging');
            setDragView({ id: st.id, targetId: null, zone: null, x: ev.clientX, y: ev.clientY });
          }
          updateDragAt(ev.clientX, ev.clientY);
          if (!st.raf) st.raf = requestAnimationFrame(autoScrollTick);
        };
        const onUp = () => {
          window.removeEventListener('mousemove', onMove, true);
          window.removeEventListener('mouseup', onUp, true);
          clearTimeout(st.timer);
          if (st.raf) cancelAnimationFrame(st.raf);
          document.body.classList.remove('dsh-todo-dragging');
          const view = dragViewRef.current;
          dragRef.current = null; dragViewRef.current = null; setDragView(null);
          if (!st.moved || !view || !view.targetId) return;
          const next = mutate((s) => {
            const proj = curProject(s); if (!proj) return null;
            const roots2 = applyDrop(proj.roots, st.id, view.targetId, view.zone);
            if (!roots2) return null; proj.roots = roots2;
          });
          if (!next) return;
          stateRef.current = next;
          justDraggedRef.current = true;
          setTimeout(() => { justDraggedRef.current = false; }, 150);
          if (view.zone === 'inside') {
            const r = locateAcross(next, view.targetId);
            showToast(t('movedUnder', { name: r && r.node.title ? r.node.title : t('untitled') }));
          } else showToast(t('reorder'));
        };
        window.addEventListener('mousemove', onMove, true);
        window.addEventListener('mouseup', onUp, true);
      }
      function findMasterHit(x, y, dragId) {
        const rootEl = rootRef.current; if (!rootEl) return null;
        const st = stateRef.current; const r0 = st ? locateAcross(st, dragId) : null;
        if (!r0) return null;
        const excluded = new Set(subtreeIds(r0.loc.node));
        const rows = rootEl.querySelectorAll('[data-md-row]');
        let hit = null, best = Infinity;
        for (const row of rows) {
          const uid = row.getAttribute('data-md-row'); if (!uid || excluded.has(uid)) continue;
          const r = row.getBoundingClientRect(); if (r.height <= 0) continue;
          if (y >= r.top - 3 && y <= r.bottom + 3) {
            const d = Math.abs(y - (r.top + r.height / 2));
            if (d < best) { best = d; hit = { id: uid, r }; }
          }
        }
        if (!hit) {
          let nd = Infinity, near = null;
          for (const row of rows) {
            const uid = row.getAttribute('data-md-row'); if (!uid || excluded.has(uid)) continue;
            const r = row.getBoundingClientRect(); if (r.height <= 0) continue;
            const d = Math.abs(y - (r.top + r.height / 2));
            if (d < nd) { nd = d; near = { id: uid, r }; }
          }
          if (near && nd <= 18) hit = near;
        }
        if (!hit) return null;
        const rel = (y - hit.r.top) / hit.r.height;
        return { id: hit.id, zone: rel < 0.28 ? 'before' : (rel > 0.72 ? 'after' : 'inside') };
      }
      function updateDragAt(x, y) {
        const st = dragRef.current; if (!st) return;
        st.lx = x; st.ly = y;
        const hit = findMasterHit(x, y, st.id);
        const view = { id: st.id, targetId: hit ? hit.id : null, zone: hit ? hit.zone : null, x, y };
        dragViewRef.current = view; setDragView(view);
        if (hit && hit.zone === 'inside') {
          const r0 = stateRef.current ? locateAcross(stateRef.current, hit.id) : null;
          const node = r0 && r0.node;
          if (node && !node.open && node.subs && node.subs.length > 0 && st.dwellId !== hit.id) {
            clearTimeout(st.timer); st.dwellId = hit.id;
            st.timer = setTimeout(() => {
              const cur = dragRef.current; if (!cur || cur.dwellId !== hit.id) return;
              cur.dwellId = null; cur.timer = null;
              mutate((s) => { const r = locateAcross(s, hit.id); if (r) r.node.open = true; });
              updateDragAt(cur.lx, cur.ly);
            }, 450);
          }
        } else if (st.timer) { clearTimeout(st.timer); st.timer = null; st.dwellId = null; }
      }
      function autoScrollTick() {
        const st = dragRef.current; if (!st || !st.moved) return;
        st.raf = 0;
        let sc = null;
        try { const el = document.elementFromPoint(st.lx, st.ly); sc = el && el.closest ? el.closest('.parent-list,.detail-body') : null; } catch { /* ignore */ }
        if (!sc) {
          const src = rootRef.current && rootRef.current.querySelector('[data-md-block="' + st.id + '"]');
          sc = src && src.closest ? src.closest('.parent-list,.detail-body') : null;
        }
        if (!sc) return;
        const r = sc.getBoundingClientRect(); let dy = 0;
        if (st.ly < r.top + 30) dy = -Math.min(18, (r.top + 30 - st.ly) / 2 + 2);
        else if (st.ly > r.bottom - 30) dy = Math.min(18, (st.ly - (r.bottom - 30)) / 2 + 2);
        if (dy) { const before = sc.scrollTop; sc.scrollTop += dy; if (sc.scrollTop !== before) updateDragAt(st.lx, st.ly); st.raf = requestAnimationFrame(autoScrollTick); }
      }

      useEffect(() => {
        if (!devMenu) return undefined;
        const onDown = (e) => {
          const wrap = rootRef.current && rootRef.current.querySelector('.device-wrap');
          if (wrap && e.target && typeof e.target.closest === 'function' && !e.target.closest('.device-wrap')) {
            setDevMenu(false);
          }
        };
        document.addEventListener('mousedown', onDown, true);
        return () => document.removeEventListener('mousedown', onDown, true);
      }, [devMenu]);
      useEffect(() => {
        if (!devMenu || !rootRef.current) return;
        const items = Array.from(rootRef.current.querySelectorAll('.dm-item'));
        const el = items[Math.min(devMenuIndex, items.length - 1)];
        if (el) el.focus({ preventScroll: true });
      }, [devMenu, devMenuIndex]);
      useEffect(() => {
        const onRootKeyDown = (e) => {
          if (e.key !== 'Escape') return;
          if (settingsOpen) {
            e.preventDefault();
            setSettingsOpen(false);
            return;
          }
          if (devMenu) {
            e.preventDefault();
            closeDeviceMenu(true);
            return;
          }
          if (isEditableEscTarget(e.target)) return;
          if (!selectedId || filter === 'trash') return;
          // Parent rows already handle Esc in their own onKeyDown.
          if (e.defaultPrevented) return;
          if (e.target && typeof e.target.closest === 'function' && e.target.closest('[data-md-parent]')) return;
          e.preventDefault();
          collapseSelection();
        };
        document.addEventListener('keydown', onRootKeyDown);
        return () => document.removeEventListener('keydown', onRootKeyDown);
      }, [devMenu, selectedId, filter, settingsOpen]);
      useEffect(() => {
        if (settingsOpen) {
          settingsOpenedRef.current = true;
          const closeBtn = typeof document !== 'undefined' ? document.getElementById('settingsCloseBtn') : null;
          if (closeBtn && typeof closeBtn.focus === 'function') closeBtn.focus();
        } else if (settingsOpenedRef.current) {
          settingsOpenedRef.current = false;
          const btn = settingsBtnRef.current;
          if (btn && typeof btn.focus === 'function') btn.focus();
        }
        return undefined;
      }, [settingsOpen]);
      useEffect(() => {
        const el = wsRef.current;
        if (!el) return undefined;
        const update = () => setWsFlags(wsScrollFlags(el));
        const onWheel = (e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            el.scrollLeft += e.deltaY;
            e.preventDefault();
          }
        };
        update();
        el.addEventListener('scroll', update);
        el.addEventListener('wheel', onWheel, { passive: false });
        return () => {
          el.removeEventListener('scroll', update);
          el.removeEventListener('wheel', onWheel, { passive: false });
        };
      }, [project && project.id, snap.loaded]);
      useEffect(() => { centerActiveTab(wsRef.current); }, [project && project.id, snap.loaded]);
      useEffect(() => {
        if (!focusTarget || !rootRef.current) return;
        const el = focusTarget === 'sub'
          ? rootRef.current.querySelector('.child-detail .add-form input')
          : (focusTarget.parentId ? rootRef.current.querySelector('[data-md-parent="' + focusTarget.parentId + '"]') : null);
        if (el) { el.focus({ preventScroll: true }); setFocusTarget(null); }
      }, [focusTarget, filter, selectedId, snap.loaded]);
      useEffect(() => {
        if (filter === 'trash') { if (selectedId) setSelectedId(null); return; }
        if (selectedId && !visible.some((r) => r.id === selectedId)) setSelectedId(null);
      }, [filter, selectedId, visible]);

      function changeFilter(next, focus) {
        setFilter(next);
        if (next === 'trash') setSelectedId(null);
        setSubDraft('');
        if (focus && rootRef.current) {
          const el = rootRef.current.querySelector('[data-md-filter="' + next + '"]');
          if (el) el.focus();
        }
      }

      function closeDeviceMenu(returnFocus) {
        setDevMenu(false);
        if (returnFocus && deviceButtonRef.current) deviceButtonRef.current.focus({ preventScroll: true });
      }

      function toggleDeviceMenu() {
        if (devMenu) { closeDeviceMenu(true); return; }
        setDevMenuIndex(0);
        setDevMenu(true);
      }

      function onDeviceKey(e, index) {
        const items = rootRef.current ? Array.from(rootRef.current.querySelectorAll('.dm-item')) : [];
        if (e.key === 'Escape') { e.preventDefault(); closeDeviceMenu(true); return; }
        if (!items.length) return;
        let i = index;
        if (e.key === 'ArrowDown') i = Math.min(items.length - 1, i + 1);
        else if (e.key === 'ArrowUp') i = Math.max(0, i - 1);
        else if (e.key === 'Home') i = 0;
        else if (e.key === 'End') i = items.length - 1;
        else return;
        e.preventDefault();
        setDevMenuIndex(i);
        items[i].focus({ preventScroll: true });
      }

      function scrollWorkspace(direction) {
        const el = wsRef.current;
        if (!el) return;
        el.scrollBy({ left: direction * Math.max(120, el.clientWidth * 0.8), behavior: 'smooth' });
      }

      function selectParent(id) {
        if (id === selectedId) return;
        setSelectedId(id);
        setSubDraft('');
      }

      function collapseSelection() {
        const id = selectedId;
        setSelectedId(null);
        setSubDraft('');
        if (id) setFocusTarget({ parentId: id });
      }

      function switchDeviceBy(dev) {
        closeDeviceMenu(false);
        if (!dev) return;
        if (!dev.online) { showToast(t('mdDeviceOffline', { name: dev.name })); return; }
        if (dev.id === state.activeDeviceId) return;
        setSelectedId(null); setFilter('all'); setParentDraft(''); setSubDraft('');
        mutate((s) => {
          s.activeDeviceId = dev.id;
          s.activeProjectId = dev.projects && dev.projects[0] ? dev.projects[0].id : null;
        });
        showToast(t('mdDeviceSwitched', { name: dev.name }));
      }

      function switchProjectBy(pr) {
        if (!pr || pr.id === (project && project.id)) return;
        setSelectedId(null); setFilter('all'); setParentDraft(''); setSubDraft('');
        mutate((s) => { s.activeProjectId = pr.id; });
        showToast(t('workspaceSwitched', { name: workspaceTitleOf(pr, t) }));
      }

      function openWorkspaceIconDialog(pr, e) {
        if (e) { if (e.preventDefault) e.preventDefault(); if (e.stopPropagation) e.stopPropagation(); }
        if (!device || !pr) return;
        iconReturnRef.current = (e && e.currentTarget) || null;
        setIconDialog({ deviceId: device.id, projectId: pr.id });
      }

      function addWorkspace() {
        if (!device) return;
        const n = projects.length + 1;
        const pr = { id: 'p' + Date.now().toString(36), name: t('mdNewWorkspaceName', { n }), roots: [], trash: [] };
        setSelectedId(null); setFilter('all'); setParentDraft(''); setSubDraft('');
        mutate((s) => {
          const d = curDevice(s);
          if (!d) return;
          d.projects = Array.isArray(d.projects) ? d.projects : [];
          d.projects.push(pr);
          s.activeProjectId = pr.id;
        });
        showToast(t('mdWorkspaceAdded', { name: workspaceTitleOf(pr, t) }));
      }

      function addParent() {
        const title = parentDraft.trim();
        if (!title) return;
        const node = { id: newId(), title, titleSource: 'user', done: false, open: true, prio: 0, subs: [] };
        mutate((s) => {
          const p = curProject(s);
          if (!p) return;
          p.roots = Array.isArray(p.roots) ? p.roots : [];
          p.roots.unshift(node);
        });
        setParentDraft(''); setSubDraft(''); setFilter('all'); setSelectedId(node.id);
        setFocusTarget('sub');
        showToast(t('mdParentAdded'));
      }

      function addSub() {
        if (!selected) return;
        const title = subDraft.trim();
        if (!title) return;
        const node = { id: newId(), title, titleSource: 'user', done: false, open: true, prio: 0, subs: [] };
        mutate((s) => {
          const loc = findPath(viewRoots(s), selected.id);
          if (!loc) return;
          loc.node.subs = Array.isArray(loc.node.subs) ? loc.node.subs : [];
          if (loc.node.shared) loc.node.subs.push({ id: newId(), title: '', done: false, open: true, prio: 0, subs: [node] });
          else loc.node.subs.push(node);
          loc.node.open = true;
        });
        setSubDraft('');
      }

      function toggleDone(id) {
        mutate((s) => {
          const loc = findPath(viewRoots(s), id);
          if (loc) loc.node.done = !loc.node.done;
        });
      }

      function deleteParentById(id) {
        const node = roots.find((r) => r.id === id);
        if (!node) return;
        mutate((s) => {
          const p = curProject(s);
          if (!p) return;
          const idx = p.roots.findIndex((r) => r.id === id);
          if (idx < 0) return;
          const removed = p.roots.splice(idx, 1)[0];
          p.trash = (Array.isArray(p.trash) ? p.trash : []).filter((e) => !(e && e.parentId === removed.id));
          p.trash.push({ at: Date.now(), parentId: null, index: idx, node: removed, label: removed.title || '', kind: 'parent' });
        });
        if (selectedId === id) { setSelectedId(null); setSubDraft(''); }
        showToast(t('mdDeletedParent', { title: node.title || t('untitled') }));
      }

      function deleteSubById(parentId, subId) {
        const ploc = findPath(roots, parentId);
        const node = ploc && Array.isArray(ploc.node.subs) ? ploc.node.subs.find((s) => s.id === subId) : null;
        if (!node) return;
        mutate((s) => {
          const p = curProject(s);
          const loc = p && findPath(p.roots, parentId);
          if (!loc || !Array.isArray(loc.node.subs)) return;
          const idx = loc.node.subs.findIndex((x) => x.id === subId);
          if (idx < 0) return;
          const removed = loc.node.subs.splice(idx, 1)[0];
          p.trash = Array.isArray(p.trash) ? p.trash : [];
          p.trash.push({ at: Date.now(), parentId, parentTitle: loc.node.title || '', index: idx, node: removed, label: removed.title || '', kind: 'sub' });
        });
        showToast(t('mdDeletedSub', { title: node.title || t('untitled') }));
        setFocusTarget('sub');
      }

      function restoreTrashEntry(entry) {
        let result = { ok: false };
        mutate((s) => {
          const p = curProject(s);
          if (!p) return null;
          result = restoreEntryInProject(p, entry);
          return result.ok ? undefined : null;
        });
        if (!result.ok) {
          showToast(result.orphan ? t('mdOrphan') : t('mdRestoreFailed'));
          return;
        }
        showToast(t('mdRestored', { title: trashTitleOf(entry) || t('untitled') }));
        setUndo((cur) => (cur && cur.entry === entry ? null : cur));
      }

      function clearTrashAll() {
        if (!trash.length) return;
        setClearOpen(true);
      }

      function onParentKey(e, id) {
        if (e.key === 'Escape') { e.preventDefault(); collapseSelection(); return; }
        const ids = visible.map((r) => r.id);
        if (!ids.length || !ids.includes(id)) return;
        let i = ids.indexOf(id);
        if (e.key === 'ArrowDown') i = Math.min(ids.length - 1, i + 1);
        else if (e.key === 'ArrowUp') i = Math.max(0, i - 1);
        else if (e.key === 'Home') i = 0;
        else if (e.key === 'End') i = ids.length - 1;
        else return;
        e.preventDefault();
        const next = ids[i];
        selectParent(next);
        const el = rootRef.current && rootRef.current.querySelector('[data-md-parent="' + next + '"]');
        if (el) el.focus();
      }

      function onFilterKey(e, current) {
        let i = filters.indexOf(current);
        if (e.key === 'ArrowRight') i = (i + 1) % filters.length;
        else if (e.key === 'ArrowLeft') i = (i - 1 + filters.length) % filters.length;
        else if (e.key === 'Home') i = 0;
        else if (e.key === 'End') i = filters.length - 1;
        else return;
        e.preventDefault();
        changeFilter(filters[i], true);
      }

      function remindLeftText(at) {
        const diff = at - Date.now();
        if (diff <= 0 || diff > 3600000) return '';
        return t('remindLeft', { n: Math.ceil(diff / 60000) });
      }
      function stIconEl(n) {
        if (!n.status) return null;
        return h('span', { className: 'st-icon on' + (n.status === 'running' ? ' running' : ''), 'data-st': n.status, title: n.status, 'aria-hidden': true },
          n.status === 'running'
            ? h('svg', { className: 'dsh-spinner-svg', viewBox: '0 0 8 8' },
                h('circle', { className: 'dsh-sp-track', cx: 4, cy: 4, r: 2.5, fill: 'none', stroke: 'currentColor', strokeWidth: 0.6, opacity: 0.25 }),
                h('circle', { className: 'dsh-sp-arc', cx: 4, cy: 4, r: 2.5, fill: 'none', stroke: 'currentColor', strokeWidth: 0.6, strokeLinecap: 'round', strokeDasharray: '4.5 16' }))
            : h('span', { className: 'dsh-dot' }));
      }
      function titleEl(n, cls, stopPlainClick) {
        const editing = editId === n.id;
        const empty = !(n.title || '').trim();
        return h('span', {
          className: cls + ' editable' + (empty ? ' is-empty' : ''),
          'data-placeholder': t('newTaskTitle'), 'data-edit-id': n.id,
          contentEditable: editing, suppressContentEditableWarning: true, spellcheck: false,
          onClick: (e) => { if (editing || stopPlainClick) e.stopPropagation(); },
          onDoubleClick: (e) => { e.preventDefault(); e.stopPropagation(); if (editId !== n.id) { setEditId(n.id); } },
          onKeyDown: (e) => onTitleKeyDown(e, n),
          onBlur: (e) => onTitleBlur(e, n),
          onInput: (e) => onTitleInput(e, n)
        }, n.title || '');
      }
      function protoChatBubble() {
        return h('svg', { viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
          h('path', { d: 'M20 12a8 8 0 0 1-8 8H5.5L8 17.2A8 8 0 1 1 20 12Z', stroke: 'currentColor', strokeWidth: 1.8, strokeLinejoin: 'round' }),
          h('path', { d: 'M8.5 10.5h7M8.5 14h4.5', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }));
      }
      function toolsEl(n, isSub, countCls, hideDel) {
        const pr = n.prio || 0;
        const on = !!n.remindAt;
        const when = on ? remindWhenText(n) : '';
        const left = on ? remindLeftText(n.remindAt) : '';
        const prioLabel = pr ? t('mdPriorityLabel', { label: PRIO_LABEL[pr] }) : t('prioNone');
        const bellLabel = on ? t('mdRemindLabel', { when }) : t('remind');
        const bellEnter = (e) => {
          const icons = e.currentTarget.parentElement;
          const w = icons ? icons.querySelector('.rm-when') : null;
          if (!w || w.scrollWidth <= w.clientWidth + 1) return;
          const r = e.currentTarget.getBoundingClientRect();
          setRmTip({ left: Math.round(r.left), top: Math.round(r.top - 28), text: t('mdReminderTip', { when: w.textContent }) });
        };
        const gs = subStatsOf(n);
        return h('span', { className: 'rm-tools' },
          h('span', { className: 'rm-icons' },
            h('span', { key: 'chat', className: 'rm-chat', role: 'button', tabIndex: 0, title: t('mdOpenConversation'), 'aria-label': t('mdOpenConversation'), onClick: (e) => { e.stopPropagation(); openAiConv(n); }, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); openAiConv(n); } } }, protoChatBubble()),
            isSub ? null : h('span', { key: 'add', className: 'rm-add', role: 'button', tabIndex: 0, title: t('mdAddSubtask'), 'aria-label': t('mdAddSubtask'), onClick: (e) => { e.stopPropagation(); addSubtask(n.id); }, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); addSubtask(n.id); } } }, ProtoPlus()),
            h('span', { key: 'prio', className: 'rm-prio' + (pr ? ' on p' + pr : ''), role: 'button', tabIndex: 0, title: prioLabel, 'aria-label': prioLabel, onClick: (e) => { e.stopPropagation(); cyclePriority(n.id); }, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); cyclePriority(n.id); } } }, ...ProtoPrioMarks(pr === 0 ? 1 : pr)),
            h('span', { key: 'bell', className: 'rm-bell' + (on ? ' on' : ''), role: 'button', tabIndex: 0, 'aria-label': bellLabel, title: bellLabel, onClick: (e) => { e.stopPropagation(); openRemind(n); }, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); openRemind(n); } }, onMouseEnter: bellEnter, onMouseLeave: () => setRmTip(null) }, ProtoBell()),
            on ? h('span', { key: 'when', className: 'rm-when' }, when) : null,
            on ? h('span', { key: 'left', className: 'rm-left' + (left ? ' show' : ''), 'data-at': n.remindAt }, left) : null,
            hideDel ? null : h('span', { key: 'del', className: 'rm-del', role: 'button', tabIndex: 0, title: t('mdDeleteTask'), 'aria-label': t('mdDeleteTask'), onClick: (e) => { e.stopPropagation(); deleteNode(n.id); }, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); deleteNode(n.id); } } }, ProtoTrash())
          ),
          countCls ? h('span', { key: 'cnt', className: countCls }, gs.done + '/' + gs.total) : null
        );
      }
      function withMasterPlaceholder(id, el) {
        if (!dragView || dragView.targetId !== id || dragView.zone === 'inside') return el;
        return h(React.Fragment, { key: 'phf-' + id },
          dragView.zone === 'before' ? h('div', { key: 'ph-b-' + id, className: 'drag-ph' }) : null,
          el,
          dragView.zone === 'after' ? h('div', { key: 'ph-a-' + id, className: 'drag-ph' }) : null);
      }

      function renderParentRow(root) {
        const st = subStatsOf(root);
        const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
        const active = root.id === selectedId;
        const title = root.title || t('untitled');
        const complete = st.total > 0 && st.done === st.total;
        const due = !root.done && root.due;
        const pr = root.prio || 0;
        const inside = dragView && dragView.targetId === root.id && dragView.zone === 'inside';
        const dragging = dragView && dragView.id === root.id;
        return withMasterPlaceholder(root.id, h('div', {
          key: root.id, role: 'listitem', 'data-md-block': root.id, 'data-md-row': root.id,
          className: 'parent-item' + (active ? ' is-selected' : '') + (root.done ? ' is-done' : '') + (complete ? ' is-complete' : '') + (pr ? ' p' + pr : '') + (dragging ? ' dragging' : '') + (inside ? ' drop-inside' : ''),
          'aria-current': active ? 'true' : undefined, 'data-id': root.id
        },
          h('span', { className: 'rm-drag', role: 'button', tabIndex: 0, title: t('mdDrag'), 'aria-label': t('mdDrag'), onMouseDown: (e) => beginDrag(e, root.id) }, ProtoDrag()),
          stIconEl(root),
          h('button', {
            type: 'button', className: 'parent-check', role: 'checkbox',
            'aria-checked': root.done ? 'true' : 'false',
            title: t(root.done ? 'markUndone' : 'markDone'),
            'aria-label': t('mdCheckLabel', { action: t(root.done ? 'markUndone' : 'markDone'), title }),
            onClick: () => toggleDone(root.id)
          }, h('span', { className: 'box' }, root.done ? h(MasterTickIcon) : null)),
          h('button', {
            type: 'button', className: 'parent-main', 'data-md-parent': root.id,
            'aria-current': active ? 'true' : undefined,
            'aria-label': t('mdParentMainLabel', { title, done: st.done, total: st.total }),
            onClick: () => { if (!justDraggedRef.current) selectParent(root.id); },
            onKeyDown: (e) => onParentKey(e, root.id)
          },
            h('span', { className: 'parent-row-top' },
              titleEl(root, 'parent-title', false),
              h('span', { className: 'parent-chev', 'aria-hidden': true }, h(MasterChevronIcon))),
            h('span', { className: 'parent-meta' },
              st.total
                ? h(React.Fragment, null,
                  h('span', { className: 'mini-bar', role: 'progressbar', 'aria-label': t('mdProgress'), 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: { width: pct + '%' } })),
                  h('span', { className: 'pmeta-count' }, t('mdChildCount', { done: st.done, total: st.total })))
                : h('span', { className: 'pmeta-count' }, t('mdNoSubShort')),
              due ? h('span', { className: 'pmeta-due' }, h(MasterClockIcon), due) : null)),
          toolsEl(root, false, null, true),
          h('button', {
            type: 'button', className: 'parent-del', title: t('mdDeleteParent'),
            'aria-label': t('mdDeleteLabel', { action: t('mdDeleteParent'), title }),
            onClick: () => deleteNode(root.id)
          }, h(MasterTrashIcon))));
      }

      function renderTrashRow(entry, index) {
        const kind = trashKindOf(entry);
        const st = subStatsOf(entry.node || {});
        const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
        const title = trashTitleOf(entry) || t('untitled');
        const meta = kind === 'sub'
          ? h('span', { className: 'pmeta-count' }, t('mdTrashSubMeta', { name: trashParentTitleOf(entry, roots) || t('untitled') }))
          : h(React.Fragment, null,
            st.total
              ? h(React.Fragment, null,
                h('span', {
                  className: 'mini-bar', role: 'progressbar', 'aria-label': t('mdProgress'),
                  'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100
                }, h('i', { style: { width: pct + '%' } })),
                h('span', { className: 'pmeta-count' }, t('mdChildCount', { done: st.done, total: st.total })))
              : h('span', { className: 'pmeta-count' }, t('mdNoSubShort')),
            h('span', { className: 'pmeta-count' }, t('mdDeletedSuffix')));
        return h('div', {
          key: (entry.at || '') + '-' + index, role: 'listitem',
          className: 'parent-item is-trash', 'data-md-trash-index': index
        },
          h('button', {
            type: 'button', className: 'parent-check', title: t('restore'),
            'aria-label': t('mdRestoreLabel', { title }),
            onClick: () => restoreTrashEntry(entry)
          }, h('span', { className: 'box' }, h(MasterUndoIcon))),
          h('span', { className: 'parent-main' },
            h('span', { className: 'parent-row-top' }, h('span', { className: 'parent-title' }, title)),
            h('span', { className: 'parent-meta' }, meta)));
      }

      function renderChildTask(n, depth, parentPrio, opts) {
        const group = !!(opts && opts.group);
        const kids = Array.isArray(n.subs) ? n.subs : [];
        const pp = n.prio || parentPrio || 0;
        const unread = group ? hasUnreadOf(n) : leafUnread(n);
        const inside = dragView && dragView.targetId === n.id && dragView.zone === 'inside';
        const dragging = dragView && dragView.id === n.id;
        const expanded = n.open !== false;
        const title = n.title || t('untitled');
        const row = h('div', {
          className: 'subtask-row' + (group ? ' subtask-group' : '') + (group && expanded ? ' open' : '') + (n.done ? ' is-done' : '') + (inside ? ' drop-inside' : ''),
          'data-md-row': n.id, 'data-id': n.id
        },
          h('span', { className: 'rm-drag', role: 'button', tabIndex: 0, title: t('mdDrag'), 'aria-label': t('mdDrag'), onMouseDown: (e) => beginDrag(e, n.id) }, ProtoDrag()),
          stIconEl(n),
          group ? h('button', { type: 'button', className: 'md-mini-caret', title: expanded ? t('collapse') : t('expand'), 'aria-label': expanded ? t('collapse') : t('expand'), 'aria-expanded': expanded ? 'true' : 'false', onClick: (e) => { e.stopPropagation(); toggleOpen(n.id); } }, h(MasterChevronIcon)) : null,
          h('button', {
            type: 'button', className: 'sub-check', role: 'checkbox', 'aria-checked': n.done ? 'true' : 'false',
            title: t(n.done ? 'markUndone' : 'markDone'),
            'aria-label': t('mdCheckLabel', { action: t(n.done ? 'markUndone' : 'markDone'), title }),
            onClick: (e) => { e.stopPropagation(); toggleDone(n.id); }
          }, h('span', { className: 'sbox' }, n.done ? h(MasterTickIcon) : null)),
          titleEl(n, 'sub-title', true),
          toolsEl(n, !group, group ? 'gcount' : null, true),
          h('button', {
            type: 'button', className: 'sub-del', title: t('mdDeleteSub'),
            'aria-label': t('mdDeleteLabel', { action: t('mdDeleteSub'), title }),
            onClick: (e) => { e.stopPropagation(); deleteNode(n.id); }
          }, h(MasterTrashIcon))
        );
        const node = h('div', {
          key: n.id, role: 'listitem', 'data-md-block': n.id,
          className: 'md-task-node' + (group ? ' is-group' : '') + (pp ? ' p' + pp : '') + (unread ? ' unread' : '') + (n.done ? ' done' : '') + (dragging ? ' dragging' : '')
        }, row,
          kids.length && (!group || expanded) ? h('div', { className: 'md-task-kids' }, kids.map((k) => renderChildTask(k, depth + 1, pp, { group: false }))) : null);
        return withMasterPlaceholder(n.id, node);
      }

      function renderChildEmpty() {
        const inTrash = filter === 'trash';
        return h('div', { className: 'child-empty' },
          h('h2', { className: 'empty-title' }, inTrash ? t('trash') : t('mdPickTask')));
      }

      function renderChildPane() {
        if (filter === 'trash' || !selected) return renderChildEmpty();
        const st = subStatsOf(selected);
        const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
        const complete = st.total > 0 && st.done === st.total;
        const statusClass = selected.done ? 'done' : (complete ? 'ready' : 'status');
        const status = selected.done ? t('mdStatusDone') : (complete ? t('mdStatusReady') : t('mdStatusRunning'));
        const rightText = !st.total ? t('mdNoSub') : (complete ? t('mdAllDone') : t('mdRemain', { n: st.total - st.done }));
        const directSubs = Array.isArray(selected.subs) ? selected.subs : [];
        const sum = selected.shared ? summaryOf([selected]) : null;
        // Key by parent: switching parent mounts a fresh detail pane (no bar
        // sweeping from the previous parent's percentage). Toggling a subtask
        // keeps the same node, so the width transition plays on the same node.
        return h('div', { className: 'child-detail', key: 'detail-' + selected.id },
          h('div', { className: 'detail-body' },
            h('div', { className: 'detail-hero' },
              h('div', { className: 'detail-heading' },
                h('h2', { className: 'detail-title', title: selected.title || t('untitled') }, selected.title || t('untitled')),
                h('div', { className: 'detail-tags' },
                  h('span', { className: 'tag ' + statusClass }, h('span', { className: 'tag-dot' }), status),
                  !selected.done && selected.due ? h('span', { className: 'tag due' }, h(MasterClockIcon), selected.due) : null)),
              h(MasterRing, { done: st.done, total: st.total, label: t('mdRingLabel', { pct }) })),
            h('div', {
              className: 'bar-track', role: 'progressbar', 'aria-label': t('mdProgress'),
              'aria-valuemin': 0, 'aria-valuemax': st.total, 'aria-valuenow': st.done
            }, h('div', { className: 'bar-fill' + (complete ? ' all-done' : ''), style: { width: pct + '%' } })),
            h('div', { className: 'bar-meta' },
              h('span', null, h('b', null, t('mdDoneProgress', { done: st.done, total: st.total }))),
              h('span', null, rightText)),
            sum ? h('div', { className: 'md-shared-summary', 'aria-label': t('summaryTasksShort', { tasks: sum.tasks, subs: sum.allTotal }) },
              h('span', { className: 'run' + (sum.runningN ? '' : ' zero') }, t('inConversation') + ' ' + sum.runningN),
              h('span', { className: 'unread' + (sum.unreadN ? '' : ' zero') }, t('unread') + ' ' + sum.unreadN),
              h('span', { className: 'wait' + (sum.waitingN ? '' : ' zero') }, t('waitReply') + ' ' + sum.waitingN),
              h('span', { className: 'fail' + (sum.failedN ? '' : ' zero') }, t('failedLabel') + ' ' + sum.failedN),
              h('span', { className: 'left' + (sum.leftN ? '' : ' zero') }, t('leftCount') + ' ' + sum.leftN)) : null,
            h('form', {
              className: 'add-form', autoComplete: 'off',
              onSubmit: (e) => { e.preventDefault(); addSub(); }
            },
              h('span', { className: 'add-ico', 'aria-hidden': true }, h(MasterPlusIcon)),
              h('input', {
                type: 'text', maxLength: 100, value: subDraft, placeholder: t('mdAddSub'), 'aria-label': t('mdAddSub'),
                onChange: (e) => setSubDraft(e.target.value)
              }),
              h('button', { type: 'submit', className: 'add-btn', disabled: !subDraft.trim() }, t('add'))),
            h('div', { className: 'sub-list-head' },
              h('span', null, t('mdSubHead')),
              h('span', { className: 'count' }, String(st.total)),
              h('span', { className: 'sp' })),
            h('div', { className: 'subtask-list', role: 'list', 'aria-label': t('mdSubListLabel') },
              directSubs.length ? directSubs.map((sub) => renderChildTask(sub, 0, selected.prio || 0, { group: !!selected.shared }))
                : h('div', { className: 'sub-empty' }, t('mdSubEmpty')))));
      }

      const toolbar = h('header', { className: 'main-head' },
        h('div', { className: 'ttl' }, t('title')),
        h('span', { className: 'head-divider', 'aria-hidden': true }),
        h('span', { className: 'workspace-label' }, project ? workspaceTitleOf(project, t) : ''),
        h('div', { className: 'device-wrap' },
          h('button', {
            ref: deviceButtonRef,
            type: 'button', className: 'device-switch', 'aria-expanded': devMenu ? 'true' : 'false',
            'aria-label': t('switchDevice'), title: t('switchDevice'), onClick: toggleDeviceMenu
          },
            device ? MasterDeviceGlyph(device.kind) : null,
            h('span', null, device ? device.name : ''),
            h('span', { className: 'device-chev', 'aria-hidden': true }, '▾')),
          devMenu ? h('div', { className: 'device-menu', role: 'menu', 'aria-label': t('switchDevice') },
            h('div', { className: 'dm-title' }, t('switchDevice')),
            (Array.isArray(state.devices) ? state.devices : []).map((d, i) => h('button', {
              key: d.id, type: 'button', role: 'menuitem',
              tabIndex: i === devMenuIndex ? 0 : -1,
              'data-md-device-index': i,
              className: 'dm-item' + (d.id === state.activeDeviceId ? ' is-active' : ''),
              'aria-current': d.id === state.activeDeviceId ? 'true' : undefined,
              title: t(d.online ? 'deviceOnline' : 'deviceOffline'),
              onClick: () => switchDeviceBy(d),
              onKeyDown: (e) => onDeviceKey(e, i)
            },
              MasterDeviceGlyph(d.kind),
              h('span', null, d.name),
              h('span', { className: 'dm-status' + (d.online ? '' : ' offline'), 'aria-hidden': true }),
              h('span', { className: 'dm-state' }, t(d.online ? 'deviceOnline' : 'deviceOffline')),
              d.id === state.activeDeviceId ? h('span', { className: 'dm-check', 'aria-hidden': true }, '✓') : null)),
            h('div', { className: 'dm-foot' }, t('mdDeviceFoot')),
            h('button', {
              type: 'button', className: 'dm-add-device', role: 'menuitem', 'aria-label': t('addDevice'),
              onClick: () => setAddDeviceOpen(true)
            }, h('span', { className: 'dm-add-plus', 'aria-hidden': true }, '＋'), h('span', null, t('addDevice')))) : null),
        h('span', { className: 'sp' }),
        h('div', { className: 'overall-stats', 'aria-label': t('summaryTasksShort', { tasks: overview.all, subs: overview.subs }) },
          h('span', null, h('b', null, String(overview.all)), ' ', t('mdParentsUnit')),
          h('i', { className: 'stat-dot', 'aria-hidden': true }, '·'),
          h('span', null, h('b', null, String(overview.subs)), ' ', t('mdSubsUnit')),
          h('i', { className: 'stat-dot', 'aria-hidden': true }, '·'),
          h('span', { className: 'overall-done' }, t('mdDonePrefix') + ' ', h('b', null, String(overview.subsDone)))),
        device && device.kind !== 'local' ? h('button', {
          type: 'button', className: 'head-ic', title: t('mdSyncTitle'), 'aria-label': t('mdSyncTitle'),
          onClick: () => showToast(t('mdDeviceSync', { name: device.name, n: roots.length }))
        }, h(MasterSyncIcon)) : null,
        h(SkinSwitch, { key: 'skin', t, mode: skinMode, effective: masterSkin, dsh: dshScheme }),
        h('button', {
          type: 'button', className: 'head-ic autolink-btn' + (state && state.autoLink === false ? '' : ' on'),
          id: 'mdAutoLinkBtn', 'data-dsh-todo-autolink': '',
          title: t('autoLink'), 'aria-label': t('autoLink'), 'aria-pressed': !state || state.autoLink !== false,
          onClick: toggleAutoLink
        }, ProtoAutoLink()),
        h('button', {
          ref: settingsBtnRef,
          type: 'button', className: 'head-ic settings-btn', id: 'mdSettingsBtn', 'data-dsh-todo-settings': '',
          title: t('settings'), 'aria-label': t('settings'),
          'aria-haspopup': 'dialog', 'aria-expanded': settingsOpen ? 'true' : 'false',
          onClick: () => setSettingsOpen(true)
        }, h(SettingsGlyph)),
        h('span', { className: 'head-ic', 'aria-hidden': true }, h(MasterLayoutIcon)));

      const workspaceRow = h('div', { className: 'ws-tabs-row', 'aria-label': t('mdWorkspaceTabs') },
        h('button', {
          type: 'button', className: 'ws-nav', title: t('prevWorkspace'), 'aria-label': t('prevWorkspace'),
          disabled: !wsFlags.left, onClick: () => scrollWorkspace(-1)
        }, '‹'),
        h('div', { className: 'ws-tabs', ref: wsRef, role: 'tablist', 'aria-label': t('mdWorkspaceTabs') },
          projects.map((pr) => {
            const active = pr.id === (project && project.id);
            const label = workspaceTitleOf(pr, t);
            return h('button', {
              key: pr.id, type: 'button', role: 'tab', 'aria-selected': active ? 'true' : 'false',
              className: 'ws-tab' + (active ? ' is-active' : ''), title: label,
              onClick: () => switchProjectBy(pr),
              onContextMenu: (e) => openWorkspaceIconDialog(pr, e), 'aria-haspopup': 'dialog', 'data-ws-tab': pr.id
            }, h('span', { className: 'ws-tab-name' }, label), h('span', { className: 'ws-tab-count' }, String((pr.roots || []).length)));
          })),
        h('button', {
          type: 'button', className: 'ws-nav', title: t('nextWorkspace'), 'aria-label': t('nextWorkspace'),
          disabled: !wsFlags.right, onClick: () => scrollWorkspace(1)
        }, '›'),
        h('button', { type: 'button', className: 'ws-add', title: t('newWorkspace'), 'aria-label': t('newWorkspace'), onClick: addWorkspace }, '＋'));

      const parentEmpty = h('div', { className: 'parent-empty' },
        h('p', null, filter === 'trash' ? t('mdTrashEmpty') : t('mdEmptyTasks')));

      const parentPane = h('section', { className: 'parent-pane', tabIndex: -1, 'aria-label': t('mdParentTitle') },
        h('div', { className: 'pane-head' },
          h('span', { className: 'pane-ico', 'aria-hidden': true }, h(MasterListIcon)),
          h('div', null, h('h2', null, t('mdParentTitle'))),
          h('span', { className: 'pane-count', 'aria-label': t('mdParentCount', { n: roots.length }) }, String(roots.length))),
        h('div', { className: 'filter-tabs', role: 'group', 'aria-label': t('mdFilterLabel') },
          filters.map((key) => h('button', {
            key, type: 'button', 'aria-pressed': filter === key ? 'true' : 'false',
            className: 'filter-tab', 'data-md-filter': key,
            onClick: () => changeFilter(key),
            onKeyDown: (e) => onFilterKey(e, key)
          }, filterLabels[key], h('span', null, String(counts[key]))))),
        filter === 'trash' ? null : h('form', {
          className: 'add-form', autoComplete: 'off',
          onSubmit: (e) => { e.preventDefault(); addParent(); }
        },
          h('span', { className: 'add-ico', 'aria-hidden': true }, h(MasterPlusIcon)),
          h('input', {
            type: 'text', maxLength: 80, value: parentDraft, placeholder: t('mdNewParent'), 'aria-label': t('mdNewParent'),
            onChange: (e) => setParentDraft(e.target.value)
          }),
          h('button', { type: 'submit', className: 'add-btn', disabled: !parentDraft.trim() }, t('add'))),
        filter === 'trash' ? h('div', { className: 'trash-tools' },
          h('span', null, trash.length ? t('mdTrashTools', { n: trash.length }) : ''),
          h('span', { className: 'sp' }),
          h('button', { type: 'button', className: 'trash-clear', disabled: !trash.length, onClick: clearTrashAll }, t('clearTrash'))) : null,
        h('div', { className: 'parent-list', role: 'list', 'aria-label': t('mdParentListLabel') },
          filter === 'trash'
            ? (trash.length ? trash.map(renderTrashRow) : parentEmpty)
            : (visible.length ? visible.map(renderParentRow) : parentEmpty)));

      const childCtx = selected ? '· ' + (selected.title || t('untitled')) : (filter === 'trash' ? t('trash') : t('mdNoSelection'));
      const childPane = h('section', { className: 'child-pane', tabIndex: -1, 'aria-label': t('mdChildTitle') },
        h('header', { className: 'child-head' },
          h('span', { className: 'head-ico', 'aria-hidden': true }, h(MasterBranchIcon)),
          h('h3', null, t('mdChildTitle')),
          h('span', { className: 'child-context' + (selected ? ' has-parent' : ''), title: selected ? (selected.title || t('untitled')) : undefined }, childCtx),
          selected ? h('button', {
            type: 'button', className: 'collapse-btn', title: t('collapse'), 'aria-label': t('collapse'), onClick: collapseSelection
          }, h(MasterCloseIcon)) : null),
        renderChildPane());

      // ------------------------------------------------ shared product overlays
      const dialogList = [];
      if (iconDialog) {
        dialogList.push(h(WorkspaceIconDialog, {
          key: 'ws-icon', deviceId: iconDialog.deviceId, projectId: iconDialog.projectId, t,
          onClose: () => setIconDialog(null), onToast: showToast
        }));
      }
      if (convNode) {
        const msgs = Array.isArray(convNode.conv) ? convNode.conv : [];
        const convSubs = leavesOf(convNode);
        dialogList.push(h('div', { key: 'conv', id: 'detailModal', className: 'modal-mask open', onClick: (e) => { if (e.target === e.currentTarget) closeConv(); } },
          h('div', { className: 'modal conv-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('convTitle') },
            h('div', { className: 'modal-head' },
              h('span', { className: 'ttl', id: 'detailTitle' }, convNode.title || convNode.name || convNode.t || t('convTitle')),
              h('button', { type: 'button', className: 'open-origin', id: 'openOriginBtn', title: t('mdOpenOrigin'), onClick: openOriginalSession },
                h('svg', { viewBox: '0 0 24 24', fill: 'none' }, h('path', { d: 'M14 4h6v6M20 4l-9 9M10 5H5v14h14v-5', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' })),
                h('span', null, t('mdOpenOrigin'))),
              h('button', { type: 'button', className: 'close', id: 'detailClose', title: t('close'), onClick: closeConv }, '×')),
            h('div', { className: 'conv-body', id: 'convBody', ref: (el) => { if (el) { try { el.scrollTop = el.scrollHeight; } catch { /* ignore */ } } } },
              msgs.length ? msgs.map((m, i) => h('div', { key: i, className: 'conv-msg ' + (m.role === 'user' ? 'user' : 'assistant') }, h('div', { className: 'bubble' }, m.text)))
                : h('div', { className: 'conv-empty' }, t('convEmpty'))),
            h('div', { className: 'conv-composer' },
              h('textarea', {
                id: 'convInput', value: convText, placeholder: t('convPlaceholder'),
                onChange: onConvInput,
                onBlur: () => { clearTimeout(draftTimer.current); saveDraft(true); },
                onKeyDown: (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); sendConv(); } }
              }),
              h('div', { className: 'conv-bar' },
                h('span', { className: 'conv-hint', id: 'convHint' }, convHint),
                h('span', { className: 'sp' }),
                h('button', { type: 'button', className: 'conv-btn', id: 'saveDraftBtn', title: t('convDraft'), onClick: () => { clearTimeout(draftTimer.current); saveDraft(true); } }, t('convDraft')),
                h('button', { type: 'button', className: 'conv-btn primary', id: 'sendBtn', title: t('convSend'), onClick: sendConv }, t('convSend')))),
            h('div', { className: 'conv-subs' },
              h('div', { className: 'conv-subs-title' }, t('convSubs')),
              h('div', { className: 'conv-subs-list', id: 'convSubs' },
                convSubs.length ? convSubs.map((s) => h('div', { key: s.id, className: 'conv-sub' + (s.done ? ' done' : '') },
                  h('span', { className: 'tick', role: 'button', tabIndex: 0, onClick: () => toggleDone(s.id) }, ProtoTick()),
                  h('span', {
                    className: 'stxt', contentEditable: true, suppressContentEditableWarning: true, spellcheck: false,
                    onKeyDown: (e) => {
                      if (e.key !== 'Enter') return;
                      e.preventDefault();
                      const v = (e.currentTarget.textContent || '').trim();
                      const newObj = { id: newId(), title: t('newTaskTitle'), titleSource: 'user', done: false, open: true, prio: 0, subs: [] };
                      mutate((stx) => { const r = locateAcross(stx, s.id); if (!r) return; if (v && v !== r.node.title) { r.node.title = v; r.node.titleSource = 'user'; } r.loc.arr.splice(r.loc.index + 1, 0, newObj); });
                    },
                    onBlur: (e) => { const v = (e.currentTarget.textContent || '').trim(); if (v) mutate((stx) => { const r = locateAcross(stx, s.id); if (r && v !== r.node.title) { r.node.title = v; r.node.titleSource = 'user'; } }); }
                  }, s.title || ''))) : h('div', { className: 'conv-empty', style: { padding: '4px 0' } }, t('mdSubEmpty'))),
              h('button', { type: 'button', className: 'conv-add', id: 'convAddSub', onClick: () => {
                const newObj = { id: newId(), title: t('newTaskTitle'), titleSource: 'user', done: false, open: true, prio: 0, subs: [] };
                mutate((stx) => { const r = locateAcross(stx, convId); if (r) { r.node.subs = Array.isArray(r.node.subs) ? r.node.subs : []; r.node.subs.push(newObj); } });
              } }, t('convAddSub'))))));
      }

      if (remindNode) {
        const rep = remindNode.remindRepeat || 'none';
        const days = Array.isArray(remindNode.remindDays) ? remindNode.remindDays : [];
        dialogList.push(h('div', { key: 'remind', id: 'remindDialog', className: 'modal-mask open', onClick: (e) => { if (e.target === e.currentTarget) closeRemind(); } },
          h('div', { className: 'modal remind-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('remind') },
            h('div', { className: 'modal-head' },
              h('span', { className: 'ttl' }, t('remind')),
              h('button', { type: 'button', className: 'close', id: 'remindClose', title: t('close'), onClick: closeRemind }, '×')),
            h('div', { className: 'remind-body' },
              h('div', { className: 'remind-task', id: 'remindTaskTitle' }, remindNode.title || remindNode.name || remindNode.t || t('untitled')),
              h('div', { className: 'remind-label' }, t('remindAt')),
              h('div', { className: 'remind-presets' },
                [5, 30, 60].map((min) => h('button', { key: min, type: 'button', 'data-min': min, onClick: () => applyRemind(Date.now() + min * 60000) }, t('remindQuick' + min))),
                h('button', { key: 'tomorrow', type: 'button', 'data-when': 'tomorrow9', onClick: () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); applyRemind(d.getTime()); } }, t('remindTomorrow'))),
              h('div', { className: 'remind-custom' },
                h('input', { type: 'datetime-local', id: 'remindAtInput', value: remindAtText, onChange: (e) => setRemindAtText(e.target.value) }),
                h('button', { type: 'button', id: 'remindSetBtn', onClick: () => {
                  const v = remindAtText; if (!v) { setRemindState(t('mdPickTime')); return; } applyRemind(new Date(v).getTime());
                } }, t('remindCustom'))),
              h('div', { className: 'remind-label', style: { marginTop: '10px' } }, t('remindWeekdays')),
              h('div', { className: 'remind-repeat' },
                [['none', 'repeatNone'], ['daily', 'repeatDaily'], ['weekly', 'repeatWeekly'], ['monthly', 'repeatMonthly']].map(([rp, key]) => h('button', { key: rp, type: 'button', 'data-rep': rp, className: rep === rp ? 'on' : '', onClick: () => setRepeat(rp) }, t(key)))),
              rep === 'weekly' ? h('div', { className: 'remind-weekdays', id: 'remindWeekdays' },
                [1, 2, 3, 4, 5, 6, 0].map((d) => h('button', { key: d, type: 'button', 'data-wd': d, className: days.includes(d) ? 'on' : '', onClick: () => toggleWeekday(d) }, t('wd' + d)))) : null,
              h('div', { className: 'remind-state', id: 'remindState' }, remindState)),
            h('div', { className: 'remind-foot' },
              remindNode.remindAt ? h('button', { type: 'button', className: 'conv-btn', id: 'remindClear', onClick: clearRemind }, t('remindClear')) : null,
              h('span', { className: 'sp' }),
              h('button', { type: 'button', className: 'conv-btn primary', id: 'remindDone', onClick: closeRemind }, t('close'))))));
      }

      if (alertNode) {
        const rep = alertNode.remindRepeat || 'none';
        dialogList.push(h('div', { key: 'alert', id: 'remindAlert', className: 'modal-mask open', onClick: (e) => { if (e.target === e.currentTarget) ackRemind(); } },
          h('div', { className: 'modal remind-alert-modal', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': t('remindAlertTitle') },
            h('div', { className: 'ra-head' },
              h('span', { className: 'ra-bell' }, ProtoBellBig()),
              h('span', { className: 'ra-title' }, t('remindAlertTitle')),
              h('span', { className: 'ra-time', id: 'raTime' }, fmtRemind(Date.now()))),
            h('div', { className: 'ra-task', id: 'raTask' }, alertNode.title || alertNode.name || alertNode.t || t('untitled')),
            h('div', { className: 'ra-sub', id: 'raSub' }, progressTextOf(alertId) + (rep !== 'none' ? ' · ' + t('repeat' + rep.charAt(0).toUpperCase() + rep.slice(1)) : '')),
            h('div', { className: 'ra-actions' },
              h('button', { type: 'button', className: 'conv-btn', id: 'raSnooze', onClick: snoozeRemind }, t('remindSnooze')),
              h('button', { type: 'button', className: 'conv-btn primary', id: 'raOk', onClick: ackRemind }, t('remindOk'))))));
      }

      if (clearOpen) {
        dialogList.push(h('div', { key: 'clear', id: 'clearTrashDialog', className: 'modal-mask open', onClick: (e) => { if (e.target === e.currentTarget) setClearOpen(false); } },
          h('div', { className: 'modal confirm-modal', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': t('clearTrash') },
            h('div', { className: 'modal-head' },
              h('span', { className: 'ttl' }, t('clearTrash')),
              h('button', { type: 'button', className: 'close', id: 'clearTrashCancelX', title: t('close'), onClick: () => setClearOpen(false) }, '×')),
            h('div', { className: 'confirm-body' },
              h('div', { className: 'confirm-ico' }, ProtoBroom()),
              h('div', { className: 'confirm-title' }, t('mdClearConfirmTitle')),
              h('div', { className: 'confirm-desc' }, t('mdClearConfirmBody', { n: trash.length }))),
            h('div', { className: 'confirm-foot' },
              h('button', { type: 'button', className: 'conv-btn', id: 'clearTrashCancel', onClick: () => setClearOpen(false) }, t('cancel')),
              h('button', { type: 'button', className: 'conv-btn danger', id: 'clearTrashConfirm', onClick: () => {
                mutate((s) => { const p = curProject(s); if (p) p.trash = []; });
                setUndo(null); setClearOpen(false); showToast(t('mdTrashCleared', { n: trash.length }));
              } }, t('clearTrash'))))));
      }

      if (settingsOpen) {
        const skinOptions = [
          ['follow', 'skinFollow', SkinFollowIcon],
          ['light', 'skinLight', SkinSunIcon],
          ['dark', 'skinDark', SkinMoonIcon]
        ];
        const currentVersion = (snap.meta && snap.meta.version) || '0.0.0';
        let updateStatus = '';
        let updateStatusClass = '';
        if (updateSnap.phase === 'checking') updateStatus = t('checking');
        else if (updateSnap.phase === 'updating') updateStatus = t('updating');
        else if (updateSnap.kind === 'local') updateStatus = t('localInstall');
        else if (updateSnap.kind === 'latest') updateStatus = t('upToDate');
        else if (updateSnap.kind === 'available') {
          updateStatus = updateSnap.version && updateSnap.version.version ? t('foundUpdate', { v: updateSnap.version.version }) : '';
          updateStatusClass = ' has-update';
        } else if (updateSnap.kind === 'need-newer-dsh') {
          updateStatus = updateSnap.version && updateSnap.version.version ? t('needNewerDsh', { v: updateSnap.version.version }) : '';
          updateStatusClass = ' is-error';
        } else if (updateSnap.kind === 'none-eligible') updateStatus = t('noneEligible', { n: updateSnap.count });
        else if (updateSnap.kind === 'updated') updateStatus = updateSnap.version && updateSnap.version.version ? t('updateOk', { v: updateSnap.version.version }) : '';
        else if (updateSnap.kind === 'update-failed') { updateStatus = t('updateFailed', { message: updateSnap.error || '' }); updateStatusClass = ' is-error'; }
        else if (updateSnap.kind === 'refused') { updateStatus = t('refused', { reason: updateSnap.reason || '' }); updateStatusClass = ' is-error'; }
        const canUpdate = updateSnap.kind === 'available' && updateSnap.version && updateSnap.version.version;
        dialogList.push(h('div', { key: 'settings', id: 'settingsDialog', className: 'modal-mask open', onClick: (e) => { if (e.target === e.currentTarget) setSettingsOpen(false); } },
          h('div', { className: 'modal settings-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('settings') },
            h('div', { className: 'modal-head' },
              h('span', { className: 'ttl' }, t('settings')),
              h('button', { type: 'button', className: 'close', id: 'settingsCloseBtn', title: t('close'), 'aria-label': t('close'), onClick: () => setSettingsOpen(false) }, '×')),
            h('div', { className: 'settings-body' },
              h('section', { className: 'settings-section' },
                h('div', { className: 'settings-label' }, t('settingsAppearance')),
                h('div', { className: 'settings-desc' }, t('settingsAppearanceDesc')),
                h('div', { className: 'settings-skin-opts', role: 'group', 'aria-label': t('settingsAppearance') },
                  skinOptions.map(([mode, key, Icon]) => h('button', {
                    key: mode, type: 'button', className: 'settings-skin-opt' + (skinMode === mode ? ' on' : ''),
                    'data-skin-mode': mode, 'aria-pressed': skinMode === mode ? 'true' : 'false',
                    onClick: () => { setSkinMode(mode); }
                  }, h(Icon), h('span', null, t(key)))))),
              h('section', { className: 'settings-section settings-row' },
                h('div', { className: 'settings-text' },
                  h('div', { className: 'settings-label' }, t('autoLink')),
                  h('div', { className: 'settings-desc' }, t('settingsAutoLinkDesc'))),
                h('button', {
                  type: 'button', role: 'switch', className: 'settings-switch' + (state && state.autoLink === false ? '' : ' on'),
                  id: 'settingsAutoLinkSwitch', 'aria-checked': !state || state.autoLink !== false ? 'true' : 'false',
                  'aria-label': t('autoLink'), title: t('autoLink'),
                  onClick: () => setAutoLink(!state || state.autoLink === false)
                }, h('span', { className: 'settings-switch-thumb', 'aria-hidden': true }))),
              // `settingsVersionSection` belongs inside `settings-body` so it inherits the 18px side padding.
              h('section', { className: 'settings-section', id: 'settingsVersionSection' },
                h('div', { className: 'settings-label' }, t('settingsVersion')),
                h('div', { className: 'settings-version-row' },
                  h('span', { className: 'settings-version-current', id: 'settingsCurrentVersion' }, t('version', { v: currentVersion })),
                  updateStatus ? h('span', { className: 'settings-update-status' + updateStatusClass, id: 'settingsUpdateStatus', role: 'status' }, updateStatus) : null),
                h('div', { className: 'settings-update-actions' },
                  h('button', {
                    type: 'button', className: 'conv-btn', id: 'settingsCheckUpdateBtn',
                    disabled: updateSnap.phase === 'checking' || updateSnap.phase === 'updating',
                    onClick: () => { void checkForUpdates(); }
                  }, t('checkUpdate')),
                  canUpdate ? h('button', {
                    type: 'button', className: 'conv-btn primary', id: 'settingsUpdateBtn',
                    disabled: updateSnap.phase === 'updating',
                    onClick: () => { void applyUpdate(); }
                  }, t('updateTo', { v: updateSnap.version.version })) : null))),
            h('div', { className: 'settings-foot' },
              h('span', { className: 'settings-note' }, t('settingsDesc')),
              h('button', { type: 'button', className: 'conv-btn primary', id: 'settingsDoneBtn', onClick: () => setSettingsOpen(false) }, t('settingsDone'))))));
      }

      const undoT = undo ? Math.max(0, undo.deadline - Date.now()) : 0;
      const undoEl = h('div', { className: 'undo-wrap' + (undo ? '' : ' hidden') },
        undo ? h('div', { className: 'undo-bar' },
          h('div', { className: 'undo-row' },
            h('span', { className: 'undo-txt' }, t('taskDeleted') + (undo.entry.label ? '：' + undo.entry.label : '')),
            h('span', { className: 'undo-count' }, Math.ceil(undoT / 1000) + ' ' + t('secondsShort'))),
          h('div', { className: 'undo-track' }, h('i', { style: { width: (undoT / 5000 * 100) + '%' } }))) : null,
        undo ? h('button', { type: 'button', className: 'undo-btn', title: t('undo'), 'aria-label': t('undo'), onClick: () => restUndoEntry(undo.entry) }, ProtoUndo()) : null);
      const hintEl = (dragView && dragView.targetId) ? (() => {
        const rx = state ? locateAcross(state, dragView.targetId) : null;
        const name = rx && rx.node ? (rx.node.title || t('untitled')) : t('untitled');
        const text = dragView.zone === 'inside' ? t('hintInside', { name }) : dragView.zone === 'before' ? t('hintBefore', { name }) : t('hintAfter', { name });
        const vw = typeof window !== 'undefined' && window.innerWidth ? window.innerWidth : 1280;
        const vh = typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 800;
        return h('div', { className: 'drag-hint', style: { display: 'block', left: Math.max(4, Math.min(vw - 368, dragView.x + 14)) + 'px', top: (dragView.y + 38 > vh ? dragView.y - 26 : dragView.y + 16) + 'px' } }, text);
      })() : null;
      const smartEl = smartHint ? h('div', { className: 'smart-hint', style: { left: smartHint.left + 'px', top: smartHint.top + 'px' } }, smartHint.text) : null;
      const tipEl = rmTip ? h('div', { className: 'rm-tip', style: { left: rmTip.left + 'px', top: rmTip.top + 'px' } }, rmTip.text) : null;
      const dialogsEl = dialogList;

      dialogList.push(comingSoonDialogEl({ open: addDeviceOpen, onClose: () => setAddDeviceOpen(false), t }));

      if (!snap.loaded) {
        return h('div', { className: 'dsh-todo-master dsh-todo-proto', ref: rootRef, 'data-dsh-todo-skin': masterSkin, 'data-dsh-todo-skin-mode': skinMode, style: { colorScheme: masterSkin } }, h('style', null, CSS), h('style', null, PROTO_CSS), h('style', null, MASTER_CSS), h('div', { className: 'md-loading' }, t('loading')));
      }
      if (snap.error || !state) {
        return h('div', { className: 'dsh-todo-master dsh-todo-proto', ref: rootRef, 'data-dsh-todo-skin': masterSkin, 'data-dsh-todo-skin-mode': skinMode, style: { colorScheme: masterSkin } }, h('style', null, CSS), h('style', null, PROTO_CSS), h('style', null, MASTER_CSS), h('div', { className: 'md-loading' }, t('loadFailed', { message: snap.error || '' })));
      }
      return h('div', { className: 'dsh-todo-master dsh-todo-proto', ref: rootRef, 'data-dsh-todo-skin': masterSkin, 'data-dsh-todo-skin-mode': skinMode, style: { colorScheme: masterSkin } },
        h('style', null, CSS), h('style', null, PROTO_CSS), h('style', null, MASTER_CSS),
        toolbar,
        h('div', { className: 'todo-page' }, workspaceRow, h('div', { className: 'master-detail' }, parentPane, childPane)),
        undoEl, dialogsEl, hintEl, smartEl, tipEl,
        h('div', { className: 'toast' + (toast ? ' show' : ''), role: 'status', 'aria-live': 'polite' }, toast || ''));
    }

    // --------------------------------------------------------------------- apply
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-todo: locale');
      const t = ctx.locale.bind(NS);
      ensureStore();

      ctx.slots.inject('sidebar.panellist', () =>
        ctx.slots.register(
          { name: 'sidebar.panellist', id: PANEL_ID, order: 30, locale: NS, label: () => t('title') },
          (slotProps) => h(TodoNavIcon, Object.assign({ ctx }, slotProps))
        )
      );
      // Official aria-describedby seat for the panel button: describes the
      // update dot to assistive technology without disturbing the row layout.
      ctx.slots.inject('sidebar.panellist.trailing', () =>
        ctx.slots.register(
          { name: 'sidebar.panellist.trailing', id: PANEL_ID, locale: NS },
          (slotProps) => h(TodoNavUpdateLabel, Object.assign({ ctx }, slotProps))
        )
      );
      startUpdateChecks(ctx);

      ctx.slots.inject('main', () =>
        ctx.slots.register(
          { name: 'main', key: PANEL_ID, locale: NS },
          (slotProps) => h(TodoMasterDetail, Object.assign({ ctx }, slotProps))
        )
      );

      // Top-right "待办" entry: opens the floating card, never replaces the
      // native header controls.
      ctx.slots.inject('conversation.session.header.utilities', () =>
        ctx.slots.register(
          { name: 'conversation.session.header.utilities', id: PANEL_ID, order: -20, locale: NS, label: () => t('title') },
          (slotProps) => h(TodoHeaderButton, Object.assign({ ctx }, slotProps))
        )
      );

      // Blank/new conversation hides the utilities seat; render the same 待办
      // entry through the official leading seat into its corner seat instead.
      ctx.slots.inject('conversation.header.leading', () =>
        ctx.slots.register(
          { name: 'conversation.header.leading', id: PANEL_ID + '-blank', locale: NS },
          (slotProps) => h(BlankSessionTodoToggle, Object.assign({ ctx }, slotProps))
        )
      );

      // Sync DSH's authoritative per-session status onto linked todo roots.
      // DSH 0.4 uses `:` for associated Cordis service keys; the old dotted
      // spelling is only a temporary compatibility alias there.
      ctx.inject(['uiSession', 'uiSession:sessionStatus'], (scope) => {
        scope.effect(() => {
          const status = scope.uiSession && scope.uiSession.sessionStatus;
          if (!status || typeof status.getSnapshot !== 'function' || typeof status.subscribe !== 'function') return undefined;
          const publish = () => {
            const raw = status.getSnapshot();
            const entries = raw instanceof Map ? raw.entries()
              : Object.entries((raw && raw.byId) || raw || {});
            const next = {};
            for (const [sessionId, entry] of entries) next[sessionId] = entry;
            setDshStatuses(next);
          };
          publish();
          return status.subscribe(publish);
        }, 'dsh-todo: official DSH session status');
      });

      // Whatever the current Session is, show its linked root task directly
      // above the native composer (official conversation.input.dock list slot).
      ctx.slots.inject('conversation.input.dock', () =>
        ctx.slots.register(
          { name: 'conversation.input.dock', id: PANEL_ID + '-dock', order: 30, locale: NS },
          (slotProps) => h(TodoDock, Object.assign({ ctx }, slotProps))
        )
      );

      // The top-right floating card (a frame-wide overlay seat).
      ctx.slots.inject('shell.overlay', () =>
        ctx.slots.register(
          { name: 'shell.overlay', id: PANEL_ID + '-float', order: 0, locale: NS },
          (slotProps) => h(TodoFloat, Object.assign({ ctx }, slotProps))
        )
      );

      // One extra floating window per hovered workspace island segment; lives in
      // shell.overlay so it mounts exactly once and coexists with TodoFloat.
      ctx.slots.inject('shell.overlay', () =>
        ctx.slots.register(
          { name: 'shell.overlay', id: PANEL_ID + '-island-hover', order: 2, locale: NS },
          (slotProps) => h(IslandHoverOverlay, Object.assign({ ctx }, slotProps))
        )
      );

      // Official DSH Modal + native embedded conversation for task clicks.
      // Declaring a session-scoped child gives this shell.overlay entry the
      // framework's SessionProvider; the dialog retains the task's DSH Session
      // and hands it to SessionProvider so conversation.content is fully native.
      ctx.slots.inject('shell.overlay', () =>
        ctx.slots.register(
          {
            name: 'shell.overlay', id: PANEL_ID + '-ai-conv', order: 1, locale: NS,
            children: { 'dsh-todo-ai-conv': { kind: 'single', scope: 'session' } }
          },
          (slotProps) => h(TodoAiConvDialog, Object.assign({ ctx }, slotProps))
        )
      );
      ctx.slots.inject('dsh-todo-ai-conv', () =>
        ctx.slots.register(
          { name: 'dsh-todo-ai-conv', locale: NS },
          (slotProps) => h(AiConvEmbedded, Object.assign({ ctx }, slotProps))
        )
      );

      // Follow the authoritative DSH workspace list so a task without a linked
      // session can start one in its own workspace (falling back as needed).
      ctx.inject(['workspaces'], (scope) => {
        scope.effect(() => {
          const ws = typeof scope.get === 'function' ? scope.get('workspaces') : null;
          if (!ws || !ws.list) return undefined;
          const publish = () => {
            const snap = ws.list.getSnapshot();
            const items = (snap && snap.items) || [];
            setAiConvWorkspaces(items);
            setOfficialWorkspaces(items);
            syncOfficialWorkspaceNames(items);
          };
          publish();
          return ws.list.subscribe(publish);
        }, 'dsh-todo: official workspace list');
      });

      // A "待办" tab in DSH's right sidebar: tab type + tab body + expanded state.
      ctx.inject(['sidebarRightTabs', 'sidebarRight'], (scope) => {
        scope.effect(
          () => scope.sidebarRightTabs.register({ id: TAB_ID, kind: TAB_KIND, title: () => t('title') }),
          'dsh-todo: sidebar tab type'
        );
        scope.slots.inject('sidebar.right.pane.tab', () =>
          scope.slots.register(
            { name: 'sidebar.right.pane.tab', key: TAB_ID, locale: NS },
            (slotProps) => h(TodoPanel, Object.assign({ ctx, variant: 'panel' }, slotProps))
          )
        );
      });
    }

    return {
      inject: ['slots', 'locale', 'theme', 'sessions', 'workspaces', 'uiWorkspace', 'uiSession', 'uiSession:sessionStatus'],
      apply,
      __test: { applyDrop, findPath, subtreeHas, statsOf, childStats, cyclePrio, clone, TodoPanel, TodoMasterDetail, TodoFloat, TodoDock, SkinSwitch, zh, en, floatDockMode, measureFloatLayout, _store: store,
        deriveDshStatus, setDshStatuses, getDshStatusSnap, subscribeDshStatus, withDshStatus, islandSummaryOf, BlankSessionTodoToggle,
        findSessionTask, dockSubsOf, isNewSessionPage, openAiConv, closeAiConv, getAiConvRequest, setAiConvWorkspaces, aiConvWorkspaceIdFor, aiConvSessionHasSent, TodoAiConvDialog, AiConvEmbedded,
        workspaceDisplayTitle, workspaceTitleOf, officialWorkspaceFor,
        getOfficialWorkspaces, setOfficialWorkspaces, subscribeOfficialWorkspaces,
        DEFAULT_WORKSPACE_DIRECTORY,
        summaryOf, ringSegments, hasUnreadOf, leafUnread, leavesOf, parseDateText, nextRepeatAt, alignWeeklyDays, subStatsOf,
        wsScrollFlags, filterRoots, masterOverview, trashKindOf, trashTitleOf, trashParentTitleOf, clampRestoreIndex,
        restoreEntryInProject, isEditableEscTarget,
        SKIN_KEY, SKIN_MODES, normalizeSkinMode, readStoredSkinMode, getSkinMode, setSkinMode, subscribeSkinMode,
        resolveSkinColor, nextSkinMode, skinLabelText, skinModeText, skinSwitchName, useDshSkinScheme,
        sanitizeWorkspaceIcon, workspaceIconLetter, advanceIslandTitles, ISLAND_TITLE_HOLD_MS,
        getIslandTitles, subscribeIslandTitles, syncIslandTitles, WorkspaceIconDialog, WorkspaceIconBadge,
        findWorkspaceById, workspaceIconFromImage, readWorkspaceIconFile,
        islandTasksOf, onIslandTaskRowsOf, islandHoverPlacementOf,
        ISLAND_HOVER_OPEN_DELAY_MS, ISLAND_HOVER_GRACE_MS, ISLAND_HOVER_CARD_WIDTH, ISLAND_HOVER_MAX_HEIGHT, ISLAND_HOVER_PREVIEW_FADE_MS,
        ISLAND_HOVER_CSS,
        getIslandHover, subscribeIslandHover, scheduleIslandHover, cancelIslandHover, dismissIslandHover, keepIslandHover,
        trackIslandHoverPointer, resumeIslandHoverPointer,
        getJustDoneIsland, subscribeJustDoneIsland, toggleIslandTaskDone,
        islandStatusDotState, IslandHoverOverlay, TodoHeaderButton,
        getUpdateSnap, subscribeUpdate, setUpdateSnap, hasUpdateDot, markUpdateSeen,
        checkForUpdates, applyUpdate, startUpdateChecks, TodoNavIcon, TodoNavUpdateLabel,
        UPDATE_INITIAL_DELAY_MS, UPDATE_CHECK_INTERVAL_MS }
    };
  }
});
