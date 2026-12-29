const crypto = require('crypto');
const QRCode = require('qrcode');
const { quizPacks } = require('./quizzes');

const DEFAULT_CONFIG = {
    maxGames: 1000,
    maxPlayersPerGame: 100,
    maxCustomQuestions: 100,
    maxQuestionTextLength: 300,
    maxAnswerTextLength: 150,
    maxQuizTitleLength: 80,
    maxNameLength: 24,
    minTimerSeconds: 5,
    maxTimerSeconds: 120,
    hostDisconnectTtlMs: 15 * 60 * 1000,
    gameOverTtlMs: 30 * 60 * 1000
};

const DEFAULT_COLOR = '#eb2754';
const DEFAULT_AVATAR_SVG = '<svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="50" r="40" fill="#FF4D6D"/><circle cx="38" cy="44" r="7" fill="#FFFFFF"/><circle cx="62" cy="44" r="7" fill="#FFFFFF"/><circle cx="39" cy="44" r="3.5" fill="#1E1B4B"/><circle cx="63" cy="44" r="3.5" fill="#1E1B4B"/><path d="M36 64C42 72 58 72 64 64" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/></svg>';

const ALLOWED_SVG_TAGS = new Set(['svg', 'path', 'circle', 'ellipse', 'rect', 'line', 'polygon']);
const ALLOWED_SVG_ATTRS = new Set([
    'viewBox', 'fill', 'xmlns', 'd', 'stroke', 'stroke-width', 'stroke-linecap',
    'stroke-linejoin', 'stroke-dasharray', 'opacity', 'cx', 'cy', 'r', 'rx', 'ry',
    'x', 'y', 'width', 'height', 'x1', 'y1', 'x2', 'y2', 'points', 'transform'
]);
const ALLOWED_SETTING_KEYS = new Set([
    'questionTimer', 'shuffleQuestions', 'shuffleAnswers', 'streakBonus', 'showAnswersOnDevice'
]);
const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const PIN_RE = /^\d{4,6}$/;
const UNSAFE_ATTR_VALUE_RE = /(?:javascript:|data:|vbscript:|url\s*\(|expression\s*\(|[<>])/i;

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOwnQuizPack(quizId) {
    return typeof quizId === 'string' && Object.hasOwn(quizPacks, quizId);
}

function generatePIN(digits = 4) {
    const min = Math.pow(10, digits - 1);
    const max = Math.pow(10, digits);
    return crypto.randomInt(min, max).toString();
}

function generateToken(prefix) {
    return `${prefix}_${crypto.randomBytes(18).toString('base64url')}`;
}

function normalizePin(pin) {
    if (typeof pin === 'string') {
        const trimmed = pin.trim();
        return PIN_RE.test(trimmed) ? trimmed : null;
    }
    if (typeof pin === 'number' && Number.isInteger(pin) && pin >= 1000 && pin <= 999999) {
        return pin.toString();
    }
    return null;
}

function validateOrigin(origin) {
    if (typeof origin !== 'string' || origin.length === 0 || origin.length > 500) {
        return '';
    }
    try {
        const parsed = new URL(origin);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return '';
        }
        return parsed.origin;
    } catch {
        return '';
    }
}

function sanitizeColor(color) {
    if (typeof color === 'string' && HEX_COLOR_RE.test(color.trim())) {
        return color.trim().toLowerCase();
    }
    return DEFAULT_COLOR;
}

function sanitizeAvatar(avatar) {
    if (typeof avatar !== 'string') return DEFAULT_AVATAR_SVG;
    const withoutComments = avatar.replace(/<!--[\s\S]*?-->/g, '').trim();
    if (!withoutComments || withoutComments.length > 8192) return DEFAULT_AVATAR_SVG;
    if (/<!--|-->|<!\[|<\?/.test(withoutComments)) return DEFAULT_AVATAR_SVG;

    // Disallow any text content outside tags
    const textOutsideTags = withoutComments.replace(/<[^>]*>/g, '').trim();
    if (textOutsideTags.length > 0) return DEFAULT_AVATAR_SVG;

    const tags = [...withoutComments.matchAll(/<(\/?)([a-zA-Z0-9:-]+)([\s\S]*?)(\/?)>/g)];
    if (tags.length === 0) return DEFAULT_AVATAR_SVG;

    // Verify the entire string consists solely of matched tags and whitespace
    const strippedTags = withoutComments.replace(/<(\/?)([a-zA-Z0-9:-]+)([\s\S]*?)(\/?)>/g, '').trim();
    if (strippedTags.length > 0) return DEFAULT_AVATAR_SVG;

    // Must start with <svg ...> and end with </svg>
    if (tags[0][1] !== '' || tags[0][2] !== 'svg' || tags[0][4] === '/') {
        return DEFAULT_AVATAR_SVG;
    }
    const lastTag = tags[tags.length - 1];
    if (lastTag[1] !== '/' || lastTag[2] !== 'svg') {
        return DEFAULT_AVATAR_SVG;
    }

    let svgDepth = 0;
    for (let i = 0; i < tags.length; i++) {
        const [, isClose, tagName, rawAttrs, isSelfClose] = tags[i];
        if (!ALLOWED_SVG_TAGS.has(tagName)) return DEFAULT_AVATAR_SVG;

        if (isClose) {
            if (rawAttrs.trim().length > 0 || isSelfClose) return DEFAULT_AVATAR_SVG;
            if (tagName === 'svg') {
                svgDepth--;
                if (svgDepth === 0 && i !== tags.length - 1) return DEFAULT_AVATAR_SVG;
            }
            continue;
        }

        if (tagName === 'svg') {
            if (i !== 0) return DEFAULT_AVATAR_SVG;
            svgDepth++;
        }

        // Validate every attribute strictly
        let remaining = rawAttrs.trim();
        while (remaining.length > 0) {
            const match = remaining.match(/^([a-zA-Z0-9-]+)\s*=\s*"([^"]*)"(?:\s+|$)/);
            if (!match) return DEFAULT_AVATAR_SVG;
            const [, attrName, attrVal] = match;
            if (!ALLOWED_SVG_ATTRS.has(attrName)) return DEFAULT_AVATAR_SVG;
            if (UNSAFE_ATTR_VALUE_RE.test(attrVal)) return DEFAULT_AVATAR_SVG;
            if (attrName === 'xmlns' && attrVal !== 'http://www.w3.org/2000/svg') {
                return DEFAULT_AVATAR_SVG;
            }
            remaining = remaining.slice(match[0].length);
        }
    }

    return svgDepth === 0 ? withoutComments : DEFAULT_AVATAR_SVG;
}

function cloneQuestions(questions) {
    return questions.map(q => ({
        text: q.text,
        answers: [...q.answers],
        correct: q.correct
    }));
}

function validateQuestions(rawQuestions, config) {
    if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
        return { ok: false, error: 'Questions must be a non-empty array.' };
    }
    if (rawQuestions.length > config.maxCustomQuestions) {
        return { ok: false, error: `Maximum ${config.maxCustomQuestions} questions allowed.` };
    }

    const cleaned = [];
    for (let i = 0; i < rawQuestions.length; i++) {
        const item = rawQuestions[i];
        if (!isPlainObject(item)) {
            return { ok: false, error: `Question ${i + 1} must be an object.` };
        }
        if (typeof item.text !== 'string') {
            return { ok: false, error: `Question ${i + 1} text must be a string.` };
        }
        const text = item.text.trim();
        if (!text || text.length > config.maxQuestionTextLength) {
            return { ok: false, error: `Question ${i + 1} text must be 1-${config.maxQuestionTextLength} characters.` };
        }
        if (!Array.isArray(item.answers) || item.answers.length !== 4) {
            return { ok: false, error: `Question ${i + 1} must have exactly 4 answers.` };
        }
        const answers = [];
        for (let j = 0; j < item.answers.length; j++) {
            if (typeof item.answers[j] !== 'string') {
                return { ok: false, error: `Question ${i + 1} answer ${j + 1} must be a string.` };
            }
            const ans = item.answers[j].trim();
            if (!ans || ans.length > config.maxAnswerTextLength) {
                return { ok: false, error: `Question ${i + 1} answer ${j + 1} must be 1-${config.maxAnswerTextLength} characters.` };
            }
            answers.push(ans);
        }
        if (!Number.isInteger(item.correct) || item.correct < 0 || item.correct >= answers.length) {
            return { ok: false, error: `Question ${i + 1} correct index must be an integer between 0 and 3.` };
        }
        cleaned.push({ text, answers, correct: item.correct });
    }

    return { ok: true, questions: cleaned };
}

