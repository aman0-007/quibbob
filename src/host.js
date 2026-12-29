import './styles/base.css';
import './styles/host.css';
import QRCode from 'qrcode';
import { quizPacks } from './core/quizzes.js';
import { createTransport } from './net/transport.js';
import { avatarSvg, avatarTint } from './ui/avatars.js';
import { confetti } from './ui/confetti.js';
import { $, clearToast, el, isTyping, points, plural, session, setupDialogs, setupSound, toast } from './ui/dom.js';
import { BLOCKS, hydrateIcons, icons } from './ui/icons.js';
import { renderPodium, skipPodium, stopPodium } from './ui/podium.js';
import { createQuizBuilder } from './ui/quizBuilder.js';
import { sound } from './ui/sound.js';
import { wakeLock } from './ui/wakeLock.js';

const SESSION_KEY = 'qb_host_session';
const SCREENS = ['lobby', 'question', 'scoreboard', 'podium'];
const INK = '#17302b';

let transport;
let pin = null;
let players = [];
let quiz = { id: 'general', title: '', questions: [] };
let settings = {};
let ranking = [];
let screen = 'lobby';
let busy = false;

const send = (event, data = {}) => transport.emit(event, { pin, ...data });

// ---- Screens -------------------------------------------------------------

function show(next) {
    if (screen === 'podium' && next !== 'podium') stopPodium();
    screen = next;
    document.body.dataset.screen = next;
    for (const name of SCREENS) $(`screen-${name}`).hidden = name !== next;
    const live = next !== 'lobby';
    $('progress-badge').hidden = !(next === 'question' || next === 'scoreboard');
    $('quiz-badge').hidden = !live;
    $('pin-badge').hidden = !live;
    busy = false;
    clearToast();
    window.scrollTo(0, 0);
}

/** Runs a host action once; the engine's reply (or an error) unlocks the buttons again. */
function act(event) {
    if (busy) return;
    busy = true;
    setTimeout(() => { busy = false; }, 2500);
    send(event);
}

function setConnection(message) {
    $('connection-badge').textContent = message;
    $('connection-badge').hidden = !message;
}

// ---- Lobby ---------------------------------------------------------------

function joinUrl() {
    const url = new URL('../', location.href);
    url.search = '';
    url.hash = '';
    return url;
}

async function renderJoin() {
    const base = joinUrl();
    const link = new URL(base);
    link.searchParams.set('pin', pin);
    $('join-url').textContent = (base.host + base.pathname).replace(/\/$/, '');
    $('game-pin').textContent = pin;
    $('qr-pin').textContent = pin;
    $('pin-badge').textContent = `PIN ${pin}`;
    $('player-link').href = link;
    const options = { errorCorrectionLevel: 'M', margin: 1, color: { dark: INK, light: '#ffffff' } };
    try {
        await QRCode.toCanvas($('qr-canvas'), link.href, { ...options, width: 400 });
        await QRCode.toCanvas($('qr-large'), link.href, { ...options, width: 720 });
        // The library sets inline sizes; the stylesheet should decide instead.
        $('qr-canvas').removeAttribute('style');
        $('qr-large').removeAttribute('style');
    } catch (err) {
        console.error('QR code failed:', err);
        $('qr-btn').hidden = true;
    }
}

function renderRoomStatus(status) {
    const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
    const text = {
        connecting: 'Opening the room…',
        open: isLocal
            ? "Room is open. Phones can't reach “localhost”, so open this page by your network address to invite them."
            : 'Room is open. Keep this tab open while you play.',
        offline: "Can't open the room to other devices right now. Still trying. Bots and tabs in this browser work."
    }[status];
    $('room-status').textContent = text;
    $('room-status').dataset.status = status;
}

function renderPlayers() {
    const online = players.filter(p => p.connected).length;
    $('player-count').textContent = online ? `${plural(online, 'player')} ready` : 'Waiting for players';
    $('shelf-empty').hidden = players.length > 0;
    $('start-btn').disabled = online === 0;

    const list = $('player-list');
    const wanted = new Map(players.map(p => [p.publicId, p]));
    for (const node of [...list.children]) if (!wanted.has(node.dataset.id)) node.remove();
    const existing = new Map([...list.children].map(node => [node.dataset.id, node]));
    for (const p of players) {
        let node = existing.get(p.publicId);
        if (!node) {
            node = el('li', { 'data-id': p.publicId, style: `--tint:${avatarTint(p.avatar)}` },
                el('div', { class: 'shelf-bob', html: avatarSvg(p.avatar) }),
                el('span', { class: 'shelf-name', title: p.name }, p.name),
                el('button', { class: 'kick', type: 'button', 'aria-label': `Remove ${p.name}`, title: `Remove ${p.name}`, html: icons.close, onclick: () => kick(p) }));
            list.append(node);
        }
        node.classList.toggle('is-offline', !p.connected);
    }
}

