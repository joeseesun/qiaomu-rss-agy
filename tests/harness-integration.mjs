import assert from 'node:assert/strict';
import { createAgyChatBridge } from '../src/agy/agy-chat-bridge.js';
import {
  createConcurrencyQueue,
  installSafeStorageShim,
  mcpRemoteApi,
} from '../src/agy/mcp-bridge.js';

// 1. Concurrency queue enforces maxConcurrent = 3 in FIFO order
const queue = createConcurrencyQueue(3);
let active = 0;
let maxObserved = 0;
const order = [];
await Promise.all(
  [1, 2, 3, 4, 5, 6].map((id) =>
    queue(async () => {
      active += 1;
      maxObserved = Math.max(maxObserved, active);
      order.push(id);
      await new Promise((r) => setTimeout(r, 15));
      active -= 1;
      return id;
    }),
  ),
);
assert.equal(maxObserved, 3);
assert.deepEqual(order, [1, 2, 3, 4, 5, 6]);

// 2. mcpRemoteApi forwards method/args and surfaces RPC errors
const fakeApp = {
  async callServerTool({ name, arguments: args }) {
    assert.equal(name, 'host_rpc');
    if (args.method === 'fail') return { structuredContent: { ok: false, error: 'boom' } };
    return { structuredContent: { ok: true, value: { echoed: args } } };
  },
};
const rpc = mcpRemoteApi(fakeApp, ['ping', 'fail']);
assert.deepEqual((await rpc.ping(42)).echoed, { method: 'ping', args: [42] });
await assert.rejects(() => rpc.fail(), /boom/);

// 3. Safe storage shim provides working in-memory fallback when storage throws
const originalLocal = globalThis.localStorage;
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  get() { throw new Error('SecurityError'); },
});
installSafeStorageShim();
globalThis.localStorage.setItem('k', 'v');
assert.equal(globalThis.localStorage.getItem('k'), 'v');
globalThis.localStorage.removeItem('k');
assert.equal(globalThis.localStorage.getItem('k'), null);
if (originalLocal) Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: originalLocal });

// 4. AgyChatBridge: aux_pane mode (message + updateModelContext + openLinks)
const sent = [];
const attached = [];
const opened = [];
const auxBridge = createAgyChatBridge({
  getHostCapabilities: () => ({ message: true, updateModelContext: true, openLinks: true }),
  async sendMessage(msg, opts) { sent.push({ msg, opts }); },
  async updateModelContext(ctx) { attached.push(ctx); },
  async openLink(req) { opened.push(req); },
});
assert.equal(auxBridge.canSend(), true);
assert.equal(auxBridge.canAttach(), true);
assert.equal((await auxBridge.sendToChat('Hello')).mode, 'send');
assert.equal(sent[0].opts, undefined);
assert.equal((await auxBridge.sendToChat('Hello New', { newChat: true })).mode, 'new-chat');
assert.deepEqual(sent[1].opts, { _meta: { 'com.google.antigravity/message': { target: 'new' } } });
assert.equal((await auxBridge.attachContext('Ctx')).mode, 'context');
assert.equal(attached[0].content[0].text, 'Ctx');
assert.equal(await auxBridge.openLink('https://example.org'), true);
assert.deepEqual(opened, [{ url: 'https://example.org' }]);

// 5. AgyChatBridge: global mode falls back to clipboard
const copied = [];
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { clipboard: { async writeText(val) { copied.push(val); } } },
});
const globalBridge = createAgyChatBridge({
  getHostCapabilities: () => ({}),
});
assert.equal(globalBridge.canSend(), false);
assert.equal(globalBridge.canAttach(), false);
assert.equal((await globalBridge.sendToChat('Global prompt')).mode, 'clipboard');
assert.deepEqual(copied, ['Global prompt']);

console.log('Antigravity bridge integration: concurrency queue, storage shim, send/new-chat/context/clipboard passed');
