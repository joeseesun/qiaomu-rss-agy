/**
 * Agent-tool end-to-end test: exercises all tool execute() wrappers from
 * src/host/tools.js against a real RssService in a sandboxed temp directory.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RssService } from '../src/host/service.js';
import { createToolDefinitions } from '../src/host/tools.js';

const dataDir = mkdtempSync(join(tmpdir(), 'qrs-tools-test-'));
const originalFetch = globalThis.fetch;

const FEED_XML = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>Test HN Feed</title>
  <link>https://hnrss.org/</link>
  <item>
    <title>Show HN: Antigravity RSS</title>
    <link>https://example.org/hn-1</link>
    <guid>hn-1</guid>
    <description><![CDATA[<p>Feed article full body for tool tests.</p>]]></description>
  </item>
</channel></rss>`;

globalThis.fetch = async (url) => {
  const s = String(url);
  if (s.endsWith('/api/sources')) {
    return Response.json({ sources: [{ id: 'blog', name: '乔木博客', enabled: true }] });
  }
  if (s.includes('/api/entries?')) {
    return Response.json({
      entries: [{
        id: '1111aaaa',
        sourceId: 'blog',
        sourceName: '乔木博客',
        title: 'The AI Reader Architecture',
        published: '2026-10-01T08:00:00Z',
        link: 'https://example.org/1111aaaa',
        content: '<p>' + 'Detailed article body content. '.repeat(12) + '</p>',
      }],
    });
  }
  if (s.endsWith('/api/entry/1111aaaa')) {
    return Response.json({
      entry: {
        id: '1111aaaa',
        sourceId: 'blog',
        sourceName: '乔木博客',
        title: 'The AI Reader Architecture',
        link: 'https://example.org/1111aaaa',
        content: '<p>' + 'Detailed article body content. '.repeat(12) + '</p>',
      },
    });
  }
  if (s.endsWith('/translation')) {
    return new Response('{}', { status: 404 });
  }
  if (s.endsWith('/rewrite')) {
    return Response.json({ rewrite: { title: '乔木改写：阅读器架构', body: '这是乔木发布的改写全文。' } });
  }
  if (s.includes('hnrss.org')) {
    return new Response(FEED_XML, { status: 200, headers: { 'content-type': 'application/rss+xml' } });
  }
  return new Response('{}', { status: 404 });
};

try {
  const service = new RssService({ dataDir });
  const registered = createToolDefinitions(service);
  const expected = [
    'rss_list_channels',
    'rss_list_articles',
    'rss_read_article',
    'rss_generate_version',
    'rss_search_articles',
    'rss_add_subscription',
    'rss_remove_subscription',
    'rss_refresh',
  ];
  assert.equal(registered.length, 8, `expected 8 tools, got ${registered.length}`);
  for (const name of expected) assert.ok(registered.some((t) => t.name === name));
  for (const tool of registered) {
    assert.equal(typeof tool.execute, 'function', `${tool.name}: execute missing`);
    assert.ok(tool.description, `${tool.name}: description missing`);
    assert.ok(tool.parameters && typeof tool.parameters === 'object', `${tool.name}: parameters missing`);
  }
  const tools = Object.fromEntries(registered.map((tool) => [tool.name, tool]));

  const channelsOut = await tools.rss_list_channels.execute({});
  assert.match(channelsOut, /qiaomu \| 乔木精选/);

  const refreshOut = await tools.rss_refresh.execute({ channel: 'qiaomu' });
  assert.match(refreshOut, /Qiaomu: 1 entries/);

  const listOut = await tools.rss_list_articles.execute({ channel: 'qiaomu', limit: 3 });
  assert.match(listOut, /Articles \(1/);
  const key = /- (qiaomu:[0-9a-zA-Z]+)/.exec(listOut)[1];

  const readOut = await tools.rss_read_article.execute({ key, version: 'original' });
  assert.match(readOut, /^# The AI Reader Architecture/);
  assert.ok(readOut.length > 200, 'read returns body text');

  const readRewrite = await tools.rss_read_article.execute({ key, version: 'rewrite' });
  assert.match(readRewrite, /这是乔木发布的改写全文/);

  const readZh = await tools.rss_read_article.execute({ key, version: 'translation' });
  assert.match(readZh, /not available/);

  const searchOut = await tools.rss_search_articles.execute({ query: 'reader', limit: 5 });
  assert.match(searchOut, /Results:/);

  const addOut = await tools.rss_add_subscription.execute({ url: 'https://hnrss.org/frontpage?limit=2', name: 'HN' });
  assert.match(addOut, /feed:[0-9a-f]{32}/);
  const subId = /feed:[0-9a-f]{32}/.exec(addOut)[0];
  const feedList = await tools.rss_list_articles.execute({ channel: 'feeds:all', limit: 5 });
  const feedArticleKey = /- (feed:[0-9a-f]+)/.exec(feedList)[1];
  const feedRead = await tools.rss_read_article.execute({ key: feedArticleKey });
  assert.match(feedRead, /Show HN: Antigravity RSS/);

  const pubRewriteOut = await tools.rss_generate_version.execute({ key, kind: 'rewrite' });
  assert.match(pubRewriteOut, /source: qiaomu/);
  await assert.rejects(() => tools.rss_generate_version.execute({ key, kind: 'translation' }), /发给 Agent/);

  await tools.rss_remove_subscription.execute({ id: subId });
  const afterOut = await tools.rss_list_channels.execute({});
  const feedsLine = afterOut.split('\n').find((line) => line.includes('feeds:all'));
  assert.match(feedsLine, /unread 0\/0/, 'feed aggregate empty after unsubscribe');

  await service.dispose();
  console.log('AGENT TOOL TESTS PASSED');
} finally {
  globalThis.fetch = originalFetch;
  rmSync(dataDir, { recursive: true, force: true });
}
