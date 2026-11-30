import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const DIST = path.join(ROOT, 'dist');
const pkg = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));

await mkdir(DIST, { recursive: true });

await build({
  entryPoints: [path.join(ROOT, 'src/agy/mcp-server.mjs')],
  outfile: path.join(DIST, 'mcp-server.mjs'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  external: ['node:*'],
  legalComments: 'eof',
  banner: {
    js: 'import { createRequire as __createRequire } from "node:module";\nconst require = __createRequire(import.meta.url);',
  },
});

const appBundle = await build({
  entryPoints: [path.join(ROOT, 'src/agy/app-entry.jsx')],
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: 'chrome120',
  minify: true,
  jsx: 'automatic',
  jsxImportSource: 'react',
  loader: { '.css': 'text' },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  legalComments: 'eof',
});

const safeScript = appBundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>乔木 AI RSS · Qiaomu AI RSS</title>
</head>
<body>
<div id="app"></div>
<script>${safeScript}</script>
</body>
</html>
`;

await writeFile(path.join(DIST, 'app.html'), html, 'utf8');
console.log(`Built ${pkg.name}@${pkg.version} -> dist/mcp-server.mjs + dist/app.html (${(Buffer.byteLength(html) / 1024 / 1024).toFixed(2)} MiB)`);
