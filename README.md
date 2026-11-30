# 乔木 AI RSS · Antigravity 插件

**中文** | [English](#english)

![乔木 AI RSS 阅读界面](docs/screenshots/rss.png)

> 把 **乔木精选 AI 订阅流、个人 RSS/Atom 订阅、海外播客全文与「乔木改写 / 译文」** 直接装进 Antigravity 侧边栏，在阅读文章的同时一键把选段或全文上下文发给 Agent 深度伴读。
> Bring **Qiaomu's featured AI RSS streams, personal RSS/Atom feeds, podcast transcripts, and published Chinese rewrites** straight into Antigravity's side pane — read distraction-free and hand off articles or passages directly to your coding & research agent.

[![CI](https://github.com/joeseesun/qiaomu-rss-agy/actions/workflows/ci.yml/badge.svg)](https://github.com/joeseesun/qiaomu-rss-agy/actions/workflows/ci.yml)
[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0--only-blue.svg)](LICENSE)
[![Antigravity Plugin](https://img.shields.io/badge/Antigravity-MCP%20App%20Plugin-black)](plugin.json)

**已验证：** `npm run check`（28 项测试全部通过，构建产物 `dist/app.html` 1.24 MiB） · `agy plugin validate . --strict`（0 警告通过）

---

## 这是什么

这是 [乔木 RSS](https://github.com/joeseesun/qiaomu-rss-dsh) 的 **Antigravity 原生 MCP App 插件版**：

- **零外部依赖一键安装**：仓库内已提交自包含编译产物 `dist/mcp-server.mjs`（仅依赖 Node 内置 `node:*` 模块）与单文件 `dist/app.html`，执行 `agy plugin install` 后无需再跑 `npm install` 即可启动。
- **双模式可视化工作室**：同时注册 Antigravity 右侧辅助面板（`aux_pane`）和左侧全页入口（`global`）。
- **乔木改写 & 译文原生加载**：对乔木精选文章自动加载已发布的「乔木改写」与中文「译文」；无发布版本时，点击「发给 Agent」直接由 Antigravity 当前对话模型翻译、改写或伴读。
- **安全隔离图片代理**：内置仅监听 `127.0.0.1` 的令牌鉴权本地预览服务（`/img?url=...`），在严格 MCP App CSP 下安全加载外链文章图片与封面缩略图，内置 SSRF 拦截、10 秒超时与 5 MB 体积上限。
- **完整 Agent MCP 工具集**：模型可通过 `rss_list_channels`、`rss_list_articles`、`rss_read_article`、`rss_search_articles`、`rss_add_subscription`、`rss_remove_subscription`、`rss_refresh` 直接检索并阅读订阅流。

![乔木 AI RSS AI 伴读界面](docs/screenshots/rss-companion.png)

---

## 核心能力

| 能力 | 说明 |
|---|---|
| **乔木精选与分类频道** | 开箱即读乔木精选流、独立分类频道与读者社区，支持未读/收藏过滤与关键词搜索 |
| **原生三版本切换** | 支持在「原文」「译文」「乔木改写」之间切换，优先加载乔木精选已发布版本 |
| **个人 RSS/Atom 与 OPML** | 内置独立博客与 73 个播客精选目录，支持订阅管理、分组、OPML 预览/导入/导出 |
| **海外播客原文** | 搜索海外播客节目、浏览单集并一键导入完整转写全文 |
| **Antigravity AI 伴读** | 选中正文或点击「AI 伴读」，支持快捷提示词、自定义提问、当前对话发送、新建对话或附加上下文（`global` 全页模式自动降级复制剪贴板） |
| **专注阅读与外观定制** | 支持多种字体、字号、行距、版心宽度、6 种阅读主题、键盘导航（`J`/`K`/`[`/`/`）与打印/导出 PDF |
| **链接收录与改写（实验室）** | 在设置中配置服务与邀请码，提交链接收录并查看进度 |

![订阅发现与播客探索](docs/screenshots/discovery.png)

---

## 快速开始

### 最快安装路径（推荐）

要求已安装 Node.js >= 22 与 Antigravity CLI（`agy`）：

**方式 A · 一句话让 Antigravity 自己装（最省事）：**

直接在 Antigravity 对话框里发送：

> 「请帮我用 `agy plugin install https://github.com/joeseesun/qiaomu-rss-agy` 安装乔木 AI RSS 插件，安装完成后打开它的侧边栏面板。」

**方式 B · 终端一行命令安装：**

```bash
agy plugin install https://github.com/joeseesun/qiaomu-rss-agy
```

安装完成后无需重启，可在对话中直接说：

> 「打开乔木 AI RSS 阅读面板，看看乔木精选今天有哪些新文章」

或点击侧边栏 / 右侧面板 `+` 菜单中的 **乔木 AI RSS** 打开可视化界面。

<details>
<summary>手动克隆安装（本地开发 / 离线调试）</summary>

```bash
git clone https://github.com/joeseesun/qiaomu-rss-agy.git ~/.gemini/config/plugins/qiaomu-ai-rss
```

如需修改源码并重新构建：

```bash
cd ~/.gemini/config/plugins/qiaomu-ai-rss
npm install
npm run check
agy plugin validate . --strict
```

</details>

---

## MCP 工具与 Skill 目录

| 名称 | 类型 | 说明 |
|---|---|---|
| `open_rss_reader` | MCP Tool（UI 入口） | 打开「乔木 AI RSS」阅读面板，可选传入 `channel` 与 `articleKey` |
| `rss_list_channels` | MCP Tool（Agent 可调用） | 列出所有可用频道（乔木精选、分类频道、播客原文、个人订阅）及未读数 |
| `rss_list_articles` | MCP Tool（Agent 可调用） | 列出指定频道或聚合流下的近期文章（支持 `all` / `unread` / `favorite` 过滤） |
| `rss_read_article` | MCP Tool（Agent 可调用） | 读取文章完整正文（`original` / `translation` / `rewrite`） |
| `rss_search_articles` | MCP Tool（Agent 可调用） | 按标题关键词检索已缓存文章 |
| `rss_add_subscription` | MCP Tool（Agent 可调用） | 添加个人 RSS/Atom 订阅并立即抓取首轮文章 |
| `rss_remove_subscription` | MCP Tool（Agent 可调用） | 按 ID 或 URL 移除个人订阅 |
| `rss_refresh` | MCP Tool（Agent 可调用） | 刷新乔木精选、指定频道或全部个人订阅 |
| `rss_generate_version` | MCP Tool（Agent 可调用） | 获取已发布的乔木译文/改写；无发布版本时提示由 Antigravity Agent 直接处理 |
| `host_rpc` | MCP Tool（仅 App 内部可见） | 为 MCP App 前端提供 31 个 `RssService` RPC 方法桥接 |
| `qiaomu-ai-rss` | Agent Skill (`skills/qiaomu-ai-rss/SKILL.md`) | 指导 Agent 检索频道、读取全文与配合可视化阅读 |

---

## 架构与安全边界

- **本地持久化**：元数据保存在 `--data-dir`（默认 `${PLUGIN_DATA}`，独立运行默认 `~/.qiaomu-agy/qiaomu-ai-rss`）下的 `data.json`，正文懒加载拆分为 `bodies.json`，全部采用临时文件 + 原子重命名。
- **CSP 与 SSRF 防护**：MCP App 运行于隔离 iframe，仅放行本地 `127.0.0.1` 随机端口令牌预览代理的 `origin`（`resourceDomains` / `connectDomains`）。图片代理仅允许 `http:` / `https:`，拒绝内嵌凭证、私有/回环/链路本地 IP（含 IPv4 映射 IPv6 及重定向重校验）、非图片 Content-Type，并强制 10 秒超时与 5 MB 大小上限。
- **零运行时依赖**：`dist/mcp-server.mjs` 由 esbuild 打包，仅引用 `node:*` 内置模块；`dist/app.html` 将全部前端脚本、样式与内置目录打包为单文件 HTML。

---

## 来源谱系与开源协议

- **开源协议**：GPL-3.0-only（详见 [LICENSE](LICENSE)）
- **移植上游**：[joeseesun/qiaomu-rss-dsh](https://github.com/joeseesun/qiaomu-rss-dsh)
- **第三方许可与声明**：内置博客/播客目录与前端依赖许可详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)，适配详情见 [docs/ADAPTATION.md](docs/ADAPTATION.md)。

## 关于向阳乔木

- 个人主页：[qiaomu.ai](https://qiaomu.ai)
- 博客：[blog.qiaomu.ai](https://blog.qiaomu.ai)
- 乔木推荐导航：[tuijian.qiaomu.ai](https://tuijian.qiaomu.ai)
- X：[@vista8](https://x.com/vista8)
- GitHub：[@joeseesun](https://github.com/joeseesun)
- 微信公众号：**向阳乔木推荐看**

---

<a name="english"></a>
# English

> **Qiaomu AI RSS for Antigravity** — Read Qiaomu's curated AI RSS streams, manage personal RSS/Atom feeds and podcast transcripts, switch natively between Original, Translation, and Qiaomu Rewrite, and hand off articles or selected passages straight to Antigravity's Agent.

## Quick Start

Requires Node.js >= 22 and Antigravity CLI (`agy`):

```bash
agy plugin install https://github.com/joeseesun/qiaomu-rss-agy
```

Once installed, open **乔木 AI RSS** from the sidebar / side-pane `+` menu, or ask Antigravity directly (`open_rss_reader`, `rss_list_channels`, `rss_list_articles`, `rss_read_article`, `rss_search_articles`, `rss_add_subscription`, `rss_remove_subscription`, `rss_refresh`).

## Highlights

- **Prebuilt zero-runtime bundle**: Committed `dist/mcp-server.mjs` (Node built-ins only) and self-contained single-file `dist/app.html` work immediately via `agy plugin install` without running `npm install`.
- **Dual entrypoints**: Registered for both Antigravity's side pane (`aux_pane`) and full-page sidebar (`global`).
- **Antigravity Agent companion**: Select text or click **AI 伴读** to dispatch grounded prompts via `app.sendMessage` (current or new conversation) / `app.updateModelContext`, falling back cleanly to clipboard copy in `global` full-page views.
- **SSRF-safe local image proxy**: External article images and thumbnails load through a loopback `127.0.0.1` token-authenticated `/img?url=...` proxy under strict MCP App CSP (`http`/`https` only, private/loopback/link-local IP & redirect blocking, 10s timeout, 5 MB cap).
- **License**: **GPL-3.0-only**; see [LICENSE](LICENSE), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), and [docs/ADAPTATION.md](docs/ADAPTATION.md).
