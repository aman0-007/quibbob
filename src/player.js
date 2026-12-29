import './styles/base.css';
import './styles/player.css';
import { AVATAR_IDS } from './core/avatarIds.js';
import { createTransport } from './net/transport.js';
import { AVATARS, avatarSvg, avatarTint } from './ui/avatars.js';
import { confetti } from './ui/confetti.js';
import { $, el, isTyping, ordinal, points, session, setupDialogs, setupSound, toast } from './ui/dom.js';
import { BLOCKS, hydrateIcons, icons } from './ui/icons.js';
import { sound } from './ui/sound.js';
import { wakeLock } from './ui/wakeLock.js';

const SESSION_KEY = 'qb_player_session';
const PROFILE_KEY = 'qb_profile';
const SCREENS = ['join', 'status', 'answer', 'report'];

let transport;
let me = { name: '', avatar: AVATAR_IDS[Math.floor(Math.random() * AVATAR_IDS.length)] };
let pin = '';
let answered = false;
let fuse = null;

// ---- Screens -------------------------------------------------------------

function show(next) {
    document.body.dataset.screen = next;
    for (const name of SCREENS) $(`screen-${name}`).hidden = name !== next;
    if (next !== 'answer') stopFuse();
    if (next !== 'report') confetti.stop();
    if (next === 'join' || next === 'report') $('question-badge').hidden = true;
    window.scrollTo(0, 0);
}

function status(mood, title, detail = '', { score = null, streak = 0 } = {}) {
    show('status');
    const screen = $('screen-status');
    screen.dataset.mood = mood;
    screen.style.setProperty('--tint', avatarTint(me.avatar));
    const bob = $('status-bob');
    bob.innerHTML = avatarSvg(me.avatar);
    $('status-title').textContent = title;
    $('status-detail').textContent = detail;
    $('status-score').textContent = score === null ? '' : `Total: ${points(score)}`;
    $('streak-badge').hidden = streak < 2;
    $('streak-count').textContent = `${streak} in a row`;
}

const showLobby = () => status('calm', `You're in, ${me.name}!`, 'Find yourself on the big screen. The host will start soon.');

function setConnection(message) {
    $('connection-badge').textContent = message;
    $('connection-badge').hidden = !message;
}

function setJoinStatus(message, isError = false) {
    $('join-status').textContent = message;
    $('join-status').classList.toggle('is-error', isError);
}

function backToJoin() {
    session.clear(SESSION_KEY);
    wakeLock.set(false);
    setConnection('');
    $('join-btn').disabled = false;
    $('join-btn').textContent = 'Join game';
    setJoinStatus('');
    show('join');
}

function setQuestionBadge(index, total) {
    $('question-badge').textContent = `${index + 1} of ${total}`;
    $('question-badge').hidden = false;
}

// ---- Joining -------------------------------------------------------------

function selectAvatar(id) {
    me.avatar = id;
    for (const input of document.querySelectorAll('input[name="avatar"]')) input.checked = input.value === id;
    const bob = AVATARS.find(a => a.id === id);
    $('picked').innerHTML = avatarSvg(id);
    $('picked').style.setProperty('--tint', bob.tint);
    $('picked-name').textContent = bob.name;
}

function setupJoin() {
    try {
        const saved = JSON.parse(localStorage.getItem(PROFILE_KEY));
        if (AVATAR_IDS.includes(saved?.avatar)) me.avatar = saved.avatar;
        if (typeof saved?.name === 'string') $('name-input').value = saved.name.slice(0, 24);
    } catch { /* storage blocked */ }

    const urlPin = (new URLSearchParams(location.search).get('pin') ?? '').replace(/\D/g, '').slice(0, 6);
    $('pin-input').value = urlPin;
    document.body.classList.toggle('has-pin', Boolean(urlPin));

    $('avatar-grid').append(...AVATARS.map(a => el('label', { class: 'avatar-option', style: `--tint:${a.tint}`, title: a.name },
        el('input', { type: 'radio', name: 'avatar', value: a.id, 'aria-label': a.name }),
        el('span', { html: avatarSvg(a.id) }))));
    $('avatar-grid').addEventListener('change', e => selectAvatar(e.target.value));
    $('shuffle-avatar').addEventListener('click', () => {
        const others = AVATAR_IDS.filter(id => id !== me.avatar);
        selectAvatar(others[Math.floor(Math.random() * others.length)]);
    });
    selectAvatar(me.avatar);
    $('parade').append(...['radish', 'puffer', 'teapot', 'snaily', 'cactina'].map(id => el('span', { html: avatarSvg(id) })));

    $('pin-input').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, ''); });
    $('join-form').addEventListener('submit', e => {
        e.preventDefault();
        if ($('join-btn').disabled) return;
        const wantedPin = $('pin-input').value.trim();
        const name = $('name-input').value.trim();
        if (wantedPin.length < 4) {
            setJoinStatus('Enter the PIN from the big screen.', true);
            return $('pin-input').focus();
        }
        if (!name) {
            setJoinStatus('Enter a nickname.', true);
            return $('name-input').focus();
        }
        $('join-btn').disabled = true;
        $('join-btn').textContent = 'Joining…';
        setJoinStatus('');
        try {
            localStorage.setItem(PROFILE_KEY, JSON.stringify({ name, avatar: me.avatar }));
        } catch { /* storage blocked */ }
        transport.emit('playerJoinGame', { pin: wantedPin, name, avatar: me.avatar });
    });
}

