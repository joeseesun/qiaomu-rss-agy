import { randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { Readable } from 'node:stream';

const DEFAULT_TIMEOUT_MS = 10_000;
const MEDIA_CONNECT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
]);

function parseIpv4(ip) {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : -1));
  if (nums.some((n) => n < 0 || n > 255)) return null;
  return nums;
}

function isBlockedIpv4(ip, { allowFakeIp = false } = {}) {
  const nums = parseIpv4(ip);
  if (!nums) return true;
  const [a, b, c] = nums;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  // Local TUN proxies (Clash / Surge / Mihomo / Sing-box) resolve public domains to 198.18.0.0/15 Fake-IP.
  if (a === 198 && (b === 18 || b === 19)) return !allowFakeIp;
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved/broadcast
  return false;
}

function expandIpv6Groups(rawIp) {
  const zoneIdx = rawIp.indexOf('%');
  const ip = (zoneIdx === -1 ? rawIp : rawIp.slice(0, zoneIdx)).toLowerCase();
  const halves = ip.split('::');
  if (halves.length > 2) return null;

  const parseSide = (side) => {
    if (!side) return [];
    const tokens = side.split(':');
    const out = [];
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (tok.includes('.')) {
        if (i !== tokens.length - 1) return null;
        const v4 = parseIpv4(tok);
        if (!v4) return null;
        out.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(tok)) return null;
        out.push(parseInt(tok, 16));
      }
    }
    return out;
  };

  if (halves.length === 1) {
    const groups = parseSide(halves[0]);
    return groups && groups.length === 8 ? groups : null;
  }
  const left = parseSide(halves[0]);
  const right = parseSide(halves[1]);
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array(missing).fill(0), ...right];
}

export function isBlockedIp(ip, { allowFakeIp = false } = {}) {
  const clean = String(ip || '').trim().replace(/^\[|\]$/g, '');
  const kind = isIP(clean);
  if (kind === 4) return isBlockedIpv4(clean, { allowFakeIp });
  if (kind !== 6) return true;
  const g = expandIpv6Groups(clean);
  if (!g) return true;

  // ::/128 (unspecified) and ::1/128 (loopback)
  if (g.slice(0, 7).every((x) => x === 0) && (g[7] === 0 || g[7] === 1)) return true;
  // ::ffff:0:0/96 (IPv4-mapped IPv6)
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) {
    const v4 = `${(g[6] >> 8) & 0xff}.${g[6] & 0xff}.${(g[7] >> 8) & 0xff}.${g[7] & 0xff}`;
    return isBlockedIpv4(v4, { allowFakeIp });
  }
  // 64:ff9b::/96 (NAT64)
  if (g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) return true;
  // 100::/64 (discard)
  if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true;
  // 2001::/32 (Teredo), 2001:2::/48 (benchmarking), 2001:db8::/32 (doc)
  if (g[0] === 0x2001 && (g[1] === 0 || g[1] === 0x0db8 || (g[1] === 2 && g[2] === 0))) return true;
  // fc00::/7 (Unique Local Address)
  if ((g[0] & 0xfe00) === 0xfc00) return true;
  // fe80::/10 (Link-Local) and fec0::/10 (Site-Local)
  if ((g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0) return true;
  // ff00::/8 (Multicast)
  if ((g[0] & 0xff00) === 0xff00) return true;
  return false;
}

export function isBlockedHostname(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  if (!host) return true;
  if (BLOCKED_HOSTNAMES.has(host)) return true;
  if (host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return true;
  const unwrapped = host.replace(/^\[|\]$/g, '');
  if (isIP(unwrapped)) return isBlockedIp(unwrapped);
  return false;
}

async function assertSafeTargetUrl(rawUrl, lookupImpl = lookup) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || ''));
  } catch {
    throw Object.assign(new Error('Invalid image URL'), { statusCode: 400 });
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw Object.assign(new Error('Only http/https image URLs are allowed'), { statusCode: 403 });
  }
  if (parsed.username || parsed.password) {
    throw Object.assign(new Error('Embedded URL credentials are not allowed'), { statusCode: 403 });
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw Object.assign(new Error('Blocked host'), { statusCode: 403 });
  }
  const unwrapped = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!isIP(unwrapped)) {
    let records;
    try {
      records = await lookupImpl(unwrapped, { all: true });
    } catch {
      throw Object.assign(new Error('Failed to resolve host'), { statusCode: 502 });
    }
    if (!Array.isArray(records) || records.length === 0) {
      throw Object.assign(new Error('No DNS records for host'), { statusCode: 502 });
    }
    for (const record of records) {
      if (isBlockedIp(record.address, { allowFakeIp: true })) {
        throw Object.assign(new Error('Blocked private or loopback IP'), { statusCode: 403 });
      }
    }
  }
  return parsed;
}

