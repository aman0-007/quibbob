/**
 * Plays complete games in a real browser, once per way of connecting:
 *   tabs    static build, players in tabs of the same browser
 *   webrtc  static build, players in isolated browsers over WebRTC and a local broker
 *   server  the Node and Socket.IO server
 * Usage: node tests/e2e/run.js [tabs|webrtc|server] [--no-build] [--shots <dir>]
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { build } from 'vite';
import { quizPacks } from '../../src/core/quizzes.js';
import { serveStatic } from '../../scripts/serveStatic.js';

const args = process.argv.slice(2);
const shotsAt = args.indexOf('--shots');
const shots = shotsAt >= 0 ? path.resolve(args[shotsAt + 1]) : null;
const only = ['tabs', 'webrtc', 'server'].find(mode => args.includes(mode));
if (shots) mkdirSync(shots, { recursive: true });

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 };
const PEER_PORT = 9123;
const correctFor = text => Object.values(quizPacks).flatMap(p => p.questions).find(q => q.text === text).correct;

async function playGame({ mode, browser, url }) {
    const problems = [];
    const watch = (page, who) => {
        page.on('pageerror', err => problems.push(`${who}: ${err.message}`));
        page.on('console', msg => msg.type() === 'error' && problems.push(`${who}: ${msg.text()}`));
        return page;
    };
    const shot = (page, name) => shots && page.screenshot({ path: path.join(shots, `${mode}-${name}.png`) });

    const desktop = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const host = watch(await desktop.newPage(), 'host');
    await host.goto(`${url}host/`);
    await host.waitForFunction(() => /^\d{4,6}$/.test(document.getElementById('game-pin').textContent));
    const pin = await host.textContent('#game-pin');
    // In tab mode the shared broker is unreachable by design, so its status is not checked.
    if (mode !== 'tabs') await host.waitForSelector('#room-status[data-status="open"]');

    const join = async (name, { stall = false } = {}) => {
        const context = mode === 'tabs' ? desktop : await browser.newContext(PHONE);
        const page = watch(await context.newPage(), name);
        if (mode === 'tabs') await page.setViewportSize(PHONE.viewport);
        // Freeze the first WebRTC handshake: the player should get in on the next attempt.
        if (stall) await page.addInitScript(() => {
            const { createOffer } = RTCPeerConnection.prototype;
            let first = true;
            RTCPeerConnection.prototype.createOffer = function (...options) {
                if (!first || sessionStorage.stalled) return createOffer.apply(this, options);
                first = false;
                sessionStorage.stalled = '1';
                return new Promise(() => {});
            };
        });
        await page.goto(`${url}?pin=${pin}`);
        await page.fill('#name-input', name);
        await page.click('#join-btn:not([disabled])');
        await page.waitForSelector('#screen-status:not([hidden])');
        return page;
    };
    const ana = await join('Ana');
    const bo = await join('<b>Bo</b>', { stall: mode === 'webrtc' });
    await host.click('#add-bot-btn');
    await host.waitForFunction(() => document.querySelectorAll('#player-list li').length === 3);
    assert.equal(await host.locator('#player-list b').count(), 0, 'names are shown as text');
    await shot(host, 'lobby');

    // Custom quiz through the builder: two known questions keep the run short.
    await host.click('#open-builder-btn');
    await host.click('#json-toggle');
    await host.fill('#json-text', JSON.stringify(quizPacks.general.questions.slice(0, 2)));
    await host.click('#json-import');
    await host.fill('#quiz-title-input', 'Quick quiz');
    await shot(host, 'builder');
    await host.click('#save-quiz-btn');
    await host.waitForFunction(() => document.getElementById('quiz-badge').textContent === 'Quick quiz');

    await host.click('#start-btn');
    for (let round = 0; round < 2; round++) {
        await host.waitForSelector('#screen-question:not([hidden])');
        const right = correctFor(await host.textContent('#question-text'));
        await ana.waitForSelector('#screen-answer:not([hidden])');
        if (round === 0) {
            await ana.waitForTimeout(500);
            await shot(host, 'question');
            await shot(ana, 'answer');
            // Reload both sides mid-question: the game must carry on.
            await bo.reload();
            await bo.waitForSelector('#screen-answer:not([hidden])');
            await host.reload();
            await host.waitForSelector('#screen-question:not([hidden])');
            assert.equal(await host.textContent('#pin-badge'), `PIN ${pin}`);
            await ana.waitForSelector('#connection-badge', { state: 'hidden', timeout: 60_000 });
            await host.waitForFunction(() => document.querySelectorAll('.is-offline').length === 0, null, { timeout: 60_000 });
        }
        await ana.waitForSelector('#screen-answer:not([hidden])');
        await ana.locator('.slab').nth(right).click();
        await ana.waitForSelector('#screen-status:not([hidden])');
        await bo.keyboard.press(String(((right + 1) % 4) + 1));
        await host.waitForSelector('#next-btn:not([hidden])', { timeout: 40_000 });
        assert.equal(await host.locator('.tray.is-right').count(), 1);
        await ana.waitForSelector('[data-mood="happy"]');
        await bo.waitForSelector('[data-mood="sad"]');
        await host.waitForTimeout(shots ? 1100 : 0);
        if (round === 0) {
            await shot(host, 'reveal');
            await shot(ana, 'correct');
        }
        await host.evaluate(() => document.activeElement?.blur());
        await host.keyboard.press('Space');
        await host.waitForSelector('#screen-scoreboard:not([hidden])');
        await host.waitForTimeout(shots ? 1500 : 0);
        if (round === 0) await shot(host, 'standings');
        await host.keyboard.press('Enter');
    }

    await host.waitForSelector('#screen-podium:not([hidden])');
    await host.waitForTimeout(shots ? 3300 : 0);
    await shot(host, 'podium-build');
    await host.waitForSelector('#screen-podium.is-done', { timeout: 20_000 });
    assert.match(await host.textContent('#podium-title'), /wins!|tie!/);
    await host.waitForTimeout(shots ? 900 : 0);
    await shot(host, 'podium');
    await ana.waitForSelector('#screen-report:not([hidden])');
    await ana.waitForTimeout(shots ? 1500 : 0);
    await shot(ana, 'report');
    assert.equal(await ana.textContent('#report-correct'), '2 of 2');

    await host.click('#rematch-btn');
    await host.waitForSelector('#screen-lobby:not([hidden])');
    await ana.waitForSelector('#screen-status:not([hidden])');
    assert.equal(await host.textContent('#player-count'), '3 players ready');
    await bo.click('#leave-btn');
    await host.waitForFunction(() => document.querySelectorAll('#player-list li').length === 2);
    await host.locator('#player-list li', { hasText: 'Ana' }).hover();
    await host.click('[aria-label="Remove Ana"]');
    await host.click('#confirm-ok');
    await ana.waitForSelector('#screen-join:not([hidden])');

    if (mode === 'tabs') {
        const ignorable = /ERR_|WebSocket|Failed to load resource/;
        return problems.filter(p => !ignorable.test(p));
    }
    return problems;
}

const work = mkdtempSync(path.join(tmpdir(), 'quibbob-'));
const browser = await chromium.launch();
let failed = false;

async function scenario(mode, start) {
    if (only && only !== mode) return;
    const began = Date.now();
    let stop = () => {};
    try {
        const env = await start();
        stop = env.stop;
        const problems = await playGame({ mode, browser, url: env.url });
        assert.deepEqual(problems, [], 'no errors in the browser console');
        console.log(`ok   ${mode} (${((Date.now() - began) / 1000).toFixed(1)} s)`);
    } catch (err) {
        failed = true;
        console.error(`FAIL ${mode}\n`, err);
        if (shots) for (const [i, page] of browser.contexts().flatMap(c => c.pages()).entries()) await page.screenshot({ path: path.join(shots, `fail-${mode}-${i}.png`) });
    } finally {
        for (const context of browser.contexts()) await context.close();
        await stop();
    }
}

if (!args.includes('--no-build')) await build({ logLevel: 'warn' });

await scenario('tabs', async () => serveStatic('dist', { base: '/quibbob/' }));

await scenario('webrtc', async () => {
    const { PeerServer } = await import('peer');
    const broker = await new Promise(resolve => {
        const server = PeerServer({ host: '127.0.0.1', port: PEER_PORT, path: '/' }, () => resolve(server));
    });
    Object.assign(process.env, { VITE_PEER_HOST: '127.0.0.1', VITE_PEER_PORT: String(PEER_PORT), VITE_PEER_SECURE: 'false' });
    const outDir = path.join(work, 'webrtc');
    await build({ logLevel: 'warn', build: { outDir } });
    const site = await serveStatic(outDir, { base: '/quibbob/' });
    return { url: site.url, stop: () => { broker.close?.(); return site.stop(); } };
});

await scenario('server', async () => {
    const { createServer } = await import('../../server/index.js');
    const { server, io, engine } = createServer();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    return {
        url: `http://localhost:${server.address().port}/`,
        stop: () => { engine.shutdown(); return io.close(); }
    };
});

await browser.close();
rmSync(work, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
