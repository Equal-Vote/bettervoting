import { ID_LENGTHS, ID_PREFIXES, makeID } from '@equal-vote/star-vote-shared/utils/makeID';

const ALPHABET = 'bcdfghjkmpqrtvwxy2346789';

describe('makeID', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('keeps the prefix, length and alphabet', () => {
        for (let i = 0; i < 200; i++) {
            expect(makeID(ID_PREFIXES.VOTER, ID_LENGTHS.VOTER)).toMatch(new RegExp(`^v-[${ALPHABET}]{16}$`));
        }
        expect(makeID(ID_PREFIXES.BALLOT, ID_LENGTHS.BALLOT)).toMatch(new RegExp(`^b-[${ALPHABET}]{8}$`));
        expect(makeID('', 5)).toMatch(new RegExp(`^[${ALPHABET}]{5}$`));
        expect(makeID('', 0)).toBe('');
    });

    // A voter ID is a secret, so it must come from the cryptographic random source.
    it('draws from crypto.getRandomValues and never from Math.random', () => {
        const mathRandom = jest.spyOn(Math, 'random');
        const getRandomValues = jest.spyOn(globalThis.crypto, 'getRandomValues');

        makeID(ID_PREFIXES.VOTER, ID_LENGTHS.VOTER);

        expect(getRandomValues).toHaveBeenCalled();
        expect(mathRandom).not.toHaveBeenCalled();
    });

    // 256 is not a multiple of 24, so the bytes 240..255 are discarded and drawn again.
    // Keeping them would make the first 16 characters of the alphabet more likely.
    it('discards bytes that would favour some characters', () => {
        const draws = [
            [255, 240, 0, 239],   // two rejected, then 'b' (0 % 24) and '9' (239 % 24 = 23)
            [24, 250],            // 'b' again (24 % 24 = 0), one rejected
            [1],                  // 'c'
        ];
        jest.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation((array) => {
            (array as Uint8Array).set(draws.shift()!);
            return array;
        });

        expect(makeID('', 4)).toBe('b9bc');
        expect(draws).toHaveLength(0);
    });

    it('uses every character about equally often', () => {
        const counts = new Map<string, number>();
        const total = 24 * 2000;
        for (const char of makeID('', total)) counts.set(char, (counts.get(char) ?? 0) + 1);

        expect([...counts.keys()].sort().join('')).toBe([...ALPHABET].sort().join(''));
        // Expected 2000 each; the standard deviation is about 44, so this is a 7-sigma band.
        for (const count of counts.values()) {
            expect(count).toBeGreaterThan(1700);
            expect(count).toBeLessThan(2300);
        }
    });
});
