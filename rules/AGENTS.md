# Qiaomu AI RSS Plugin Rules

When the user asks to browse RSS feeds, read Qiaomu featured streams/rewrites, manage personal RSS/Atom subscriptions, or discuss articles from their reading list:

1. Use `rss_list_channels` and `rss_list_articles` (or `rss_refresh` if stale/empty) to inspect available streams and articles.
2. Use `rss_read_article` (`version`: `rewrite` | `translation` | `original`) to read full article content before summarizing, translating, or answering questions.
3. When the user wants an interactive reading workspace, call `open_rss_reader` (optionally passing `channel` or `articleKey`) to open or update the **乔木 AI RSS** panel in the side pane.
4. When a Qiaomu translation or rewrite is not published for an article, translate or rewrite directly in the conversation using the full text from `rss_read_article` instead of calling an external LLM generator.
