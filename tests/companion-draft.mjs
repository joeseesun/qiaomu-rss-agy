import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Element = dom.window.Element;
globalThis.Node = dom.window.Node;
const copied = [];
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: {
    userAgent: dom.window.navigator.userAgent,
    clipboard: { async writeText(val) { copied.push(val); } },
  },
});

const { default: React } = await import('react');
const { createRoot } = await import('react-dom/client');

const compiled = resolve('.cache/AskArticle-test.mjs');
mkdirSync(resolve('.cache'), { recursive: true });
await esbuild.build({
  entryPoints: ['src/client/AskArticle.jsx'],
  outfile: compiled,
  bundle: true,
  platform: 'node',
  format: 'esm',
  jsx: 'automatic',
  external: ['react', 'react/jsx-runtime', 'react-dom', 'lucide-react'],
});
const { AskArticle } = await import(pathToFileURL(compiled));
const tick = () => new Promise((resolveTick) => setTimeout(resolveTick, 20));

const preparedCalls = [];
const sentCalls = [];
const attachedCalls = [];
let managedPrompts = 0;
let cleared = 0;

const api = {
  async prepareChat(req) {
    preparedCalls.push(req);
    return { version: req.version, prompt: `PROMPT:${req.question}|SEL:${req.selection}` };
  },
};

const chatBridge = {
  canSend: () => true,
  canAttach: () => true,
  async sendToChat(text, opts) {
    sentCalls.push({ text, opts });
    return { ok: true, mode: opts?.newChat ? 'new-chat' : 'send' };
  },
  async attachContext(text) {
    attachedCalls.push(text);
    return { ok: true, mode: 'context' };
  },
};

const root = createRoot(document.getElementById('root'));
const render = (context, bridge = chatBridge) =>
  root.render(React.createElement(AskArticle, {
    api,
    context,
    chatBridge: bridge,
    onClearSelection() { cleared++; },
    onClose() {},
    onManagePrompts() { managedPrompts++; },
  }));

render({ key: 'article-1', title: '文章', version: 'original', selection: '第一段', quoteId: 1 });
for (let i = 0; i < 4; i += 1) await tick();

assert.equal(preparedCalls.length, 0, 'opening companion must not pre-send');
assert.ok(!document.querySelector('.qrs-companion-context').textContent.includes('第一段'));
assert.equal(document.querySelector('.qrs-agy-companion-quote blockquote').textContent, '第一段');

const chips = [...document.querySelectorAll('.qrs-agy-prompt-chip')];
assert.ok(chips.some((c) => c.textContent.includes('翻译选段')));
assert.ok(chips.some((c) => c.textContent.includes('概括选段')));

document.querySelector('[aria-label="移除选段"]').click();
assert.equal(cleared, 1);

document.querySelector('[aria-label="新增快捷提示词"]').click();
assert.equal(managedPrompts, 1);

chips[0].click();
for (let i = 0; i < 4; i += 1) await tick();
assert.equal(sentCalls.length, 1);
assert.match(sentCalls[0].text, /三点概括选中段落/);
assert.equal(sentCalls[0].opts.newChat, false);

// Custom question + new chat + attach context
const textarea = document.querySelector('.qrs-agy-composer textarea');
Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set.call(textarea, '为什么作者这么说？');
textarea.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
textarea.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
await tick();

const buttons = [...document.querySelectorAll('.qrs-agy-actions button')];
buttons.find((b) => b.textContent.includes('新对话发送')).click();
for (let i = 0; i < 4; i += 1) await tick();
assert.equal(sentCalls.length, 2);
assert.match(sentCalls[1].text, /为什么作者这么说/);
assert.equal(sentCalls[1].opts.newChat, true);

buttons.find((b) => b.textContent.includes('附加上下文')).click();
for (let i = 0; i < 4; i += 1) await tick();
assert.equal(attachedCalls.length, 1);

// Long selection expand/collapse
const longSelection = '一段很长的文章内容'.repeat(30);
render({ key: 'article-1', title: '文章', version: 'original', selection: longSelection, quoteId: 2 });
for (let i = 0; i < 4; i += 1) await tick();
document.querySelector('.qrs-companion-quote-expand').click();
await tick();
assert.ok(document.querySelector('.qrs-agy-companion-quote blockquote').classList.contains('is-expanded'));

// Global mode fallback to clipboard
const globalBridge = {
  canSend: () => false,
  canAttach: () => false,
  async sendToChat(text) {
    await navigator.clipboard.writeText(text);
    return { ok: true, mode: 'clipboard' };
  },
  async attachContext(text) {
    await navigator.clipboard.writeText(text);
    return { ok: true, mode: 'clipboard' };
  },
};
render({ key: 'article-1', title: '文章', version: 'original', selection: '' }, globalBridge);
for (let i = 0; i < 4; i += 1) await tick();
assert.ok(document.querySelector('.qrs-agy-btn-primary').textContent.includes('复制伴读提示词'));
document.querySelector('.qrs-agy-btn-primary').click();
for (let i = 0; i < 4; i += 1) await tick();
assert.equal(copied.length, 1);

console.log('Companion handoff UI: passage scope, quick prompts, new-chat, attach, clipboard fallback passed');
