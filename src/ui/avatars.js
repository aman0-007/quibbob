/**
 * The Bobs: 24 original roly-poly characters, drawn from shared parts.
 * Every one has the same weighted base, so they all wobble the same way.
 */
import { AVATAR_IDS, DEFAULT_AVATAR } from '../core/avatarIds.js';

const INK = '#17302b';
const BODY = 'M50 14C66 14 74 28 78 48C84 66 84 96 50 96C16 96 16 66 22 48C26 28 34 14 50 14Z';
const BASE = 'M19.1 69.5C20.2 83.3 27.9 96 50 96C72.1 96 79.8 83.3 80.9 69.5Q50 81 19.1 69.5Z';

const p = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const line = (d, stroke = INK, w = 3) =>
    `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const c = (cx, cy, r, fill) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;
const e = (cx, cy, rx, ry, fill, extra = '') => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" ${extra}/>`;

const eyes = {
    dot: (y = 47, gap = 10) => c(50 - gap, y, 4, INK) + c(50 + gap, y, 4, INK) + c(51.4 - gap, y - 1.5, 1.3, '#fff') + c(51.4 + gap, y - 1.5, 1.3, '#fff'),
    big: (y = 46, gap = 10, look = 1) => c(50 - gap, y, 8, '#fff') + c(50 + gap, y, 8, '#fff') + c(50 - gap + look, y + 1, 4, INK) + c(50 + gap + look, y + 1, 4, INK),
    happy: (y = 48, gap = 11) => line(`M${45 - gap} ${y}q5 -7 10 0M${45 + gap} ${y}q5 -7 10 0`),
    sleepy: (y = 47, gap = 11) => line(`M${45 - gap} ${y}q5 5 10 0M${45 + gap} ${y}q5 5 10 0`),
    wink: (y = 47, gap = 10) => c(50 - gap, y, 4, INK) + c(51.4 - gap, y - 1.5, 1.3, '#fff') + line(`M${45 + gap} ${y}q5 -5 10 0`)
};
const mouth = {
    smile: (y = 57) => line(`M43 ${y}q7 7 14 0`),
    grin: (y = 56) => p(`M41 ${y}h18q-1 10 -9 10t-9 -10z`, INK) + p(`M45 ${y + 7.4}q5 -4 10 0q-2 2.6 -5 2.6t-5 -2.6z`, '#f2756a'),
    oh: (y = 60) => e(50, y, 3.6, 4.6, INK),
    flat: (y = 59) => line(`M45 ${y}h10`),
    smirk: (y = 58) => line(`M43 ${y}q8 5 13 -3`)
};
const cheeks = (fill, y = 55, gap = 20) => e(50 - gap, y, 4.6, 3, fill) + e(50 + gap, y, 4.6, 3, fill);

const bob = (body, base, { back = '', over = '', face = '' }) =>
    back + p(BODY, body) + p(BASE, base) + over + face;

