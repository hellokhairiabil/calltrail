#!/usr/bin/env node
// Usage: npm run build && node scripts/record-demo.mjs <project>
// Records a project into demo/demo.json by asking a real calltrail server for everything the app can ask for.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { analyze } from '../dist/features/analyzer/index.js';
import { startServer } from '../dist/features/server/index.js';

const project = process.argv[2];
if (!project) throw new Error('Usage: node scripts/record-demo.mjs <project>');

const server = await startServer({ graph: analyze(resolve(project)), webRoot: 'dist/public', port: 0, host: '127.0.0.1' });
const get = async (path) => {
  const response = await fetch(`${server.url}${path}`);
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response.json();
};
const graph = await get('/api/graph');
const sources = {};
for (const { id } of graph.symbols) sources[id] = (await get(`/api/source?id=${encodeURIComponent(id)}`)).code;
await server.close();

mkdirSync('demo', { recursive: true });
writeFileSync('demo/demo.json', JSON.stringify({ graph, sources }));
console.log(`Recorded ${graph.symbols.length} symbols of ${graph.root}.`);