function isAllowedContentType(contentType) {
  const mime = String(contentType || '').split(';')[0].trim().toLowerCase();
  if (!mime) return true;
  if (mime.startsWith('image/')) return true;
  if (mime === 'application/octet-stream' || mime === 'binary/octet-stream') return true;
  return false;
}

function isAllowedMediaContentType(contentType) {
  const mime = String(contentType || '').split(';')[0].trim().toLowerCase();
  if (!mime) return true;
  if (mime.startsWith('audio/') || mime.startsWith('video/')) return true;
  if (
    mime === 'application/octet-stream' ||
    mime === 'binary/octet-stream' ||
    mime === 'application/ogg' ||
    mime === 'application/vnd.apple.mpegurl'
  ) {
    return true;
  }
  return false;
}

async function readResponseWithCap(response, maxBytes) {
  const declared = Number(response.headers.get('content-length') || '0');
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel?.().catch(() => {});
    throw Object.assign(new Error('Image exceeds 5 MB limit'), { statusCode: 413 });
  }
  if (!response.body) {
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.byteLength > maxBytes) {
      throw Object.assign(new Error('Image exceeds 5 MB limit'), { statusCode: 413 });
    }
    return buf;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw Object.assign(new Error('Image exceeds 5 MB limit'), { statusCode: 413 });
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

export async function fetchProxiedImage(rawUrl, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const lookupImpl = options.lookupImpl ?? lookup;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const deadline = AbortSignal.timeout(timeoutMs);

  let current = await assertSafeTargetUrl(rawUrl, lookupImpl);
  let response;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    try {
      response = await fetchImpl(current.href, {
        method: 'GET',
        redirect: 'manual',
        signal: deadline,
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        },
      });
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError' || deadline.aborted) {
        throw Object.assign(new Error('Upstream image request timed out'), { statusCode: 504 });
      }
      throw Object.assign(new Error(`Upstream fetch failed: ${error?.message || String(error)}`), { statusCode: 502 });
    }
    if (response.status >= 300 && response.status < 400) {
      const loc = response.headers.get('location');
      await response.body?.cancel?.().catch(() => {});
      if (!loc) {
        throw Object.assign(new Error('Redirect without Location'), { statusCode: 502 });
      }
      if (hop === MAX_REDIRECTS) {
        throw Object.assign(new Error('Too many redirects'), { statusCode: 502 });
      }
      current = await assertSafeTargetUrl(new URL(loc, current).href, lookupImpl);
      continue;
    }
    break;
  }

  if (!response.ok) {
    await response.body?.cancel?.().catch(() => {});
    throw Object.assign(new Error(`Upstream returned HTTP ${response.status}`), { statusCode: 502 });
  }
  const contentType = response.headers.get('content-type') || 'application/octet-stream';
  if (!isAllowedContentType(contentType)) {
    await response.body?.cancel?.().catch(() => {});
    throw Object.assign(new Error(`Unsupported content-type: ${contentType}`), { statusCode: 415 });
  }
  const body = await readResponseWithCap(response, maxBytes);
  return { contentType, body };
}

