const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const gameManager = require('./gameManager');

function createServer(managerOptions = {}) {
    const app = express();
    const server = http.createServer(app);
    const io = new Server(server, {
        maxHttpBufferSize: 256 * 1024
    });

    // Route 1: Serve the Player UI at the root domain (e.g., localhost:3000)
    app.use('/', express.static(path.join(__dirname, 'public/player')));

    // Route 2: Serve the Host UI at /host (e.g., localhost:3000/host)
    app.use('/host', express.static(path.join(__dirname, 'public/host')));

    // Route 3: Serve shared assets (sound, haptics, effects)
    app.use('/shared', express.static(path.join(__dirname, 'public/shared')));

    // Express error handler
    app.use((err, req, res, _next) => {
        console.error('HTTP error:', err);
        if (res.headersSent) return;
        res.status(err.status || 500).json({ error: 'Internal server error' });
    });

    const manager = gameManager(io, managerOptions);

    return { app, server, io, manager };
}

function startServer() {
    const { server, io, manager } = createServer();
    const PORT = Number.parseInt(process.env.PORT, 10) || 3000;

    let shuttingDown = false;
    const shutdown = (signal) => {
        if (shuttingDown) return;
        shuttingDown = true;
        console.log(`Received ${signal}, shutting down server...`);
        manager.shutdown();
        io.close(() => {
            server.close(() => {
                process.exit(0);
            });
        });
        setTimeout(() => process.exit(1), 5000).unref();
    };

    process.once('SIGINT', () => shutdown('SIGINT'));
    process.once('SIGTERM', () => shutdown('SIGTERM'));

    server.on('error', (err) => {
        console.error('Server error:', err);
        manager.shutdown();
        process.exit(1);
    });

    server.listen(PORT, '0.0.0.0', () => {
        console.log(`BrainBurst server running!`);
        console.log(`Players join at: http://localhost:${PORT}`);
        console.log(`Host screen at:  http://localhost:${PORT}/host`);
    });

    return { server, io, manager };
}

if (require.main === module) {
    startServer();
}

module.exports = { createServer, startServer };