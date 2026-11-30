/**
 * AI assist path test for Antigravity host: verifies createGenerationGuard()
 * deduping, Qiaomu published translation/rewrite reuse, and the helpful error
 * directing users to click「发给 Agent」when no published asset exists.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { answerArticleQuestion, createGenerationGuard, generateRewrite, generateTranslation } from '../src/host/ai.js';
import { RssService } from '../src/host/service.js';

const guard = createGenerationGuard();
let runs = 0;
const [r1, r2] = await Promise.all([
  guard('k1', 'translation', async () => {
    runs += 1;
    await new Promise((r) => setTimeout(r, 40));
    return { ok: runs };
  }),
  guard('k1', 'translation', async () => {
    runs += 1;
    return { ok: runs };
  }),
]);
assert.equal(runs, 1, 'concurrent same-key guard calls dedupe to one execution');
assert.deepEqual(r1, { ok: 1 });
assert.deepEqual(r2, { ok: 1 });

await assert.rejects(() => generateTranslation(), /发给 Agent/);
await assert.rejects(() => generateRewrite(), /发给 Agent/);
await assert.rejects(() => answerArticleQuestion(), /发给 Agent/);

const dataDir = mkdtempSync(join(tmpdir(), 'qrs-ai-test-'));
const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = async (url) => {
    if (String(url).endsWith('/rewrite')) {
      return Response.json({ rewrite: { title: '乔木改写标题', body: '已发布改写内容' } });
    }
    return new Response('{}', { status: 404 });
  };
  const service = new RssService({ dataDir });
  await service.ready;
  service.store.putArticle({ key: 'qiaomu:pub', title: 'Published', html: '<p>Original body</p>' });

  const rewrite = await service.generateVersion({ key: 'qiaomu:pub', kind: 'rewrite' });
  assert.equal(rewrite.source, 'qiaomu');
  assert.equal(rewrite.markdown, '已发布改写内容');

  await assert.rejects(
    () => service.generateVersion({ key: 'qiaomu:pub', kind: 'translation' }),
    /发给 Agent/,
  );

  await service.dispose();
  console.log('AI PATH TESTS PASSED');
} finally {
  globalThis.fetch = originalFetch;
  rmSync(dataDir, { recursive: true, force: true });
}
