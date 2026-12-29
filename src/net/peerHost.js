/**
 * Host side of a serverless game: this tab runs the engine, and players connect to it
 * over WebRTC (other devices) or BroadcastChannel (other tabs of the same browser).
 */
import { createEngine } from '../core/engine.js';
import { Emitter } from './emitter.js';
import { Hub } from './hub.js';
import { DEAD_MS, PIN_DIGITS, PING_MS, loadPeer, parseFrame, peerIdFor, peerOptions, tabChannelFor } from './peerConfig.js';

const SNAPSHOT_KEY = 'qb_host_snapshot';
const RETRY_MS = [1000, 2000, 4000, 8000, 15000];

export class PeerHostTransport extends Emitter {
    mode = 'peer';
    #hub = new Hub();
    #engine;
    #loop;
    #peer = null;
    #tabs = null;
    #pin = null;
    #saveTimer = null;
    #retryTimer = null;
    #attempt = 0;
    #instance = Math.random().toString(36).slice(2);
    #retired = false;

    constructor() {
        super();
        this.#engine = createEngine(this.#hub, { pinDigits: PIN_DIGITS, maxGames: 1 });
        try {
            const saved = sessionStorage.getItem(SNAPSHOT_KEY);
            if (saved) this.#engine.restore(saved);
        } catch {
            sessionStorage.removeItem(SNAPSHOT_KEY);
        }
        this.#loop = this.#hub.connect((event, args) => queueMicrotask(() => {
            if (event === 'gameCreated' || event === 'hostStateRestored') this.#openRoom(args[0].pin);
            this.dispatch(event, ...args);
            this.#save();
        }));
        window.addEventListener('pagehide', () => {
            this.#saveNow();
            this.#peer?.destroy();
        });
        // A page restored from the back/forward cache has lost its connections.
        window.addEventListener('pageshow', e => e.persisted && location.reload());
        window.addEventListener('online', () => this.#retrySoon(0));
        setTimeout(() => this.dispatch('connect'));
    }

    emit(event, data) {
        if (!this.#retired) this.#loop.receive(event, data);
    }

    #save() {
        clearTimeout(this.#saveTimer);
        this.#saveTimer = setTimeout(() => this.#saveNow(), 300);
    }

    #saveNow() {
        if (this.#retired) return;
        const data = this.#pin && this.#engine.snapshot(this.#pin);
        try {
            if (data) sessionStorage.setItem(SNAPSHOT_KEY, data);
            else sessionStorage.removeItem(SNAPSHOT_KEY);
        } catch {
            // Storage can be full or blocked; the game itself keeps running.
        }
    }

    #openRoom(pin) {
        if (this.#pin === pin) return;
        this.#pin = pin;
        this.#attempt = 0;
        this.#openTabs(pin);
        this.#openPeer(pin);
    }

    // ---- Same-browser tabs ----------------------------------------------

    #openTabs(pin) {
        this.#tabs?.close();
        if (typeof BroadcastChannel === 'undefined') return;
        const channel = new BroadcastChannel(tabChannelFor(pin));
        const links = new Map();
        this.#tabs = channel;
        channel.onmessage = ({ data }) => {
            if (!data || typeof data !== 'object') return;
            if (data.type === 'claim' && data.instance !== this.#instance) return this.#retire();
            if (typeof data.from !== 'string') return;
            if (data.type === 'hello') {
                links.get(data.from)?.close();
                links.set(data.from, this.#hub.connect((event, args) =>
                    channel.postMessage({ type: 'frame', to: data.from, frame: { e: event, a: args } })));
                channel.postMessage({ type: 'welcome', to: data.from });
            } else if (data.type === 'frame') {
                const frame = parseFrame(data.frame);
                if (frame) links.get(data.from)?.receive(frame.event, frame.args[0]);
            } else if (data.type === 'bye') {
                links.get(data.from)?.close();
                links.delete(data.from);
            }
            this.#save();
        };
        // A duplicated tab carries the same game; the newest one wins.
        channel.postMessage({ type: 'claim', instance: this.#instance });
        channel.postMessage({ type: 'host-up' });
    }

    #retire() {
        this.#retired = true;
        clearTimeout(this.#retryTimer);
        this.#peer?.destroy();
        this.#tabs?.close();
        this.#engine.shutdown();
        this.dispatch('sessionReplaced', { message: 'This game is now being hosted from another tab.' });
    }

    // ---- Other devices ---------------------------------------------------

    async #openPeer(pin) {
        clearTimeout(this.#retryTimer);
        this.#peer?.destroy();
        this.dispatch('roomStatus', { status: 'connecting' });
        let peer;
        try {
            const Peer = await loadPeer();
            if (this.#pin !== pin || this.#retired) return;
            peer = new Peer(peerIdFor(pin), peerOptions());
        } catch {
            return this.#retrySoon();
        }
        this.#peer = peer;
        const current = () => this.#peer === peer && !this.#retired;
        peer.on('open', () => {
            if (!current()) return;
            this.#attempt = 0;
            this.dispatch('roomStatus', { status: 'open' });
        });
        peer.on('connection', conn => this.#accept(conn));
        peer.on('disconnected', () => {
            if (current()) this.#retrySoon();
        });
        peer.on('error', err => {
            if (!current()) return;
            const fatal = ['network', 'server-error', 'socket-error', 'socket-closed', 'unavailable-id', 'ssl-unavailable', 'browser-incompatible'];
            if (fatal.includes(err.type)) this.#retrySoon();
        });
    }

    /** Reconnects to the broker without dropping players who are already linked. */
    #retrySoon(delay = RETRY_MS[Math.min(this.#attempt++, RETRY_MS.length - 1)]) {
        if (this.#retired || !this.#pin || (this.#peer?.open && !this.#peer.disconnected)) return;
        clearTimeout(this.#retryTimer);
        this.dispatch('roomStatus', { status: this.#attempt > 2 ? 'offline' : 'connecting' });
        this.#retryTimer = setTimeout(() => {
            if (this.#peer && this.#peer.disconnected && !this.#peer.destroyed && this.#peer.id) this.#peer.reconnect();
            else this.#openPeer(this.#pin);
        }, delay);
    }

    #accept(conn) {
        let link = null;
        let lastSeen = Date.now();
        const watchdog = setInterval(() => {
            if (Date.now() - lastSeen > DEAD_MS) close();
        }, PING_MS);
        const close = () => {
            clearInterval(watchdog);
            link?.close();
            link = null;
            conn.close();
            this.#save();
        };
        conn.on('open', () => {
            link = this.#hub.connect((event, args) => conn.open && conn.send({ e: event, a: args }));
            conn.send({ e: 'welcome', a: [] });
        });
        conn.on('data', raw => {
            lastSeen = Date.now();
            const frame = parseFrame(raw);
            if (!frame) return;
            if (frame.event === 'ping') return conn.send({ e: 'pong', a: [] });
            link?.receive(frame.event, frame.args[0]);
            this.#save();
        });
        conn.on('close', close);
        conn.on('error', close);
    }
}
