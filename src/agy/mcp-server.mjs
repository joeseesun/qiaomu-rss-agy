#!/usr/bin/env node
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { RssService } from '../host/service.js';
import { createToolDefinitions } from '../host/tools.js';
import { startPreviewServer } from './preview-server.mjs';

const APP_URI = 'ui://qiaomu-ai-rss/app.html';
const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');

export const ALLOWED_RPC_METHODS = new Set([
  'listChannels',
  'listEntries',
  'searchArticles',
  'getArticle',
  'getArticleVersions',
  'getVersionContent',
  'generateVersion',
  'refresh',
  'listSubscriptions',
  'addSubscription',
  'removeSubscription',
  'updateSubscription',
  'opmlPreview',
  'opmlImport',
  'opmlExport',
  'searchPodcastShows',
  'listPodcastEpisodes',
  'importPodcastTranscript',
  'getCollectionSettings',
  'configureCollection',
  'submitCollection',
  'listCollectionJobs',
  'collectionSnapshot',
  'acknowledgeCollection',
  'openCollectionResult',
  'setRead',
  'setFavorite',
  'getSettings',
  'saveSettings',
  'prepareChat',
  'setReadingContext',
]);

function resolveDataDir(argv = process.argv.slice(2)) {
  for (const arg of argv) {
    if (arg.startsWith('--data-dir=')) {
      const val = arg.slice('--data-dir='.length).trim();
      if (val) return path.resolve(val);
    }
  }
  if (process.env.PLUGIN_DATA?.trim()) {
    return path.resolve(process.env.PLUGIN_DATA.trim());
  }
  return undefined;
}

function readPackageMeta() {
  const candidates = [
    path.join(HERE, '..', 'package.json'),
    path.join(ROOT, 'package.json'),
  ];
  for (const file of candidates) {
    if (existsSync(file)) {
      try {
        return JSON.parse(readFileSync(file, 'utf8'));
      } catch {
        // continue
      }
    }
  }
  return { name: 'qiaomu-rss-agy', version: '0.1.0' };
}

function readAppHtml(preview) {
  let html;
  if (process.env.QIAOMU_RSS_APP_HTML && existsSync(process.env.QIAOMU_RSS_APP_HTML)) {
    html = readFileSync(process.env.QIAOMU_RSS_APP_HTML, 'utf8');
  } else {
    const candidates = [
      path.join(HERE, 'app.html'),
      path.join(ROOT, 'dist', 'app.html'),
    ];
    for (const file of candidates) {
      if (existsSync(file)) {
        html = readFileSync(file, 'utf8');
        break;
      }
    }
  }
  if (!html) {
    throw new Error('MCP App bundle missing (expected dist/app.html). Run: npm run build');
  }
  if (!preview?.baseUrl) return html;
  const scriptTag = `<script>window.__QRS_PREVIEW_BASE_URL__=${JSON.stringify(preview.baseUrl).replace(/</g, '\\u003c')};</script>`;
  if (html.includes('</head>')) {
    return html.replace('</head>', `${scriptTag}</head>`);
  }
  return `${scriptTag}${html}`;
}

function toInputSchema(parameters = {}) {
  const properties = {};
  const required = [];
  for (const [key, spec] of Object.entries(parameters)) {
    properties[key] = {
      type: spec.type || 'string',
      ...(spec.description ? { description: spec.description } : {}),
    };
    if (spec.required) required.push(key);
  }
  return {
    type: 'object',
    additionalProperties: false,
    properties,
    ...(required.length > 0 ? { required } : {}),
  };
}

export function buildToolDefinitions(rssTools = createToolDefinitions({})) {
  const agentTools = rssTools.map((tool) => ({
    name: tool.name,
    title: tool.name,
    description: tool.description,
    inputSchema: toInputSchema(tool.parameters),
  }));

  return [
    {
      name: 'open_rss_reader',
      title: '乔木 AI RSS',
      description:
        'Open the 乔木 AI RSS reader in the Antigravity side pane or full page: read Qiaomu featured streams (with published Chinese translations & Qiaomu rewrites), personal RSS/Atom feeds, podcast transcripts, and send articles to the Agent.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          channel: {
            type: 'string',
            description: 'Optional initial channel key (e.g. qiaomu, all, feeds:all, podscribe).',
          },
          articleKey: {
            type: 'string',
            description: 'Optional article key to open immediately.',
          },
        },
      },
      _meta: {
        ui: { resourceUri: APP_URI },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: '乔木 AI RSS' },
            { type: 'global', title: '乔木 AI RSS' },
          ],
        },
      },
    },
    ...agentTools,
    {
      name: 'host_rpc',
      title: 'RSS Host RPC',
      description: 'Internal bridge used by the Qiaomu AI RSS MCP App.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['method'],
        properties: {
          method: { type: 'string', enum: [...ALLOWED_RPC_METHODS] },
          args: { type: 'array' },
        },
      },
      _meta: {
        ui: { visibility: ['app'] },
      },
    },
  ];
}

export const TOOL_DEFINITIONS = buildToolDefinitions();

