/** Rewrite external http(s) image URLs to the local token-authenticated preview proxy. */
export function proxyImageUrl(url, previewBaseUrl) {
  if (!previewBaseUrl || typeof url !== 'string') return url;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return url;
  return `${previewBaseUrl.replace(/\/+$/, '')}/img?url=${encodeURIComponent(trimmed)}`;
}

/** Rewrite `<img src="http...">` attributes inside sanitized article HTML. */
export function rewriteHtmlImages(html, previewBaseUrl) {
  if (!previewBaseUrl || typeof html !== 'string' || html === '') return html;
  return html.replace(/<img\b([^>]*?)\ssrc=(["'])(https?:\/\/[^"']+)\2([^>]*)>/gi, (_match, before, quote, src, after) => {
    const decoded = src.replace(/&amp;/g, '&');
    const proxied = proxyImageUrl(decoded, previewBaseUrl);
    return `<img${before} src=${quote}${proxied}${quote}${after}>`;
  });
}
