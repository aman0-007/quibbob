export const $ = id => document.getElementById(id);

/** Creates an element; string children become text nodes, so names are never parsed as HTML. */
export function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
        if (key === 'html') node.innerHTML = value; // trusted, static markup only
        else if (key === 'class') node.className = value;
        else if (key === 'style') node.style.cssText = value;
        else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
        else if (value !== undefined && value !== null && value !== false) node.setAttribute(key, value === true ? '' : value);
    }
    node.append(...children.filter(child => child !== null && child !== undefined));
    return node;
}

export const points = n => n.toLocaleString();
export const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

export function ordinal(n) {
    const tail = n % 100;
    const suffix = tail >= 11 && tail <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th');
    return `${n}${suffix}`;
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let toastTimer;
export function toast(message, tone = 'error', duration = 4000) {
    const box = $('toast');
    // A modal dialog covers everything outside it, so the toast moves inside.
    (document.querySelector('dialog[open]') ?? document.body).append(box);
    box.textContent = message;
    box.dataset.tone = tone;
    box.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { box.hidden = true; }, duration);
}

/** Confirmations are about the screen they appeared on; errors stay. */
export function clearToast() {
    if ($('toast').dataset.tone === 'ok') $('toast').hidden = true;
}

/** Session storage that tolerates blocked or corrupted data. */
export const session = {
    get(key) {
        try {
            return JSON.parse(sessionStorage.getItem(key));
        } catch {
            return null;
        }
    },
    set(key, value) {
        try {
            sessionStorage.setItem(key, JSON.stringify(value));
        } catch { /* private mode */ }
    },
    clear(key) {
        try {
            sessionStorage.removeItem(key);
        } catch { /* private mode */ }
    }
};

/** Wires up dialogs: backdrop click and [data-close] buttons. Escape is native. */
export function setupDialogs() {
    for (const dialog of document.querySelectorAll('dialog')) {
        dialog.addEventListener('click', e => {
            if (e.target === dialog || e.target.closest('[data-close]')) dialog.close();
        });
    }
}

export function setupSound(button, engine, icons) {
    const sync = () => {
        const muted = engine.isMuted();
        button.innerHTML = muted ? icons.muted : icons.sound;
        button.setAttribute('aria-pressed', String(!muted));
        button.title = muted ? 'Turn sound on (M)' : 'Turn sound off (M)';
    };
    button.addEventListener('click', () => {
        engine.init();
        engine.toggleMute();
        sync();
    });
    for (const event of ['pointerdown', 'keydown']) {
        document.addEventListener(event, () => engine.init(), { once: true });
    }
    sync();
}

export const isTyping = target => Boolean(target?.closest?.('input:not([type="radio"]):not([type="checkbox"]), textarea, select'));