async function kick(player) {
    if (player.isBot || await confirmDialog(`Remove ${player.name}?`, 'They can join again with the PIN.', 'Remove')) {
        send('hostKickPlayer', { publicId: player.publicId });
    }
}

function confirmDialog(title, message, action) {
    const dialog = $('confirm-dialog');
    $('confirm-title').textContent = title;
    $('confirm-message').textContent = message;
    $('confirm-ok').textContent = action;
    dialog.returnValue = '';
    dialog.showModal();
    return new Promise(resolve => {
        dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
    });
}

function renderPacks() {
    const packs = [...Object.values(quizPacks)].map(p => ({ id: p.id, title: p.title, note: p.description }));
    if (quiz.id === 'custom') packs.push({ id: 'custom', title: quiz.title, note: `Your quiz, ${plural(quiz.questions.length, 'question')}.` });
    $('pack-list').replaceChildren(...packs.map(p => el('label', { class: 'pack' },
        el('input', { type: 'radio', name: 'pack', value: p.id, checked: p.id === quiz.id }),
        el('span', { class: 'pack-text' }, el('strong', {}, p.title), el('small', {}, p.note)))));
    $('builder-btn-label').textContent = `View and edit ${plural(quiz.questions.length, 'question')}`;
    $('quiz-badge').textContent = quiz.title;
}

function applyQuiz(data) {
    quiz = { id: data.quizId, title: data.quizTitle, questions: data.questions };
    renderPacks();
}

function applySettings(next) {
    settings = { ...next };
    for (const input of document.querySelectorAll('input[name="timer"]')) input.checked = Number(input.value) === settings.questionTimer;
    for (const input of document.querySelectorAll('[data-setting]')) input.checked = settings[input.dataset.setting];
}

// ---- Question ------------------------------------------------------------

let countdownTotal = 20;

function renderTimer(left) {
    $('timer-value').textContent = left;
    $('track').style.setProperty('--left', countdownTotal ? left / countdownTotal : 0);
    $('track').classList.toggle('is-low', left <= 5);
}

function renderAnswerCount({ count, total }) {
    $('answers-in').textContent = count;
    $('answers-total').textContent = total;
}

function renderQuestion(q) {
    countdownTotal = q.totalTime;
    $('progress-badge').textContent = `Question ${q.questionIndex + 1} of ${q.totalQuestions}`;
    $('question-text').textContent = q.text;
    $('question-text').dataset.length = q.text.length > 160 ? 'xl' : q.text.length > 80 ? 'l' : 'm';
    $('result-stats').hidden = true;
    $('next-btn').hidden = true;
    $('skip-btn').hidden = false;
    $('track').hidden = false;
    $('answer-list').className = 'trays';
    $('answer-list').replaceChildren(...BLOCKS.map((block, i) => el('li', { class: `tray tray-${block.key}`, style: `--i:${i}` },
        el('span', { class: 'tray-fill' }),
        el('span', { class: `token token-${block.key}`, html: block.svg }),
        el('span', { class: 'tray-text' }, q.answers[i]),
        el('span', { class: 'tray-result' }))));
    // Start from a full track without animating back up.
    $('track').classList.add('no-motion');
    renderTimer(q.timeRemaining ?? q.totalTime);
    void $('track').offsetWidth;
    $('track').classList.remove('no-motion');
    renderAnswerCount({ count: q.answersCount ?? 0, total: q.totalPlayers });
}

function revealAnswer(a) {
    $('track').hidden = true;
    $('skip-btn').hidden = true;
    $('next-btn').hidden = false;
    $('answer-list').classList.add('is-revealed');
    [...$('answer-list').children].forEach((tray, i) => {
        const right = i === a.correctIndex;
        tray.classList.add(right ? 'is-right' : 'is-wrong');
        tray.style.setProperty('--share', a.percentages[i] / 100);
        tray.querySelector('.tray-result').replaceChildren(
            el('b', {}, String(a.distribution[i])),
            el('span', { class: 'tray-mark', html: right ? icons.check : icons.cross }),
            el('span', { class: 'sr-only' }, right ? 'correct answer' : 'wrong answer'));
    });
    const stat = (icon, ...text) => el('p', {}, el('i', { html: icon }), el('span', {}, ...text));
    $('result-stats').replaceChildren(
        stat(icons.target, a.totalAnswered
            ? `${a.correctCount} of ${a.totalAnswered} got it right (${a.accuracyPct}%)`
            : 'Nobody answered this one'),
        ...(a.fastestResponder ? [stat(icons.bolt, el('b', {}, a.fastestResponder.name), ` was fastest, ${a.fastestResponder.timeSec.toFixed(1)} s`)] : []));
    $('result-stats').hidden = false;
}

