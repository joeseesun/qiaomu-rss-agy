/**
 * Host mutation-surface integration test: subscriptions, read/favorite state,
 * OPML round-trip, and the Antigravity AI error path.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RssService } from '../src/host/service.js';

const dataDir = mkdtempSync(join(tmpdir(), 'qrs-mutations-test-'));
const originalFetch = globalThis.fetch;

const FEED_XML = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>Hacker News</title>
  <link>https://news.ycombinator.com/</link>
  <item>
    <title>HN Item 1</title>
    <link>https://example.org/item-1</link>
    <guid>item-1</guid>
    <pubDate>Wed, 24 Sep 2025 08:00:00 GMT</pubDate>
    <description><![CDATA[<p>Body 1</p>]]></description>
  </item>
</channel></rss>`;

globalThis.fetch = async (url) => {
  if (String(url).includes('hnrss.org')) {
    return new Response(FEED_XML, { status: 200, headers: { 'content-type': 'application/rss+xml' } });
  }
  return new Response('{}', { status: 404 });
};

try {
  const service = new RssService({ dataDir });
  await service.ready;

  const sub = await service.addSubscription({ url: 'https://hnrss.org/frontpage?limit=2', name: 'Hacker News' });
  assert.match(sub.id, /^feed:[0-9a-f]{32}$/);

  const dup = await service.addSubscription({ url: 'https://hnrss.org/frontpage?limit=2' }).catch((error) => error);
  assert.ok(dup instanceof Error && /已存在/.test(dup.message), `duplicate URL rejected: ${dup.message}`);

  const outcome = await service.refresh({ channel: 'feeds:all' });
  assert.equal(outcome.feeds, 1);

  const feedPage = await service.listEntries({ channel: 'feeds:all', limit: 10 });
  assert.equal(feedPage.entries.length, 1);
  assert.ok(feedPage.entries[0].key.startsWith('feed:'));

  const firstKey = feedPage.entries[0].key;
  await service.setRead({ keys: [firstKey], read: true });
  await service.setFavorite({ key: firstKey, favorite: true });
  const unreadOnly = await service.listEntries({ channel: 'feeds:all', filter: 'unread' });
  assert.ok(!unreadOnly.entries.some((e) => e.key === firstKey), 'read entry excluded from unread filter');
  const favOnly = await service.listEntries({ channel: 'feeds:all', filter: 'favorite' });
  assert.ok(favOnly.entries.some((e) => e.key === firstKey), 'favorited entry in favorite filter');

  const exported = await service.opmlExport();
  assert.match(exported.xml, /<opml version="2.0">/);
  assert.match(exported.xml, /hnrss\.org/);

  const imported = await service.opmlImport({ xml: exported.xml });
  assert.equal(imported.added, 0, 're-import of own OPML adds nothing (dedupe)');

  service.store.putArticle({ key: 'qiaomu:missing', title: 'Missing', html: '<p>Text</p>' });
  await assert.rejects(
    () => service.generateVersion({ key: 'qiaomu:missing', kind: 'translation' }),
    /发给 Agent/,
    'generateVersion directs user to Antigravity Agent when no published asset exists',
  );

  const removed = await service.removeSubscription({ id: sub.id });
  assert.equal(removed, true);
  const after = await service.listSubscriptions();
  assert.equal(after.subscriptions.length, 0);

  await service.dispose();
  console.log('HOST MUTATION TESTS PASSED');
} finally {
  globalThis.fetch = originalFetch;
  rmSync(dataDir, { recursive: true, force: true });
}
