#!/usr/bin/env node
// Builds dist/demo: the web app with the recorded project in demo/, for any host that serves plain files.
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { build } from './build-web.mjs';

const OUT = 'dist/demo';
const REPOSITORY = 'https://github.com/hellokhairiabil/calltrail';

function replaceOnce(text, from, to) {
  if (text.split(from).length !== 2) throw new Error(`index.html should contain this once: ${from}`);
  return text.replace(from, to);
}

build();
rmSync(OUT, { recursive: true, force: true });
cpSync('dist/public', OUT, { recursive: true });
cpSync('demo', OUT, { recursive: true });

let html = readFileSync(`${OUT}/index.html`, 'utf8');
html = replaceOnce(html, '<title>calltrail</title>', '<title>calltrail demo</title>\n    <meta name="calltrail-recording" content="demo.json" />');
html = replaceOnce(html, '<span class="brand" translate="no">calltrail</span>', `<a class="brand" translate="no" href="${REPOSITORY}" title="calltrail on GitHub">calltrail</a>`);
writeFileSync(`${OUT}/index.html`, html);
console.log(`Built ${OUT}.`);