const BOBS = {
    mossy: ['Mossy', '#cfe3b4', () => bob('#7fa650', '#5d7f38', {
        back: line('M50 16C50 8 46 6 42 3', '#5d7f38', 3.5) + p('M50 10C52 1 62 0 68 3C66 11 57 14 50 10Z', '#a9cc6b'),
        over: c(31, 66, 3, '#a9cc6b') + c(66, 72, 3.6, '#a9cc6b') + c(56, 24, 2.6, '#a9cc6b') + c(72, 60, 2.2, '#a9cc6b'),
        face: eyes.dot() + mouth.smile() + cheeks('#b9d67f') })],
    puddle: ['Puddle', '#c4e4ea', () => bob('#4fa9bd', '#2f7f92', {
        back: p('M50 0C56 9 61 14 61 22H39C39 14 44 9 50 0Z', '#4fa9bd'),
        over: line('M33 34q3 -9 9 -12', '#c4e4ea', 4) + line('M34 86q8 -4 16 0t16 0', '#7fcbd9', 3),
        face: eyes.big() + mouth.oh() })],
    radish: ['Radley', '#f7cdd6', () => bob('#d94f74', '#fbeef0', {
        back: p('M50 17C34 15 28 5 31 0C41 1 48 8 50 17Z', '#5d8f45') + p('M50 17C66 15 72 5 69 0C59 1 52 8 50 17Z', '#5d8f45') + p('M50 18C44 10 46 2 50 -1C54 2 56 10 50 18Z', '#7fb35d'),
        over: line('M44 88h7M55 91h6', '#eac3cc', 2.4),
        face: eyes.happy() + mouth.grin() + cheeks('#f08aa3') })],
    toasty: ['Toasty', '#f3dcb8', () => p('M24 30C14 12 36 6 50 10C64 6 86 12 76 30C84 60 86 96 50 96C14 96 16 60 24 30Z', '#a8652f') +
        p('M30 32C22 19 40 14 50 17C60 14 78 19 70 32C76 58 77 88 50 88C23 88 24 58 30 32Z', '#f0c078') +
        p('M42 17q8 -5 18 1l-3 9q-8 4 -14 -1z', '#fbe59a') + eyes.sleepy(46) + mouth.smile(55) + cheeks('#e39a55', 54, 18)],
    beacon: ['Beacon', '#f8d5c8', () => bob('#f4f1e6', '#d9553f', {
        back: p('M58 9L98 -4V26Z', '#ffd873', 'opacity=".75"') + p('M42 9L2 -4V26Z', '#ffd873', 'opacity=".75"') + p('M40 18V6Q50 -5 60 6V18Z', INK) + c(50, 9, 5, '#ffc145'),
        over: p('M33 25Q50 32 67 25L72 34Q50 42 28 34Z', '#d9553f'),
        face: eyes.dot(49) + mouth.smirk() })],
    snaily: ['Snailsworth', '#e2d6ef', () => c(68, 58, 27, '#8d6bb0') + line('M68 58a5 5 0 0 1 9 2a12 12 0 0 1 -21 2a18 18 0 0 1 28 -17', '#c5abe0', 4) +
        line('M34 26L28 7M50 24L55 6', '#d8b98a', 5) + c(28, 6, 5.5, '#fff') + c(55, 5, 5.5, '#fff') + c(29, 6, 2.8, INK) + c(56, 5, 2.8, INK) +
        p('M42 20C57 20 60 34 60 50C60 66 78 74 84 84C86 96 66 96 44 96C16 96 16 72 21 50C24 32 30 20 42 20Z', '#e9cfa2') +
        p('M18.4 72C20 88 28 96 44 96C66 96 86 96 84 84C64 88 38 86 18.4 72Z', '#cfa66d') + line('M34 48q7 7 14 0') + cheeks('#dfa97a', 45, 0) ],
    cactina: ['Prickle', '#f9dfae', () => bob('#3f8f6b', '#c9643c', {
        back: p('M20 62C6 62 4 50 6 40Q10 35 14 40C14 49 16 51 24 50Z', '#3f8f6b') + p('M80 56C93 56 96 44 94 34Q90 29 86 34C86 43 84 45 76 44Z', '#3f8f6b') +
            c(43, 11, 6, '#f2759a') + c(57, 11, 6, '#f2759a') + c(50, 6, 6, '#f2759a') + c(50, 12, 4, '#ffc145'),
        over: line('M33 34v5M67 32v5M50 24v5M29 60v5M71 60v5', '#a5d6b4', 2.4) + p('M17.8 66Q50 78 82.2 66L81 74Q50 86 19 74Z', '#e07e52'),
        face: eyes.wink() + mouth.smile() })],
    drizzle: ['Drizzle', '#d3dcec', () => p('M19.1 64H80.9C79.8 83 72 96 50 96S20.2 83 19.1 64Z', '#6f86b0') + line('M33 76l-3 8M46 78l-3 9M59 78l-3 9M71 76l-3 8', '#bcd0f0', 3.6) +
        c(28, 48, 19, '#fbfdff') + c(72, 48, 19, '#fbfdff') + c(42, 32, 20, '#fbfdff') + c(62, 34, 18, '#fbfdff') + '<rect x="24" y="44" width="52" height="25" rx="8" fill="#fbfdff"/>' +
        line('M34 38l9 3M66 38l-9 3', INK, 2.6) + eyes.dot(48) + mouth.flat(57) + cheeks('#bcd0f0', 56)],
    acorn: ['Corny', '#ead7bd', () => bob('#d39a56', '#a86f33', {
        back: line('M50 14C50 8 54 5 57 2', '#6b4426', 5),
        over: p('M15 41C15 18 32 9 50 9S85 18 85 41Q50 52 15 41Z', '#7d5230') + line('M27 31l7 -7M42 27l8 -8M58 28l8 -8M34 40l9 -9M50 41l10 -10M67 38l8 -8', '#a37448', 2.4),
        face: eyes.happy(58) + mouth.smile(65) + cheeks('#e8b57c', 64) })],
    puffer: ['Puff', '#fbe7a6', () => p('M50 6l5 11l9 -8l2 12l11 -5l-1 12l12 0l-5 11l11 5l-9 8H15l-9 -8l11 -5l-5 -11l12 0l-1 -12l11 5l2 -12l9 8z', '#d98c1f') +
        p('M10 60Q-1 52 2 44Q12 46 20 54ZM90 60Q101 52 98 44Q88 46 80 54Z', '#e77d3c') + bob('#f5b52e', '#fff3d1', {
        over: c(36, 27, 3, '#d98c1f') + c(50, 23, 3, '#d98c1f') + c(64, 27, 3, '#d98c1f'), face: eyes.big(46, 13, 0) + mouth.oh(61) + cheeks('#f08a4b', 58, 22) })],
    lantern: ['Lumi', '#f6c9b4', () => line('M38 12Q50 -6 62 12', INK, 3.5) + bob('#e8573f', '#b83a2a', {
        over: p('M34 22C36 15 42 12 50 12S64 15 66 22Z', '#f5b52e') + line('M34 26Q24 52 31 78M50 25V80M66 26Q76 52 69 78', '#f58a6b', 2.4) + e(50, 52, 21, 17, '#ffe3a3'),
        face: eyes.sleepy(49, 9) + mouth.smile(56) })],
    beetle: ['Beetlebop', '#c8e6dc', () => line('M42 18Q36 6 26 5M58 18Q64 6 74 5', INK, 3.5) + c(25, 5, 3.6, INK) + c(75, 5, 3.6, INK) + bob('#1f8a8c', '#146365', {
        over: p('M23.5 42C27 25 36 14 50 14S73 25 76.5 42Q50 50 23.5 42Z', INK) + line('M50 62V95', '#146365', 3) + c(34, 74, 5, '#ffc145') + c(66, 74, 5, '#ffc145'),
        face: eyes.big(35, 10, 0) + mouth.grin(52) })],
    waffles: ['Waffles', '#f7e0c4', () => bob('#e3a44b', '#bd7a28', {
        over: line('M34 24V88M50 15V95M66 24V88M27 36H73M21 56H79M20 76H80', '#c98a34', 3) + p('M28 26C32 16 40 12 50 12S68 16 72 26C74 33 66 33 65 28C64 36 56 38 55 30C53 42 44 42 44 31C42 38 35 37 35 29C33 34 26 33 28 26Z', '#8a4a22') +
            '<rect x="42" y="6" width="17" height="11" rx="3" fill="#fbe59a" transform="rotate(-7 50 12)"/>' + e(50, 54, 22, 15, '#f0bb69'),
        face: eyes.dot(51) + mouth.grin(57) })],
    jelly: ['Jellybelle', '#e9d0ec', () => line('M30 66q-6 8 0 15t-2 14M43 70q-6 8 0 14t-1 12M57 70q6 8 0 14t1 12M70 66q6 8 0 15t2 14', '#b06bb8', 5) +
        p('M50 8C76 8 86 30 86 56Q86 70 78 66T64 68T50 68T36 68T22 66Q14 70 14 56C14 30 24 8 50 8Z', '#cf8ad4') + p('M27 32Q32 18 45 16Q36 24 33 36Q28 40 27 32Z', '#eebcf0') + c(66, 24, 3, '#eebcf0') + c(73, 34, 2.2, '#eebcf0') +
        eyes.happy(46) + mouth.smile(53) + cheeks('#f0a5cd', 53, 21)],
    magma: ['Magmo', '#f3c0ab', () => c(40, 9, 5, '#8c7f78') + c(52, 4, 6, '#a59a93') + c(62, 9, 4, '#8c7f78') + bob('#5b4640', '#3e2e2a', {
        over: p('M35 24C38 17 43 14 50 14S62 17 65 24C68 34 62 37 60 31C58 28 56 30 56 34C55 41 48 40 48 34C47 28 44 28 43 32C41 38 33 34 35 24Z', '#f2603c') + p('M41 20Q50 15 59 20Q50 24 41 20Z', '#ffc145') + line('M26 72l8 6l-3 7M72 70l-6 7l5 6', '#f2603c', 3),
        face: eyes.big(49, 10, 0) + line('M31 39l9 3M69 39l-9 3', '#2a1e1b', 3) + line('M43 62q7 -5 14 0', '#fff', 3) })],
    moth: ['Mothilda', '#e6dfcf', () => p('M30 50C4 26 0 48 6 60C10 70 22 72 30 68ZM70 50C96 26 100 48 94 60C90 70 78 72 70 68Z', '#b59b78') + c(14, 54, 5, '#5b4a37') + c(86, 54, 5, '#5b4a37') + c(14, 54, 2, '#ffc145') + c(86, 54, 2, '#ffc145') +
        line('M42 18Q38 6 28 4M58 18Q62 6 72 4M37 8l-5 6M63 8l5 6', '#8a7355', 3) + bob('#efe5cf', '#cdb896', {
        over: p('M24 60Q30 54 36 60T50 60T64 60T76 60Q78 70 70 70Q60 74 50 71Q40 74 30 70Q22 70 24 60Z', '#fffaf0'), face: eyes.big(43, 11, 0) + mouth.smile(53) })],
    teapot: ['Steeple', '#c9dcf3', () => line('M78 44Q99 42 93 60Q89 73 78 72', '#3f6fb5', 6) + p('M26 66C12 64 14 46 3 40L11 34C24 40 22 50 30 52Z', '#3f6fb5') + c(50, 7, 5, '#f5b52e') + bob('#5b8fd6', '#3f6fb5', {
        over: p('M32 27C35 17 42 13 50 13S65 17 68 27Q50 33 32 27Z', '#fbfdff') + c(34, 74, 3.4, '#fbfdff') + c(50, 78, 3.4, '#fbfdff') + c(66, 74, 3.4, '#fbfdff'),
        face: eyes.wink(46) + mouth.smirk(56) + cheeks('#9dc1f0') })],
    ramsey: ['Ramsey', '#dfe0da', () => c(50, 13, 9, '#fbf7ec') + c(37, 18, 9, '#fbf7ec') + c(63, 18, 9, '#fbf7ec') + bob('#fbf7ec', '#dcd3bf', {
        over: e(50, 48, 19, 21, '#4b4550') + line('M29 30Q10 26 12 42Q14 54 24 50Q29 46 23 42', '#c99a5b', 6.5) + line('M71 30Q90 26 88 42Q86 54 76 50Q71 46 77 42', '#c99a5b', 6.5) + line('M32 78q5 -5 9 0M58 80q5 -5 9 0M46 86q5 -5 9 0', '#c4b99f', 2.6),
        face: c(43, 44, 5, '#fff') + c(57, 44, 5, '#fff') + c(44, 45, 2.6, INK) + c(56, 45, 2.6, INK) + line('M45 57q5 4 10 0', '#fbf7ec', 2.6) })],
    diver: ['Captain Glub', '#bfdde2', () => p('M44 2h12v12H44z', '#a9741f') + bob('#d99a2b', '#a9741f', {
        over: c(50, 46, 25, '#a9741f') + c(50, 46, 20, '#bfeaf0') + p('M36 38Q40 29 50 29Q42 33 40 42Q36 44 36 38Z', '#fff') + c(50, 20, 2.4, '#fbe59a') + c(24.5, 46, 2.4, '#fbe59a') + c(75.5, 46, 2.4, '#fbe59a') + c(50, 71.5, 2.4, '#fbe59a') + c(50, 86, 5, '#fbe59a'),
        face: eyes.dot(46, 8) + mouth.smile(54) })],
    pear: ['Pearcy', '#e6eebb', () => line('M50 14Q49 7 53 2', '#6b4426', 4.5) + p('M53 9C60 1 71 2 76 7C70 15 60 15 53 9Z', '#5d8f45') + bob('#c8d24a', '#9fab2e', {
        over: line('M32 40q1 -9 7 -14', '#e8efa0', 4) + c(68, 66, 1.8, '#8d982a') + c(33, 68, 1.8, '#8d982a') + c(60, 74, 1.8, '#8d982a') + line('M36 47a7 7 0 1 0 14 0a7 7 0 1 0 -14 0M50 47a6 6 0 1 1 14 0a7 7 0 1 1 -14 0', INK, 2.4),
        face: c(43, 47, 2.8, INK) + c(57, 47, 2.8, INK) + mouth.smile(60) })],
    hive: ['Buzzby', '#fdeab5', () => bob('#f0b53a', '#c8841c', {
        back: line('M42 16Q38 6 32 4M58 16Q62 6 68 4', INK, 3) + c(31, 4, 3.4, INK) + c(69, 4, 3.4, INK),
        over: line('M32 28Q50 35 68 28M21 63Q50 74 79 63', '#c8841c', 4) + p('M40 96C38 80 62 80 60 96Z', INK),
        face: eyes.happy(47) + mouth.smile(54) + cheeks('#f58f5b', 54) })],
    tukan: ['Two-Can', '#f7d9a8', () => p('M42 17Q40 5 48 2Q46 9 52 5Q51 10 57 8Q54 14 58 17Z', INK) + bob('#22403a', '#17302b', {
        over: p('M29 48C28 32 38 27 50 27S72 32 71 48C70 74 60 84 50 84S30 74 29 48Z', '#fbf7ec') + p('M44 50C56 43 78 44 96 58C97 66 92 68 88 66C72 62 56 66 47 62Q42 56 44 50Z', '#f2603c') + p('M80 49Q91 53 96 58C97 66 92 68 88 66Q84 58 80 49Z', INK) + line('M46 57Q66 53 84 59', '#b83a2a', 2),
        face: c(39, 42, 6, '#7cc4d4') + c(59, 40, 6, '#7cc4d4') + c(39, 42, 3.4, INK) + c(59, 40, 3.4, INK) })],
    cracked: ['Eggbert', '#dbe7ee', () => bob('#fff6e4', '#eadbbd', {
        over: p('M27 32C31 19 40 12 50 12S69 19 73 32L67 37L60 29L52 38L44 29L36 38Z', '#ffc145') + line('M27 33L36 39L44 30L52 39L60 30L67 38L74 33', INK, 2.4) + p('M44 12Q46 3 50 8Q53 0 56 12Z', '#ffc145'),
        face: eyes.big(51, 9, -1) + p('M46 60h8l-4 6z', '#f2603c') + cheeks('#f8cfae', 60, 19) })],
    sushi: ['Maki', '#cfe0d6', () => bob('#fdfaf2', '#22403a', {
        over: p('M24 38C10 36 10 20 24 16C40 10 62 10 76 16C90 20 90 36 76 38C60 42 40 42 24 38Z', '#f58457') + line('M32 16l-5 19M46 13l-4 25M61 13l-3 25M75 17l-4 20', '#fbc3a4', 3.2) + '<rect x="19" y="66" width="62" height="6" fill="#22403a"/>',
        face: eyes.sleepy(51) + mouth.smile(57) + cheeks('#f7b7a3', 57) })]
};

export const AVATARS = AVATAR_IDS.map(id => ({ id, name: BOBS[id][0], tint: BOBS[id][1] }));

const cache = new Map();

/** Returns trusted, static SVG markup. Unknown ids fall back to the default Bob. */
export function avatarSvg(id) {
    const key = Object.hasOwn(BOBS, id) ? id : DEFAULT_AVATAR;
    if (!cache.has(key)) {
        cache.set(key, `<svg class="bob" viewBox="-4 -8 108 108" aria-hidden="true" focusable="false">${BOBS[key][2]()}</svg>`);
    }
    return cache.get(key);
}

export function avatarTint(id) {
    return (Object.hasOwn(BOBS, id) ? BOBS[id] : BOBS[DEFAULT_AVATAR])[1];
}
