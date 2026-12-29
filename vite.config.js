import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const page = path => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
    // Relative URLs let the same build run from any sub-path, including GitHub Pages.
    base: './',
    publicDir: 'static',
    build: {
        target: 'es2022',
        assetsInlineLimit: 0, // keeps the server's strict Content-Security-Policy happy
        rollupOptions: { input: { player: page('index.html'), host: page('host/index.html') } }
    }
});
