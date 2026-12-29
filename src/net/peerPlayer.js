/**
 * Player side of a serverless game. There is nothing to connect to until the player
 * enters a PIN, so `playerJoinGame` and `playerReconnect` dial the host on demand.
 */
import { Emitter } from './emitter.js';
import { DEAD_MS, PING_MS, loadPeer, parseFrame, peerIdFor, peerOptions, tabChannelFor } from './peerConfig.js';

const TAB_TIMEOUT_MS = 300;
// A WebRTC handshake can stall, so a slow first attempt is dropped and tried again.
const DIAL_TIMEOUTS_MS = [8000, 15000];
const GIVE_UP_MS = 90000;

const ERRORS = {
    'peer-unavailable': 'No game found with that PIN. Check the big screen.',
    timeout: "Couldn't reach the host. Try the same Wi-Fi as the big screen.",
    network: "Couldn't reach the matchmaking service. Check your connection."
};

export class PeerPlayerTransport extends Emitter {
    mode = 'peer';
    #link = null;
    #peer = null;
    #dialing = false;
    #lostAt = 0;
    #retryTimer = null;

    constructor() {
        super();
        window.addEventListener('pagehide', () => {
            this.#link?.close();
            this.#peer?.destroy();
        });
        window.addEventListener('pageshow', e => e.persisted && location.reload());
        setTimeout(() => this.dispatch('connect'));
    }

    async emit(event, data) {
        if (event !== 'playerJoinGame' && event !== 'playerReconnect') {
            this.#link?.send(event, data);
            return;
        }
        const errorEvent = event === 'playerJoinGame' ? 'joinError' : 'playerReconnectError';
        if (this.#dialing) return;
        this.#dialing = true;
        try {
            if (this.#link?.pin !== data.pin) {
                this.#link?.close();
                this.#link = null;
                const link = await this.#dial(String(data.pin));
                link.pin = data.pin;
                this.#link = link;
            }
            this.#lostAt = 0;
            this.#link.send(event, data);
        } catch (err) {
            // While recovering a dropped game, a missing host may simply be reloading.
            if (event === 'playerReconnect' && Date.now() - (this.#lostAt ||= Date.now()) < GIVE_UP_MS) this.#retry(2500);
            else {
                this.#lostAt = 0;
                this.dispatch(errorEvent, { message: ERRORS[err.message] ?? ERRORS.network });
            }
        } finally {
            this.#dialing = false;
        }
    }

    /** Drops the current link, for example after leaving a game. */
    hangUp() {
        clearTimeout(this.#retryTimer);
        this.#lostAt = 0;
        const link = this.#link;
        this.#link = null;
        // Give the farewell message a moment to leave.
        setTimeout(() => link?.close(), 200);
    }

    #retry(delay) {
        clearTimeout(this.#retryTimer);
        this.#retryTimer = setTimeout(() => this.dispatch('connect'), delay);
    }

    #lost(link) {
        if (this.#link !== link) return;
        this.#link = null;
        this.#lostAt = Date.now();
        this.dispatch('disconnect');
        this.#retry(800);
    }

    async #dial(pin) {
        const tab = await this.#dialTab(pin);
        if (tab) return tab;
        const last = DIAL_TIMEOUTS_MS.length - 1;
        for (const timeout of DIAL_TIMEOUTS_MS.slice(0, last)) {
            try {
                return await this.#dialPeer(pin, timeout);
            } catch (err) {
                if (err.message !== 'timeout') throw err;
            }
        }
        return this.#dialPeer(pin, DIAL_TIMEOUTS_MS[last]);
    }

    #dialTab(pin) {
        if (typeof BroadcastChannel === 'undefined') return null;
        return new Promise(resolve => {
            const id = Math.random().toString(36).slice(2);
            const channel = new BroadcastChannel(tabChannelFor(pin));
            let link = null;
            const timer = setTimeout(() => {
                channel.close();
                resolve(null);
            }, TAB_TIMEOUT_MS);
            channel.onmessage = ({ data }) => {
                if (data?.type === 'host-up' && link) return this.#lost(link);
                if (data?.to !== id) return;
                if (data.type === 'welcome' && !link) {
                    clearTimeout(timer);
                    link = {
                        send: (event, payload) => channel.postMessage({ type: 'frame', from: id, frame: { e: event, a: [payload] } }),
                        close: () => {
                            channel.postMessage({ type: 'bye', from: id });
                            channel.close();
                        }
                    };
                    resolve(link);
                } else if (data.type === 'frame') {
                    const frame = parseFrame(data.frame);
                    if (frame) this.dispatch(frame.event, ...frame.args);
                }
            };
            channel.postMessage({ type: 'hello', from: id });
        });
    }

    async #dialPeer(pin, timeout) {
        const Peer = await loadPeer();
        this.#peer?.destroy();
        const peer = new Peer(peerOptions());
        this.#peer = peer;
        return new Promise((resolve, reject) => {
            let link = null;
            let heartbeat = null;
            const timer = setTimeout(() => fail('timeout'), timeout);
            const fail = reason => {
                clearTimeout(timer);
                clearInterval(heartbeat);
                peer.destroy();
                if (link) this.#lost(link);
                else reject(new Error(reason));
            };
            // Once linked, losing the broker no longer matters.
            peer.on('error', err => !link && fail(err.type === 'peer-unavailable' ? err.type : 'network'));
            peer.on('open', () => {
                const conn = peer.connect(peerIdFor(pin), { reliable: true, serialization: 'json' });
                let lastSeen = Date.now();
                conn.on('data', raw => {
                    lastSeen = Date.now();
                    const frame = parseFrame(raw);
                    if (!frame || frame.event === 'pong') return;
                    if (frame.event !== 'welcome') return this.dispatch(frame.event, ...frame.args);
                    if (link) return;
                    clearTimeout(timer);
                    link = {
                        send: (event, payload) => conn.open && conn.send({ e: event, a: [payload] }),
                        close: () => {
                            clearInterval(heartbeat);
                            conn.close();
                            peer.destroy();
                        }
                    };
                    heartbeat = setInterval(() => {
                        if (Date.now() - lastSeen > DEAD_MS) fail('timeout');
                        else link.send('ping');
                    }, PING_MS);
                    resolve(link);
                });
                conn.on('close', () => fail('timeout'));
                conn.on('error', () => fail('timeout'));
            });
        });
    }
}
