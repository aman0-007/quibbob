/**
 * Regenerates every raster image from the app itself:
 *   static/preview.png and icons, plus the README screenshots and podium GIF in docs/.
 * The GIF needs ffmpeg on the PATH.
 * Usage: npm run build && npm run images
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { quizPacks } from '../src/core/quizzes.js';
import { avatarSvg } from '../src/ui/avatars.js';
import { BLOCKS } from '../src/ui/icons.js';
import { serveStatic } from './serveStatic.js';

const font = file => `data:font/woff2;base64,${readFileSync(`node_modules/${file}`).toString('base64')}`;
const logo = readFileSync('static/logo.svg', 'utf8');
const browser = await chromium.launch();
mkdirSync('docs', { recursive: true });

const FONTS = `
@font-face{font-family:Bagel;src:url(${font('@fontsource/bagel-fat-one/files/bagel-fat-one-latin-400-normal.woff2')})}
@font-face{font-family:Figtree;font-weight:300 900;src:url(${font('@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2')})}`;

// The preview is one frame of the game: four answers as a staircase of blocks, each with a Bob on top.
const STEPS = [
    { bob: 'teapot', bg: '#187678', ink: '#fbfdf9', shape: 2, top: 508, size: 196, tilt: -9 },
    { bob: 'jelly', bg: '#7a3e6d', ink: '#fbfdf9', shape: 3, top: 440, size: 206, tilt: 7 },
    { bob: 'cactina', bg: '#f2603c', ink: '#17302b', shape: 0, top: 352, size: 232, tilt: -8 },
    { bob: 'puffer', bg: '#f5b52e', ink: '#17302b', shape: 1, top: 262, size: 262, tilt: 6 }
];
const steps = STEPS.map((step, i) => `
<div class="step" style="left:${i * 320}px;top:${step.top}px;background:${step.bg};color:${step.ink}"><b>${['4th', '3rd', '2nd', '1st'][i]}</b>${i > 1 ? BLOCKS[step.shape].svg : ''}</div>
<div class="bob" style="left:${i * 320 + 160 - step.size / 2}px;top:${step.top - step.size + 6}px;width:${step.size}px;height:${step.size}px;transform:rotate(${step.tilt}deg)">${avatarSvg(step.bob)}</div>`).join('');

const noise = n => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); }; // repeatable scatter
const confetti = Array.from({ length: 44 }, (_, i) => {
    const col = i % 11;
    const row = Math.floor(i / 11);
    const x = 712 + col * 51 + noise(i + 1) * 30;
    const y = 10 + row * 58 + noise(i + 90) * 34;
    if (y > 120 && x < 960) return '';
    return `<i style="left:${x}px;top:${y}px;color:${['#f2603c', '#f5b52e', '#187678', '#7a3e6d'][Math.floor(noise(i + 40) * 4)]};transform:rotate(${noise(i + 7) * 360}deg) scale(${0.6 + noise(i + 3) * 0.6})">${BLOCKS[Math.floor(noise(i + 60) * 4)].svg}</i>`;
}).join('');

const preview = `<style>${FONTS}
*{box-sizing:border-box}body{margin:0;width:1280px;height:640px;overflow:hidden;position:relative;background:#dceae4;color:#17302b;font-family:Figtree}
.copy{position:absolute;left:56px;top:44px}.mark{display:flex;align-items:center;gap:12px;font:400 138px/1 Bagel;letter-spacing:-.01em}
.mark svg{width:128px;height:128px;flex:none}p{font-size:37px;font-weight:700;line-height:1.2;margin:14px 0 0 8px}
.step{position:absolute;width:321px;height:640px;border-radius:26px 26px 0 0;box-shadow:inset 0 9px 0 rgb(255 255 255/.2);padding-top:30px;text-align:center}
.step b{display:block;font:400 76px/1 Bagel}.step svg{height:96px;margin-top:34px;opacity:.28}.bob{position:absolute;transform-origin:50% 94%}.bob svg{width:100%;height:100%;overflow:visible}
i{position:absolute;width:26px}</style>
${confetti}<div class="copy"><div class="mark">${logo}<span>quibbob</span></div><p>The live quiz party game</p></div>${steps}`;

async function render(html, width, height, file, options = {}) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.setContent(html);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: file, ...options });
    await page.close();
}

/** Captures the page while `run` plays, then writes it out as a looping GIF. */
async function recordGif(page, file, run) {
    const dir = mkdtempSync(path.join(tmpdir(), 'quibbob-gif-'));
    const cdp = await page.context().newCDPSession(page);
    const frames = [];
    cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
        frames.push({ data, at: metadata.timestamp });
        cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'png', maxWidth: 1280, maxHeight: 720 });
    await run();
    await cdp.send('Page.stopScreencast');
    const list = frames.map((frame, i) => {
        writeFileSync(path.join(dir, `${i}.png`), frame.data, 'base64');
        const next = frames[i + 1]?.at ?? frame.at + 0.08;
        return `file '${i}.png'\nduration ${Math.max(0.001, next - frame.at).toFixed(4)}`;
    }).join('\n');
    writeFileSync(path.join(dir, 'frames.txt'), list);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-i', path.join(dir, 'frames.txt'), '-vf',
        'fps=12,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
        '-loop', '0', file]);
    rmSync(dir, { recursive: true, force: true });
}