export async function openProxiedMediaStream(rawUrl, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const lookupImpl = options.lookupImpl ?? lookup;
  const timeoutMs = options.mediaTimeoutMs ?? options.timeoutMs ?? MEDIA_CONNECT_TIMEOUT_MS;
  const method = options.method === 'HEAD' ? 'HEAD' : 'GET';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(Object.assign(new Error('Timed out'), { name: 'TimeoutError' })), timeoutMs);
  const cleanupConnectTimer = () => clearTimeout(timer);

  try {
    let current = await assertSafeTargetUrl(rawUrl, lookupImpl);
    let response;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const headers = {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: 'audio/*,video/*,*/*;q=0.8',
      };
      if (typeof options.range === 'string' && options.range.trim()) {
        headers.Range = options.range.trim();
      }
      if (typeof options.ifRange === 'string' && options.ifRange.trim()) {
        headers['If-Range'] = options.ifRange.trim();
      }
      try {
        response = await fetchImpl(current.href, {
          method,
          redirect: 'manual',
          signal: controller.signal,
          headers,
        });
      } catch (error) {
        if (error?.name === 'TimeoutError' || error?.name === 'AbortError' || controller.signal.aborted) {
          throw Object.assign(new Error('Upstream media request timed out'), { statusCode: 504 });
        }
        throw Object.assign(new Error(`Upstream media fetch failed: ${error?.message || String(error)}`), { statusCode: 502 });
      }
      if (response.status >= 300 && response.status < 400) {
        const loc = response.headers.get('location');
        await response.body?.cancel?.().catch(() => {});
        if (!loc) {
          throw Object.assign(new Error('Redirect without Location'), { statusCode: 502 });
        }
        if (hop === MAX_REDIRECTS) {
          throw Object.assign(new Error('Too many redirects'), { statusCode: 502 });
        }
        current = await assertSafeTargetUrl(new URL(loc, current).href, lookupImpl);
        continue;
      }
      break;
    }

    cleanupConnectTimer();
    if (!response.ok && response.status !== 206) {
      await response.body?.cancel?.().catch(() => {});
      const statusCode = response.status === 416 ? 416 : 502;
      throw Object.assign(new Error(`Upstream media returned HTTP ${response.status}`), { statusCode });
    }
    const contentType = response.headers.get('content-type') || 'application/octet-stream';
    if (!isAllowedMediaContentType(contentType)) {
      await response.body?.cancel?.().catch(() => {});
      throw Object.assign(new Error(`Unsupported media content-type: ${contentType}`), { statusCode: 415 });
    }
    return { response, contentType, controller };
  } catch (error) {
    cleanupConnectTimer();
    throw error;
  }
}

export async function startPreviewServer(options = {}) {
  const token = randomBytes(24).toString('hex');
  const server = createServer(async (req, res) => {
    const address = server.address();
    const expectedHost = `127.0.0.1:${address.port}`;
    if (req.headers.host !== expectedHost || (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.writeHead(403).end();
      return;
    }
    let reqUrl;
    try {
      reqUrl = new URL(req.url || '/', `http://${expectedHost}`);
    } catch {
      res.writeHead(400).end();
      return;
    }
    const isImg = reqUrl.pathname === `/${token}/img`;
    const isMedia = reqUrl.pathname === `/${token}/media`;
    if (!isImg && !isMedia) {
      res.writeHead(403).end();
      return;
    }
    const targetUrl = reqUrl.searchParams.get('url');
    if (!targetUrl) {
      res.writeHead(400).end('Missing url parameter');
      return;
    }
    if (isMedia) {
      try {
        const { response, contentType, controller } = await openProxiedMediaStream(targetUrl, {
          ...options,
          method: req.method,
          range: req.headers.range,
          ifRange: req.headers['if-range'],
        });
        const outHeaders = {
          'Content-Type': contentType,
          'Cache-Control': 'private, max-age=300',
          'X-Content-Type-Options': 'nosniff',
          'Cross-Origin-Resource-Policy': 'cross-origin',
        };
        for (const h of ['content-length', 'content-range', 'accept-ranges']) {
          const val = response.headers.get(h);
          if (val) outHeaders[h.replace(/(^|-)[a-z]/g, (m) => m.toUpperCase())] = val;
        }
        if (!outHeaders['Accept-Ranges']) {
          outHeaders['Accept-Ranges'] = 'bytes';
        }
        res.writeHead(response.status, outHeaders);
        if (req.method === 'HEAD' || !response.body) {
          await response.body?.cancel?.().catch(() => {});
          res.end();
          return;
        }
        const stream = Readable.fromWeb(response.body);
        res.on('close', () => {
          controller.abort();
          stream.destroy();
        });
        stream.on('error', () => {
          if (!res.writableEnded) res.destroy();
        });
        stream.pipe(res);
      } catch (error) {
        if (!res.headersSent) {
          const status = Number(error?.statusCode) || 502;
          res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end(error?.message || 'Media proxy error');
        } else {
          res.destroy();
        }
      }
      return;
    }
    try {
      const { contentType, body } = await fetchProxiedImage(targetUrl, options);
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': String(body.byteLength),
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cross-Origin-Resource-Policy': 'cross-origin',
      });
      if (req.method === 'HEAD') res.end();
      else res.end(body);
    } catch (error) {
      const status = Number(error?.statusCode) || 502;
      res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(error?.message || 'Proxy error');
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const baseUrl = `${origin}/${token}`;
  const close = async () => {
    server.closeAllConnections?.();
    if (server.listening) {
      await new Promise((resolve) => server.close(resolve));
    }
  };

  return { token, port, origin, baseUrl, close };
}
