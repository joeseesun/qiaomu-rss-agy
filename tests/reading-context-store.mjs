import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RssService } from '../src/host/service.js';

const dataDir = await mkdtemp(join(tmpdir(), 'qrs-annotations-'));
try {
  const service = new RssService({ dataDir });
  await service.ready;
  service.store.putArticle({ key: 'test', title: 'Article', html: '<p>Article text</p>', url: 'https://example.org' });
  await service.setReadingContext({ sessionId: 'test-session', key: 'test', selection: 'Article text' });
  const selectedContext = service.store.data.companionContexts['test-session'].text;
  assert.match(selectedContext, /Article text/);
  assert.match(selectedContext, /默认只处理这段选文/);
  assert.match(selectedContext, /"operationTarget":"selectedPassage"/);

  const prepared = await service.prepareChat({ key: 'test', selection: 'Article text', question: '翻译' });
  assert.match(prepared.prompt, /默认只处理这段选文/);

  await service.setReadingContext({ sessionId: 'test-session', key: 'test', selection: '' });
  const articleContext = service.store.data.companionContexts['test-session'].text;
  assert.match(articleContext, /"operationTarget":"articleBackground"/);
  assert.match(articleContext, /不要把对话历史中的旧选段/);
  assert.ok(!articleContext.includes('默认只处理这段选文'));

  await service.setReadingContext({ sessionId: 'test-session', key: 'test', selection: 'Article text' });
  await service.dispose();

  const next = new RssService({ dataDir });
  await next.ready;
  assert.match(next.store.data.companionContexts['test-session'].text, /Article text/);
  next.store.data.read.test = true;
  next.store.data.favorites.test = {};
  next.store.data.qiaomuStream.entries = [{ key: 'test', title: 'Article' }, { key: 'other', title: 'Other' }];
  assert.equal((await next.listEntries({ channel: 'qiaomu', filter: 'favorites' })).entries.length, 1);
  await next.dispose();
  console.log('Reading context: active-session scope, persistence, favorites filter passed');
} finally {
  await rm(dataDir, { recursive: true, force: true });
}
