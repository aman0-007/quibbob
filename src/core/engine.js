/**
 * Quibbob game engine.
 *
 * The engine only needs an `io`-shaped object (Socket.IO's server API), so the
 * same rules run in two places: inside Node with a real Socket.IO server, and
 * inside the host's browser tab with the in-memory hub from `net/hub.js`.
 */
import { quizPacks } from './quizzes.js';
import { AVATAR_IDS, DEFAULT_AVATAR } from './avatarIds.js';
import {
    LIMITS, cleanName, isPlainObject, normalizePin, validateQuestions, validateSettings
} from './validate.js';

const DEFAULT_CONFIG = {
    ...LIMITS,
    pinDigits: 4,
    hostDisconnectTtlMs: 15 * 60 * 1000,
    gameOverTtlMs: 30 * 60 * 1000,
    // How long an offline lobby player keeps their nickname reserved.
    nameHoldMs: 20 * 1000,
    log: () => {}
};

const DEFAULT_SETTINGS = {
    questionTimer: 20,
    shuffleQuestions: false,
    shuffleAnswers: false,
    streakBonus: true,
    showAnswersOnDevice: true
};

const BOT_NAMES = ['Dot', 'Pip', 'Mo', 'Bibi', 'Otto', 'Zuzu', 'Kip', 'Lulu'];
const SNAPSHOT_VERSION = 1;

function randomInt(max) {
    // Rejection sampling keeps the distribution uniform.
    const limit = Math.floor(0x100000000 / max) * max;
    const buffer = new Uint32Array(1);
    do globalThis.crypto.getRandomValues(buffer); while (buffer[0] >= limit);
    return buffer[0] % max;
}

function generateToken(prefix) {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(18));
    return `${prefix}_${Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')}`;
}

function shuffle(list) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

function cloneQuestions(questions) {
    return questions.map(q => ({ text: q.text, answers: [...q.answers], correct: q.correct }));
}

/** Shuffles answer order while tracking the correct one, even when texts repeat. */
function shuffleAnswers(question) {
    const order = shuffle([0, 1, 2, 3]);
    return {
        text: question.text,
        answers: order.map(i => question.answers[i]),
        correct: order.indexOf(question.correct)
    };
}

const hasPack = id => typeof id === 'string' && Object.hasOwn(quizPacks, id);
const playersRoom = pin => `players:${pin}`;

function toPublicPlayer(p) {
    return {
        id: p.id,
        publicId: p.publicId,
        name: p.name,
        avatar: p.avatar,
        isBot: p.isBot,
        connected: p.connected,
        score: p.score,
        streak: p.streak,
        maxStreak: p.maxStreak,
        correctCount: p.correctCount,
        hasAnswered: p.hasAnswered,
        lastPoints: p.lastPoints,
        isCorrect: p.isCorrect
    };
}

/** Standard competition ranking: equal scores share a rank (1, 1, 3). */
export function rankPlayers(players) {
    let rank = 0;
    let previous = null;
    return [...players]
        .sort((a, b) => b.score - a.score || b.correctCount - a.correctCount)
        .map((p, i) => {
            if (p.score !== previous) {
                rank = i + 1;
                previous = p.score;
            }
            return { ...toPublicPlayer(p), rank };
        });
}

export function scoreAnswer({ elapsedSec, timerTotal, streak, streakBonus }) {
    const speed = Math.max(0, Math.min(1, 1 - elapsedSec / timerTotal));
    const bonus = streakBonus ? Math.min((streak - 1) * 75, 300) : 0;
    return 500 + Math.round(speed * 500) + bonus;
}

function buildReport(player, ranked, totalQuestions) {
    const entry = ranked.find(r => r.publicId === player.publicId);
    return {
        rank: entry ? entry.rank : ranked.length,
        totalPlayers: ranked.length,
        score: player.score,
        correctCount: player.correctCount,
        totalQuestions,
        accuracyPct: totalQuestions ? Math.round((player.correctCount / totalQuestions) * 100) : 0,
        maxStreak: player.maxStreak,
        top3: ranked.slice(0, 3).map(({ name, score, avatar, rank }) => ({ name, score, avatar, rank }))
    };
}

