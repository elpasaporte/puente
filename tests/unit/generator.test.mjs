import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { beforeEach, describe, expect, test, vi } from 'vitest';

const WORDLIST = path.join(import.meta.dirname, '../../web-extension/vendor/eff_large_wordlist.txt');
// The SHA-256 of EFF's file (https://www.eff.org/files/2016/07/18/eff_large_wordlist.txt),
// byte for byte the list that gopass's --xkcd generator uses.
const WORDLIST_SHA256 = 'addd35536511597a02fa0a9ff1e5284677b8883b83e986e43f15a3db996b903e';

function stubFetch(text) {
    const fetchMock = vi.fn().mockResolvedValue({ text: () => Promise.resolve(text) });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
}

describe('generator', () => {
    let generator;

    beforeEach(async () => {
        generator = await import('../../web-extension/generator.js');
    });

    test('the vendored word list is EFF large word list', () => {
        const hash = createHash('sha256').update(fs.readFileSync(WORDLIST)).digest('hex');
        expect(hash).toBe(WORDLIST_SHA256);
    });

    describe('randomIndex', () => {
        test('throws away a draw from the incomplete last block', () => {
            const draws = [0xffffffff, 5];
            vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
                array[0] = draws.shift();
                return array;
            });
            expect(generator.randomIndex(7776)).toBe(5);
            expect(crypto.getRandomValues).toHaveBeenCalledTimes(2);
        });

        test('stays below the bound', () => {
            for (let i = 0; i < 1000; i++) {
                const index = generator.randomIndex(3);
                expect(index).toBeGreaterThanOrEqual(0);
                expect(index).toBeLessThan(3);
            }
        });
    });

    describe('generateCharacters', () => {
        const { lower, upper, digits, symbols } = {
            lower: /[a-z]/,
            upper: /[A-Z]/,
            digits: /[0-9]/,
            symbols: /[!#$%&*+\-.:;=?@^_~]/,
        };

        test('has the length and every class', () => {
            for (let i = 0; i < 200; i++) {
                const password = generator.generateCharacters(4, true);
                expect(password).toHaveLength(4);
                for (const pattern of [lower, upper, digits, symbols]) {
                    expect(password).toMatch(pattern);
                }
            }
        });

        test('leaves out symbols when asked', () => {
            const password = generator.generateCharacters(64, false);
            expect(password).toMatch(/^[A-Za-z0-9]{64}$/);
        });

        test.each([2, 3.5, Number.NaN])('refuses length %s', (length) => {
            expect(() => generator.generateCharacters(length, true)).toThrow('__translated_generatorTooShortMessage__');
        });
    });

    test('characterBits counts the alphabet', () => {
        expect(generator.characterBits(24, true)).toBeCloseTo(24 * Math.log2(79));
        expect(generator.characterBits(24, false)).toBeCloseTo(24 * Math.log2(62));
    });

    test('passphraseBits is 12.9 bits a word', () => {
        expect(generator.passphraseBits(6)).toBeCloseTo(77.55, 2);
    });

    describe('with the word list', () => {
        let fetchMock;

        beforeEach(() => {
            fetchMock = stubFetch(fs.readFileSync(WORDLIST, 'utf8'));
        });

        test('loads the words once', async () => {
            const words = await generator.loadWordlist();
            expect(words).toHaveLength(7776);
            expect(words[0]).toBe('abacus');
            expect(words[7775]).toBe('zoom');
            await generator.loadWordlist();
            expect(fetchMock).toHaveBeenCalledTimes(1);
            expect(browser.runtime.getURL).toHaveBeenCalledWith(generator.WORDLIST_PATH);
        });

        // Four words have a dash of their own (t-shirt, yo-yo), so the
        // passphrase is matched word by word, not split on the dash.
        test('joins six words with a dash', async () => {
            const word = `(${(await generator.loadWordlist()).join('|')})`;
            const passphrase = await generator.generatePassphrase(6);
            expect(passphrase).toMatch(new RegExp(`^${word}(-${word}){5}$`));
        });

        test.each([0, 2.5])('refuses %s words', async (words) => {
            await expect(generator.generatePassphrase(words)).rejects.toThrow(
                '__translated_generatorTooShortMessage__'
            );
        });
    });

    test.each([
        ['a short list', '11111\tabacus\n'],
        ['a line without a word', `${'11111\tabacus\n'.repeat(7775)}11112\n`],
    ])('refuses %s', async (_, text) => {
        stubFetch(text);
        await expect(generator.loadWordlist()).rejects.toThrow('not 7776');
    });
});
