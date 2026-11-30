/**
 * Lazy body storage integration: metadata/body split, reload, legacy inline
 * migration with rollback, eviction, and reset.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RssStore, dataFilePath } from '../src/host/store.js';

const dataDir = mkdtempSync(join(tmpdir(), 'qrs-body-migration-'));
const bodiesPath = join(dataDir, 'bodies.json');

try {
  // ---- split: metadata leaves data.json, bodies move to their own file -------
  const store = new RssStore(undefined, dataDir);
  store.putArticle({ key: 'qiaomu:1', title: 'One', html: '<p>Body one</p>' });
  store.putArticle({ key: 'qiaomu:2', title: 'Two', html: '<p>Body two</p>' });
  await store.dispose();

  assert.equal(existsSync(bodiesPath), true, 'the body file is written on flush');
  const metadata = JSON.parse(readFileSync(dataFilePath(dataDir), 'utf8'));
  assert.equal(metadata.articles['qiaomu:1'].html, undefined, 'data.json carries no body');
  const bodies = JSON.parse(readFileSync(bodiesPath, 'utf8'));
  assert.deepEqual(bodies, { 'qiaomu:1': '<p>Body one</p>', 'qiaomu:2': '<p>Body two</p>' });

  // ---- reload: a cold store reads bodies on the first article access --------
  const reloaded = new RssStore(undefined, dataDir);
  await reloaded.load();
  assert.equal(existsSync(bodiesPath), true);
  const article = await reloaded.getArticle('qiaomu:1');
  assert.equal(article.html, '<p>Body one</p>');
  assert.equal(article.title, 'One', 'metadata stays with the article');
  assert.equal(await reloaded.getArticle('qiaomu:missing'), undefined);
  await reloaded.dispose();

  // ---- migration: a legacy inline document adopts bodies and rolls back -----
  rmSync(bodiesPath, { force: true });
  const legacy = {
    version: 1,
    articles: { 'qiaomu:9': { key: 'qiaomu:9', title: 'Nine', fetchedAt: 1, html: '<p>Legacy body</p>' } },
    favorites: {},
    read: {},
    ai: {},
    recent: ['qiaomu:9'],
  };
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(dataFilePath(dataDir), JSON.stringify(legacy));

  const migrating = new RssStore(undefined, dataDir);
  await migrating.load();
  assert.equal(existsSync(bodiesPath), false, 'migration waits for the first body read');
  const migrated = await migrating.getArticle('qiaomu:9');
  assert.equal(migrated.html, '<p>Legacy body</p>');
  await migrating.dispose();
  assert.equal(existsSync(bodiesPath), true, 'migration writes the body file');
  assert.equal(existsSync(`${dataFilePath(dataDir)}.bak`), true, 'the legacy document is the rollback copy');
  assert.equal(JSON.parse(readFileSync(dataFilePath(dataDir), 'utf8')).articles['qiaomu:9'].html, undefined, 'the migrated document drops inline bodies');
  assert.deepEqual(JSON.parse(readFileSync(bodiesPath, 'utf8')), { 'qiaomu:9': '<p>Legacy body</p>' });

  // ---- eviction: metadata and bodies leave together; pins stay --------------
  const evicting = new RssStore(undefined, dataDir);
  await evicting.load();
  for (let index = 0; index < 305; index += 1) {
    evicting.putArticle({ key: `feed:${index}`, title: `Article ${index}`, html: `<p>Body ${index}</p>` });
  }
  evicting.setFavorite('feed:304', true);
  await evicting.dispose();
  const afterEviction = JSON.parse(readFileSync(dataFilePath(dataDir), 'utf8'));
  assert.ok(Object.keys(afterEviction.articles).length <= 301, 'the metadata cap holds with the favorite pinned');
  const afterBodies = JSON.parse(readFileSync(bodiesPath, 'utf8'));
  assert.equal(afterBodies['feed:304'], '<p>Body 304</p>', 'a pinned favorite keeps its body');
  assert.ok(Object.keys(afterBodies).length <= Object.keys(afterEviction.articles).length, 'bodies never outlive metadata');

  // ---- reset: the body file is gone and metadata is back to defaults ---------
  await evicting.reset();
  assert.equal(existsSync(bodiesPath), false, 'reset removes the body file');
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(dataFilePath(dataDir), 'utf8')).articles), [], 'reset restores default metadata');

  console.log('Body store integration: split, reload, migration, eviction and reset passed');
} finally {
  rmSync(dataDir, { recursive: true, force: true });
}