// ---- Standings and podium ------------------------------------------------

function standingRow(p, i, best) {
    return el('li', { class: `standing${p.rank === 1 ? ' is-first' : ''}`, style: `--i:${i};--share:${best ? p.score / best : 0};--tint:${avatarTint(p.avatar)}` },
        el('span', { class: 'standing-rank' }, String(p.rank)),
        el('span', { class: 'standing-bob', html: avatarSvg(p.avatar) }),
        el('span', { class: 'standing-name' }, p.name),
        p.streak >= 2 ? el('span', { class: 'chip chip-streak', title: 'Current streak' }, el('i', { html: icons.flame }), String(p.streak)) : null,
        el('span', { class: 'standing-score' }, points(p.score)));
}

function renderStandings(top, isFinal) {
    $('standings').replaceChildren(...top.map((p, i) => standingRow(p, i, top[0].score)));
    $('scoreboard-next-btn').textContent = isFinal ? 'Reveal the winner' : 'Next question';
}

function showPodium(finalRanking, animate = true) {
    ranking = finalRanking;
    show('podium');
    $('runner-ups').replaceChildren(...ranking.slice(3, 6).map((p, i) => standingRow({ ...p, streak: 0 }, i, 0)));
    playPodium(animate);
}

function playPodium(animate = true) {
    $('screen-podium').classList.remove('is-done');
    renderPodium({
        stage: $('podium-stage'), title: $('podium-title'), ranking, animate,
        onDone: () => $('screen-podium').classList.add('is-done')
    });
}

// ---- Engine events -------------------------------------------------------

function bindTransport(t) {
    t.on('connect', () => {
        setConnection('');
        const saved = session.get(SESSION_KEY);
        if (saved?.pin && saved.hostToken) t.emit('hostReconnect', saved);
        else t.emit('hostCreateGame', {});
        if (t.mode === 'server') renderRoomStatus('open');
    });
    t.on('disconnect', () => {
        busy = false;
        setConnection('Connection lost. Reconnecting…');
        sound.stopCountdownMusic();
    });
    t.on('connect_error', () => setConnection("Can't reach the server. Retrying…"));
    t.on('roomStatus', ({ status }) => renderRoomStatus(status));
    t.on('hostReconnectError', () => {
        session.clear(SESSION_KEY);
        t.emit('hostCreateGame', {});
    });
    t.on('sessionReplaced', ({ message }) => {
        session.clear(SESSION_KEY);
        wakeLock.set(false);
        sound.stopLobbyMusic();
        sound.stopCountdownMusic();
        $('replaced-message').textContent = message;
        $('replaced-dialog').showModal();
    });
    t.on('actionError', ({ message }) => {
        busy = false;
        toast(message);
    });

    t.on('gameCreated', data => {
        pin = data.pin;
        players = [];
        session.set(SESSION_KEY, { pin, hostToken: data.hostToken });
        applySettings(data.settings);
        applyQuiz(data.currentQuiz);
        renderJoin();
        renderPlayers();
        show('lobby');
        wakeLock.set(true);
        sound.startLobbyMusic();
    });

    t.on('hostStateRestored', data => {
        pin = data.pin;
        players = data.players;
        session.set(SESSION_KEY, { pin, hostToken: data.hostToken });
        applySettings(data.settings);
        applyQuiz(data.currentQuiz);
        renderJoin();
        renderPlayers();
        wakeLock.set(data.state !== 'gameOver');
        $('progress-badge').textContent = `Question ${data.questionIndex + 1} of ${data.totalQuestions}`;

        if (data.state === 'lobby') {
            show('lobby');
            sound.startLobbyMusic();
        } else if (data.state === 'playing' || data.state === 'questionResults') {
            show('question');
            renderQuestion({ ...data, ...data.question });
            if (data.analytics) revealAnswer(data.analytics);
            else sound.startCountdownMusic();
        } else if (data.state === 'scoreboard') {
            show('scoreboard');
            renderStandings(data.topPlayers, data.isFinal);
        } else {
            showPodium(data.finalRanking, false);
        }
    });

    t.on('settingsUpdated', applySettings);
    t.on('quizUpdated', data => {
        applyQuiz(data);
        toast(`Quiz set to ${quiz.title}`, 'ok', 2200);
    });
    t.on('quizError', ({ message }) => {
        toast(message);
        renderPacks();
    });

    t.on('playerJoined', player => {
        players = [...players.filter(p => p.publicId !== player.publicId), player];
        renderPlayers();
        sound.playAnswerClick();
    });
    t.on('playerLeft', ({ publicId }) => {
        players = players.filter(p => p.publicId !== publicId);
        renderPlayers();
    });
    t.on('playerConnectionUpdate', player => {
        players = players.map(p => (p.publicId === player.publicId ? player : p));
        renderPlayers();
    });

    t.on('showQuestion', data => {
        show('question');
        renderQuestion(data);
        sound.startCountdownMusic();
    });
    t.on('timerUpdate', left => {
        renderTimer(left);
        sound.updateTimerTick(left);
    });
    t.on('updateAnswerCount', renderAnswerCount);
    t.on('showCorrectAnswer', analytics => {
        busy = false;
        revealAnswer(analytics);
        sound.stopCountdownMusic();
        sound.playTimesUp();
    });
    t.on('showScoreboard', (top, isFinal) => {
        show('scoreboard');
        renderStandings(top, isFinal);
        sound.playScoreboardFanfare();
    });
    t.on('showGameOver', finalRanking => {
        wakeLock.set(false);
        showPodium(finalRanking);
    });
}