export function createMcpRuntime(options = {}) {
  const pkg = readPackageMeta();
  const service = new RssService({
    dataDir: options.dataDir ?? resolveDataDir(),
    logger: options.logger,
  });
  const rssTools = createToolDefinitions(service);
  const rssToolMap = new Map(rssTools.map((tool) => [tool.name, tool]));
  const toolDefinitions = buildToolDefinitions(rssTools);

  let previewPromise;
  const ensurePreview = () => {
    if (!previewPromise) {
      previewPromise = startPreviewServer(options.previewOptions).catch((err) => {
        previewPromise = undefined;
        throw err;
      });
    }
    return previewPromise;
  };

  function resourceMeta(preview) {
    return {
      ui: {
        prefersBorder: false,
        csp: {
          resourceDomains: [preview.origin],
          connectDomains: [preview.origin],
        },
      },
    };
  }

  async function callTool(name, args = {}) {
    if (name === 'open_rss_reader') {
      const preview = await ensurePreview();
      const channel = typeof args.channel === 'string' && args.channel.trim() ? args.channel.trim() : undefined;
      const articleKey = typeof args.articleKey === 'string' && args.articleKey.trim() ? args.articleKey.trim() : undefined;
      const details = [channel ? `channel: ${channel}` : null, articleKey ? `articleKey: ${articleKey}` : null].filter(Boolean);
      return {
        content: [
          {
            type: 'text',
            text: details.length ? `Opened 乔木 AI RSS (${details.join(', ')}).` : 'Opened 乔木 AI RSS.',
          },
        ],
        structuredContent: {
          ...(channel ? { channel } : {}),
          ...(articleKey ? { articleKey } : {}),
          previewBaseUrl: preview.baseUrl,
        },
      };
    }

    if (rssToolMap.has(name)) {
      const tool = rssToolMap.get(name);
      const result = await tool.execute(args || {});
      return {
        content: [{ type: 'text', text: String(result) }],
        structuredContent: { result: String(result) },
      };
    }

    if (name === 'host_rpc') {
      const method = String(args.method || '');
      if (!ALLOWED_RPC_METHODS.has(method) || typeof service[method] !== 'function') {
        return {
          content: [{ type: 'text', text: `Unknown host_rpc method: ${method}` }],
          structuredContent: { ok: false, error: `Unknown host_rpc method: ${method}` },
        };
      }
      const rpcArgs = Array.isArray(args.args) ? args.args : [];
      try {
        const value = await service[method](...rpcArgs);
        return {
          content: [{ type: 'text', text: 'ok' }],
          structuredContent: { ok: true, value },
        };
      } catch (e) {
        const msg = e?.message || String(e);
        return {
          content: [{ type: 'text', text: msg }],
          structuredContent: { ok: false, error: msg },
        };
      }
    }

    throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32601 });
  }

  async function handleMessage(msg) {
    if (!msg || typeof msg !== 'object') return null;
    const { id, method, params } = msg;
    const isNotification = id === undefined || id === null;
    const ok = (result) => (isNotification ? null : { jsonrpc: '2.0', id, result });
    const err = (code, message) => (isNotification ? null : { jsonrpc: '2.0', id, error: { code, message } });

    try {
      if (method === 'initialize') {
        const reqVer = params?.protocolVersion;
        const protocolVersion = SUPPORTED_VERSIONS.includes(reqVer) ? reqVer : SUPPORTED_VERSIONS[0];
        return ok({
          protocolVersion,
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: 'qiaomu-rss-agy', version: pkg.version || '0.1.0' },
        });
      }
      if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
        return null;
      }
      if (method === 'ping') return ok({});
      if (method === 'tools/list') return ok({ tools: toolDefinitions });
      if (method === 'tools/call') {
        try {
          return ok(await callTool(params?.name, params?.arguments || {}));
        } catch (e) {
          if (e.code) return err(e.code, e.message);
          return ok({ isError: true, content: [{ type: 'text', text: e?.message || String(e) }] });
        }
      }
      if (method === 'resources/list') {
        const preview = await ensurePreview();
        return ok({
          resources: [
            {
              uri: APP_URI,
              name: '乔木 AI RSS',
              description: 'Qiaomu featured RSS streams, personal feeds, published Chinese rewrites, and companion reader.',
              mimeType: 'text/html;profile=mcp-app',
              _meta: resourceMeta(preview),
            },
          ],
        });
      }
      if (method === 'resources/read') {
        if (params?.uri !== APP_URI) return err(-32002, `Resource not found: ${params?.uri}`);
        const preview = await ensurePreview();
        return ok({
          contents: [
            {
              uri: APP_URI,
              mimeType: 'text/html;profile=mcp-app',
              text: readAppHtml(preview),
              _meta: resourceMeta(preview),
            },
          ],
        });
      }
      return err(-32601, `Method not found: ${method}`);
    } catch (e) {
      return err(-32603, e?.message || String(e));
    }
  }

  async function close() {
    if (previewPromise) {
      const preview = await previewPromise.catch(() => null);
      if (preview) await preview.close().catch(() => {});
      previewPromise = undefined;
    }
    await service.dispose().catch(() => {});
  }

  return { service, ensurePreview, handleMessage, close };
}

async function main() {
  const runtime = createMcpRuntime();
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  const send = (obj) => {
    if (obj) process.stdout.write(JSON.stringify(obj) + '\n');
  };

  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      return;
    }
    send(await runtime.handleMessage(msg));
  });

  const shutdown = async () => {
    await runtime.close().catch(() => {});
    process.exit(0);
  };
  rl.on('close', () => { void shutdown(); });
  process.on('SIGINT', () => { void shutdown(); });
  process.on('SIGTERM', () => { void shutdown(); });
}

const isEntrypoint = (() => {
  if (!process.argv[1]) return false;
  try {
    return pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url;
  } catch {
    return false;
  }
})();

if (isEntrypoint) {
  void main();
}