function validateSettings(rawSettings, config) {
    if (!isPlainObject(rawSettings)) {
        return { ok: false, error: 'Settings must be an object.' };
    }
    const patch = {};
    for (const key of Object.keys(rawSettings)) {
        if (!ALLOWED_SETTING_KEYS.has(key)) continue;
        const val = rawSettings[key];
        if (key === 'questionTimer') {
            const parsed = typeof val === 'number'
                ? val
                : (typeof val === 'string' && /^\d+$/.test(val.trim()) ? Number.parseInt(val.trim(), 10) : NaN);
            if (!Number.isInteger(parsed) || parsed < config.minTimerSeconds || parsed > config.maxTimerSeconds) {
                return {
                    ok: false,
                    error: `questionTimer must be an integer between ${config.minTimerSeconds} and ${config.maxTimerSeconds}.`
                };
            }
            patch.questionTimer = parsed;
        } else {
            if (typeof val !== 'boolean') {
                return { ok: false, error: `${key} must be a boolean.` };
            }
            patch[key] = val;
        }
    }
    return { ok: true, patch };
}

// Utility to shuffle an array (Fisher-Yates using crypto.randomInt)
function shuffleArray(array) {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = crypto.randomInt(0, i + 1);
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function getPlayersRoom(pin) {
    return `players:${pin}`;
}

function toPublicPlayer(player) {
    return {
        id: player.id,
        publicId: player.publicId,
        name: player.name,
        score: player.score,
        streak: player.streak,
        maxStreak: player.maxStreak,
        correctCount: player.correctCount,
        totalAnsweredCount: player.totalAnsweredCount,
        connected: player.connected,
        avatar: player.avatar,
        color: player.color,
        hasAnswered: player.hasAnswered,
        lastPoints: player.lastPoints,
        isCorrect: player.isCorrect
    };
}

function getRankedPlayers(players) {
    const sorted = [...players].sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return (b.correctCount || 0) - (a.correctCount || 0);
    });
    let prevScore = null;
    let currentRank = 0;
    return sorted.map((p, idx) => {
        if (prevScore === null || p.score !== prevScore) {
            currentRank = idx + 1;
            prevScore = p.score;
        }
        return { ...toPublicPlayer(p), rank: currentRank };
    });
}

