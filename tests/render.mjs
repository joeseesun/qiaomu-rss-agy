/**
 * Client panel render tests: compile src/client/ReaderBoundary.jsx with esbuild,
 * drive the reader UI with jsdom + React, and assert layout, versions,
 * companion handoff, settings, discovery, video/audio, and image proxy rewriting.
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import * as esbuild from 'esbuild';
import { createReaderApi } from '../src/agy/mcp-bridge.js';

const dependencyRequire = createRequire(process.env.QMR_TEST_DEPENDENCIES || import.meta.url);
const { JSDOM } = dependencyRequire('jsdom');

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
});
const define = (name, value) => {
  try {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  } catch {}
};
globalThis.window = dom.window;
define('document', dom.window.document);
define('navigator', dom.window.navigator);
define('localStorage', dom.window.localStorage);
define('HTMLElement', dom.window.HTMLElement);
define('Element', dom.window.Element);
define('Node', dom.window.Node);
define('getComputedStyle', dom.window.getComputedStyle);
define('requestAnimationFrame', (cb) => setTimeout(cb, 0));
define('cancelAnimationFrame', (id) => clearTimeout(id));

const req = dependencyRequire;
const React = req('react');
const ReactDOMClient = req('react-dom/client');

mkdirSync(resolve('.cache'), { recursive: true });
const bundleFile = resolve('.cache/render-test.cjs');
await esbuild.build({
  entryPoints: ['src/client/ReaderBoundary.jsx'],
  outfile: bundleFile,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  loader: { '.css': 'text' },
  external: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client'],
});

const { ReaderPanel } = req(bundleFile);
const PREVIEW_BASE = 'http://127.0.0.1:43210/testtoken';

const ARTICLES = [
  {
    key: 'qiaomu:1',
    channelKey: 'qiaomu:blog',
    channelName: "Simon Willison's Weblog",
    title: 'The Strangest Idea in the World',
    titleZh: '研究加速：OpenAI 内部视角',
    publishedAt: '2026-09-07T10:00:00.000Z',
    read: false,
    favorite: false,
    summary: 'OpenAI 今天发布了《Research acceleration》…',
    image: undefined,
  },
  {
    key: 'qiaomu:2',
    channelKey: 'qiaomu:blog',
    channelName: 'Gary Marcus',
    title: 'Typewriter interview',
    publishedAt: '2026-09-06T10:00:00.000Z',
    read: true,
    favorite: true,
    summary: '几个钟头前，黄仁勋公开宣布…',
    image: 'https://example.org/x.png',
  },
];

const apiCalls = [];
const apiArgs = [];
let collectionEnabled = false;
let collectionVerified = false;
const collectionJobs = [];
let delayNextArticle = false;
let unblockArticle;

const rpc = new Proxy(
  {},
  {
    get(_target, name) {
      return (...args) => {
        apiCalls.push(name);
        apiArgs.push({ name, args });
        if (name === 'getCollectionSettings') return Promise.resolve({ enabled: collectionEnabled, verified: collectionVerified });
        if (name === 'configureCollection') {
          if (args[0].invite === 'invalid-test') return Promise.reject(new Error('邀请码无效'));
          collectionEnabled = args[0].enabled;
          if (args[0].invite) collectionVerified = true;
          return Promise.resolve({ enabled: collectionEnabled, verified: collectionVerified });
        }
        if (name === 'collectionSnapshot') return Promise.resolve({ enabled: collectionEnabled, verified: collectionVerified, jobs: collectionJobs, pending: 0 });
        if (name === 'listCollectionJobs') return Promise.resolve({ jobs: collectionJobs, hasMore: false, nextCursor: '' });
        if (name === 'submitCollection') {
          collectionJobs.push({ id: 'qa-job', url: args[0].url, title: '中文收录标题', originalTitle: 'English source', createdAt: Date.now(), status: 'complete', notified: true });
          return Promise.resolve(collectionJobs[0]);
        }
        if (name === 'acknowledgeCollection') return Promise.resolve({ ok: true });
        if (name === 'openCollectionResult') return Promise.resolve({ key: 'qiaomu:1' });
        if (name === 'listChannels') {
          return Promise.resolve({
            channels: [
              ...(collectionEnabled ? [{ key: 'collection', kind: 'collection', name: '申请收录', unread: 0, total: collectionJobs.length }] : []),
              { key: 'all', kind: 'aggregate', name: '全部订阅', unread: 1, total: 0 },
              { key: 'qiaomu', kind: 'qiaomu', name: '乔木精选', unread: 1, total: 2 },
              { key: 'qiaomu:blog', kind: 'qiaomu', name: '乔木博客', unread: 1, total: 2 },
              { key: 'feeds:all', kind: 'aggregate', name: '我的订阅', unread: 0, total: 0 },
              { key: 'group:AI 与技术', kind: 'aggregate', name: 'AI 与技术', unread: 0, total: 0 },
              { key: 'feed:abc', kind: 'feed', name: '测试源', group: 'AI 与技术', url: 'https://example.org/rss', unread: 0, total: 0 },
              { key: 'feed:featured', kind: 'feed', name: '潮流周刊 · Tw93', url: 'https://weekly.tw93.fun/rss.xml', unread: 0, total: 2 },
            ],
          });
        }
        if (name === 'getSettings') {
          return Promise.resolve({
            settings: {
              origin: 'https://rss.qiaomu.ai',
              defaultVersion: 'original',
              fontSize: 19,
              lineHeight: 1.9,
              textWidth: 36,
              readingFont: 'serif',
              readingTheme: 'auto',
              showImages: true,
              aiAssist: true,
            },
          });
        }
        if (name === 'listSubscriptions') {
          return Promise.resolve({
            subscriptions: [
              { id: 'abc', name: '测试源', url: 'https://example.org/rss', group: 'AI 与技术' },
              { id: 'featured', name: '潮流周刊 · Tw93', url: 'https://weekly.tw93.fun/rss.xml' },
            ],
          });
        }
        if (name === 'listEntries') {
          return Promise.resolve(
            args[0]?.cursor
              ? { entries: [{ key: 'qiaomu:3', channelName: '乔木博客', title: 'Earlier article', publishedAt: '2026-09-01T10:00:00.000Z', read: true }], hasMore: false }
              : { entries: ARTICLES, hasMore: true, nextCursor: 'older' },
          );
        }
        if (name === 'getArticle') {
          const result = {
            article:
              args[0]?.key === 'qiaomu:2'
                ? { key: 'qiaomu:2', title: ARTICLES[1].title, url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', read: true, favorite: true }
                : {
                    key: 'qiaomu:1',
                    title: ARTICLES[0].title,
                    titleZh: ARTICLES[0].titleZh,
                    channelName: '乔木博客',
                    url: 'https://example.org/a',
                    audio: 'https://example.org/episode.mp3',
                    author: 'Adam',
                    publishedAt: '2026-09-07T10:00:00.000Z',
                    read: false,
                    favorite: false,
                  },
            html: '<p>Full <strong>body</strong> text</p><img src="https://cdn.example.org/hero.png?w=800&fmt=webp" alt="hero">',
            versions: {
              original: { available: true },
              translation: { available: false, status: 'missing' },
              rewrite: { available: true, source: 'qiaomu', markdown: '# 乔木改写标题\n\n改写正文段落' },
            },
          };
          return delayNextArticle
            ? new Promise((resolveDelay) => {
                unblockArticle = () => {
                  delayNextArticle = false;
                  resolveDelay(result);
                };
              })
            : Promise.resolve(result);
        }
        if (name === 'prepareChat') {
          return Promise.resolve({ version: args[0].version || 'original', prompt: `PREPARED:${args[0].question}` });
        }
        if (name === 'saveSettings') return Promise.resolve({ settings: args[0]?.patch ?? args[0] });
        if (name === 'opmlPreview') return Promise.resolve({ xml: '<opml/>', entries: [{ name: 'New feed', url: 'https://new.example/rss' }, { name: 'Dup', url: 'https://example.org/rss', duplicate: true }] });
        if (name === 'opmlImport') return Promise.resolve({ added: 1, skipped: 0 });
        return Promise.resolve({});
      };
    },
  },
);
const api = createReaderApi(rpc);

const sentPrompts = [];
const openedLinks = [];
const chatBridge = {
  canSend: () => true,
  canAttach: () => true,
  async sendToChat(prompt) {
    sentPrompts.push(prompt);
    return { ok: true, mode: 'send' };
  },
  async attachContext(prompt) {
    sentPrompts.push(prompt);
    return { ok: true, mode: 'context' };
  },
  async openLink(url) {
    openedLinks.push(url);
    return true;
  },
};

const container = document.getElementById('root');
try {
  ReactDOMClient.createRoot(container).render(
    React.createElement(ReaderPanel, { api, chatBridge, previewBaseUrl: PREVIEW_BASE }),
  );
  const tick = () => new Promise((resolveTick) => setTimeout(resolveTick, 30));
  for (let i = 0; i < 8; i += 1) await tick();
  const text = () => container.textContent;
  const button = (label, root = container) => [...root.querySelectorAll('button')].find((element) => element.textContent.trim() === label);
  const buttonHas = (label, root = container) => [...root.querySelectorAll('button')].find((element) => element.textContent.includes(label));

  // ---- layout ---------------------------------------------------------------
  for (const selector of ['.qrs-root', '.qrs-layout', '.qrs-sidebar', '.qrs-sidebar-toolbar', '.qrs-channel', '.qrs-filters', '.qrs-list', '.qrs-resize', '.qrs-reader']) {
    if (!container.querySelector(selector)) throw new Error(`missing layout element ${selector}`);
  }
  if (!container.querySelector('.qrs-welcome')) throw new Error('welcome empty state missing');
  const channelLabel = container.querySelector('.qrs-channel-label')?.textContent;
  if (channelLabel !== '乔木精选') throw new Error(`channel button label wrong: ${channelLabel}`);
  for (const label of ['全部', '未读', '收藏']) if (!button(label)) throw new Error(`filter pill missing: ${label}`);
  if (!container.querySelector('.qrs-settings-button')) throw new Error('settings icon missing');

  // ---- list rows & proxied thumbnail ----------------------------------------
  const rows = [...container.querySelectorAll('.qrs-entry')];
  assert.equal(rows.length, 2);
  assert.equal(rows[0].querySelector('.qrs-source-name')?.textContent, ARTICLES[0].channelName);
  assert.equal(rows[1].querySelector('.qrs-source-name')?.textContent, ARTICLES[1].channelName);
  assert.ok(rows[0].querySelector('.qrs-entry-meta .qrs-date')?.textContent);
  assert.ok(rows[0].querySelector('h3')?.textContent.includes('研究加速'));
  assert.ok(rows[0].querySelector('.qrs-summary')?.textContent.includes('Research acceleration'));
  assert.ok(rows[0].querySelector('.qrs-unread-dot'));
  assert.ok(rows[1].querySelector('.qrs-read-dot'));
  assert.ok(rows[1].querySelector('.qrs-bookmarked'));
  const thumbSrc = rows[1].querySelector('.qrs-entry-thumb img')?.getAttribute('src');
  assert.equal(thumbSrc, `${PREVIEW_BASE}/img?url=${encodeURIComponent('https://example.org/x.png')}`);

  // ---- open article + reader toolbar + proxied article image ----------------
  delayNextArticle = true;
  rows[0].click();
  await tick();
  assert.ok(container.querySelector('.qrs-article-loading[aria-label="正在加载文章"]'));
  assert.equal(container.querySelector('.qrs-welcome'), null);
  unblockArticle();
  for (let i = 0; i < 6; i += 1) await tick();
  assert.ok(container.querySelector('.qrs-article h1')?.textContent.includes('研究加速'));
  assert.ok(container.querySelector('.qrs-prose')?.textContent.includes('Full'));
  const bodyImgSrc = container.querySelector('.qrs-prose img')?.getAttribute('src');
  assert.equal(
    bodyImgSrc,
    `${PREVIEW_BASE}/img?url=${encodeURIComponent('https://cdn.example.org/hero.png?w=800&fmt=webp')}`,
  );
  assert.ok(container.querySelector('.qrs-article-head .qrs-mode-chip'));
  const mode = container.querySelector('.qrs-mode-select');
  assert.equal(mode.options.length, 3);
  assert.equal(container.querySelectorAll('.qrs-actions .qrs-icon').length, 4);
  assert.ok(apiCalls.includes('setRead'));
  assert.equal(
    container.querySelector('.qrs-article .qrs-article-audio audio')?.getAttribute('src'),
    `${PREVIEW_BASE}/media?url=${encodeURIComponent('https://example.org/episode.mp3')}`,
  );

  // ---- version switching & Antigravity missing-version guidance -------------
  mode.value = 'rewrite';
  mode.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  await tick();
  assert.ok(container.querySelector('.qrs-prose')?.textContent.includes('改写正文段落'));
  mode.value = 'translation';
  mode.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  await tick();
  assert.ok(text().includes('发给 Agent'));
  buttonHas('发给 Agent').click();
  await tick();
  assert.ok(container.querySelector('.qrs-companion'), 'missing-version CTA opens Antigravity companion');
  container.querySelector('.qrs-companion-header button[aria-label="关闭伴读"]').click();
  await tick();
  mode.value = 'original';
  mode.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  await tick();

  // ---- more menu / reading settings ----------------------------------------
  container.querySelector('.qrs-actions button[aria-label="更多操作"]').click();
  await tick();
  for (const item of ['阅读设置', '问 AI', '打印 / 存为 PDF', '打开原文']) assert.ok(button(item));
  button('打开原文').click();
  await tick();
  assert.equal(openedLinks[0], 'https://example.org/a');
  container.querySelector('.qrs-actions button[aria-label="更多操作"]').click();
  await tick();
  button('阅读设置').click();
  await tick();
  const appearance = container.querySelector('.qrs-reading-settings');
  assert.ok(appearance);
  for (const label of ['字体', '字号', '行距', '版心宽度']) assert.ok(appearance.textContent.includes(label));
  assert.ok(appearance.querySelector('input[type=range]'));
  button('完成', appearance).click();
  await tick();

  // ---- channel picker -------------------------------------------------------
  container.querySelector('.qrs-channel').click();
  await tick();
  const picker = container.querySelector('.qrs-channel-picker');
  assert.ok(picker);
  for (const section of ['聚合', '订阅分组', '乔木频道', '我的订阅源']) assert.ok(picker.textContent.includes(section));
  assert.ok(picker.querySelector('[aria-current="true"]'));
  const search = picker.querySelector('input[type=search]');
  Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(search, '测试源');
  search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  await tick();
  assert.equal(container.querySelectorAll('.qrs-channel-option').length, 1);
  container.querySelectorAll('.qrs-channel-option')[0].click();
  for (let i = 0; i < 3; i += 1) await tick();
  assert.equal(localStorage.getItem('qrs.channel'), 'feed:abc');
  assert.ok(apiArgs.some((call) => call.name === 'refresh' && call.args[0]?.channel === 'feed:abc'));

  // ---- pagination + focus ---------------------------------------------------
  button('加载更早文章').click();
  await tick();
  await tick();
  assert.ok(text().includes('Earlier article'));
  container.querySelector('.qrs-entry').click();
  for (let i = 0; i < 4; i += 1) await tick();
  container.querySelector('.qrs-reader-toolbar button[aria-label="专注阅读"]').click();
  await tick();
  assert.ok(container.querySelector('.qrs-root').className.includes('qrs-focus'));
  container.querySelector('.qrs-reader-toolbar button[aria-label="显示列表"]').click();
  await tick();

  // ---- companion selection --------------------------------------------------
  const prose = container.querySelector('.qrs-prose');
  const firstText = prose?.querySelector('p')?.firstChild;
  assert.ok(firstText?.textContent);
  const range = document.createRange();
  range.setStart(firstText, 0);
  range.setEnd(firstText, Math.min(8, firstText.textContent.length));
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(range);
  prose.dispatchEvent(new dom.window.MouseEvent('mouseup', { bubbles: true }));
  await tick();
  assert.ok(container.querySelector('.qrs-companion'));
  assert.ok(container.querySelector('.qrs-workarea.has-companion .qrs-sidebar'));
  assert.equal(container.querySelector('.qrs-selection-bar'), null);
  assert.ok(container.querySelector('.qrs-actions .lucide-wand-sparkles'));
  container.querySelector('.qrs-reader-toolbar button[aria-label="选择频道"]').click();
  await tick();
  assert.ok(container.querySelector('.qrs-channel-picker'));
  container.querySelector('.qrs-channel-close').click();
  container.querySelector('.qrs-companion-header button[aria-label="关闭伴读"]').click();
  await tick();

  // ---- settings dialog (5 tabs, QR images proxied) ---------------------------
  container.querySelector('.qrs-settings-button').click();
  for (let i = 0; i < 4; i += 1) await tick();
  assert.ok(container.querySelector('.qrs-settings-page[aria-label="乔木 RSS 设置"]'));
  assert.ok(text().includes('文章外观'));
  assert.equal(container.querySelectorAll('.qrs-settings-tabs button').length, 5);
  button('实验室', container.querySelector('.qrs-settings-tabs')).click();
  await tick();
  const lab = container.querySelector('.qrs-lab-settings');
  const switchControl = () => lab.querySelector('input[role=switch]');
  const inviteInput = lab.querySelector('input[type=password]');
  const enterInvite = async (value) => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(inviteInput, value);
    inviteInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    await tick();
  };
  await enterInvite('invalid-test');
  button('验证并保存', lab).click();
  await tick();
  assert.ok(lab.querySelector('[role=alert]')?.textContent.includes('邀请码无效'));
  await enterInvite('valid-test');
  inviteInput.closest('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  switchControl().click();
  await tick();
  assert.equal(collectionEnabled, true);
  switchControl().click();
  await tick();
  assert.equal(collectionEnabled, false);
  button('查看申请', lab).click();
  await tick();
  assert.ok(container.querySelector('.qrs-collection-panel'));
  container.querySelector('.qrs-collection-heading button').click();
  await tick();

  button('订阅管理', container.querySelector('.qrs-settings-tabs')).click();
  await tick();
  assert.ok(container.querySelector('.qrs-subscriptions[aria-label="管理订阅"]'));
  assert.ok(text().includes('导入 OPML'));

  button('快捷提示词', container.querySelector('.qrs-settings-tabs')).click();
  await tick();
  assert.ok(container.querySelector('.qrs-prompt-manager'));

  button('关于', container.querySelector('.qrs-settings-tabs')).click();
  await tick();
  const rewardImg = container.querySelector('img[alt="向阳乔木打赏二维码"]');
  assert.ok(rewardImg);
  assert.ok(rewardImg.getAttribute('src').startsWith(`${PREVIEW_BASE}/img?url=`));

  // ---- discovery + video player --------------------------------------------
  container.querySelector('.qrs-settings-head button[aria-label="关闭设置"]').click();
  await tick();
  container.querySelector('.qrs-channel').click();
  await tick();
  container.querySelector('button[aria-label="探索订阅"]').click();
  await tick();
  const discover = container.querySelector('.qrs-discover');
  assert.ok(discover?.querySelector('.qrs-discover-results'));
  assert.ok(discover.querySelectorAll('.qrs-discover-row').length >= 10);
  const featuredTab = [...discover.querySelectorAll('.qrs-discover-categories button')].find((node) => node.textContent === '精选作者');
  featuredTab.click();
  await tick();
  assert.equal(discover.querySelectorAll('.qrs-discover-row').length, 9);
  const readSubscribed = discover.querySelector('button[aria-label="阅读 潮流周刊 · Tw93"]');
  assert.ok(readSubscribed);
  readSubscribed.click();
  await tick();
  assert.equal(localStorage.getItem('qrs.channel'), 'feed:featured');
  container.querySelector('button[aria-label="探索订阅"]').click();
  await tick();
  const reopened = container.querySelector('.qrs-discover');
  const podcastTab = [...reopened.querySelectorAll('.qrs-discover-categories button')].find((node) => node.textContent === '播客');
  podcastTab.click();
  await tick();
  assert.ok(reopened.textContent.includes('73 个结果'));
  const transcriptTab = [...reopened.querySelectorAll('.qrs-discover-categories button')].find((node) => node.textContent === '海外播客原文');
  transcriptTab.click();
  await tick();
  assert.ok(reopened.querySelector('input[aria-label="搜索海外播客"]'));

  container.querySelector('.qrs-discover .qrs-discover-close')?.click();
  for (let i = 0; i < 4; i += 1) await tick();
  container.querySelectorAll('.qrs-entry')[1].click();
  for (let i = 0; i < 4; i += 1) await tick();
  assert.equal(
    container.querySelector('.qrs-video-frame')?.getAttribute('src'),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
  );
  assert.equal(container.querySelector('audio'), null);

  console.log('CLIENT RENDER TESTS PASSED');
} finally {
  await rm(bundleFile, { force: true });
}
process.exit(0);
