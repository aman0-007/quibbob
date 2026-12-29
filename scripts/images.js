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

const COLORS = [['#f2603c', '#17302b'], ['#f5b52e', '#17302b'], ['#187678', '#fff'], ['#7a3e6d', '#fff']];
const tower = (avatar, blocks, tilt) => `<div class="tower"><div class="bob" style="transform:rotate(${tilt}deg)">${avatarSvg(avatar)}</div>${blocks.map(i =>
    `<div class="block" style="background:${COLORS[i][0]};color:${COLORS[i][1]}">${BLOCKS[i].svg}</div>`).join('')}</div>`;

const scatter = Array.from({ length: 30 }, (_, i) => {
    const x = 545 + ((i * 197) % 715);
    const y = 24 + ((i * 131) % 300);
    return `<i style="left:${x}px;top:${y}px;color:${['#f2603c', '#f5b52e', '#3fb0ae', '#c77bb4', '#fbfdf9'][i % 5]};transform:rotate(${i * 47}deg) scale(${0.6 + (i % 4) * 0.2})">${BLOCKS[i % 4].svg}</i>`;
}).join('');

const preview = `<style>${FONTS}
*{box-sizing:border-box}body{margin:0;width:1280px;height:640px;overflow:hidden;position:relative;background:#0f2521;color:#fbfdf9;font-family:Figtree}
.rays{position:absolute;left:880px;top:330px;width:2400px;height:2400px;margin:-1200px;background:repeating-conic-gradient(rgb(245 181 46/.16) 0 9deg,transparent 9deg 24deg);mask-image:radial-gradient(closest-side,#000 8%,transparent 60%)}
.floor{position:absolute;left:-200px;right:-200px;top:562px;height:300px;background:#1b3a33;border-radius:50% 50% 0 0/30px 30px 0 0}
.copy{position:absolute;left:72px;top:150px;width:500px}.mark{display:flex;align-items:center;gap:14px;font:400 104px/1 Bagel}
.mark svg{width:104px;height:104px;flex:none}p{font-size:35px;font-weight:650;line-height:1.25;margin:26px 0 0}
.stage{position:absolute;right:64px;bottom:58px;display:flex;align-items:flex-end;gap:22px}.tower{width:190px;display:flex;flex-direction:column;align-items:center}
.bob{width:172px;height:172px;margin-bottom:-6px;z-index:1;transform-origin:50% 92%}.bob svg{width:100%;height:100%;overflow:visible}
.block{width:100%;height:62px;border-radius:11px;display:grid;place-items:center;box-shadow:inset 0 -11px 0 rgb(15 37 33/.2),inset 0 4px 0 rgb(255 255 255/.22)}
.block svg{height:34px;opacity:.6}i{position:absolute;width:24px}</style>
<div class="rays"></div><div class="floor"></div>${scatter}
<div class="copy"><div class="mark">${logo}<span>quibbob</span></div><p>The live quiz party game.<br>One big screen, every phone in the room.</p></div>
<div class="stage">${tower('jelly', [1, 2, 3], -5)}${tower('puffer', [0, 3, 2, 1], 5)}${tower('teapot', [2, 0], -4)}</div>`;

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
