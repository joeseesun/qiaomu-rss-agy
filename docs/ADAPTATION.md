# 乔木 AI RSS · Antigravity 适配记录

- **上游源项目**：[joeseesun/qiaomu-rss-dsh](https://github.com/joeseesun/qiaomu-rss-dsh)（GPL-3.0-only）
- **原版起点**：乔木 RSS Obsidian 插件（GPL-3.0-only）

## 宿主能力映射

| 能力 | DSH 原实现 | Antigravity 适配方案 |
|---|---|---|
| 插件界面容器 | DSH `slots` / `main` + `sidebar.panellist` | MCP App `ui://qiaomu-ai-rss/app.html`（注册 `aux_pane` 与 `global` 双入口） |
| RPC 通信层 | `@deepseek-ai/dsh-typert-protocol` (`TypertRemoteService`) | 纯 ESM `RssService` + MCP Tool `host_rpc`（显式允许 31 个方法，`visibility: ['app']`）+ 3 并发 FIFO 队列 |
| 数据目录解析 | `@deepseek-ai/dsh-home-paths` (`resolveDshHome`) | `RssStore(logger, dataDir)` 接收 `--data-dir=${PLUGIN_DATA}`（默认 `~/.qiaomu-agy/qiaomu-ai-rss`） |
| AI 伴读与版本 | `@deepseek-ai/dsh-llm` + 内嵌 `NativeConversation` | 原生加载乔木已发布「乔木改写 / 译文」；缺失版本通过 `src/agy/agy-chat-bridge.js` 调用 `app.sendMessage` / `app.updateModelContext` 交给 Antigravity Agent 处理（`global` 视图降级剪贴板） |
| Agent 工具集 | `@deepseek-ai/dsh-tools` (`defineTool`) | 本地 `defineTool` 辅助函数 + `mcp-server.mjs` 暴露 `open_rss_reader` 与 8 个 `rss_*` 工具 |
| 主题变量 | DSH CSS `--dsw-alias-*` | `src/agy/agy.css` 将 MCP App 标准 `--color-*` 变量与 `.theme-dark`/`.theme-light` 映射到 `--dsw-alias-*` |
| 外链图片加载 | 浏览器直接加载外链 `<img>` | `src/agy/preview-server.mjs` 提供仅监听 `127.0.0.1` 的令牌鉴权 `/img?url=...` SSRF 安全代理，配合 `_meta.ui.csp` 放行本地预览源 |
| 运行时零依赖 | 预构建 `lib/index.js` + `lib/client.js` | `scripts/build.mjs` 打包 `dist/mcp-server.mjs`（仅依赖 `node:*`）+ 单文件 `dist/app.html` |

## 已知边界

- MCP App iframe 运行在隔离源中，不支持持久 `localStorage`，`installSafeStorageShim()` 自动提供内存兜底，核心阅读进度、订阅、收藏与配置通过 `host_rpc` 持久化到 `--data-dir`。
- 在左侧栏 `global` 全页模式打开时，宿主不提供当前对话句柄，「发给 Agent」会自动降级为复制提示词，切换到右侧 `aux_pane` 辅助面板可一键直接发送给当前或新建对话。
- 外链图片代理拒绝内网/回环/链路本地 IP（含 DNS 重绑定与重定向目标校验），仅接受 `http:`/`https:` 图片响应（10 秒超时，5 MB 上限）。
