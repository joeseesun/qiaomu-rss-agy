import { shareRequests } from '../client/request-cache.js';

export function installSafeStorageShim() {
  for (const key of ['localStorage', 'sessionStorage']) {
    let broken = false;
    try {
      const s = globalThis[key];
      const probe = '__agy_probe__';
      s.setItem(probe, '1');
      s.removeItem(probe);
    } catch {
      broken = true;
    }
    if (!broken) continue;
    const mem = new Map();
    const shim = {
      get length() { return mem.size; },
      clear() { mem.clear(); },
      getItem(k) { return mem.has(String(k)) ? mem.get(String(k)) : null; },
      key(i) { return Array.from(mem.keys())[i] ?? null; },
      removeItem(k) { mem.delete(String(k)); },
      setItem(k, v) { mem.set(String(k), String(v)); },
    };
    try {
      Object.defineProperty(globalThis, key, { value: shim, configurable: true });
    } catch {
      // Ignore if host locks global storage descriptor
    }
  }
}

export function createConcurrencyQueue(maxConcurrent = 3) {
  let active = 0;
  const waiting = [];
  const next = () => {
    while (active < maxConcurrent && waiting.length > 0) {
      const task = waiting.shift();
      active += 1;
      Promise.resolve()
        .then(task.fn)
        .then(
          (res) => {
            active -= 1;
            next();
            task.resolve(res);
          },
          (err) => {
            active -= 1;
            next();
            task.reject(err);
          },
        );
    }
  };
  return (fn) =>
    new Promise((resolve, reject) => {
      waiting.push({ fn, resolve, reject });
      next();
    });
}

export function mcpRemoteApi(app, methods, { toolName = 'host_rpc', maxConcurrent = 3 } = {}) {
  const enqueue = createConcurrencyQueue(maxConcurrent);
  return Object.fromEntries(
    methods.map((method) => [
      method,
      (...args) =>
        enqueue(async () => {
          const result = await app.callServerTool({
            name: toolName,
            arguments: { method, args },
          });
          if (result?.isError) {
            const msg = result.content?.[0]?.text || `Host operation failed: ${method}`;
            throw new Error(msg);
          }
          const payload = result?.structuredContent;
          if (payload?.ok === true) return payload.value;
          const errMsg =
            typeof payload?.error === 'string'
              ? payload.error
              : payload?.error?.message || `Host operation failed: ${method}`;
          throw new Error(errMsg);
        }),
    ]),
  );
}

const SHARED_READS = new Set([
  'getCollectionSettings',
  'listCollectionJobs',
  'collectionSnapshot',
  'listChannels',
  'listEntries',
  'getArticle',
  'getArticleVersions',
  'searchPodcastShows',
  'listPodcastEpisodes',
  'listSubscriptions',
  'getSettings',
]);

export const RPC_METHODS = [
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
];

export function createReaderApi(rpc) {
  return shareRequests({
    getCollectionSettings: (params) => rpc.getCollectionSettings(params),
    configureCollection: (params) => rpc.configureCollection(params),
    submitCollection: (params) => rpc.submitCollection(params),
    listCollectionJobs: (params) => rpc.listCollectionJobs(params),
    collectionSnapshot: (params) => rpc.collectionSnapshot(params),
    acknowledgeCollection: (params) => rpc.acknowledgeCollection(params),
    openCollectionResult: (params) => rpc.openCollectionResult(params),
    prepareChat: (params) => rpc.prepareChat(params),
    setReadingContext: (params) => rpc.setReadingContext(params),
    listChannels: () => rpc.listChannels(),
    listEntries: (params) => rpc.listEntries(params),
    searchArticles: (params) => rpc.searchArticles(params),
    getArticle: (key) => rpc.getArticle({ key, cachedVersions: true }),
    getArticleVersions: (key, kind) => rpc.getArticleVersions({ key, kind }),
    getVersionContent: (key) => rpc.getVersionContent({ key }),
    searchPodcastShows: (query) => rpc.searchPodcastShows({ query }),
    listPodcastEpisodes: (show, page) => rpc.listPodcastEpisodes({ show, page }),
    importPodcastTranscript: (show, episode) => rpc.importPodcastTranscript({ show, episode }),
    generateVersion: (key, kind) => rpc.generateVersion({ key, kind }),
    refresh: (channel) => rpc.refresh({ channel }),
    addSubscription: (params) => rpc.addSubscription(params),
    removeSubscription: (id) => rpc.removeSubscription({ id }),
    listSubscriptions: () => rpc.listSubscriptions(),
    updateSubscription: (params) => rpc.updateSubscription(params),
    opmlPreview: (params) => rpc.opmlPreview(params),
    opmlImport: (xml, urls) => rpc.opmlImport({ xml, urls }),
    opmlExport: () => rpc.opmlExport(),
    setRead: (keys, read) => rpc.setRead({ keys, read }),
    setFavorite: (key, favorite) => rpc.setFavorite({ key, favorite }),
    getSettings: () => rpc.getSettings(),
    saveSettings: (patch) => rpc.saveSettings({ patch }),
  }, SHARED_READS);
}