function leave() {
    transport.emit('playerLeave', {});
    transport.hangUp();
    backToJoin();
}

// ---- Answering -----------------------------------------------------------

function stopFuse() {
    fuse?.cancel();
    fuse = null;
}

function showController(data) {
    answered = false;
    show('answer');
    setQuestionBadge(data.questionIndex, data.totalQuestions);
    $('answer-question').textContent = data.text ?? 'Look at the big screen, then tap your block.';
    $('answer-question').classList.toggle('is-hint', !data.text);
    $('answer-buttons').classList.toggle('no-labels', !data.answers);
    $('answer-buttons').replaceChildren(...BLOCKS.map((block, i) => el('button', {
        class: `slab slab-${block.key}`, type: 'button', 'aria-label': data.answers?.[i] ?? block.name, onclick: () => submit(i)
    },
    el('span', { class: 'slab-shape', html: block.svg }),
    el('span', { class: 'slab-text' }, data.answers?.[i] ?? block.name),
    el('kbd', { 'aria-hidden': 'true' }, String(i + 1)))));

    stopFuse();
    const from = data.msRemaining / (data.totalTime * 1000);
    fuse = $('fuse-fill').animate([{ transform: `scaleX(${from})` }, { transform: 'scaleX(0)' }], { duration: data.msRemaining, fill: 'forwards' });
}

function submit(index) {
    if (answered) return;
    answered = true;
    [...$('answer-buttons').children].forEach((button, i) => {
        button.disabled = true;
        button.classList.toggle('is-picked', i === index);
    });
    sound.playAnswerClick();
    transport.emit('submitAnswer', { pin, answerIndex: index });
}

function showResult(result, isReplay = false) {
    const { outcome, points: gained, score, streak } = result;
    if (outcome === 'correct') status('happy', 'Correct!', `+${points(gained)} points`, { score, streak });
    else if (outcome === 'incorrect') status('sad', 'Not this time', 'You wobble, but you never fall over.', { score });
    else status('sad', "Time's up", 'Get your answer in before the timer runs out.', { score });
    if (isReplay) return;
    if (outcome === 'correct') sound.playCorrect();
    else sound.playIncorrect();
}

// ---- Report --------------------------------------------------------------

function showReport(report, isReplay = false) {
    wakeLock.set(false);
    show('report');
    const { rank, totalPlayers, score, correctCount, totalQuestions, accuracyPct, maxStreak, top3 } = report;
    const onPodium = rank <= 3;
    $('screen-report').dataset.rank = onPodium ? rank : 'other';
    $('report-bob').innerHTML = avatarSvg(me.avatar);
    $('report-rank').textContent = ordinal(rank);
    $('report-title').textContent = { 1: 'You won!', 2: 'So close!', 3: 'On the podium!' }[rank] ?? `${ordinal(rank)} of ${totalPlayers}`;
    $('report-score').textContent = `${points(score)} points`;
    $('report-accuracy').textContent = `${accuracyPct}%`;
    $('report-correct').textContent = `${correctCount} of ${totalQuestions}`;
    $('report-streak').textContent = maxStreak;
    $('report-top').replaceChildren(...top3.map(p => el('li', {},
        el('b', {}, String(p.rank)),
        el('span', { class: 'mini-bob', html: avatarSvg(p.avatar) }),
        el('span', { class: 'report-top-name' }, p.name),
        el('span', {}, points(p.score)))));
    if (isReplay) return;
    if (onPodium) {
        confetti.celebrate();
        sound.playChampionFanfare();
        sound.triggerHaptic('correct');
    } else {
        sound.playScoreboardFanfare();
    }
}

