function resolvePreviewBase(previewBaseUrl) {
  if (typeof previewBaseUrl === 'string' && previewBaseUrl) return previewBaseUrl;
  return typeof globalThis.__QRS_PREVIEW_BASE_URL__ === 'string'
    ? globalThis.__QRS_PREVIEW_BASE_URL__
    : '';
}

function proxyWithRoute(url, previewBaseUrl, route) {
  const base = resolvePreviewBase(previewBaseUrl);
  if (!base || typeof url !== 'string') return url;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return url;
  return `${base.replace(/\/+$/, '')}/${route}?url=${encodeURIComponent(trimmed)}`;
}

/** Rewrite external http(s) image URLs to the local token-authenticated preview proxy. */
export function proxyImageUrl(url, previewBaseUrl) {
  return proxyWithRoute(url, previewBaseUrl, 'img');
}

/** Rewrite external http(s) audio/video URLs to the local token-authenticated streaming proxy. */
export function proxyMediaUrl(url, previewBaseUrl) {
  return proxyWithRoute(url, previewBaseUrl, 'media');
}

/** Rewrite `<img src="http...">`, `<audio src="http...">`, and `<source src="http...">` inside sanitized article HTML. */
export function rewriteHtmlImages(html, previewBaseUrl) {
  const base = resolvePreviewBase(previewBaseUrl);
  if (!base || typeof html !== 'string' || html === '') return html;
  return html
    .replace(/<img\b([^>]*?)\ssrc=(["'])(https?:\/\/[^"']+)\2([^>]*)>/gi, (_match, before, quote, src, after) => {
      const decoded = src.replace(/&amp;/g, '&');
      const proxied = proxyImageUrl(decoded, base);
      return `<img${before} src=${quote}${proxied}${quote}${after}>`;
    })
    .replace(/<(audio|source)\b([^>]*?)\ssrc=(["'])(https?:\/\/[^"']+)\3([^>]*)>/gi, (_match, tag, before, quote, src, after) => {
      const decoded = src.replace(/&amp;/g, '&');
      const proxied = proxyMediaUrl(decoded, base);
      return `<${tag}${before} src=${quote}${proxied}${quote}${after}>`;
    });
}
