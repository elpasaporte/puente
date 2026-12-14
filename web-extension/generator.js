'use strict';

// puente makes a new password itself, not through gopass, so it has the
// password before it is stored: it can show it, fill it into the page and
// keep it until it is saved (pending.js).

const GENERATOR_CLASSES = {
    lower: 'abcdefghijklmnopqrstuvwxyz',
    upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    digits: '0123456789',
    // The symbols of pasaporte-android (core/store/.../PasswordGenerator.kt).
    symbols: '!#$%&*+-.:;=?@^_~',
};

// EFF's large word list, the one `gopass pwgen --xkcd` uses: 7776 words,
// one for each throw of five dice, so each word adds log2(7776) bits.
const WORDLIST_PATH = 'vendor/eff_large_wordlist.txt';
const WORDLIST_SIZE = 7776;
const PASSPHRASE_SEPARATOR = '-';

let wordlist;

// A uniform index below n. A draw from the last, incomplete block of 2^32 is
// thrown away, so no index is more likely than another (no modulo bias).
function randomIndex(n) {
    const limit = 2 ** 32 - (2 ** 32 % n);
    const draw = new Uint32Array(1);
    do {
        crypto.getRandomValues(draw);
    } while (draw[0] >= limit);
    return draw[0] % n;
}

function _characterClasses(useSymbols) {
    const { lower, upper, digits, symbols } = GENERATOR_CLASSES;
    return useSymbols ? [lower, upper, digits, symbols] : [lower, upper, digits];
}

// Every chosen class appears at least once, because a site that demands "one
// digit" refuses an unlucky draw.
function generateCharacters(length, useSymbols) {
    const classes = _characterClasses(useSymbols);
    if (!Number.isInteger(length) || length < classes.length) {
        throw new Error(i18n.getMessage('generatorTooShortMessage', [String(classes.length)]));
    }
    const all = classes.join('');
    const chars = Array.from({ length }, () => all[randomIndex(all.length)]);
    const positions = [...chars.keys()];
    for (let i = positions.length - 1; i > 0; i--) {
        const j = randomIndex(i + 1);
        [positions[i], positions[j]] = [positions[j], positions[i]];
    }
    classes.forEach((set, i) => {
        chars[positions[i]] = set[randomIndex(set.length)];
    });
    return chars.join('');
}

function characterBits(length, useSymbols) {
    return length * Math.log2(_characterClasses(useSymbols).join('').length);
}

function passphraseBits(words) {
    return words * Math.log2(WORDLIST_SIZE);
}

// Each line is "11111<TAB>abacus": the dice and the word.
function loadWordlist() {
    if (wordlist) {
        return Promise.resolve(wordlist);
    }
    return fetch(browser.runtime.getURL(WORDLIST_PATH))
        .then((response) => response.text())
        .then((text) => {
            const words = text
                .trim()
                .split('\n')
                .map((line) => line.split('\t')[1]);
            if (words.length !== WORDLIST_SIZE || words.some((word) => !word)) {
                throw new Error(`The word list has ${words.length} words, not ${WORDLIST_SIZE}.`);
            }
            wordlist = words;
            return wordlist;
        });
}

function generatePassphrase(words) {
    if (!Number.isInteger(words) || words < 1) {
        return Promise.reject(new Error(i18n.getMessage('generatorTooShortMessage', ['1'])));
    }
    return loadWordlist().then((list) =>
        Array.from({ length: words }, () => list[randomIndex(list.length)]).join(PASSPHRASE_SEPARATOR)
    );
}

try {
    module.exports = {
        GENERATOR_CLASSES,
        WORDLIST_PATH,
        randomIndex,
        generateCharacters,
        characterBits,
        passphraseBits,
        loadWordlist,
        generatePassphrase,
    };
} catch (_) {}
