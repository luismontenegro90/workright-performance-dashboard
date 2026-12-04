import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import worker from './dist/server/index.js';

const origin = 'http://127.0.0.1:8767';
const env = {
  GA4_READONLY_OAUTH: process.env.GA4_READONLY_OAUTH,
  GSC_READONLY_OAUTH: process.env.GSC_READONLY_OAUTH,
  GSC_APPROVED_QUERIES: await readFile(new URL('./config/search-console-reviewed-queries.json', import.meta.url), 'utf8')
};
createServer(async (request, response) => {
  if (request.headers.host !== '127.0.0.1:8767' || request.method !== 'GET') {
    response.writeHead(403).end();
    return;
  }
  try {
    const result = await worker.fetch(new Request(origin + request.url), env);
    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(Buffer.from(await result.arrayBuffer()));
  } catch {
    response.writeHead(500).end('Preview unavailable.');
  }
}).listen(8767, '127.0.0.1', () => console.log(origin + '/?view=1&tab=dashboard'));
