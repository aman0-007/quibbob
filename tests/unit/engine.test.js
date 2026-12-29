import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { createEngine, rankPlayers, scoreAnswer } from '../../src/core/engine.js';
import { quizPacks } from '../../src/core/quizzes.js';
import { Hub } from '../../src/net/hub.js';

const QUIZ = [
    { text: 'One?', answers: ['a', 'b', 'c', 'd'], correct: 1 },
    { text: 'Two?', answers: ['a', 'b', 'c', 'd'], correct: 3 }
];

function setup(config) {
    const hub = new Hub();
    const engine = createEngine(hub, { pinDigits: 6, ...config });
    const client = () => {
        const log = [];
        const link = hub.connect((event, args) => log.push({ event, args }));
        return {
            log,
            emit: (event, data) => link.receive(event, data),
            close: () => link.close(),
            last: event => log.findLast(entry => entry.event === event)?.args[0],
            count: event => log.filter(entry => entry.event === event).length
        };
    };
    const host = client();
    host.emit('hostCreateGame', {});
    const { pin, hostToken } = host.last('gameCreated');
    const act = (event, data) => host.emit(event, { pin, ...data });
    act('hostSelectQuiz', { customQuestions: QUIZ, quizTitle: 'Test' });
    const join = (name, avatar = 'mossy') => {
        const c = client();
        c.emit('playerJoinGame', { pin, name, avatar });
        c.answer = answerIndex => c.emit('submitAnswer', { pin, answerIndex });
        return c;
    };
    return { hub, engine, client, host, act, join, pin, hostToken, game: () => engine.games.get(pin) };
}

