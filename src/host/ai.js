/**
 * AI 伴读 (reading assist): Qiaomu-published Chinese translations and rewrites
 * load natively in RssService. When no published version exists, Antigravity
 * users can click「发给 Agent」so the active Antigravity model translates,
 * rewrites, or discusses the article directly in conversation.
 */

const AGY_COMPANION_HINT = '当前未配置独立生成模型，请点击「发给 Agent」由 Antigravity 模型直接伴读/翻译/改写。';

export async function generateTranslation() {
  throw new Error(AGY_COMPANION_HINT);
}

export async function generateRewrite() {
  throw new Error(AGY_COMPANION_HINT);
}

export async function answerArticleQuestion() {
  throw new Error(AGY_COMPANION_HINT);
}

/** Serialize one generation per article at a time. */
export function createGenerationGuard() {
  const inflight = new Map();
  return function guard(key, kind, run) {
    const token = `${key}#${kind}`;
    const existing = inflight.get(token);
    if (existing) return existing;
    const promise = run().finally(() => inflight.delete(token));
    inflight.set(token, promise);
    return promise;
  };
}
