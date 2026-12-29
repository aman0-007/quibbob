/**
 * Peer-to-peer settings. By default the public PeerJS broker introduces devices to
 * each other; game traffic then flows directly between them. Point the VITE_PEER_*
 * variables at your own PeerServer to avoid the shared one.
 */
const env = import.meta.env ?? {};
const NAMESPACE = 'quibbob-v1';

export const PIN_DIGITS = 6;
export const PING_MS = 4000;
export const DEAD_MS = 14000;

export const peerIdFor = pin => `${NAMESPACE}-${pin}`;
export const tabChannelFor = pin => `${NAMESPACE}:${pin}`;

export function peerOptions() {
    if (!env.VITE_PEER_HOST) return { debug: 0 };
    return {
        debug: 0,
        host: env.VITE_PEER_HOST,
        port: Number(env.VITE_PEER_PORT || 443),
        path: env.VITE_PEER_PATH || '/',
        secure: env.VITE_PEER_SECURE !== 'false'
    };
}

export const loadPeer = async () => (await import('peerjs')).Peer;

/** Remote peers can send anything, so only well-formed frames get through. */
export function parseFrame(frame) {
    if (!frame || typeof frame !== 'object' || typeof frame.e !== 'string') return null;
    return { event: frame.e, args: Array.isArray(frame.a) ? frame.a : [] };
}
