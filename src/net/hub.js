/**
 * An in-memory stand-in for the parts of a Socket.IO server that the engine uses.
 * Links (a local loopback, a browser tab, a WebRTC channel) plug in with `connect`.
 */
export class Hub {
    #onConnection = () => {};
    #rooms = new Map();
    #nextId = 1;
    sockets = { sockets: new Map() };

    on(event, handler) {
        if (event === 'connection') this.#onConnection = handler;
    }

    to(target) {
        return {
            emit: (event, ...args) => {
                const ids = this.#rooms.get(target) ?? [target];
                for (const id of [...ids]) this.sockets.sockets.get(id)?.emit(event, ...args);
            }
        };
    }

    /** `deliver(event, args)` sends to the remote end. Returns the engine-facing side of the link. */
    connect(deliver) {
        const id = `link:${this.#nextId++}`;
        const handlers = new Map();
        const socket = {
            id,
            data: {},
            on: (event, handler) => handlers.set(event, handler),
            emit: (event, ...args) => deliver(event, args),
            join: room => {
                if (!this.#rooms.has(room)) this.#rooms.set(room, new Set());
                this.#rooms.get(room).add(id);
            },
            leave: room => this.#rooms.get(room)?.delete(id)
        };
        this.sockets.sockets.set(id, socket);
        this.#onConnection(socket);

        let open = true;
        return {
            receive: (event, data) => {
                if (open && typeof event === 'string' && event !== 'disconnect') handlers.get(event)?.(data);
            },
            close: () => {
                if (!open) return;
                open = false;
                this.sockets.sockets.delete(id);
                for (const members of this.#rooms.values()) members.delete(id);
                handlers.get('disconnect')?.();
            }
        };
    }
}
