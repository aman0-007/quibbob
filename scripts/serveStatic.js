import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';

const TYPES = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json'
};

/** A minimal static host that behaves like GitHub Pages: a sub-path, and 404 for the rest. */
export async function serveStatic(dir, { base = '/', port = 0 } = {}) {
    const root = path.resolve(dir);
    const server = http.createServer(async (req, res) => {
        const { pathname } = new URL(req.url, 'http://localhost');
        const relative = decodeURIComponent(pathname.startsWith(base) ? pathname.slice(base.length) : '\0');
        const file = path.join(root, relative.endsWith('/') || relative === '' ? `${relative}index.html` : relative);
        try {
            if (relative === '\0' || !file.startsWith(root)) throw new Error('outside');
            const body = await readFile(file);
            res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(body);
        } catch {
            res.writeHead(404).end('Not found');
        }
    });
    await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
    return {
        url: `http://localhost:${server.address().port}${base}`,
        stop: () => new Promise(resolve => {
            server.close(resolve);
            server.closeAllConnections();
        })
    };
}
