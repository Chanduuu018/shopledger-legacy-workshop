import { createServer } from 'node:http';
import worker from '../dist/server/index.js';
import { createTestEnvironment } from './worker-fixture.mjs';

const url = 'http://127.0.0.1:4174';
const env = createTestEnvironment();
createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const init = { method: request.method, headers: request.headers, body };
  const result = await worker.fetch(new Request(url + request.url, init), env);
  response.writeHead(result.status, Object.fromEntries(result.headers));
  response.end(Buffer.from(await result.arrayBuffer()));
}).listen(4174, '127.0.0.1');
