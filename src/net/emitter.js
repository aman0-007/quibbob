/** Tiny event emitter used by every client-side transport. */
export class Emitter {
    #handlers = new Map();

    on(event, handler) {
        if (!this.#handlers.has(event)) this.#handlers.set(event, new Set());
        this.#handlers.get(event).add(handler);
        return this;
    }

    dispatch(event, ...args) {
        for (const handler of this.#handlers.get(event) ?? []) handler(...args);
    }
}
