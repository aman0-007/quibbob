/**
 * Picks how this page talks to a game. The Node server marks its pages with
 * <meta name="qb-transport" content="server">; on static hosting the tag is absent
 * and the game runs peer to peer.
 */
export async function createTransport(role) {
    const mode = document.querySelector('meta[name="qb-transport"]')?.content;
    if (mode === 'server') {
        const { io } = await import('socket.io-client');
        const socket = io();
        return {
            mode: 'server',
            on: (event, handler) => socket.on(event, handler),
            emit: (event, data) => socket.emit(event, data),
            hangUp: () => {}
        };
    }
    if (role === 'host') return new (await import('./peerHost.js')).PeerHostTransport();
    return new (await import('./peerPlayer.js')).PeerPlayerTransport();
}
