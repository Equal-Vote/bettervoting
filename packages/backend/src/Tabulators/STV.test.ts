import { mapMethodInputs } from '../test/TestHelper'
import { STV } from './IRV'

describe("STV Tests", () => {
    test("Two winner test", () => {
        // Simple two winner STV test.
        // Shows fractional surplus and candidate elimination works
        
        const candidates = ['Alice', 'Bob', 'Carol', 'Dave']

        const votes = [
            [1, 2, 3, 4, 0],
            [1, 2, 3, 4, 0],
            [1, 2, 3, 4, 0],
            [1, 2, 3, 4, 0],
            [1, 2, 3, 4, 0],
            [2, 1, 3, 4, 0],
            [2, 1, 3, 4, 0],
            [2, 3, 1, 4, 0],
            [2, 3, 4, 1, 0],
        ]
        const results = STV(...mapMethodInputs(candidates, votes),2)
        expect(results.elected.length).toBe(2); 
        expect(results.elected[0].name).toBe('Alice');
        expect(results.elected[1].name).toBe('Bob');

        expect(results.summaryData.candidates[0].hareScores).toStrictEqual([5,0,0]);  
        expect(results.summaryData.candidates[1].hareScores).toStrictEqual([2,3,4]);  
        expect(results.summaryData.candidates[2].hareScores).toStrictEqual([1,1,1]);  
        expect(results.summaryData.candidates[3].hareScores).toStrictEqual([1,1,0]);
    })

    test("A candidate already at quota receives nothing from another candidate's surplus", () => {
        // Three seats, 24 ballots, quota 7. Alice (10) and Bob (8) both pass the quota on first choices.
        // Alice's surplus of 3 is transferred first. Her ballots rank Bob next, but Bob is already
        // elected, so they pass over him to Carol at 0.3 each: Carol 3 + 3 = 6.
        // Bob's surplus of 1 then goes to Dave at 0.125 each: Dave 3 + 1 = 4.
        // Dave is eliminated and Carol takes the last seat.
        // If Bob could still receive, Alice's surplus would inflate his, most of it would flow on to
        // Dave (5.9 to Carol's 4.1), and Dave would win the seat.
        const candidates = ['Alice', 'Bob', 'Carol', 'Dave']

        const votes = [
            ...Array(10).fill([1, 2, 3, 0, 0]),
            ...Array(8).fill([0, 1, 0, 2, 0]),
            ...Array(3).fill([0, 0, 1, 0, 0]),
            ...Array(3).fill([0, 0, 0, 1, 0]),
        ]
        const results = STV(...mapMethodInputs(candidates, votes),3)
        expect(results.elected.map(c => c.name)).toStrictEqual(['Alice', 'Bob', 'Carol']);
        const final = (name: string) => results.summaryData.candidates.find(c => c.name == name)?.hareScores
        expect(final('Carol')?.[1]).toBe(6);
        expect(final('Bob')?.[1]).toBe(8);
        expect(final('Dave')?.[2]).toBe(4);
    })

    test("Final seat won by the last remaining candidate", () => {
        // Regression test for a crash on election h93tm4.
        // No one reaches the quota of 5 on first preferences (3/3/2), so candidates
        // are eliminated until a single candidate holds all 8 votes and wins the
        // final seat. Redistributing that winner's surplus used to reduce over an
        // empty candidate list and throw, 500ing the results endpoint.
        // Plain IRV can't hit this because its winner branch rebuilds the candidate pool.

        const candidates = ['Avery', 'Blake', 'Casey']

        const votes = [
            [3, 2, 1, 0],
            [2, 3, 1, 0],
            [3, 1, 2, 0],
            [1, 3, 2, 0],
            [3, 1, 2, 0],
            [3, 1, 2, 0],
            [1, 3, 2, 0],
            [1, 3, 2, 0],
        ]
        const results = STV(...mapMethodInputs(candidates, votes),1)
        expect(results.elected.length).toBe(1);
        expect(results.elected[0].name).toBe('Avery');

        // 3/3/2 in round one, then 4/4 after Casey is eliminated, then Avery holds all 8
        expect(results.summaryData.candidates[0].hareScores).toStrictEqual([3,4,8]);
        expect(results.summaryData.candidates[1].hareScores).toStrictEqual([3,4,0]);
        expect(results.summaryData.candidates[2].hareScores).toStrictEqual([2,0,0]);
    })

})