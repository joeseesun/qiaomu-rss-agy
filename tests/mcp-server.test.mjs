import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { ALLOWED_RPC_METHODS } from '../src/agy/mcp-server.mjs';
import { isBlockedHostname, isBlockedIp, startPreviewServer } from '../src/agy/preview-server.mjs';

function startMcpClient(dataDir) {
  const child = spawn(
    process.execPath,
    ['dist/mcp-server.mjs', `--data-dir=${dataDir}`],
    { stdio: ['pipe', 'pipe', 'pipe'] },
  );
  const pending = new Map();
  let nextId = 1;
  const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const msg = JSON.parse(line);
    if (msg.id != null && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  });
  const request = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  const close = async () => {
    rl.close();
    child.stdin.end();
    await new Promise((resolve) => child.once('exit', resolve));
  };
  return { request, close };
}

test('bundled MCP stdio server handles initialize, tools, resources, CSP, and host_rpc', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'qiaomu-rss-agy-'));
  const client = startMcpClient(dir);
  try {
    const init = await client.request('initialize', { protocolVersion: '2025-06-18' });
    assert.equal(init.protocolVersion, '2025-06-18');
    assert.equal(init.serverInfo.name, 'qiaomu-rss-agy');
    assert.deepEqual(init.capabilities, { tools: {}, resources: {} });

    const { tools } = await client.request('tools/list');
    const names = tools.map((t) => t.name);
    assert.ok(names.includes('open_rss_reader'));
    assert.ok(names.includes('host_rpc'));
    for (const expected of [
      'rss_list_channels',
      'rss_list_articles',
      'rss_read_article',
      'rss_generate_version',
      'rss_search_articles',
      'rss_add_subscription',
      'rss_remove_subscription',
      'rss_refresh',
    ]) {
      assert.ok(names.includes(expected), `missing tool ${expected}`);
    }

    const launcher = tools.find((t) => t.name === 'open_rss_reader');
    assert.equal(launcher._meta.ui.resourceUri, 'ui://qiaomu-ai-rss/app.html');
    assert.deepEqual(launcher._meta['com.google.antigravity/ui'].entrypoints, [
      { type: 'aux_pane', title: '乔木 AI RSS' },
      { type: 'global', title: '乔木 AI RSS' },
    ]);

    const rpcTool = tools.find((t) => t.name === 'host_rpc');
    assert.deepEqual(rpcTool._meta.ui.visibility, ['app']);
    assert.equal(rpcTool.inputSchema.properties.method.enum.length, 31);
    assert.equal(ALLOWED_RPC_METHODS.size, 31);

    const { resources } = await client.request('resources/list');
    assert.equal(resources[0].uri, 'ui://qiaomu-ai-rss/app.html');
    assert.equal(resources[0].mimeType, 'text/html;profile=mcp-app');

    const readRes = await client.request('resources/read', { uri: 'ui://qiaomu-ai-rss/app.html' });
    assert.ok(readRes.contents[0].text.includes('<!doctype html>'));
    assert.ok(readRes.contents[0].text.includes('window.__QRS_PREVIEW_BASE_URL__='));
    const csp = readRes.contents[0]._meta.ui.csp;
    assert.equal(csp.resourceDomains.length, 1);
    assert.match(csp.resourceDomains[0], /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.deepEqual(csp.connectDomains, csp.resourceDomains);

    const openEmpty = await client.request('tools/call', { name: 'open_rss_reader', arguments: {} });
    assert.ok(openEmpty.structuredContent.previewBaseUrl.startsWith(csp.resourceDomains[0]));

    const openTargeted = await client.request('tools/call', {
      name: 'open_rss_reader',
      arguments: { channel: 'podscribe', articleKey: 'podscribe:a/b' },
    });
    assert.equal(openTargeted.structuredContent.channel, 'podscribe');
    assert.equal(openTargeted.structuredContent.articleKey, 'podscribe:a/b');

    const channelsOut = await client.request('tools/call', {
      name: 'rss_list_channels',
      arguments: {},
    });
    assert.match(channelsOut.content[0].text, /qiaomu \| 乔木精选/);

    const settingsRes = await client.request('tools/call', {
      name: 'host_rpc',
      arguments: { method: 'getSettings', args: [] },
    });
    assert.equal(settingsRes.structuredContent.ok, true);
    assert.equal(settingsRes.structuredContent.value.settings.origin, 'https://rss.qiaomu.ai');

    const savedSettings = await client.request('tools/call', {
      name: 'host_rpc',
      arguments: { method: 'saveSettings', args: [{ patch: { readingTheme: 'paper', fontSize: 20 } }] },
    });
    assert.equal(savedSettings.structuredContent.ok, true);
    assert.equal(savedSettings.structuredContent.value.settings.readingTheme, 'paper');
    assert.equal(savedSettings.structuredContent.value.settings.fontSize, 20);

    const badRpc = await client.request('tools/call', {
      name: 'host_rpc',
      arguments: { method: 'evalArbitraryCode', args: [] },
    });
    assert.equal(badRpc.structuredContent.ok, false);
  } finally {
    await client.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('preview server enforces token auth, SSRF blocking, content-type, timeout, and 5 MB cap', async () => {
  assert.equal(isBlockedIp('127.0.0.1'), true);
  assert.equal(isBlockedIp('10.1.2.3'), true);
  assert.equal(isBlockedIp('169.254.169.254'), true);
  assert.equal(isBlockedIp('172.16.0.1'), true);
  assert.equal(isBlockedIp('192.168.1.1'), true);
  assert.equal(isBlockedIp('::1'), true);
  assert.equal(isBlockedIp('::ffff:127.0.0.1'), true);
  assert.equal(isBlockedIp('fe80::1'), true);
  assert.equal(isBlockedIp('8.8.8.8'), false);
  assert.equal(isBlockedHostname('localhost'), true);
  assert.equal(isBlockedHostname('api.internal'), true);

  let mode = 'png';
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const preview = await startPreviewServer({
    timeoutMs: 120,
    maxBytes: 1024,
    lookupImpl: async (hostname) => {
      if (hostname === 'rebind.example') return [{ address: '127.0.0.1', family: 4 }];
      return [{ address: '93.184.216.34', family: 4 }];
    },
    fetchImpl: async (_url, init) => {
      if (mode === 'redirect-ssrf') {
        return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/secret.png' } });
      }
      if (mode === 'html') {
        return new Response('<html>bad</html>', { status: 200, headers: { 'content-type': 'text/html' } });
      }
      if (mode === 'oversize') {
        return new Response(Buffer.alloc(2048, 0x41), {
          status: 200,
          headers: { 'content-type': 'image/png', 'content-length': '2048' },
        });
      }
      if (mode === 'timeout') {
        return await new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => {
            reject(Object.assign(new Error('The operation was aborted'), { name: 'TimeoutError' }));
          });
        });
      }
      return new Response(pngBytes, { status: 200, headers: { 'content-type': 'image/png' } });
    },
  });

  try {
    const badToken = await fetch(`${preview.origin}/wrong-token/img?url=${encodeURIComponent('https://cdn.example/a.png')}`);
    assert.equal(badToken.status, 403);

    const missingUrl = await fetch(`${preview.baseUrl}/img`);
    assert.equal(missingUrl.status, 400);

    for (const ssrfUrl of [
      'file:///etc/passwd',
      'http://127.0.0.1/a.png',
      'http://localhost/a.png',
      'http://169.254.169.254/latest/meta-data',
      'http://10.0.0.1/a.png',
      'http://[::ffff:127.0.0.1]/a.png',
      'https://rebind.example/a.png',
    ]) {
      const blocked = await fetch(`${preview.baseUrl}/img?url=${encodeURIComponent(ssrfUrl)}`);
      assert.equal(blocked.status, 403, `expected 403 for ${ssrfUrl}`);
    }

    const ok = await fetch(`${preview.baseUrl}/img?url=${encodeURIComponent('https://cdn.example/a.png')}`);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(ok.headers.get('cross-origin-resource-policy'), 'cross-origin');
    assert.deepEqual(Buffer.from(await ok.arrayBuffer()), pngBytes);

    // Literal 198.18.x.x IP URLs stay blocked, while public hostnames resolving through local TUN Fake-IP (198.18.0.0/15) succeed
    const literalFakeIp = await fetch(`${preview.baseUrl}/img?url=${encodeURIComponent('http://198.18.2.143/a.png')}`);
    assert.equal(literalFakeIp.status, 403);

    const fakeIpDnsPreview = await startPreviewServer({
      lookupImpl: async () => [{ address: '198.18.2.143', family: 4 }],
      fetchImpl: async (url, init) => {
        if (String(url).endsWith('.m4a')) {
          const range = new Headers(init?.headers || {}).get('range');
          if (range === 'bytes=0-3') {
            return new Response(Buffer.from('M4A0'), {
              status: 206,
              headers: {
                'content-type': 'audio/mp4',
                'content-length': '4',
                'content-range': 'bytes 0-3/12',
                'accept-ranges': 'bytes',
              },
            });
          }
          return new Response(Buffer.from('M4A012345678'), {
            status: 200,
            headers: { 'content-type': 'audio/mp4', 'content-length': '12', 'accept-ranges': 'bytes' },
          });
        }
        return new Response(pngBytes, { status: 200, headers: { 'content-type': 'image/png' } });
      },
    });
    try {
      const tunImg = await fetch(`${fakeIpDnsPreview.baseUrl}/img?url=${encodeURIComponent('https://image.xyzcdn.net/cover.png')}`);
      assert.equal(tunImg.status, 200);
      assert.deepEqual(Buffer.from(await tunImg.arrayBuffer()), pngBytes);

      const mediaRange = await fetch(`${fakeIpDnsPreview.baseUrl}/media?url=${encodeURIComponent('https://media.xyzcdn.net/ep.m4a')}`, {
        headers: { Range: 'bytes=0-3' },
      });
      assert.equal(mediaRange.status, 206);
      assert.equal(mediaRange.headers.get('content-range'), 'bytes 0-3/12');
      assert.equal(mediaRange.headers.get('accept-ranges'), 'bytes');
      assert.equal(mediaRange.headers.get('cross-origin-resource-policy'), 'cross-origin');
      assert.deepEqual(Buffer.from(await mediaRange.arrayBuffer()), Buffer.from('M4A0'));
    } finally {
      await fakeIpDnsPreview.close();
    }

    mode = 'redirect-ssrf';
    const redir = await fetch(`${preview.baseUrl}/img?url=${encodeURIComponent('https://cdn.example/redir.png')}`);
    assert.equal(redir.status, 403);

    mode = 'html';
    const htmlRes = await fetch(`${preview.baseUrl}/img?url=${encodeURIComponent('https://cdn.example/not-img')}`);
    assert.equal(htmlRes.status, 415);

    mode = 'oversize';
    const bigRes = await fetch(`${preview.baseUrl}/img?url=${encodeURIComponent('https://cdn.example/big.png')}`);
    assert.equal(bigRes.status, 413);

    mode = 'timeout';
    const timedOut = await fetch(`${preview.baseUrl}/img?url=${encodeURIComponent('https://cdn.example/slow.png')}`);
    assert.equal(timedOut.status, 504);
  } finally {
    await preview.close();
  }
});