function resetStats(player) {
    Object.assign(player, {
        score: 0, streak: 0, maxStreak: 0, correctCount: 0, hasAnswered: false, lastPoints: 0, isCorrect: false
    });
}

function createPlayer(fields) {
    const player = { isBot: false, connected: true, disconnectedAt: null, ...fields };
    resetStats(player);
    return player;
}

function createRateLimiter() {
    const buckets = new Map();
    return function allow(action, max, windowMs) {
        const now = Date.now();
        const entry = buckets.get(action);
        if (!entry || now >= entry.resetAt) {
            buckets.set(action, { count: 1, resetAt: now + windowMs });
            return true;
        }
        return ++entry.count <= max;
    };
}

export function createEngine(io, customConfig = {}) {
    const config = { ...DEFAULT_CONFIG, ...customConfig };
    const games = new Map();
    const { log } = config;

    // ---- Lifecycle -------------------------------------------------------

    function stopRound(game) {
        clearInterval(game.timer);
        game.timer = null;
        game.botTimers.forEach(clearTimeout);
        game.botTimers = [];
    }

    function cancelCleanup(game) {
        clearTimeout(game.cleanupTimer);
        game.cleanupTimer = null;
    }

    function closeGame(pin, message) {
        const game = games.get(pin);
        if (!game) return;
        stopRound(game);
        cancelCleanup(game);
        games.delete(pin);
        if (message) io.to(playersRoom(pin)).emit('gameClosed', { message });
        log(`Closed game ${pin}`);
    }

    function scheduleCleanup(pin, game, delayMs) {
        cancelCleanup(game);
        game.cleanupTimer = setTimeout(() => {
            if (games.get(pin) === game) closeGame(pin, 'This game has ended.');
        }, delayMs);
        game.cleanupTimer.unref?.();
    }

    function allocatePin() {
        for (const digits of [config.pinDigits, 6]) {
            const min = 10 ** (digits - 1);
            for (let attempt = 0; attempt < 50; attempt++) {
                const pin = String(min + randomInt(9 * min));
                if (!games.has(pin)) return pin;
            }
        }
        return null;
    }

    // ---- Rounds ----------------------------------------------------------

    /** Players whose answer counts for this round: online now, or already answered. */
    function expectedAnswers(game) {
        return game.players.filter(p => p.connected || p.hasAnswered).length;
    }

    function secondsLeft(game) {
        return Math.max(0, Math.ceil((game.deadline - Date.now()) / 1000));
    }

    function emitAnswerCount(game) {
        io.to(game.hostId).emit('updateAnswerCount', { count: game.answers.length, total: expectedAnswers(game) });
    }

    function controllerPayload(game) {
        const q = game.activeQuestions[game.currentQuestion];
        const show = game.settings.showAnswersOnDevice;
        return {
            text: show ? q.text : null,
            answers: show ? q.answers : null,
            questionIndex: game.currentQuestion,
            totalQuestions: game.activeQuestions.length,
            totalTime: game.totalTime,
            msRemaining: Math.max(0, game.deadline - Date.now())
        };
    }

    /** The countdown follows the wall clock, so a throttled tab cannot stretch a round. */
    function runTimer(pin, game) {
        clearInterval(game.timer);
        let last = null;
        game.timer = setInterval(() => {
            if (games.get(pin) !== game || game.state !== 'playing') return stopRound(game);
            const left = secondsLeft(game);
            if (left !== last) {
                last = left;
                io.to(game.hostId).emit('timerUpdate', left);
            }
            if (left <= 0) endQuestion(pin, game);
        }, 250);
    }

    function scheduleBots(pin, game) {
        const remaining = game.deadline - Date.now();
        for (const bot of game.players) {
            if (!bot.isBot || bot.hasAnswered) continue;
            const delay = remaining * (0.12 + randomInt(60) / 100);
            game.botTimers.push(setTimeout(() => {
                const { correct } = game.activeQuestions[game.currentQuestion];
                const guess = randomInt(100) < 58 ? correct : randomInt(4);
                recordAnswer(pin, game, bot, guess);
                endIfEveryoneAnswered(pin, game);
            }, delay));
        }
    }

    function startQuestion(pin, game) {
        const q = game.activeQuestions[game.currentQuestion];
        stopRound(game);
        game.state = 'playing';
        game.totalTime = game.settings.questionTimer;
        game.startedAt = Date.now();
        game.deadline = game.startedAt + game.totalTime * 1000;
        game.answers = [];
        game.analytics = null;
        for (const p of game.players) Object.assign(p, { hasAnswered: false, lastPoints: 0, isCorrect: false });

        io.to(game.hostId).emit('showQuestion', {
            text: q.text,
            answers: q.answers,
            questionIndex: game.currentQuestion,
            totalQuestions: game.activeQuestions.length,
            totalTime: game.totalTime,
            totalPlayers: expectedAnswers(game)
        });
        io.to(playersRoom(pin)).emit('showController', controllerPayload(game));
        runTimer(pin, game);
        scheduleBots(pin, game);
    }

    function resultFor(player) {
        const outcome = !player.hasAnswered ? 'timeout' : player.isCorrect ? 'correct' : 'incorrect';
        return {
            outcome,
            points: player.lastPoints,
            score: player.score,
            isCorrect: player.isCorrect,
            hasAnswered: player.hasAnswered,
            streak: player.streak
        };
    }

    function endQuestion(pin, game) {
        if (game.state !== 'playing') return;
        stopRound(game);
        game.state = 'questionResults';

        const { correct } = game.activeQuestions[game.currentQuestion];
        const distribution = [0, 0, 0, 0];
        let fastest = null;
        for (const a of game.answers) {
            distribution[a.answerIndex]++;
            if (a.isCorrect && (!fastest || a.timeSec < fastest.timeSec)) fastest = { name: a.name, timeSec: a.timeSec };
        }
        const total = game.answers.length;
        const pct = n => (total ? Math.round((n / total) * 100) : 0);

        // Staying silent breaks a streak, exactly like a wrong answer.
        for (const p of game.players) if (!p.hasAnswered) p.streak = 0;

        game.analytics = {
            correctIndex: correct,
            distribution,
            percentages: distribution.map(pct),
            totalAnswered: total,
            correctCount: distribution[correct],
            accuracyPct: pct(distribution[correct]),
            fastestResponder: fastest
        };
        io.to(game.hostId).emit('showCorrectAnswer', game.analytics);
        for (const p of game.players) if (!p.isBot) io.to(p.id).emit('questionResult', resultFor(p));
    }

    function endIfEveryoneAnswered(pin, game) {
        if (game.state !== 'playing' || game.answers.length === 0) return;
        if (game.players.every(p => p.hasAnswered || !p.connected)) endQuestion(pin, game);
    }

    function recordAnswer(pin, game, player, answerIndex) {
        if (game.state !== 'playing' || player.hasAnswered) return false;
        const elapsedSec = Math.max(0.1, (Date.now() - game.startedAt) / 1000);
        const isCorrect = answerIndex === game.activeQuestions[game.currentQuestion].correct;

        player.hasAnswered = true;
        player.isCorrect = isCorrect;
        if (isCorrect) {
            player.correctCount++;
            player.streak++;
            player.maxStreak = Math.max(player.maxStreak, player.streak);
            player.lastPoints = scoreAnswer({
                elapsedSec,
                timerTotal: game.totalTime,
                streak: player.streak,
                streakBonus: game.settings.streakBonus
            });
            player.score += player.lastPoints;
        } else {
            player.lastPoints = 0;
            player.streak = 0;
        }
        game.answers.push({ name: player.name, answerIndex, timeSec: Number(elapsedSec.toFixed(2)), isCorrect });
        emitAnswerCount(game);
        return true;
    }

    function finishGame(pin, game) {
        game.state = 'gameOver';
        const ranking = rankPlayers(game.players);
        io.to(game.hostId).emit('showGameOver', ranking);
        for (const p of game.players) {
            if (!p.isBot) io.to(p.id).emit('showGameOverPlayer', buildReport(p, ranking, game.activeQuestions.length));
        }
        scheduleCleanup(pin, game, config.gameOverTtlMs);
    }

    // ---- Payloads --------------------------------------------------------

    function quizPayload(game) {
        return {
            quizId: game.quizId,
            quizTitle: game.quizTitle,
            questionsCount: game.quizQuestions.length,
            questions: game.quizQuestions
        };
    }

    function hostState(pin, game) {
        const q = game.activeQuestions[game.currentQuestion];
        const ranked = rankPlayers(game.players);
        const revealed = game.state === 'questionResults';
        return {
            pin,
            hostToken: game.hostToken,
            state: game.state,
            players: game.players.map(toPublicPlayer),
            settings: game.settings,
            currentQuiz: quizPayload(game),
            questionIndex: game.currentQuestion,
            totalQuestions: game.activeQuestions.length,
            totalTime: game.totalTime,
            timeRemaining: secondsLeft(game),
            totalPlayers: expectedAnswers(game),
            answersCount: game.answers.length,
            question: q && game.state !== 'lobby' ? { text: q.text, answers: q.answers } : null,
            analytics: revealed ? game.analytics : null,
            topPlayers: ranked.slice(0, 5),
            finalRanking: game.state === 'gameOver' ? ranked : null,
            isFinal: game.currentQuestion >= game.activeQuestions.length - 1
        };
    }

    function playerState(pin, game, player) {
        return {
            pin,
            token: player.token,
            publicId: player.publicId,
            player: { name: player.name, avatar: player.avatar, score: player.score, streak: player.streak },
            gameState: game.state,
            questionIndex: game.currentQuestion,
            totalQuestions: game.activeQuestions.length,
            hasAnswered: player.hasAnswered,
            controller: game.state === 'playing' && !player.hasAnswered ? controllerPayload(game) : null,
            result: game.state === 'questionResults' ? resultFor(player) : null,
            report: game.state === 'gameOver'
                ? buildReport(player, rankPlayers(game.players), game.activeQuestions.length)
                : null
        };
    }

    function removePlayer(pin, game, player) {
        game.players.splice(game.players.indexOf(player), 1);
        io.sockets.sockets.get(player.id)?.leave(playersRoom(pin));
        io.to(game.hostId).emit('playerLeft', { publicId: player.publicId, name: player.name });
        if (game.state === 'playing') {
            emitAnswerCount(game);
            endIfEveryoneAnswered(pin, game);
        }
    }

    // ---- Socket events ---------------------------------------------------

    io.on('connection', socket => {
        const allow = createRateLimiter();

        /** Registers a handler with rate limiting, uniform errors and acknowledgements. */
        function on(event, { max, per = 10_000, errorEvent = 'actionError' }, handler) {
            socket.on(event, (data, ack) => {
                const reply = typeof ack === 'function' ? ack : () => {};
                const fail = message => {
                    socket.emit(errorEvent, { message });
                    reply({ ok: false, error: message });
                };
                if (!allow(event, max, per)) return fail('Too many requests. Give it a moment.');
                const error = handler(isPlainObject(data) ? data : {}, reply);
                if (typeof error === 'string') fail(error);
            });
        }

        /** Same, for actions only the owner of a game may perform. */
        function onHost(event, options, handler) {
            on(event, options, (data, reply) => {
                const pin = data.pin === undefined ? socket.data.hostPin : normalizePin(data.pin);
                const game = pin ? games.get(pin) : null;
                if (!game || game.hostId !== socket.id) return 'Unauthorized or game not found.';
                if (options.lobbyOnly && game.state !== 'lobby') return options.lobbyOnly;
                return handler({ pin, game, data, reply });
            });
        }

        on('hostCreateGame', { max: 15, per: 60_000 }, (data, reply) => {
            const previous = games.get(socket.data.hostPin);
            if (previous?.hostId === socket.id) closeGame(socket.data.hostPin, 'The host started a new game.');
            socket.data.hostPin = null;
            if (games.size >= config.maxGames) return 'Server game limit reached. Please try again later.';

            const pin = allocatePin();
            if (!pin) return 'Unable to allocate a game PIN. Please try again.';
            const quizId = hasPack(data.quizId) ? data.quizId : 'general';
            const quizQuestions = cloneQuestions(quizPacks[quizId].questions);
            const game = {
                pin,
                hostId: socket.id,
                hostToken: generateToken('host'),
                players: [],
                state: 'lobby',
                settings: { ...DEFAULT_SETTINGS },
                quizId,
                quizTitle: quizPacks[quizId].title,
                quizQuestions,
                activeQuestions: quizQuestions,
                currentQuestion: 0,
                totalTime: DEFAULT_SETTINGS.questionTimer,
                startedAt: 0,
                deadline: 0,
                answers: [],
                analytics: null,
                timer: null,
                botTimers: [],
                cleanupTimer: null
            };
            games.set(pin, game);
            socket.data.hostPin = pin;
            log(`Created game ${pin}`);
            socket.emit('gameCreated', {
                pin, hostToken: game.hostToken, settings: game.settings, currentQuiz: quizPayload(game)
            });
            reply({ ok: true, pin });
        });

        on('hostReconnect', { max: 20, per: 60_000, errorEvent: 'hostReconnectError' }, (data, reply) => {
            const pin = normalizePin(data.pin);
            const game = pin ? games.get(pin) : null;
            if (!game || typeof data.hostToken !== 'string' || game.hostToken !== data.hostToken) {
                return 'Session expired or invalid token.';
            }
            const oldSocket = game.hostId !== socket.id && io.sockets.sockets.get(game.hostId);
            if (oldSocket) {
                oldSocket.data.hostPin = null;
                oldSocket.emit('sessionReplaced', { message: 'This game is now being hosted from another tab.' });
            }
            // A finished game keeps its expiry; an active one lives as long as its host.
            if (game.state !== 'gameOver') cancelCleanup(game);
            game.hostId = socket.id;
            socket.data.hostPin = pin;
            socket.emit('hostStateRestored', hostState(pin, game));
            reply({ ok: true });
        });

        onHost('hostUpdateSettings', { max: 60, lobbyOnly: 'Settings can only be changed in the lobby.' },
            ({ game, data, reply }) => {
                const result = validateSettings(data.settings, config);
                if (!result.ok) return result.error;
                Object.assign(game.settings, result.patch);
                socket.emit('settingsUpdated', game.settings);
                reply({ ok: true, settings: game.settings });
            });

        onHost('hostSelectQuiz', { max: 30, errorEvent: 'quizError', lobbyOnly: 'Quiz can only be changed in the lobby.' },
            ({ game, data, reply }) => {
                if (data.customQuestions !== undefined) {
                    const result = validateQuestions(data.customQuestions, config);
                    if (!result.ok) return result.error;
                    const title = cleanName(data.quizTitle).slice(0, config.maxQuizTitleLength);
                    Object.assign(game, {
                        quizId: 'custom', quizTitle: title || 'Custom quiz', quizQuestions: result.questions
                    });
                } else if (hasPack(data.quizId)) {
                    const pack = quizPacks[data.quizId];
                    Object.assign(game, {
                        quizId: pack.id, quizTitle: pack.title, quizQuestions: cloneQuestions(pack.questions)
                    });
                } else {
                    return 'Invalid quiz selection.';
                }
                game.activeQuestions = game.quizQuestions;
                socket.emit('quizUpdated', quizPayload(game));
                reply({ ok: true });
            });

        onHost('hostKickPlayer', { max: 30, lobbyOnly: 'Players can only be removed in the lobby.' },
            ({ pin, game, data, reply }) => {
                const player = game.players.find(p => p.publicId === data.publicId);
                if (!player) return 'Player not found.';
                io.to(player.id).emit('playerKicked', { message: 'The host removed you from the lobby.' });
                removePlayer(pin, game, player);
                reply({ ok: true });
            });

        onHost('hostAddBot', { max: 20, lobbyOnly: 'Bots can only be added in the lobby.' }, ({ game, reply }) => {
            const bots = game.players.filter(p => p.isBot).length;
            if (bots >= config.maxBots) return `That's plenty of bots (${config.maxBots} max).`;
            if (game.players.length >= config.maxPlayersPerGame) return 'Game lobby is full!';
            const taken = new Set(game.players.map(p => p.name.toLowerCase()));
            const name = BOT_NAMES.find(n => !taken.has(n.toLowerCase()));
            if (!name) return 'No bot names left.';
            const usedAvatars = new Set(game.players.map(p => p.avatar));
            const free = AVATAR_IDS.filter(id => !usedAvatars.has(id));
            const publicId = generateToken('pub');
            const bot = createPlayer({
                id: `bot:${publicId}`, publicId, token: null, isBot: true, name,
                avatar: free.length ? free[randomInt(free.length)] : AVATAR_IDS[randomInt(AVATAR_IDS.length)]
            });
            game.players.push(bot);
            socket.emit('playerJoined', toPublicPlayer(bot));
            reply({ ok: true });
        });

        onHost('hostStartGame', { max: 20, lobbyOnly: 'Game has already started.' }, ({ pin, game, reply }) => {
            if (!game.players.some(p => p.connected)) return 'At least one player is needed to start.';
            game.players.forEach(resetStats);
            const questions = game.settings.shuffleQuestions ? shuffle(game.quizQuestions) : game.quizQuestions;
            game.activeQuestions = game.settings.shuffleAnswers ? questions.map(shuffleAnswers) : cloneQuestions(questions);
            game.currentQuestion = 0;
            startQuestion(pin, game);
            reply({ ok: true });
        });

        onHost('hostNext', { max: 30 }, ({ pin, game, reply }) => {
            if (game.state === 'questionResults') {
                game.state = 'scoreboard';
                const isFinal = game.currentQuestion >= game.activeQuestions.length - 1;
                const ranked = rankPlayers(game.players);
                socket.emit('showScoreboard', ranked.slice(0, 5), isFinal);
                for (const p of ranked) {
                    if (!p.isBot) io.to(p.id).emit('showStanding', { rank: p.rank, total: ranked.length, score: p.score, isFinal });
                }
            } else if (game.state === 'scoreboard') {
                game.currentQuestion++;
                if (game.currentQuestion < game.activeQuestions.length) startQuestion(pin, game);
                else {
                    game.currentQuestion = game.activeQuestions.length - 1;
                    finishGame(pin, game);
                }
            } else {
                return 'Cannot advance from the current game state.';
            }
            reply({ ok: true });
        });

        /** Ends a round early, for example when someone wandered off. */
        onHost('hostSkipTimer', { max: 20 }, ({ pin, game, reply }) => {
            if (game.state !== 'playing') return 'There is no question to end.';
            endQuestion(pin, game);
            reply({ ok: true });
        });

        /** Back to the lobby with the same PIN and the same people. */
        onHost('hostRematch', { max: 10 }, ({ pin, game, reply }) => {
            if (game.state !== 'gameOver') return 'The game is still running.';
            cancelCleanup(game);
            game.players = game.players.filter(p => p.connected);
            game.players.forEach(resetStats);
            game.state = 'lobby';
            game.currentQuestion = 0;
            game.activeQuestions = game.quizQuestions;
            game.answers = [];
            game.analytics = null;
            socket.emit('hostStateRestored', hostState(pin, game));
            for (const p of game.players) if (!p.isBot) io.to(p.id).emit('playerStateRestored', playerState(pin, game, p));
            reply({ ok: true });
        });

        on('playerJoinGame', { max: 20, per: 60_000, errorEvent: 'joinError' }, (data, reply) => {
            const pin = normalizePin(data.pin);
            const game = pin ? games.get(pin) : null;
            if (!game) return 'No game found with that PIN. Check the big screen.';
            if (game.state !== 'lobby') return 'That game has already started.';
            if (game.hostId === socket.id) return 'The host cannot join their own game.';
            if (game.players.some(p => p.id === socket.id)) return 'You already joined this game.';

            const name = cleanName(data.name);
            if (!name || name.length > config.maxNameLength) return `Nicknames are 1-${config.maxNameLength} characters.`;

            const holder = game.players.find(p => p.name.toLowerCase() === name.toLowerCase());
            if (holder) {
                const abandoned = !holder.connected && Date.now() - holder.disconnectedAt > config.nameHoldMs;
                if (!abandoned) return 'Someone already has that nickname. Try another!';
                removePlayer(pin, game, holder);
            }
            if (game.players.length >= config.maxPlayersPerGame) return 'This lobby is full.';

            const player = createPlayer({
                id: socket.id,
                publicId: generateToken('pub'),
                token: generateToken('ply'),
                name,
                avatar: AVATAR_IDS.includes(data.avatar) ? data.avatar : DEFAULT_AVATAR
            });
            game.players.push(player);
            socket.join(playersRoom(pin));
            socket.emit('joinSuccess', { pin, token: player.token, publicId: player.publicId, name, avatar: player.avatar });
            io.to(game.hostId).emit('playerJoined', toPublicPlayer(player));
            reply({ ok: true, pin, publicId: player.publicId });
        });

        on('playerReconnect', { max: 20, per: 60_000, errorEvent: 'playerReconnectError' }, (data, reply) => {
            const pin = normalizePin(data.pin);
            const game = pin ? games.get(pin) : null;
            if (!game) return 'That game no longer exists.';
            const player = typeof data.token === 'string' && game.players.find(p => p.token === data.token);
            if (!player) return 'You are no longer in that game.';

            const oldSocket = player.id !== socket.id && io.sockets.sockets.get(player.id);
            if (oldSocket) {
                oldSocket.leave(playersRoom(pin));
                oldSocket.emit('sessionReplaced', { message: 'You opened this game in another tab.' });
            }
            Object.assign(player, { id: socket.id, connected: true, disconnectedAt: null });
            socket.join(playersRoom(pin));
            io.to(game.hostId).emit('playerConnectionUpdate', toPublicPlayer(player));
            if (game.state === 'playing') emitAnswerCount(game);
            socket.emit('playerStateRestored', playerState(pin, game, player));
            reply({ ok: true });
        });

        on('playerLeave', { max: 20 }, (data, reply) => {
            for (const [pin, game] of games) {
                const player = game.players.find(p => p.id === socket.id);
                if (player) removePlayer(pin, game, player);
            }
            reply({ ok: true });
        });

        on('submitAnswer', { max: 20, errorEvent: 'answerRejected' }, (data, reply) => {
            const pin = normalizePin(data.pin);
            const game = pin ? games.get(pin) : null;
            if (!game || game.state !== 'playing') return 'This round is closed.';
            const player = game.players.find(p => p.id === socket.id);
            if (!player) return 'You are not in this game.';
            const { answerIndex } = data;
            if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex > 3) return 'Invalid answer choice.';
            if (!recordAnswer(pin, game, player, answerIndex)) return 'Your answer is already in.';
            socket.emit('answerReceived', { answerIndex });
            reply({ ok: true });
            endIfEveryoneAnswered(pin, game);
        });

        socket.on('disconnect', () => {
            for (const [pin, game] of games) {
                if (game.hostId === socket.id && game.state !== 'gameOver') {
                    scheduleCleanup(pin, game, config.hostDisconnectTtlMs);
                }
                const player = game.players.find(p => p.id === socket.id);
                if (!player) continue;
                Object.assign(player, { connected: false, disconnectedAt: Date.now() });
                io.to(game.hostId).emit('playerConnectionUpdate', toPublicPlayer(player));
                if (game.state === 'playing') {
                    emitAnswerCount(game);
                    endIfEveryoneAnswered(pin, game);
                }
            }
        });
    });

    // ---- Persistence (used when the host's browser is the server) --------

    function snapshot(pin) {
        const game = games.get(pin);
        if (!game) return null;
        const plain = { ...game, timer: null, botTimers: [], cleanupTimer: null };
        return JSON.stringify({ version: SNAPSHOT_VERSION, game: plain });
    }

    function restore(serialized) {
        const parsed = JSON.parse(serialized);
        if (parsed?.version !== SNAPSHOT_VERSION || !normalizePin(parsed.game?.pin)) return null;
        const game = { ...parsed.game, hostId: null, timer: null, botTimers: [], cleanupTimer: null };
        for (const p of game.players) {
            // Old connection ids mean nothing now and could match a new connection.
            if (!p.isBot) Object.assign(p, { id: `gone:${p.publicId}`, connected: false, disconnectedAt: Date.now() });
        }
        games.set(game.pin, game);
        if (game.state === 'playing') {
            runTimer(game.pin, game);
            scheduleBots(game.pin, game);
        }
        return { pin: game.pin, hostToken: game.hostToken };
    }

    function shutdown() {
        for (const pin of [...games.keys()]) closeGame(pin);
    }

    return { games, snapshot, restore, shutdown };
}
