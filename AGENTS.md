# coderko-todo · 工程规则

- **DSH 已有能力优先（用户全局规则）**：凡是 DSH 已有的功能，必须优先参考 DSH 运行中的实现、官方组件、图标、文案与交互，不要自己造。皮肤图标用 `@deepseek-ai/dsh-client-ui-primitives` 的 `IconLightOutlineMedium` / `IconDarkOutlineMedium` / `IconFollowsystemOutlineMedium`（DSH 设置「外观」同款）；主题跟随用官方 `useTheme`。全局规则文件：`~/.dsh/AGENTS.md` 与 `~/.dsh/skills/dsh-native-first/SKILL.md`。
- **遇到不明确先提问**：`~/.dsh/skills/ask-when-ambiguous/SKILL.md`。
- **DSH 插件底层框架**：`~/.dsh/skills/dsh-plugin-framework/SKILL.md`（Host `default` 导出、`inject` 声明、`/api/` 路由、改完跑 `check-framework.mjs`）。
- 规格事实来源：`PRD.md`（皮肤见 §21）；验收证据在 `artifacts/`。
