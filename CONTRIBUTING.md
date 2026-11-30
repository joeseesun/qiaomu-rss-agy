# 参与开发 / Contributing

欢迎在 GitHub Issue 中报告问题或提出改进。提交代码前，请基于最新 `main` 建立分支，运行：

```bash
npm ci
npm run check
agy plugin validate . --strict
```

请将源码修改与重新生成的 `dist/mcp-server.mjs`、`dist/app.html` 产物一并提交。PR 请说明用户可见的变化、验证方式及相关截图（如果改动界面）。

不要提交本地个人数据目录（`~/.qiaomu-agy/`）、订阅数据库、凭证或个人阅读记录。请遵守本仓库的 GPL-3.0-only 许可；第三方源清单保留其独立声明（详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)）。
