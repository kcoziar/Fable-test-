#!/usr/bin/env node
// Turn a downloaded Firecrawl job export (one raw Amazon page per line) into compact records.
// Usage: node cli/ingest.mjs pages.jsonl out.jsonl
import fs from 'node:fs';
import readline from 'node:readline';
import { parseProductPage } from '../engine/parse.js';

const [, , input, output] = process.argv;
if (!input || !output) {
  console.error('Usage: node cli/ingest.mjs pages.jsonl out.jsonl');
  process.exit(1);
}

const out = fs.createWriteStream(output, { flags: 'a' });
const tally = { pages: 0, failed: 0, blocked: 0, noVideoData: 0 };
for await (const line of readline.createInterface({ input: fs.createReadStream(input), crlfDelay: Infinity })) {
  if (!line.trim()) continue;
  const row = JSON.parse(line);
  const asked = /\/dp\/([A-Z0-9]{10})/.exec(row.url || '')?.[1] || null;
  let html = null;
  try {
    const content = typeof row.content === 'string' ? JSON.parse(row.content) : row.content;
    html = content?.rawHtml || content?.data?.rawHtml || null;
  } catch { html = null; }
  if (!html) { tally.failed++; console.error('no page for', asked, row.error || ''); continue; }
  const page = parseProductPage(html);
  if (!page.title) { tally.blocked++; console.error('not a product page', asked, html.length); continue; }
  if (page.videoBadge == null && !page.row.length) tally.noVideoData++;
  tally.pages++;
  out.write(JSON.stringify({ asked, ...page, at: row.completed_at || null }) + '\n');
}
out.end();
console.log(tally);
