// Minimal static server used by the screenshot harness and for local play.
import { join, normalize } from 'node:path';

const ROOT = import.meta.dir;

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
};

export function startServer(port = 4173) {
  return Bun.serve({
    port,
    hostname: '127.0.0.1',
    async fetch(req) {
      const url = new URL(req.url);
      let path = decodeURIComponent(url.pathname);
      if (path.endsWith('/')) path += 'index.html';
      const resolved = normalize(join(ROOT, path));
      if (!resolved.startsWith(ROOT)) return new Response('forbidden', { status: 403 });
      const file = Bun.file(resolved);
      if (!(await file.exists())) return new Response('not found', { status: 404 });
      const ext = resolved.slice(resolved.lastIndexOf('.'));
      return new Response(file, {
        headers: {
          'content-type': MIME[ext] || 'application/octet-stream',
          'cache-control': 'no-store',
        },
      });
    },
  });
}

if (import.meta.main) {
  const port = Number(process.env.PORT || 4173);
  const server = startServer(port);
  console.log(`VoxelShift served at http://127.0.0.1:${server.port}/game/`);
}
