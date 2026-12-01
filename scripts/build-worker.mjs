import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};
const assets = {};
const files = ['index.html', ...(await readdir('dist/assets')).map(name => 'assets/' + name)];
for (const name of files) {
  const type = contentTypes[extname(name)];
  if (!type) throw new Error('Unsupported Worker asset: ' + name);
  assets['/' + name] = [type, await readFile('dist/' + name, 'utf8')];
}
const worker = await readFile('worker/index.mjs', 'utf8');
await mkdir('dist/server', { recursive: true });
await writeFile('dist/server/index.js', worker + '\nexport default createWorker(' + JSON.stringify(assets) + ');\n');
await writeFile('dist/server/wrangler.json', JSON.stringify({
  name: 'queuecheck',
  main: 'index.js',
  compatibility_date: '2025-04-01',
  d1_databases: [{ binding: 'DB', database_name: 'queuecheck', database_id: 'local-queuecheck', migrations_dir: 'drizzle' }],
}, null, 2) + '\n');
// The Sites publisher consumes Drizzle migrations alongside the Worker output.
await cp('drizzle', 'dist/server/drizzle', { recursive: true });