describe('engine', () => {
    beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 }));
    afterEach(() => mock.timers.reset());

    it('plays a full game and reports the winner', () => {
        const { host, act, join, engine } = setup();
        const ana = join('Ana');
        const bo = join('Bo');
        act('hostStartGame');
        assert.equal(host.last('showQuestion').text, 'One?');
        assert.equal(host.last('showQuestion').correct, undefined, 'the answer is not leaked');

        mock.timers.tick(2000);
        ana.answer(1);
        bo.answer(0);
        assert.deepEqual(host.last('showCorrectAnswer').distribution, [1, 1, 0, 0]);
        assert.equal(ana.last('questionResult').points, 950);
        assert.equal(bo.last('questionResult').outcome, 'incorrect');

        act('hostNext');
        assert.equal(ana.last('showStanding').rank, 1);
        act('hostNext');
        mock.timers.tick(2000);
        ana.answer(3);
        bo.answer(3);
        assert.equal(ana.last('questionResult').points, 1025, 'streak bonus');
        act('hostNext');
        act('hostNext');
        assert.deepEqual(host.last('showGameOver').map(p => [p.name, p.rank]), [['Ana', 1], ['Bo', 2]]);
        assert.equal(ana.last('showGameOverPlayer').accuracyPct, 100);
        engine.shutdown();
    });

    it('keeps the round open for players who have not answered when an answerer drops out', () => {
        const { host, act, join } = setup();
        const [ana, bo, cy] = [join('Ana'), join('Bo'), join('Cy')];
        act('hostStartGame');
        ana.answer(1);
        ana.close();
        bo.answer(1);
        assert.equal(host.count('showCorrectAnswer'), 0);
        assert.deepEqual(host.last('updateAnswerCount'), { count: 2, total: 3 });
        cy.answer(1);
        assert.equal(host.count('showCorrectAnswer'), 1);
    });

    it('ends the round on time and breaks the streak of silent players', () => {
        const { host, act, join } = setup();
        const ana = join('Ana');
        act('hostStartGame');
        ana.answer(1);
        act('hostNext');
        act('hostNext');
        mock.timers.tick(20_250);
        assert.equal(host.last('timerUpdate'), 0);
        assert.equal(ana.last('questionResult').outcome, 'timeout');
        assert.equal(ana.last('questionResult').streak, 0);
    });

    it('accepts one answer per round and rejects nonsense', () => {
        const { act, join } = setup();
        const ana = join('Ana');
        join('Bo');
        act('hostStartGame');
        for (const bad of [-1, 4, 1.5, '1', null]) ana.answer(bad);
        assert.equal(ana.count('answerRejected'), 5);
        ana.answer(1);
        ana.answer(2);
        assert.equal(ana.count('answerReceived'), 1);
        assert.equal(ana.count('answerRejected'), 6);
    });

    it('validates joins', () => {
        const { client, join, pin, act, game } = setup();
        join('Ana');
        assert.match(join('ana').last('joinError').message, /already has that nickname/);
        assert.match(join('   ').last('joinError').message, /Nicknames/);
        assert.match(join('x'.repeat(25)).last('joinError').message, /Nicknames/);
        const lost = client();
        lost.emit('playerJoinGame', { pin: '000000', name: 'Lost' });
        assert.match(lost.last('joinError').message, /No game found/);
        join('Eve', '<svg onload=alert(1)>');
        assert.equal(game().players.at(-1).avatar, 'mossy', 'unknown avatars fall back');
        act('hostStartGame');
        assert.match(join('Late').last('joinError').message, /already started/);
        assert.equal(pin.length, 6);
    });

    it('frees a nickname when its owner leaves, or stays offline in the lobby', () => {
        const { join, game } = setup();
        const ana = join('Ana');
        ana.emit('playerLeave', {});
        assert.equal(game().players.length, 0);
        const again = join('Ana');
        assert.ok(again.last('joinSuccess'));
        again.close();
        assert.ok(join('Ana').last('joinError'), 'held for a short while');
        mock.timers.tick(21_000);
        assert.ok(join('Ana').last('joinSuccess'));
        assert.equal(game().players.length, 1);
    });

    it('only lets the host run the game', () => {
        const { join, pin, game, client } = setup();
        const ana = join('Ana');
        ana.emit('hostStartGame', { pin });
        ana.emit('hostNext', { pin });
        assert.equal(game().state, 'lobby');
        assert.equal(ana.count('actionError'), 2);
        const thief = client();
        thief.emit('hostReconnect', { pin, hostToken: 'host_guess' });
        assert.ok(thief.last('hostReconnectError'));
    });

    it('restores a player mid-question and replaces the old connection', () => {
        const { client, join, act, pin } = setup();
        const ana = join('Ana');
        join('Bo');
        act('hostStartGame');
        mock.timers.tick(5000);
        const { token } = ana.last('joinSuccess');
        const phone = client();
        phone.emit('playerReconnect', { pin, token });
        const state = phone.last('playerStateRestored');
        assert.equal(state.gameState, 'playing');
        assert.equal(state.controller.msRemaining, 15_000);
        assert.ok(ana.last('sessionReplaced'));
        ana.answer(1);
        assert.ok(ana.last('answerRejected'));
        phone.emit('submitAnswer', { pin, answerIndex: 1 });
        assert.ok(phone.last('answerReceived'));
    });

    it('survives a host reload through a snapshot', () => {
        const first = setup();
        const ana = first.join('Ana');
        first.act('hostStartGame');
        mock.timers.tick(4000);
        const saved = first.engine.snapshot(first.pin);
        first.engine.shutdown();

        const hub = new Hub();
        const engine = createEngine(hub);
        const { pin, hostToken } = engine.restore(saved);
        const log = [];
        const link = hub.connect((event, args) => log.push([event, args[0]]));
        link.receive('hostReconnect', { pin, hostToken });
        const state = log.find(([event]) => event === 'hostStateRestored')[1];
        assert.equal(state.state, 'playing');
        assert.equal(state.timeRemaining, 16);
        assert.equal(state.players[0].connected, false);
        mock.timers.tick(16_250);
        assert.ok(log.some(([event]) => event === 'showCorrectAnswer'));
        assert.equal(engine.restore(JSON.stringify({ version: 99 })), null);
        assert.ok(ana.last('joinSuccess').token);
    });

    it('does not mix up players whose old connection ids are reused after a host reload', () => {
        const first = setup();
        const tokens = ['Ana', 'Bo', 'Cy'].map(name => first.join(name).last('joinSuccess').token);
        const hub = new Hub();
        const { pin } = createEngine(hub).restore(first.engine.snapshot(first.pin));
        const logs = tokens.toReversed().map(token => {
            const log = [];
            hub.connect((event, args) => log.push([event, args[0]])).receive('playerReconnect', { pin, token });
            return log;
        });
        assert.deepEqual(logs.map(log => log.map(([event, data]) => [event, data.player?.name])),
            ['Cy', 'Bo', 'Ana'].map(name => [['playerStateRestored', name]]));
    });

    it('starts a rematch with the same room and players', () => {
        const { host, act, join, game } = setup();
        const ana = join('Ana');
        const bo = join('Bo');
        act('hostStartGame');
        act('hostSkipTimer');
        for (let i = 0; i < 2; i++) act('hostNext');
        act('hostSkipTimer');
        for (let i = 0; i < 2; i++) act('hostNext');
        assert.equal(game().state, 'gameOver');
        bo.close();
        act('hostRematch');
        assert.equal(host.last('hostStateRestored').state, 'lobby');
        assert.equal(ana.last('playerStateRestored').gameState, 'lobby');
        assert.deepEqual(game().players.map(p => [p.name, p.score]), [['Ana', 0]]);
        mock.timers.tick(31 * 60_000);
        assert.ok(game(), 'the finished-game expiry was cancelled');
    });

    it('keeps the right answer right when shuffling, even with duplicate texts', () => {
        const { act, join, game } = setup();
        join('Ana');
        const same = [{ text: 'Q', answers: ['x', 'x', 'right', 'x'], correct: 2 }];
        act('hostSelectQuiz', { customQuestions: same });
        act('hostUpdateSettings', { settings: { shuffleAnswers: true, shuffleQuestions: true } });
        act('hostStartGame');
        const [q] = game().activeQuestions;
        assert.equal(q.answers[q.correct], 'right');
        assert.equal(game().quizQuestions[0].correct, 2, 'the original quiz is untouched');
    });

    it('runs bots and lets them finish a round', () => {
        const { host, act, game } = setup();
        for (let i = 0; i < 8; i++) act('hostAddBot');
        assert.equal(game().players.length, 6);
        assert.match(host.last('actionError').message, /plenty of bots/);
        act('hostStartGame');
        mock.timers.tick(15_000);
        assert.equal(host.count('showCorrectAnswer'), 1);
        assert.equal(host.last('showCorrectAnswer').totalAnswered, 6);
    });

    it('tells players when an abandoned game closes', () => {
        const { host, join, engine } = setup();
        const ana = join('Ana');
        host.close();
        mock.timers.tick(15 * 60_000);
        assert.ok(ana.last('gameClosed'));
        assert.equal(engine.games.size, 0);
    });

    it('rejects invalid settings and quizzes', () => {
        const { host, act, game } = setup();
        act('hostUpdateSettings', { settings: { questionTimer: 3 } });
        act('hostUpdateSettings', { settings: { streakBonus: 'yes' } });
        assert.equal(host.count('actionError'), 2);
        act('hostUpdateSettings', { settings: { questionTimer: '30', unknown: 1 } });
        assert.equal(game().settings.questionTimer, 30);
        assert.equal(game().settings.unknown, undefined);
        for (const quizId of ['nope', '__proto__', 'constructor']) act('hostSelectQuiz', { quizId });
        act('hostSelectQuiz', { customQuestions: [] });
        act('hostSelectQuiz', { customQuestions: [{ ...QUIZ[0], correct: 4 }] });
        assert.equal(host.count('quizError'), 5);
        assert.equal(game().quizTitle, 'Test');
    });
});

describe('scoring', () => {
    it('rewards speed and caps the streak bonus', () => {
        const base = { timerTotal: 20, streakBonus: true };
        assert.equal(scoreAnswer({ ...base, elapsedSec: 0, streak: 1 }), 1000);
        assert.equal(scoreAnswer({ ...base, elapsedSec: 20, streak: 1 }), 500);
        assert.equal(scoreAnswer({ ...base, elapsedSec: 20, streak: 50 }), 800);
        assert.equal(scoreAnswer({ ...base, streakBonus: false, elapsedSec: 20, streak: 50 }), 500);
    });

    it('shares ranks on ties', () => {
        const ranks = rankPlayers([5, 9, 9, 1].map(score => ({ score, correctCount: 0 }))).map(p => p.rank);
        assert.deepEqual(ranks, [1, 1, 3, 4]);
    });
});

describe('quiz packs', () => {
    for (const pack of Object.values(quizPacks)) {
        it(`${pack.id} is well formed`, async () => {
            const { validateQuestions } = await import('../../src/core/validate.js');
            assert.equal(validateQuestions(pack.questions).ok, true);
            for (const q of pack.questions) assert.equal(new Set(q.answers).size, 4, q.text);
        });
    }
});