async function gameScreenshots() {
    const site = await serveStatic('dist', { base: '/' });
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
    const host = await context.newPage();
    const shot = (page, name) => page.screenshot({ path: `docs/${name}.png` });
    await host.goto(`${site.url}host/`);
    await host.waitForFunction(() => /^\d+$/.test(document.getElementById('game-pin').textContent));
    const pin = await host.textContent('#game-pin');
    const phone = await context.newPage();
    await phone.setViewportSize({ width: 390, height: 780 });
    await phone.goto(`${site.url}?pin=${pin}`);
    await phone.fill('#name-input', 'Robin');
    await phone.click('.avatar-option input[value="puffer"]');
    await phone.waitForTimeout(1000);
    await shot(phone, 'phone-join');
    await phone.click('#join-btn');
    for (let i = 0; i < 6; i++) await host.click('#add-bot-btn');
    await host.click('input[name="timer"][value="10"]', { force: true });
    await host.mouse.move(640, 715);
    await host.waitForTimeout(1300);
    // Show the address people will really see: this script runs on a local
    // server and may have no access to the matchmaking broker.
    await host.evaluate(() => {
        document.getElementById('join-url').textContent = 'aman0-007.github.io/quibbob';
        document.getElementById('room-status').textContent = 'Room is open. Keep this tab open while you play.';
        document.getElementById('room-status').dataset.status = 'open';
        document.activeElement.blur();
    });
    await shot(host, 'lobby');
    await host.click('#start-btn');
    const questions = Object.values(quizPacks)[0].questions;
    await phone.waitForSelector('#screen-answer:not([hidden])');
    await phone.waitForTimeout(900);
    await shot(phone, 'phone-answer');
    await phone.locator('.slab').nth(questions[0].correct).click();
    await host.waitForSelector('#next-btn:not([hidden])');
    await host.mouse.move(640, 5);
    await host.waitForTimeout(1300);
    await shot(host, 'reveal');
    for (let q = 1; q < 8; q++) {
        await host.click('#next-btn');
        await host.click('#scoreboard-next-btn');
        await phone.locator('#screen-answer:not([hidden]) .slab').nth(questions[q].correct).click();
        await host.waitForTimeout(2500); // let some bots answer
        await host.click('#skip-btn', { timeout: 1000 }).catch(() => {}); // the round may already be over
        await host.waitForSelector('#next-btn:not([hidden])');
    }
    await host.click('#next-btn');
    await recordGif(host, 'docs/podium.gif', async () => {
        await host.click('#scoreboard-next-btn');
        await host.waitForSelector('#screen-podium.is-done', { timeout: 20_000 });
        await host.waitForTimeout(3000);
    });
    await shot(host, 'podium');
    await phone.waitForTimeout(500);
    await shot(phone, 'phone-report');
    await site.stop();
}

const icon = size => `<style>body{margin:0;background:#dceae4;display:grid;place-items:center;height:100vh}svg{width:${size * 0.74}px}</style>${logo}`;
await Promise.all([
    render(preview, 1280, 640, 'static/preview.png'),
    ...[180, 192, 512].map(size => render(icon(size), size, size, `static/icon-${size}.png`)),
    gameScreenshots()
]);
await browser.close();
