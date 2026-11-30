import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';

const MAX_HTML_BYTES = 9.5 * 1024 * 1024;
const plugin = JSON.parse(await readFile('plugin.json', 'utf8'));
const mcpConfig = JSON.parse(await readFile('mcp_config.json', 'utf8'));

assert.equal(plugin.name, 'qiaomu-ai-rss');
assert.equal(plugin.license, 'GPL-3.0-only');
assert.ok(plugin.logo);
await readFile(plugin.logo, 'utf8');
assert.ok(mcpConfig?.mcpServers?.app?.command === 'node');

const serverText = await readFile('dist/mcp-server.mjs', 'utf8');
assert.ok(serverText.length > 0);
assert.ok(!/@deepseek-ai\//.test(serverText), 'dist/mcp-server.mjs must not import @deepseek-ai/*');
assert.ok(!/from\s+['"](?!node:)[^'"]+['"]/.test(serverText), 'dist/mcp-server.mjs must only import node:* built-ins');

const appStat = await stat('dist/app.html');
assert.ok(appStat.size > 0 && appStat.size < MAX_HTML_BYTES, `dist/app.html size ${appStat.size} must be < ${MAX_HTML_BYTES}`);

const htmlText = await readFile('dist/app.html', 'utf8');
assert.ok(!/@deepseek-ai\//.test(htmlText), 'dist/app.html must not contain @deepseek-ai references');
assert.ok(!/dshDesktop/.test(htmlText), 'dist/app.html must not reference dshDesktop');

for (const required of [
  'LICENSE',
  'THIRD_PARTY_NOTICES.md',
  'README.md',
  'skills/qiaomu-ai-rss/SKILL.md',
  'rules/AGENTS.md',
]) {
  assert.ok((await readFile(required, 'utf8')).length > 0, `Missing ${required}`);
}

console.log(`Verified ${plugin.name}@${plugin.version} (app.html ${(appStat.size / 1024 / 1024).toFixed(2)} MiB)`);
