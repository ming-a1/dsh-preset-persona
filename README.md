# 全局人设

在「插件」页面的「全局人设」中编辑人设文本，并用开关选择注入哪些 Agent 预设。所有预设默认关闭；保存后从下一次模型步骤开始生效（通常表现为下一轮对话），无需重启或重载。

## 安装

在 DSH 的「插件」页面添加 npm 包 `dsh-preset-persona`，或使用本地目录安装。需要 DSH `^0.3.0-rc.1`。

## 功能

- **编辑人设**：在插件页面的「人设内容」里点击「编辑」，保存后默认写入 `$DSH_HOME/dsh-preset-persona/persona.md`（通常为 `~/.dsh/dsh-preset-persona/persona.md`）。
- **复制人设**：点击「复制」把人设文本复制到剪贴板。
- **动态获取 Agent 预设**：Host 端每次请求都通过 `agentPresets` 服务读取当前全部预设，无需在当前 bundle 中写死预设列表。
- **按预设开关注入（默认关闭）**：每个预设一行开关，打开即注入全局人设，关闭则恢复该预设原本的人设。开关状态保存在 `$DSH_HOME/dsh-preset-persona/toggles.json`（`{ "enabled": [...] }`）。
- **覆盖范围**：插件在 Agent scope 覆盖 `deployment:persona-prefix`。当预设声明了 `@deepseek-ai/dsh-persona` 行时，开启全局人设也会清空该预设的 `deployment:persona-suffix`，从而完整替换该预设的人设；预设没有 persona 行时只覆盖前缀，保留继承的 suffix。
- **完全提示词模式**：若预设的 persona 行使用 `complete: true`（如内置的 minimal、chat 预设），插件会同步该模式。若无法可靠判断（例如 `disabled` 或 `complete` 使用 `!!js` 表达式，或读取预设声明失败），插件会跳过该 Agent 的注入并记录警告，而不是猜测。
- **模板语义**：人设文本会按提示词模板解析 `{{变量}}`；未知或格式错误的引用会导致该 Agent 的提示词组装失败。
- **无 Web 服务时**：人设注入仍然有效，开关可通过直接编辑 `toggles.json` 修改；只有插件页面的编辑路由需要 Web 服务。
- **限制**：单次保存的人设文本上限为 512 KiB；人设与开关数据位于 `$DSH_HOME`，在同一 DSH 主目录下的各 profile 间共享。

## 配置

可在 bundle 的 `cordis.patch.yml` 中给 `dsh-preset-persona` 行添加 `config`，覆盖数据文件位置：

- `file`：人设文件路径，默认 `$DSH_HOME/dsh-preset-persona/persona.md`。
- `settingsFile`：开关文件路径，默认 `$DSH_HOME/dsh-preset-persona/toggles.json`。

## 实现

- `index.js`：Host 插件。监听 `agent/created`、`agent-preset/selected` 与 `app-boot/config-reload`，按开关在 Agent scope 注册/释放 `deployment:persona-prefix`（以及必要时的 `deployment:persona-suffix`）。
- `client.js`：浏览器端插件，在插件页的 `plugins.bundle.config` 插槽渲染编辑框与开关列表。
- `cordis.patch.yml`：只插入 Host 插件；预设覆盖由 Host 插件在运行时完成。

---

# Global persona

Edit the persona in **Plugins → Global persona** and toggle which dynamically listed Agent presets receive it. Every preset starts off; changes apply from the next model step (normally the next turn) without restart or reload.

## Install

In the DSH Plugins page, add the npm package `dsh-preset-persona` or install it from a local directory. Requires DSH `^0.3.0-rc.1`.

## Features

- **Edit the persona**: open **Persona content**, click **Edit**, and save. The text is stored by default at `$DSH_HOME/dsh-preset-persona/persona.md` (normally `~/.dsh/dsh-preset-persona/persona.md`).
- **Copy persona**: click **Copy** to put the persona text on the clipboard.
- **Dynamic preset list**: each Host request reads every preset from the `agentPresets` service; no preset list is hard-coded in the bundle.
- **Per-preset switches (off by default)**: turning a switch on injects the global persona into that preset; turning it off restores the preset's original persona. States are stored in `$DSH_HOME/dsh-preset-persona/toggles.json` (`{ "enabled": [...] }`).
- **Override scope**: the plugin overrides `deployment:persona-prefix` in the Agent scope. When a preset declares a `@deepseek-ai/dsh-persona` row, enabling the global persona also clears that preset's `deployment:persona-suffix`, replacing the whole persona. Presets without a persona row keep their inherited suffix.
- **Complete-prompt mode**: if the preset's persona row uses `complete: true` (for example the built-in minimal and chat presets), the plugin mirrors that mode. When the mode cannot be determined reliably (for example a `!!js` expression for `disabled` or `complete`, or a failed preset read), the plugin skips injection for that Agent and logs a warning instead of guessing.
- **Template semantics**: persona text is interpolated as a prompt template; unknown or malformed `{{variable}}` references make that Agent's prompt assembly fail.
- **Without a Web server**: persona injection still works and the toggles can be edited directly in `toggles.json`; only the editor route needs the Web server.
- **Limits**: one saved persona is limited to 512 KiB; persona and toggle data live under `$DSH_HOME` and are shared by profiles with the same DSH home.

## Configuration

Add `config` to the `dsh-preset-persona` row in the bundle's `cordis.patch.yml` to override the data files:

- `file`: persona file path, default `$DSH_HOME/dsh-preset-persona/persona.md`.
- `settingsFile`: toggles file path, default `$DSH_HOME/dsh-preset-persona/toggles.json`.

## Implementation

- `index.js`: Host plugin. Listens to `agent/created`, `agent-preset/selected`, and `app-boot/config-reload`, registering or disposing `deployment:persona-prefix` (plus `deployment:persona-suffix` when needed) in the Agent scope according to the switches.
- `client.js`: browser plugin rendering the editor and switches in the `plugins.bundle.config` slot on the plugin page.
- `cordis.patch.yml`: inserts only the Host plugin; preset overrides happen at runtime.