function buildPlayerReport(player, rankedPlayers, totalQuestions) {
    const entry = rankedPlayers.find(rp => rp.publicId === player.publicId);
    const rank = entry ? entry.rank : rankedPlayers.length;
    const correctQ = player.correctCount || 0;
    const accuracyPct = totalQuestions > 0 ? Math.round((correctQ / totalQuestions) * 100) : 0;

    return {
        rank,
        totalPlayers: rankedPlayers.length,
        score: player.score,
        correctCount: correctQ,
        totalQuestions,
        accuracyPct,
        maxStreak: player.maxStreak || 0,
        top3: rankedPlayers.slice(0, 3).map(top => ({
            name: top.name,
            score: top.score,
            avatar: top.avatar,
            color: top.color,
            rank: top.rank
        }))
    };
}

function getQuizPackSummaries() {
    return Object.values(quizPacks).map(pack => ({
        id: pack.id,
        title: pack.title,
        description: pack.description,
        count: pack.questions.length
    }));
}

function sendAck(ack, payload) {
    if (typeof ack === 'function') {
        ack(payload);
    }
}

module.exports = function(io, customConfig = {}) {
    const config = { ...DEFAULT_CONFIG, ...customConfig };
    const games = new Map();

    function createRateLimiter(socket) {
        const buckets = new Map();
        return function allow(action, maxRequests, windowMs) {
            const now = Date.now();
            const entry = buckets.get(action);
            if (!entry || now >= entry.resetAt) {
                buckets.set(action, { count: 1, resetAt: now + windowMs });
                return true;
            }
            if (entry.count >= maxRequests) return false;
            entry.count++;
            return true;
        };
    }

    function clearQuestionTimer(game) {
        if (game.timer) {
            clearInterval(game.timer);
            game.timer = null;
        }
    }

    function clearCleanupTimer(game) {
        if (game.cleanupTimer) {
            clearTimeout(game.cleanupTimer);
            game.cleanupTimer = null;
        }
    }

    function deleteGame(pin) {
        const game = games.get(pin);
        if (!game) return;
        clearQuestionTimer(game);
        clearCleanupTimer(game);
        games.delete(pin);
        console.log(`Cleaned up game ${pin}`);
    }

    function scheduleGameCleanup(pin, game, delayMs) {
        clearCleanupTimer(game);
        game.cleanupTimer = setTimeout(() => {
            if (games.get(pin) === game) {
                deleteGame(pin);
            }
        }, delayMs);
        if (typeof game.cleanupTimer.unref === 'function') {
            game.cleanupTimer.unref();
        }
    }

    function generateUniquePIN() {
        for (let attempt = 0; attempt < 50; attempt++) {
            const pin = generatePIN(4);
            if (!games.has(pin)) return pin;
        }
        for (let attempt = 0; attempt < 50; attempt++) {
            const pin = generatePIN(6);
            if (!games.has(pin)) return pin;
        }
        return null;
    }

    function getTotalToAnswer(game) {
        return game.players.filter(p => p.connected).length;
    }

    function resolveHostGame(socket, data) {
        const requestedPin = isPlainObject(data) ? normalizePin(data.pin) : null;
        if (requestedPin) {
            const game = games.get(requestedPin);
            if (game && game.hostId === socket.id) return { pin: requestedPin, game };
            return null;
        }
        if (socket.data.hostPin) {
            const game = games.get(socket.data.hostPin);
            if (game && game.hostId === socket.id) return { pin: socket.data.hostPin, game };
        }
        return null;
    }

    function startQuestion(pin, game) {
        const q = game.activeQuestions[game.currentQuestion];
        if (!q || !Array.isArray(q.answers) || q.answers.length === 0) {
            console.error(`Invalid question at index ${game.currentQuestion} for game ${pin}`);
            return false;
        }

        game.state = 'playing';
        game.answersCount = 0;
        const timerSeconds = Number.isInteger(game.settings.questionTimer)
            && game.settings.questionTimer >= config.minTimerSeconds
            && game.settings.questionTimer <= config.maxTimerSeconds
            ? game.settings.questionTimer
            : 20;

        game.timeRemaining = timerSeconds;
        game.totalQuestionTime = timerSeconds;
        game.questionStartTime = Date.now();
        game.questionAnswersRecord = [];
        game.lastAnalytics = null;

        game.players.forEach(p => {
            p.hasAnswered = false;
            p.lastPoints = 0;
            p.isCorrect = false;
        });

        const totalPlayers = getTotalToAnswer(game);

        io.to(game.hostId).emit('showQuestion', {
            text: q.text,
            answers: q.answers,
            questionIndex: game.currentQuestion,
            totalQuestions: game.activeQuestions.length,
            totalTime: timerSeconds,
            totalPlayers
        });

        io.to(getPlayersRoom(pin)).emit('showController', {
            answers: game.settings.showAnswersOnDevice ? q.answers : null,
            questionIndex: game.currentQuestion,
            totalQuestions: game.activeQuestions.length
        });

        clearQuestionTimer(game);

        game.timer = setInterval(() => {
            if (!games.has(pin) || game.state !== 'playing') {
                clearQuestionTimer(game);
                return;
            }
            game.timeRemaining = Math.max(0, game.timeRemaining - 1);
            io.to(game.hostId).emit('timerUpdate', game.timeRemaining);

            if (game.timeRemaining <= 0) {
                clearQuestionTimer(game);
                endQuestion(pin, game);
            }
        }, 1000);

        return true;
    }

    function endQuestion(pin, game) {
        if (game.state === 'questionResults') return;
        clearQuestionTimer(game);
        game.state = 'questionResults';

        const q = game.activeQuestions[game.currentQuestion];
        if (!q || !Array.isArray(q.answers)) {
            console.error(`Missing question while ending round for game ${pin}`);
            return;
        }

        const distribution = Array(q.answers.length).fill(0);
        let fastestResponder = null;
        let fastestTime = Infinity;

        game.questionAnswersRecord.forEach(rec => {
            if (Number.isInteger(rec.answerIndex) && rec.answerIndex >= 0 && rec.answerIndex < distribution.length) {
                distribution[rec.answerIndex]++;
            }
            if (rec.isCorrect && rec.timeTakenSec < fastestTime) {
                fastestTime = rec.timeTakenSec;
                fastestResponder = {
                    name: rec.playerName,
                    timeSec: rec.timeTakenSec
                };
            }
        });

        const totalAnswered = distribution.reduce((sum, count) => sum + count, 0);
        const correctCount = distribution[q.correct] || 0;
        const accuracyPct = totalAnswered > 0 ? Math.round((correctCount / totalAnswered) * 100) : 0;
        const percentages = distribution.map(count => (totalAnswered > 0 ? Math.round((count / totalAnswered) * 100) : 0));

        const analytics = {
            correctIndex: q.correct,
            distribution,
            percentages,
            totalAnswered,
            correctCount,
            accuracyPct,
            fastestResponder
        };
        game.lastAnalytics = analytics;

        io.to(game.hostId).emit('showCorrectAnswer', analytics);

        game.players.forEach(p => {
            let msg = "Time's Up!";
            let bgColor = '#46178f';

            if (p.hasAnswered) {
                msg = p.isCorrect ? 'Correct!' : 'Incorrect!';
                bgColor = p.isCorrect ? '#26890c' : '#eb2754';
            }

            io.to(p.id).emit('questionResult', {
                message: msg,
                points: p.lastPoints || 0,
                color: bgColor,
                score: p.score,
                isCorrect: p.isCorrect,
                hasAnswered: p.hasAnswered,
                streak: p.streak || 0
            });
        });
    }

    function maybeAutoAdvance(pin, game) {
        if (game.state !== 'playing') return;
        const totalToAnswer = getTotalToAnswer(game);
        if (totalToAnswer > 0 && game.answersCount >= totalToAnswer) {
            clearQuestionTimer(game);
            endQuestion(pin, game);
        }
    }

    function emitActionError(socket, eventName, message, ack) {
        socket.emit(eventName, { message });
        sendAck(ack, { ok: false, error: message });
    }

    io.on('connection', (socket) => {
        const allow = createRateLimiter(socket);

        // 1. HOST asks to start a new game
        socket.on('hostCreateGame', async (options, ack) => {
            if (!allow('hostCreateGame', 15, 60_000)) {
                return emitActionError(socket, 'actionError', 'Too many games created. Please wait.', ack);
            }

            if (games.size >= config.maxGames) {
                return emitActionError(socket, 'actionError', 'Server game limit reached. Please try again later.', ack);
            }

            // Clean up any previous game owned by this socket before replacing it
            if (socket.data.hostPin) {
                const prevGame = games.get(socket.data.hostPin);
                if (prevGame && prevGame.hostId === socket.id) {
                    deleteGame(socket.data.hostPin);
                }
                socket.data.hostPin = null;
            }

            const pin = generateUniquePIN();
            if (!pin) {
                return emitActionError(socket, 'actionError', 'Unable to allocate a game PIN. Please try again.', ack);
            }

            const safeOptions = isPlainObject(options) ? options : {};
            const selectedQuizKey = hasOwnQuizPack(safeOptions.quizId) ? safeOptions.quizId : 'general';
            const initialQuiz = quizPacks[selectedQuizKey];
            const quizQuestions = cloneQuestions(initialQuiz.questions);

            const settings = {
                questionTimer: 20,
                shuffleQuestions: false,
                shuffleAnswers: false,
                streakBonus: true,
                showAnswersOnDevice: true
            };

            const hostToken = generateToken('host');

            // Reserve PIN synchronously BEFORE awaiting QR generation to prevent races
            const game = {
                pin,
                hostId: socket.id,
                hostToken,
                hostConnected: true,
                players: [],
                state: 'lobby',
                currentQuestion: 0,
                answersCount: 0,
                timeRemaining: settings.questionTimer,
                totalQuestionTime: settings.questionTimer,
                timer: null,
                cleanupTimer: null,
                questionStartTime: null,
                quizId: selectedQuizKey,
                quizTitle: initialQuiz.title,
                activeQuestions: quizQuestions,
                settings,
                qrDataUrl: '',
                questionAnswersRecord: [],
                lastAnalytics: null
            };
            games.set(pin, game);
            socket.data.hostPin = pin;

            let qrDataUrl = '';
            try {
                const origin = validateOrigin(safeOptions.origin);
                const joinUrl = origin ? `${origin}/?pin=${pin}` : `/?pin=${pin}`;
                qrDataUrl = await QRCode.toDataURL(joinUrl, {
                    errorCorrectionLevel: 'M',
                    margin: 1,
                    width: 260,
                    color: {
                        dark: '#1e053a',
                        light: '#ffffff'
                    }
                });
            } catch (err) {
                console.error('Error generating QR code:', err);
            }

            // If socket disconnected or game was replaced while awaiting QR generation
            if (!socket.connected || games.get(pin) !== game) {
                if (games.get(pin) === game) {
                    deleteGame(pin);
                }
                return;
            }

            game.qrDataUrl = qrDataUrl;

            console.log(`Game created with PIN: ${pin}, Quiz: ${initialQuiz.title}`);
            const payload = {
                pin,
                hostToken,
                qrDataUrl,
                settings,
                quizPacks: getQuizPackSummaries(),
                currentQuiz: {
                    id: selectedQuizKey,
                    title: initialQuiz.title,
                    questionsCount: quizQuestions.length,
                    questions: quizQuestions
                }
            };
            socket.emit('gameCreated', payload);
            sendAck(ack, { ok: true, pin });
        });

        // 1b. HOST updates game settings
        socket.on('hostUpdateSettings', (data, ack) => {
            if (!allow('hostUpdateSettings', 60, 10_000)) {
                return emitActionError(socket, 'actionError', 'Too many requests.', ack);
            }
            if (!isPlainObject(data)) {
                return emitActionError(socket, 'actionError', 'Invalid settings payload.', ack);
            }
            const pin = normalizePin(data.pin);
            const game = pin ? games.get(pin) : null;
            if (!game || game.hostId !== socket.id) {
                return emitActionError(socket, 'actionError', 'Unauthorized or game not found.', ack);
            }
            if (game.state !== 'lobby') {
                return emitActionError(socket, 'actionError', 'Settings can only be changed in the lobby.', ack);
            }

            const result = validateSettings(data.settings, config);
            if (!result.ok) {
                return emitActionError(socket, 'actionError', result.error, ack);
            }

            game.settings = { ...game.settings, ...result.patch };
            console.log(`Updated settings for game ${pin}:`, game.settings);
            socket.emit('settingsUpdated', game.settings);
            sendAck(ack, { ok: true, settings: game.settings });
        });

        // 1c. HOST selects a different Quiz Pack or updates custom questions
        socket.on('hostSelectQuiz', (data, ack) => {
            if (!allow('hostSelectQuiz', 30, 10_000)) {
                return emitActionError(socket, 'quizError', 'Too many requests.', ack);
            }
            if (!isPlainObject(data)) {
                return emitActionError(socket, 'quizError', 'Invalid quiz payload.', ack);
            }
            const pin = normalizePin(data.pin);
            const game = pin ? games.get(pin) : null;
            if (!game || game.hostId !== socket.id) {
                return emitActionError(socket, 'quizError', 'Unauthorized or game not found.', ack);
            }
            if (game.state !== 'lobby') {
                return emitActionError(socket, 'quizError', 'Quiz can only be changed in the lobby.', ack);
            }

            let updated = false;
            if (data.customQuestions !== undefined) {
                const validated = validateQuestions(data.customQuestions, config);
                if (!validated.ok) {
                    return emitActionError(socket, 'quizError', validated.error, ack);
                }
                const title = typeof data.quizTitle === 'string' && data.quizTitle.trim()
                    ? data.quizTitle.trim().slice(0, config.maxQuizTitleLength)
                    : 'Custom Quiz';
                game.quizId = 'custom';
                game.quizTitle = title;
                game.activeQuestions = validated.questions;
                updated = true;
            } else if (hasOwnQuizPack(data.quizId)) {
                const preset = quizPacks[data.quizId];
                game.quizId = data.quizId;
                game.quizTitle = preset.title;
                game.activeQuestions = cloneQuestions(preset.questions);
                updated = true;
            }

            if (!updated) {
                return emitActionError(socket, 'quizError', 'Invalid quiz selection.', ack);
            }

            console.log(`Game ${pin} quiz updated to: ${game.quizTitle} (${game.activeQuestions.length} questions)`);
            const payload = {
                quizId: game.quizId,
                quizTitle: game.quizTitle,
                questionsCount: game.activeQuestions.length,
                questions: game.activeQuestions
            };
            socket.emit('quizUpdated', payload);
            sendAck(ack, { ok: true, quiz: payload });
        });

        // 1d. HOST kicks a player from lobby
        socket.on('hostKickPlayer', (data, ack) => {
            if (!allow('hostKickPlayer', 30, 10_000)) {
                return emitActionError(socket, 'actionError', 'Too many requests.', ack);
            }
            if (!isPlainObject(data)) {
                return emitActionError(socket, 'actionError', 'Invalid kick payload.', ack);
            }
            const pin = normalizePin(data.pin);
            const game = pin ? games.get(pin) : null;
            if (!game || game.hostId !== socket.id) {
                return emitActionError(socket, 'actionError', 'Unauthorized or game not found.', ack);
            }
            if (game.state !== 'lobby') {
                return emitActionError(socket, 'actionError', 'Players can only be kicked in the lobby.', ack);
            }

            const targetPublicId = typeof data.publicId === 'string' && data.publicId.length > 0 ? data.publicId : null;
            const targetPlayerId = typeof data.playerId === 'string' && data.playerId.length > 0 ? data.playerId : null;
            if (!targetPublicId && !targetPlayerId) {
                return emitActionError(socket, 'actionError', 'Missing player identifier.', ack);
            }

            const playerIndex = game.players.findIndex(p =>
                (targetPublicId && p.publicId === targetPublicId) ||
                (!targetPublicId && targetPlayerId && p.id === targetPlayerId)
            );
            if (playerIndex === -1) {
                return emitActionError(socket, 'actionError', 'Player not found.', ack);
            }

            const [kickedPlayer] = game.players.splice(playerIndex, 1);
            console.log(`Host kicked player ${kickedPlayer.name} from game ${pin}`);

            io.to(kickedPlayer.id).emit('playerKicked', {
                message: 'You were removed from the lobby by the host.'
            });

            const kickedSocket = io.sockets.sockets.get(kickedPlayer.id);
            if (kickedSocket) {
                kickedSocket.leave(getPlayersRoom(pin));
            }

            const remainingPlayers = game.players.map(toPublicPlayer);
            socket.emit('playerKickedSuccess', {
                kickedPlayerId: kickedPlayer.id,
                kickedPublicId: kickedPlayer.publicId,
                remainingPlayers
            });
            sendAck(ack, { ok: true });
        });

        // 1e. HOST Reconnects after refresh or network hiccup
        socket.on('hostReconnect', (data, ack) => {
            if (!allow('hostReconnect', 20, 60_000)) {
                return emitActionError(socket, 'hostReconnectError', 'Too many reconnect attempts.', ack);
            }
            if (!isPlainObject(data)) {
                return emitActionError(socket, 'hostReconnectError', 'Invalid reconnect request.', ack);
            }
            const pin = normalizePin(data.pin);
            const hostToken = typeof data.hostToken === 'string' && data.hostToken.length > 0 ? data.hostToken : null;
            const game = pin ? games.get(pin) : null;

            if (!game || !hostToken || game.hostToken !== hostToken) {
                return emitActionError(socket, 'hostReconnectError', 'Session expired or invalid token.', ack);
            }

            const previousHostId = game.hostId;
            if (previousHostId && previousHostId !== socket.id) {
                const oldHostSocket = io.sockets.sockets.get(previousHostId);
                if (oldHostSocket) {
                    oldHostSocket.data.hostPin = null;
                    oldHostSocket.emit('sessionReplaced', { message: 'Host session opened elsewhere.' });
                }
            }

            clearCleanupTimer(game);
            game.hostId = socket.id;
            game.hostConnected = true;
            socket.data.hostPin = pin;

            console.log(`Host reconnected to game ${pin}`);

            const q = game.activeQuestions[game.currentQuestion];
            const isFinal = game.currentQuestion >= game.activeQuestions.length - 1;
            const rankedPlayers = getRankedPlayers(game.players);
            const topPlayers = rankedPlayers.slice(0, 5);

            socket.emit('hostStateRestored', {
                pin,
                state: game.state,
                players: game.players.map(toPublicPlayer),
                settings: game.settings,
                quizId: game.quizId,
                quizTitle: game.quizTitle,
                qrDataUrl: game.qrDataUrl,
                currentQuestion: game.currentQuestion,
                totalQuestions: game.activeQuestions.length,
                totalTime: game.totalQuestionTime || game.settings.questionTimer,
                totalPlayers: getTotalToAnswer(game),
                question: q ? {
                    text: q.text,
                    answers: q.answers,
                    correct: (game.state === 'questionResults' ? q.correct : undefined)
                } : null,
                analytics: game.state === 'questionResults' ? game.lastAnalytics : null,
                timeRemaining: game.timeRemaining,
                answersCount: game.answersCount,
                topPlayers,
                finalRanking: game.state === 'gameOver' ? rankedPlayers : null,
                isFinal,
                quizPacks: getQuizPackSummaries(),
                currentQuiz: {
                    id: game.quizId,
                    title: game.quizTitle,
                    questionsCount: game.activeQuestions.length,
                    questions: game.activeQuestions
                }
            });
            sendAck(ack, { ok: true });
        });

        // 2. PLAYER asks to join with a PIN and Name
        socket.on('playerJoinGame', (data, ack) => {
            if (!allow('playerJoinGame', 20, 60_000)) {
                return emitActionError(socket, 'joinError', 'Too many join attempts. Please wait.', ack);
            }
            if (!isPlainObject(data)) {
                return emitActionError(socket, 'joinError', 'Invalid join request.', ack);
            }

            const pin = normalizePin(data.pin);
            const game = pin ? games.get(pin) : null;
            if (!game) {
                return emitActionError(socket, 'joinError', 'Invalid PIN. Try again.', ack);
            }

            if (game.state !== 'lobby') {
                return emitActionError(socket, 'joinError', 'Game has already started!', ack);
            }

            if (game.hostId === socket.id) {
                return emitActionError(socket, 'joinError', 'Host cannot join their own game as a player.', ack);
            }

            if (typeof data.name !== 'string') {
                return emitActionError(socket, 'joinError', 'Please enter a valid nickname.', ack);
            }
            const name = data.name.trim();
            if (!name || name.length > config.maxNameLength) {
                return emitActionError(socket, 'joinError', `Nickname must be 1-${config.maxNameLength} characters.`, ack);
            }

            if (game.players.some(p => p.id === socket.id)) {
                return emitActionError(socket, 'joinError', 'Already joined this game.', ack);
            }

            if (game.players.length >= config.maxPlayersPerGame) {
                return emitActionError(socket, 'joinError', 'Game lobby is full!', ack);
            }

            const nameTaken = game.players.some(p => p.name.toLowerCase() === name.toLowerCase());
            if (nameTaken) {
                return emitActionError(socket, 'joinError', 'Nickname already taken. Pick another!', ack);
            }

            const playerToken = generateToken('ply');
            const publicId = generateToken('pub');
            const avatar = sanitizeAvatar(data.avatar);
            const color = sanitizeColor(data.color);

            const player = {
                id: socket.id,
                publicId,
                token: playerToken,
                name,
                score: 0,
                streak: 0,
                maxStreak: 0,
                correctCount: 0,
                totalAnsweredCount: 0,
                connected: true,
                avatar,
                color,
                hasAnswered: false,
                lastPoints: 0,
                isCorrect: false
            };
            game.players.push(player);

            socket.join(getPlayersRoom(pin));
            console.log(`Player ${name} joined game ${pin}`);

            socket.emit('joinSuccess', {
                pin,
                token: playerToken,
                publicId,
                name: player.name,
                avatar: player.avatar,
                color: player.color
            });

            io.to(game.hostId).emit('playerJoined', toPublicPlayer(player));
            sendAck(ack, { ok: true, pin, publicId });
        });

        // 2b. PLAYER Reconnects after refresh or lock screen
        socket.on('playerReconnect', (data, ack) => {
            if (!allow('playerReconnect', 20, 60_000)) {
                return emitActionError(socket, 'playerReconnectError', 'Too many reconnect attempts.', ack);
            }
            if (!isPlainObject(data)) {
                return emitActionError(socket, 'playerReconnectError', 'Invalid reconnect request.', ack);
            }

            const pin = normalizePin(data.pin);
            const token = typeof data.token === 'string' && data.token.length > 0 ? data.token : null;
            const game = pin ? games.get(pin) : null;

            if (!game) {
                return emitActionError(socket, 'playerReconnectError', 'Game no longer exists.', ack);
            }

            const player = token ? game.players.find(p => p.token === token) : null;
            if (!player) {
                return emitActionError(socket, 'playerReconnectError', 'Player session not found.', ack);
            }

            const previousSocketId = player.id;
            const playersRoom = getPlayersRoom(pin);
            if (previousSocketId && previousSocketId !== socket.id) {
                const oldSocket = io.sockets.sockets.get(previousSocketId);
                if (oldSocket) {
                    oldSocket.leave(playersRoom);
                    oldSocket.emit('sessionReplaced', { message: 'Player session opened elsewhere.' });
                }
            }

            player.id = socket.id;
            player.connected = true;
            socket.join(playersRoom);

            console.log(`Player ${player.name} reconnected to game ${pin}`);

            io.to(game.hostId).emit('playerConnectionUpdate', {
                id: player.id,
                publicId: player.publicId,
                connected: true,
                name: player.name
            });

            if (game.state === 'playing') {
                io.to(game.hostId).emit('updateAnswerCount', {
                    count: game.answersCount,
                    total: getTotalToAnswer(game)
                });
            }

            // Only expose answer labels while actively playing
            const currentQ = game.activeQuestions[game.currentQuestion];
            const answerLabels = (
                game.state === 'playing' &&
                game.settings.showAnswersOnDevice &&
                currentQ
            ) ? currentQ.answers : null;

            let resultMessage = null;
            let resultColor = null;
            if (game.state === 'questionResults') {
                if (!player.hasAnswered) {
                    resultMessage = "Time's Up!";
                    resultColor = '#46178f';
                } else {
                    resultMessage = player.isCorrect ? 'Correct!' : 'Incorrect!';
                    resultColor = player.isCorrect ? '#26890c' : '#eb2754';
                }
            }

            const report = game.state === 'gameOver'
                ? buildPlayerReport(player, getRankedPlayers(game.players), game.activeQuestions.length)
                : null;

            socket.emit('playerStateRestored', {
                pin,
                token: player.token,
                publicId: player.publicId,
                player: {
                    name: player.name,
                    score: player.score,
                    streak: player.streak,
                    avatar: player.avatar,
                    color: player.color
                },
                gameState: game.state,
                questionIndex: game.currentQuestion,
                totalQuestions: game.activeQuestions.length,
                hasAnswered: player.hasAnswered,
                timeRemaining: game.timeRemaining,
                lastPoints: player.lastPoints,
                isCorrect: player.isCorrect,
                message: resultMessage,
                color: resultColor,
                score: player.score,
                answerLabels,
                report,
                settings: {
                    showAnswersOnDevice: game.settings.showAnswersOnDevice
                }
            });
            sendAck(ack, { ok: true });
        });

        // 3. HOST starts the game
        socket.on('hostStartGame', (data, ack) => {
            if (!allow('hostStartGame', 20, 10_000)) {
                return emitActionError(socket, 'actionError', 'Too many requests.', ack);
            }
            const resolved = resolveHostGame(socket, data);
            if (!resolved) {
                return emitActionError(socket, 'actionError', 'Unauthorized or game not found.', ack);
            }
            const { pin, game } = resolved;

            if (game.state !== 'lobby') {
                return emitActionError(socket, 'actionError', 'Game has already started.', ack);
            }
            if (game.players.length === 0) {
                return emitActionError(socket, 'actionError', 'At least one player is required to start.', ack);
            }
            if (game.activeQuestions.length === 0) {
                return emitActionError(socket, 'actionError', 'Cannot start with an empty quiz.', ack);
            }

            // Reset player statistics cleanly before starting
            game.players.forEach(p => {
                p.score = 0;
                p.streak = 0;
                p.maxStreak = 0;
                p.correctCount = 0;
                p.totalAnsweredCount = 0;
                p.hasAnswered = false;
                p.lastPoints = 0;
                p.isCorrect = false;
            });

            if (game.settings.shuffleQuestions) {
                game.activeQuestions = shuffleArray(game.activeQuestions);
            }

            // Shuffle answers while preserving exact correct answer even for duplicate texts
            if (game.settings.shuffleAnswers) {
                game.activeQuestions.forEach(q => {
                    const tagged = q.answers.map((text, idx) => ({
                        text,
                        isCorrect: idx === q.correct
                    }));
                    const shuffled = shuffleArray(tagged);
                    q.answers = shuffled.map(item => item.text);
                    q.correct = shuffled.findIndex(item => item.isCorrect);
                });
            }

            game.currentQuestion = 0;
            startQuestion(pin, game);
            sendAck(ack, { ok: true });
        });

        // PLAYER submits an answer
        socket.on('submitAnswer', (data, ack) => {
            if (!allow('submitAnswer', 20, 10_000)) {
                return emitActionError(socket, 'answerRejected', 'Too many submissions.', ack);
            }
            if (!isPlainObject(data)) {
                return emitActionError(socket, 'answerRejected', 'Invalid answer payload.', ack);
            }

            const pin = normalizePin(data.pin);
            const { answerIndex } = data;
            const game = pin ? games.get(pin) : null;
            if (!game || game.state !== 'playing') {
                return emitActionError(socket, 'answerRejected', 'Round is not accepting answers.', ack);
            }

            const player = game.players.find(p => p.id === socket.id);
            if (!player || player.hasAnswered) {
                return emitActionError(socket, 'answerRejected', 'Answer already recorded or player not in game.', ack);
            }

            const q = game.activeQuestions[game.currentQuestion];
            if (!q || !Array.isArray(q.answers)) {
                return emitActionError(socket, 'answerRejected', 'Active question unavailable.', ack);
            }

            if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= q.answers.length) {
                return emitActionError(socket, 'answerRejected', 'Invalid answer choice.', ack);
            }

            player.hasAnswered = true;
            player.totalAnsweredCount++;
            game.answersCount++;

            const elapsedSec = Math.max(0.1, (Date.now() - game.questionStartTime) / 1000);
            const timerTotal = game.totalQuestionTime || 20;
            const isCorrect = (answerIndex === q.correct);

            if (isCorrect) {
                player.correctCount++;
                // Consistent elapsed-time speed factor matching fastestResponder
                const speedFactor = Math.max(0, Math.min(1, 1 - (elapsedSec / timerTotal)));
                const speedBonus = Math.round(speedFactor * 500);

                player.streak = (player.streak || 0) + 1;
                if (player.streak > (player.maxStreak || 0)) {
                    player.maxStreak = player.streak;
                }

                const streakBonus = game.settings.streakBonus
                    ? Math.min((player.streak - 1) * 75, 300)
                    : 0;

                player.lastPoints = 500 + speedBonus + streakBonus;
                player.score += player.lastPoints;
                player.isCorrect = true;
            } else {
                player.lastPoints = 0;
                player.streak = 0;
                player.isCorrect = false;
            }

            game.questionAnswersRecord.push({
                publicId: player.publicId,
                playerId: player.id,
                playerName: player.name,
                answerIndex,
                timeTakenSec: Number(elapsedSec.toFixed(2)),
                isCorrect
            });

            const totalToAnswer = getTotalToAnswer(game);
            io.to(game.hostId).emit('updateAnswerCount', {
                count: game.answersCount,
                total: totalToAnswer
            });

            socket.emit('answerReceived');
            sendAck(ack, { ok: true });

            maybeAutoAdvance(pin, game);
        });

        // Host clicks "Next"
        socket.on('hostNext', (data, ack) => {
            if (!allow('hostNext', 30, 10_000)) {
                return emitActionError(socket, 'actionError', 'Too many requests.', ack);
            }
            const resolved = resolveHostGame(socket, data);
            if (!resolved) {
                return emitActionError(socket, 'actionError', 'Unauthorized or game not found.', ack);
            }
            const { pin, game } = resolved;

            if (game.state === 'questionResults') {
                game.state = 'scoreboard';
                const topPlayers = getRankedPlayers(game.players).slice(0, 5);
                const isFinal = game.currentQuestion >= game.activeQuestions.length - 1;

                io.to(game.hostId).emit('showScoreboard', topPlayers, isFinal);
                io.to(getPlayersRoom(pin)).emit('showWaitingScreen', {
                    message: isFinal ? 'Calculating Final Results...' : 'Look at the Scoreboard!',
                    color: '#46178f'
                });
                sendAck(ack, { ok: true });
            } else if (game.state === 'scoreboard') {
                game.currentQuestion++;
                if (game.currentQuestion < game.activeQuestions.length) {
                    startQuestion(pin, game);
                } else {
                    game.state = 'gameOver';
                    clearQuestionTimer(game);
                    const finalRanking = getRankedPlayers(game.players);

                    io.to(game.hostId).emit('showGameOver', finalRanking);

                    game.players.forEach(p => {
                        io.to(p.id).emit(
                            'showGameOverPlayer',
                            buildPlayerReport(p, finalRanking, game.activeQuestions.length)
                        );
                    });

                    scheduleGameCleanup(pin, game, config.gameOverTtlMs);
                }
                sendAck(ack, { ok: true });
            } else {
                emitActionError(socket, 'actionError', 'Cannot advance from the current game state.', ack);
            }
        });

        socket.on('disconnect', () => {
            for (const [pin, game] of games.entries()) {
                if (game.hostId === socket.id) {
                    game.hostConnected = false;
                    console.log(`Host disconnected from game ${pin}`);
                    scheduleGameCleanup(pin, game, config.hostDisconnectTtlMs);
                }

                const player = game.players.find(p => p.id === socket.id);
                if (player) {
                    player.connected = false;
                    console.log(`Player ${player.name} disconnected from game ${pin}`);
                    io.to(game.hostId).emit('playerConnectionUpdate', {
                        id: player.id,
                        publicId: player.publicId,
                        connected: false,
                        name: player.name
                    });

                    if (game.state === 'playing') {
                        io.to(game.hostId).emit('updateAnswerCount', {
                            count: game.answersCount,
                            total: getTotalToAnswer(game)
                        });
                        maybeAutoAdvance(pin, game);
                    }
                }
            }
        });
    });

    function shutdown() {
        for (const pin of [...games.keys()]) {
            deleteGame(pin);
        }
    }

    return { shutdown, games };
};