// ---- Controls ------------------------------------------------------------

function bindControls() {
    $('start-btn').addEventListener('click', () => act('hostStartGame'));
    $('next-btn').addEventListener('click', () => act('hostNext'));
    $('scoreboard-next-btn').addEventListener('click', () => act('hostNext'));
    $('skip-btn').addEventListener('click', () => act('hostSkipTimer'));
    $('rematch-btn').addEventListener('click', () => act('hostRematch'));
    $('add-bot-btn').addEventListener('click', () => send('hostAddBot'));

    $('podium-skip-btn').addEventListener('click', skipPodium);
    $('podium-replay-btn').addEventListener('click', () => playPodium());
    $('podium-board-btn').addEventListener('click', () => {
        $('full-board').replaceChildren(...ranking.map((p, i) => standingRow({ ...p, streak: 0 }, Math.min(i, 12), 0)));
        $('board-dialog').showModal();
    });
    const newRoom = () => {
        session.clear(SESSION_KEY);
        confetti.stop();
        if ($('replaced-dialog').open) location.reload();
        else transport.emit('hostCreateGame', {});
    };
    $('new-game-btn').addEventListener('click', newRoom);
    $('replaced-ok').addEventListener('click', newRoom);
    $('replaced-dialog').addEventListener('cancel', e => e.preventDefault());

    $('qr-btn').addEventListener('click', () => $('qr-dialog').showModal());
    $('confirm-ok').addEventListener('click', () => $('confirm-dialog').close('ok'));
    $('copy-link-btn').addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText($('player-link').href);
            toast('Link copied', 'ok', 2000);
        } catch {
            toast($('player-link').href, 'info', 8000);
        }
    });

    $('pack-list').addEventListener('change', e => {
        if (e.target.value !== 'custom') send('hostSelectQuiz', { quizId: e.target.value });
    });
    const builder = createQuizBuilder({
        onSave: ({ title, questions }) => send('hostSelectQuiz', { customQuestions: questions, quizTitle: title })
    });
    $('open-builder-btn').addEventListener('click', () => builder.open(quiz));

    for (const input of document.querySelectorAll('input[name="timer"]')) {
        input.addEventListener('change', () => send('hostUpdateSettings', { settings: { questionTimer: Number(input.value) } }));
    }
    for (const input of document.querySelectorAll('[data-setting]')) {
        input.addEventListener('change', () => send('hostUpdateSettings', { settings: { [input.dataset.setting]: input.checked } }));
    }

    const fullscreen = $('fullscreen-btn');
    fullscreen.hidden = !document.fullscreenEnabled;
    fullscreen.addEventListener('click', () => {
        (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
    });

    document.addEventListener('keydown', e => {
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || document.querySelector('dialog[open]')) return;
        const key = e.key.toLowerCase();
        if (key === 'm') $('sound-btn').click();
        else if (key === 'f') fullscreen.click();
        else if ((key === ' ' || key === 'enter') && !e.target.closest?.('button, a, input, label')) {
            const next = screen === 'question' ? $('next-btn') : screen === 'scoreboard' ? $('scoreboard-next-btn') : null;
            if (!next || next.hidden) return;
            e.preventDefault();
            next.click();
        }
    });
}

hydrateIcons();
setupDialogs();
setupSound($('sound-btn'), sound, icons);
bindControls();
transport = await createTransport('host');
bindTransport(transport);
