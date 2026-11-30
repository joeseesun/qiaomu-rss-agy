# Source and licenses

This repository is licensed under **GPL-3.0-only** (see [LICENSE](LICENSE)), adapted from [joeseesun/qiaomu-rss-dsh](https://github.com/joeseesun/qiaomu-rss-dsh).

The prebuilt `dist/mcp-server.mjs` bundles only first-party host modules (using Node.js `node:*` built-ins). The prebuilt `dist/app.html` bundles the UI components along with the third-party runtime dependencies listed below.

# Third-party content notices

- **Chinese Independent Blogs catalog** (`src/data/independent-blogs.json`, `vendor/chinese-independent-blogs/`): derived from `timqian/chinese-independent-blogs`, MIT License (Copyright (c) 2019 Tim Qian).
- **Qiaomu featured streams & podcast directory** (`src/data/podcast-feeds.json`): public feed directory metadata; feeds and transcripts are fetched on demand from their respective publishers.

## @modelcontextprotocol/ext-apps 2.0.4

MIT License. See https://github.com/modelcontextprotocol/ext-apps.

## react 18.3.1 & react-dom 18.3.1

MIT License. Copyright (c) Meta Platforms, Inc. and affiliates.

## lucide-react 1.49.0

```text
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

Portions derived from Feather Icons:
The MIT License (MIT)
Copyright (c) 2013-present Cole Bemis
```