// ---- Engine events -------------------------------------------------------

function bindTransport(t) {
    t.on('connect', () => {
        $('join-btn').disabled = false;
        const saved = session.get(SESSION_KEY);
        if (saved?.pin && saved.token) {
            me = { name: saved.name, avatar: saved.avatar };
            pin = saved.pin;
            setConnection('Reconnecting…');
            t.emit('playerReconnect', { pin: saved.pin, token: saved.token });
        } else {
            setConnection('');
            setJoinStatus('');
        }
    });
    t.on('disconnect', () => {
        if (session.get(SESSION_KEY)) setConnection('Connection lost. Reconnecting…');
        else if (t.mode === 'server') {
            $('join-btn').disabled = true;
            setJoinStatus('Connection lost. Reconnecting…', true);
        }
    });
    t.on('connect_error', () => setJoinStatus("Can't reach the server. Retrying…", true));

    t.on('joinSuccess', data => {
        pin = data.pin;
        me = { name: data.name, avatar: data.avatar };
        session.set(SESSION_KEY, { pin, token: data.token, ...me });
        $('join-btn').textContent = 'Join game';
        $('join-btn').disabled = false;
        wakeLock.set(true);
        showLobby();
    });
    t.on('joinError', ({ message }) => {
        $('join-btn').disabled = false;
        $('join-btn').textContent = 'Join game';
        setJoinStatus(message, true);
    });

    t.on('playerStateRestored', data => {
        setConnection('');
        pin = data.pin;
        me = { name: data.player.name, avatar: data.player.avatar };
        session.set(SESSION_KEY, { pin, token: data.token, ...me });
        wakeLock.set(data.gameState !== 'gameOver');
        const { score } = data.player;
        if (data.gameState === 'lobby') {
            $('question-badge').hidden = true;
            return showLobby();
        }
        if (data.gameState === 'gameOver') return showReport(data.report, true);
        setQuestionBadge(data.questionIndex, data.totalQuestions);
        if (data.controller) showController(data.controller);
        else if (data.gameState === 'playing') status('calm', 'Locked in', 'Waiting for everyone else.', { score });
        else if (data.result) showResult(data.result, true);
        else status('calm', 'Standings are up', 'Look at the big screen.', { score });
    });
    t.on('playerReconnectError', ({ message }) => {
        backToJoin();
        setJoinStatus(message, true);
    });

    for (const event of ['playerKicked', 'sessionReplaced', 'gameClosed']) {
        t.on(event, ({ message }) => {
            // After the final report there is nothing left to interrupt.
            if (event === 'gameClosed' && document.body.dataset.screen === 'report') {
                session.clear(SESSION_KEY);
                return;
            }
            t.hangUp();
            backToJoin();
            toast(message, 'info', 6000);
        });
    }

    t.on('showController', data => {
        wakeLock.set(true);
        showController(data);
        sound.triggerHaptic('tap');
    });
    t.on('answerReceived', ({ answerIndex }) => {
        status('calm', 'Locked in', `You picked the ${BLOCKS[answerIndex].name}. Waiting for everyone else.`);
    });
    t.on('answerRejected', ({ message }) => {
        toast(message);
        answered = false;
        for (const button of $('answer-buttons').children) {
            button.disabled = false;
            button.classList.remove('is-picked');
        }
    });
    t.on('questionResult', result => showResult(result));
    t.on('showStanding', ({ rank, total, score, isFinal }) => {
        if (isFinal) status('calm', 'That was the last one', 'Watch the big screen for the winner.', { score });
        else status('calm', `You're ${ordinal(rank)} of ${total}`, 'Next question coming up.', { score });
    });
    t.on('showGameOverPlayer', report => showReport(report));
}

document.addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
    if (e.key.toLowerCase() === 'm') return $('sound-btn').click();
    if (document.body.dataset.screen !== 'answer') return;
    const index = ['1', '2', '3', '4'].indexOf(e.key);
    if (index >= 0) {
        e.preventDefault();
        submit(index);
    }
});

hydrateIcons();
setupDialogs();
setupSound($('sound-btn'), sound, icons);
setupJoin();
$('leave-btn').addEventListener('click', leave);
$('new-game-btn').addEventListener('click', leave);
transport = await createTransport('player');
bindTransport(transport);
