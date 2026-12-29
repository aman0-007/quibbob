/**
 * The finale. Toy blocks drop in and stack up, then each Bob lands on its tower
 * and wobbles. Third place first, the winner last.
 */
import { avatarSvg } from './avatars.js';
import { confetti } from './confetti.js';
import { BLOCKS } from './icons.js';
import { sound } from './sound.js';
import { el, ordinal, points, reducedMotion } from './dom.js';

const TOWER = { 1: 4, 2: 3, 3: 2 };
const BLOCK_MS = 190;
const DROP_MS = 520;

let timers = [];
let finishNow = null;

export function stopPodium() {
    timers.forEach(clearTimeout);
    timers = [];
    finishNow = null;
    confetti.stop();
}

function countUp(node, target, duration = 900) {
    if (reducedMotion()) {
        node.textContent = points(target);
        return;
    }
    const start = performance.now();
    const step = now => {
        const t = Math.min(1, (now - start) / duration);
        node.textContent = points(Math.round(target * (1 - (1 - t) ** 3)));
        if (t < 1 && node.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}

function buildColumn(player, slot) {
    const height = TOWER[player.rank] ?? 1;
    const scoreNode = el('span', { class: 'tower-score' }, points(player.score));
    const bob = el('button', {
        class: 'tower-bob', type: 'button', 'aria-label': `Give ${player.name} a wobble`, html: avatarSvg(player.avatar),
        onclick: () => {
            bob.classList.remove('poke');
            void bob.offsetWidth;
            bob.classList.add('poke');
            sound.playAnswerClick();
        }
    });
    const blocks = Array.from({ length: height }, (_, i) => {
        const isTop = i === height - 1;
        const block = el('div', { class: `block block-${BLOCKS[(slot + i) % 4].key}`, style: `--i:${i}` });
        if (isTop) block.append(el('b', {}, ordinal(player.rank)));
        else block.innerHTML = BLOCKS[(slot + i) % 4].svg;
        return block;
    });
    const column = el('div', { class: `tower tower-${slot}${player.rank === 1 ? ' tower-champion' : ''}` },
        el('div', { class: 'tower-who' }, bob),
        el('div', { class: 'tower-blocks' }, ...blocks.reverse()),
        el('div', { class: 'tower-label' }, el('strong', { title: player.name }, player.name), scoreNode));
    return { column, height, land: () => countUp(scoreNode, player.score) };
}

/** Renders the podium and plays the reveal. `onDone` runs once everything is visible. */
export function renderPodium({ stage, title, ranking, onDone, animate = true }) {
    stopPodium();
    sound.clearPendingTimers();
    stage.replaceChildren(el('div', { class: 'rays', 'aria-hidden': 'true' }), el('div', { class: 'floor', 'aria-hidden': 'true' }));
    stage.className = 'podium-stage';

    const top = ranking.slice(0, 3).map((player, i) => ({ player, slot: i + 1, ...buildColumn(player, i + 1) }));
    // Visual order is 2nd, 1st, 3rd.
    for (const i of [1, 0, 2]) if (top[i]) stage.append(top[i].column);

    const champions = ranking.filter(p => p.rank === 1);
    const headline = !champions.length ? 'No players this time'
        : champions.length === 1 ? `${champions[0].name} wins!`
            : `It's a ${champions.length}-way tie!`;

    const finish = celebrate => {
        timers.forEach(clearTimeout);
        timers = [];
        finishNow = null;
        for (const t of top) t.column.classList.add('built', 'landed');
        stage.classList.add('lit');
        title.textContent = headline;
        if (celebrate) {
            confetti.celebrate();
            sound.playChampionFanfare();
        }
        onDone?.();
    };

    if (!top.length || !animate || reducedMotion()) return finish(top.length > 0 && animate);

    title.textContent = 'And the winner is…';
    finishNow = () => {
        stage.classList.add('instant');
        for (const t of top) if (!t.column.classList.contains('landed')) t.land();
        finish(true);
    };
    const at = (ms, fn) => timers.push(setTimeout(fn, ms));
    const thud = () => {
        sound.playPillarLand();
        stage.classList.remove('shake');
        void stage.offsetWidth;
        stage.classList.add('shake');
    };

    let clock = 500;
    for (const t of [...top].reverse()) {
        const isWinner = t.slot === 1;
        at(clock, () => {
            sound.playPodiumDrumroll(isWinner ? 1.6 : 0.9);
            if (isWinner) stage.classList.add('hush');
            t.column.classList.add('built');
        });
        for (let i = 0; i < t.height; i++) at(clock + i * BLOCK_MS + 260, () => sound.playPercussion('snare'));
        clock += t.height * BLOCK_MS + (isWinner ? 1100 : 450);
        at(clock, () => {
            t.column.classList.add('landed');
            t.land();
        });
        clock += DROP_MS * 0.55;
        at(clock, () => {
            thud();
            if (!isWinner) return sound.playMedalChime(t.player.rank);
            stage.classList.remove('hush');
            finish(true);
        });
        clock += 900;
    }
}

export const skipPodium = () => finishNow?.();
