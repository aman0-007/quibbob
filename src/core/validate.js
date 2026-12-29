// Input validation shared by the engine and the quiz builder UI.

export const LIMITS = Object.freeze({
    maxGames: 1000,
    maxPlayersPerGame: 100,
    maxBots: 6,
    maxCustomQuestions: 100,
    maxQuestionTextLength: 300,
    maxAnswerTextLength: 150,
    maxQuizTitleLength: 80,
    maxNameLength: 24,
    minTimerSeconds: 5,
    maxTimerSeconds: 120
});

const BOOLEAN_SETTINGS = new Set(['shuffleQuestions', 'shuffleAnswers', 'streakBonus', 'showAnswersOnDevice']);
const PIN_RE = /^\d{4,6}$/;
// Control characters and bidi overrides can garble the big screen.
// eslint-disable-next-line no-control-regex
const UNPRINTABLE_RE = /[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

export function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function normalizePin(pin) {
    if (typeof pin !== 'string' && typeof pin !== 'number') return null;
    const text = String(pin).trim();
    return PIN_RE.test(text) ? text : null;
}

export function cleanName(name) {
    return typeof name === 'string' ? name.replace(UNPRINTABLE_RE, '').replace(/\s+/g, ' ').trim() : '';
}

export function validateQuestions(raw, config = LIMITS) {
    const fail = error => ({ ok: false, error });
    if (!Array.isArray(raw) || raw.length === 0) return fail('Questions must be a non-empty array.');
    if (raw.length > config.maxCustomQuestions) return fail(`Maximum ${config.maxCustomQuestions} questions allowed.`);

    const questions = [];
    for (const [i, item] of raw.entries()) {
        const label = `Question ${i + 1}`;
        if (!isPlainObject(item)) return fail(`${label} must be an object.`);
        const text = typeof item.text === 'string' ? item.text.trim() : '';
        if (!text || text.length > config.maxQuestionTextLength) {
            return fail(`${label} text must be 1-${config.maxQuestionTextLength} characters.`);
        }
        if (!Array.isArray(item.answers) || item.answers.length !== 4) {
            return fail(`${label} must have exactly 4 answers.`);
        }
        const answers = [];
        for (const [j, answer] of item.answers.entries()) {
            const clean = typeof answer === 'string' ? answer.trim() : '';
            if (!clean || clean.length > config.maxAnswerTextLength) {
                return fail(`${label} answer ${j + 1} must be 1-${config.maxAnswerTextLength} characters.`);
            }
            answers.push(clean);
        }
        if (!Number.isInteger(item.correct) || item.correct < 0 || item.correct > 3) {
            return fail(`${label} correct index must be an integer between 0 and 3.`);
        }
        questions.push({ text, answers, correct: item.correct });
    }
    return { ok: true, questions };
}

export function validateSettings(raw, config = LIMITS) {
    if (!isPlainObject(raw)) return { ok: false, error: 'Settings must be an object.' };
    const patch = {};
    for (const [key, value] of Object.entries(raw)) {
        if (key === 'questionTimer') {
            const seconds = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
            if (!Number.isInteger(seconds) || seconds < config.minTimerSeconds || seconds > config.maxTimerSeconds) {
                return {
                    ok: false,
                    error: `questionTimer must be an integer between ${config.minTimerSeconds} and ${config.maxTimerSeconds}.`
                };
            }
            patch.questionTimer = seconds;
        } else if (BOOLEAN_SETTINGS.has(key)) {
            if (typeof value !== 'boolean') return { ok: false, error: `${key} must be a boolean.` };
            patch[key] = value;
        }
    }
    return { ok: true, patch };
}
