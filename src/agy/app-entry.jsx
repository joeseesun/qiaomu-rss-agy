import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  App as McpApp,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { ReaderPanel } from '../client/ReaderBoundary.jsx';
import { createAgyChatBridge } from './agy-chat-bridge.js';
import {
  RPC_METHODS,
  createReaderApi,
  installSafeStorageShim,
  mcpRemoteApi,
} from './mcp-bridge.js';
import agyCss from './agy.css';

installSafeStorageShim();

const styleEl = document.createElement('style');
styleEl.dataset.plugin = 'qiaomu-ai-rss';
styleEl.textContent = agyCss;
document.head.append(styleEl);

function applyThemeContext(ctx) {
  const theme = ctx?.theme === 'dark' ? 'dark' : 'light';
  applyDocumentTheme(theme);
  const dark = theme === 'dark';
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.classList.toggle('theme-dark', dark);
  document.documentElement.classList.toggle('theme-light', !dark);
  document.body.classList.toggle('theme-dark', dark);
  document.body.classList.toggle('theme-light', !dark);
  if (ctx?.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables);
  }
}

function AgyRoot() {
  const [state, setState] = useState(() => ({
    ready: false,
    api: null,
    chatBridge: null,
    previewBaseUrl:
      typeof globalThis.__QRS_PREVIEW_BASE_URL__ === 'string'
        ? globalThis.__QRS_PREVIEW_BASE_URL__
        : '',
    initialTarget: null,
    error: '',
  }));

  useEffect(() => {
    let alive = true;
    let targetSeq = 0;
    const mcpApp = new McpApp(
      {
        name: 'qiaomu-ai-rss',
        version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.1.0',
      },
      {},
    );
    const chatBridge = createAgyChatBridge(mcpApp);
    const rpc = mcpRemoteApi(mcpApp, RPC_METHODS, { toolName: 'host_rpc', maxConcurrent: 3 });
    const api = createReaderApi(rpc);

    const applyToolPayload = (payload) => {
      if (!alive || !payload || typeof payload !== 'object') return;
      const previewBaseUrl = typeof payload.previewBaseUrl === 'string' ? payload.previewBaseUrl : undefined;
      const channel = typeof payload.channel === 'string' && payload.channel.trim() ? payload.channel.trim() : undefined;
      const articleKey = typeof payload.articleKey === 'string' && payload.articleKey.trim() ? payload.articleKey.trim() : undefined;
      setState((prev) => ({
        ...prev,
        ...(previewBaseUrl ? { previewBaseUrl } : {}),
        ...(channel || articleKey ? { initialTarget: { channel, articleKey, nonce: ++targetSeq } } : {}),
      }));
    };

    mcpApp.onhostcontextchanged = (ctx) => {
      applyThemeContext(ctx);
    };

    mcpApp.ontoolresult = (result) => {
      applyToolPayload(result?.structuredContent);
    };

    mcpApp.ontoolinput = ({ arguments: args }) => {
      applyToolPayload(args);
    };

    mcpApp
      .connect()
      .then(() => {
        if (!alive) return;
        const ctx = mcpApp.getHostContext();
        applyThemeContext(ctx || { theme: 'light' });
        setState((prev) => ({
          ...prev,
          ready: true,
          api,
          chatBridge,
          error: '',
        }));
      })
      .catch((e) => {
        if (!alive) return;
        setState((prev) => ({
          ...prev,
          error: e?.message || String(e),
        }));
      });

    return () => {
      alive = false;
    };
  }, []);

  if (state.error) {
    return <p role="alert" className="qrs-agy-host-error">{state.error}</p>;
  }
  if (!state.ready) {
    return <div className="qrs-agy-host-status">正在加载 乔木 AI RSS…</div>;
  }
  return (
    <ReaderPanel
      api={state.api}
      chatBridge={state.chatBridge}
      previewBaseUrl={state.previewBaseUrl}
      initialTarget={state.initialTarget}
    />
  );
}

const mount = document.getElementById('app') || document.body;
createRoot(mount).render(<AgyRoot />);
