import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { createRequire } from 'node:module';
import { rm } from 'node:fs/promises';

const file = new URL('../.cache/video-player-test.cjs', import.meta.url);
await build({
  entryPoints: ['src/client/VideoPlayer.jsx'],
  outfile: file.pathname,
  bundle: true,
  jsx: 'automatic',
  platform: 'node',
  format: 'cjs',
  external: ['react', 'react/jsx-runtime'],
});
const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
const require = createRequire(import.meta.url);
const React = require('react');
const { createRoot } = require('react-dom/client');
const { VideoPlayer } = require(file.pathname);
const root = createRoot(document.getElementById('root'));
const tick = () => new Promise((resolve) => setTimeout(resolve, 25));

try {
  const opened = [];
  root.render(React.createElement(VideoPlayer, {
    embed: 'https://www.youtube-nocookie.com/embed/dYPXINFcvmI',
    playerUrl: 'http://127.0.0.1:1234/token/dYPXINFcvmI',
    openExternalLink: (url) => opened.push(url),
  }));
  for (let i = 0; i < 3; i += 1) await tick();
  const ytFrame = document.querySelector('iframe.qrs-video-frame');
  assert.ok(ytFrame);
  assert.equal(ytFrame.getAttribute('src'), 'http://127.0.0.1:1234/token/dYPXINFcvmI');
  const ytLink = document.querySelector('a');
  assert.equal(ytLink.href, 'https://www.youtube.com/watch?v=dYPXINFcvmI');
  assert.ok(ytLink.textContent.includes('在 YouTube 打开'));
  ytLink.click();
  assert.deepEqual(opened, ['https://www.youtube.com/watch?v=dYPXINFcvmI']);

  root.render(React.createElement(VideoPlayer, {
    embed: 'https://player.bilibili.com/player.html?bvid=BV1xx411c7mD&p=2',
  }));
  for (let i = 0; i < 3; i += 1) await tick();
  const biliFrame = document.querySelector('iframe.qrs-video-frame');
  assert.equal(biliFrame.getAttribute('src'), 'https://player.bilibili.com/player.html?bvid=BV1xx411c7mD&p=2');
  const biliLink = document.querySelector('a');
  assert.equal(biliLink.href, 'https://www.bilibili.com/video/BV1xx411c7mD/?p=2');
  assert.ok(biliLink.textContent.includes('在 B 站打开'));

  console.log('VideoPlayer client: YouTube + Bilibili iframe & external link handoff passed');
} finally {
  await rm(file, { force: true });
}
