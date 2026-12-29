/** Confetti in the shapes of the four answer blocks. Plain canvas, no dependencies. */
import { BLOCK_PATHS } from './icons.js';
import { reducedMotion } from './dom.js';

const COLORS = ['#f2603c', '#ffc145', '#3fb0ae', '#c77bb4', '#fbfdf9', '#8fc48a'];
const random = (min, max) => min + Math.random() * (max - min);

class Confetti {
    #canvas = null;
    #ctx = null;
    #pieces = [];
    #timers = [];
    #frame = null;
    #shapes = null;

    #setup() {
        if (!this.#canvas) {
            this.#canvas = document.createElement('canvas');
            this.#canvas.className = 'confetti';
            this.#canvas.setAttribute('aria-hidden', 'true');
            document.body.append(this.#canvas);
            this.#ctx = this.#canvas.getContext('2d');
            this.#shapes = BLOCK_PATHS.map(d => new Path2D(d));
            window.addEventListener('resize', () => this.#resize());
        }
        this.#resize();
    }

    #resize() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        this.#canvas.width = window.innerWidth * dpr;
        this.#canvas.height = window.innerHeight * dpr;
        this.#ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.dpr = dpr;
    }

    #burst(x, angle, count) {
        const power = Math.min(1.25, Math.max(0.75, window.innerHeight / 800));
        for (let i = 0; i < count; i++) {
            const a = ((angle + random(-20, 20)) * Math.PI) / 180;
            const speed = random(900, 1900) * power;
            this.#pieces.push({
                x: x * window.innerWidth, y: window.innerHeight + 10,
                vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
                size: random(0.55, 1.15), spin: random(-6, 6), angle: random(0, 6.3),
                flip: random(0, 6.3), flipSpeed: random(4, 10), sway: random(0, 6.3),
                color: COLORS[Math.floor(Math.random() * COLORS.length)],
                shape: this.#shapes[Math.floor(Math.random() * 4)]
            });
        }
    }

    celebrate() {
        this.stop();
        if (reducedMotion()) return;
        this.#setup();
        const n = window.innerWidth < 600 ? 40 : 80;
        const both = () => {
            this.#burst(0.08, -65, n);
            this.#burst(0.92, -115, n);
        };
        both();
        this.#timers = [setTimeout(() => this.#burst(0.5, -90, n), 900), setTimeout(both, 2000)];
        let last = performance.now();
        const step = now => {
            // Time-based motion looks the same at 60 and 144 Hz.
            const dt = Math.min(0.04, (now - last) / 1000);
            last = now;
            this.#draw(dt);
            this.#frame = this.#pieces.length || now - start < 2200 ? requestAnimationFrame(step) : null;
        };
        const start = last;
        this.#frame = requestAnimationFrame(step);
    }

    #draw(dt) {
        const ctx = this.#ctx;
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        const drag = Math.exp(-1.6 * dt);
        this.#pieces = this.#pieces.filter(p => p.y < window.innerHeight + 40);
        for (const p of this.#pieces) {
            p.vx *= drag;
            p.vy = p.vy * drag + 720 * dt;
            p.sway += dt * 3;
            p.x += (p.vx + Math.sin(p.sway) * 40) * dt;
            p.y += p.vy * dt;
            p.angle += p.spin * dt;
            p.flip += p.flipSpeed * dt;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.angle);
            ctx.scale(p.size * Math.cos(p.flip), p.size);
            ctx.translate(-12, -12);
            ctx.fillStyle = p.color;
            ctx.fill(p.shape);
            ctx.restore();
        }
    }

    stop() {
        this.#timers.forEach(clearTimeout);
        this.#timers = [];
        this.#pieces = [];
        cancelAnimationFrame(this.#frame);
        this.#frame = null;
        this.#ctx?.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
}

export const confetti = new Confetti();
