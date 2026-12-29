import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { createEngine } from '../src/core/engine.js';

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');

/** Pages are the static build plus one tag that switches the client to Socket.IO. */
function loadPage(file) {
    const full = path.join(DIST, file);
    if (!existsSync(full)) throw new Error('No build found. Run "npm run build" first.');
    return readFileSync(full, 'utf8').replace('<head>', '<head>\n    <meta name="qb-transport" content="server">');
}

function securityHeaders(pages) {
    // JSON-LD and other inline scripts are allowed by hash, nothing else.
    const hashes = pages.flatMap(html => [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
        .map(m => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`));
    const csp = [
        "default-src 'self'",
        `script-src 'self' ${[...new Set(hashes)].join(' ')}`.trim(),
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        "connect-src 'self' ws: wss:",
        "object-src 'none'",
        "base-uri 'none'",
        "frame-ancestors 'self'"
    ].join('; ');
    return (_req, res, next) => {
        res.set({
            'Content-Security-Policy': csp,
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'strict-origin-when-cross-origin'
        });
        next();
    };
}

export function createServer(engineOptions = {}) {
    const app = express();
    const server = http.createServer(app);
    const io = new Server(server, { maxHttpBufferSize: 256 * 1024, serveClient: false });
    const playerPage = loadPage('index.html');
    const hostPage = loadPage('host/index.html');

    app.disable('x-powered-by');
    app.use(securityHeaders([playerPage, hostPage]));
    app.get('/healthz', (_req, res) => res.json({ ok: true, games: engine.games.size }));
    app.get(['/', '/index.html'], (_req, res) => res.type('html').set('Cache-Control', 'no-cache').send(playerPage));
    app.get('/host', (req, res, next) => (req.path.endsWith('/') ? next() : res.redirect(301, '/host/')));
    app.get(['/host/', '/host/index.html'], (_req, res) => res.type('html').set('Cache-Control', 'no-cache').send(hostPage));
    app.use('/assets', express.static(path.join(DIST, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(DIST, { index: false, maxAge: '1h' }));
    app.use((_req, res) => res.status(404).type('text').send('Not found'));
    app.use((err, _req, res, next) => {
        console.error('HTTP error:', err);
        if (res.headersSent) return next(err);
        res.status(err.status || 500).json({ error: 'Internal server error' });
    });

    const engine = createEngine(io, engineOptions);
    return { app, server, io, engine };
}

function loadEnv() {
    try {
        process.loadEnvFile();
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
}

export function startServer(port = Number.parseInt(process.env.PORT, 10) || 3000) {
    const instance = createServer({ log: message => console.log(message) });
    const { server, io, engine } = instance;

    let stopping = false;
    const stop = signal => {
        if (stopping) return;
        stopping = true;
        console.log(`Received ${signal}, shutting down...`);
        engine.shutdown();
        io.close(() => process.exit(0)); // also closes the HTTP server
        setTimeout(() => process.exit(1), 5000).unref();
    };
    process.once('SIGINT', () => stop('SIGINT'));
    process.once('SIGTERM', () => stop('SIGTERM'));
    server.on('error', err => {
        console.error('Server error:', err.message);
        process.exit(1);
    });
    server.listen(port, '0.0.0.0', () => {
        console.log(`Quibbob is running.\n  Players: http://localhost:${port}/\n  Host:    http://localhost:${port}/host/`);
    });
    return instance;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try {
        loadEnv();
        startServer();
    } catch (err) {
        console.error(err.message);
        process.exit(1);
    }
}
