import 'dotenv/config';

import { Election } from "@equal-vote/star-vote-shared/domain_model/Election";
import { NewBallot } from "@equal-vote/star-vote-shared/domain_model/Ballot";
import { Race } from "@equal-vote/star-vote-shared/domain_model/Race";
import { ElectionSettings } from "@equal-vote/star-vote-shared/domain_model/ElectionSettings";
import testInputs from "./testInputs";
import { TestHelper } from "./TestHelper";

// Withdrawing a candidate changes tabulation only: the stored race still lists
// them (so the ballot voters see is unchanged), but results are computed as if
// they had never been a candidate.

const th = new TestHelper();

const waitForQueue = async () => (await th.eventQueue).waitUntilJobsFinished();

afterEach(() => {
    jest.clearAllMocks();
    th.afterEach();
});

const makeElection = (state: 'draft' | 'open'): Election => ({
    election_id: "0",
    title: 'Withdrawal Election',
    state,
    frontend_url: '',
    owner_id: 'Alice1234',
    races: [
        {
            race_id: 'race0',
            title: 'Treasurer',
            num_winners: 1,
            voting_method: 'STAR',
            candidates: [
                { candidate_id: '0', candidate_name: 'Alice' },
                { candidate_id: '1', candidate_name: 'Bob' },
                { candidate_id: '2', candidate_name: 'Cara' },
            ],
        },
    ] as Race[],
    settings: {
        voter_access: 'open',
        voter_authentication: {},
        public_results: true,
    } as ElectionSettings,
} as Election);

const scores = (a: number | null, b: number | null, c: number | null) => [
    { candidate_id: '0', score: a },
    { candidate_id: '1', score: b },
    { candidate_id: '2', score: c },
];

// Alice wins as cast. Without Alice, Bob beats Cara, and the last ballot (which
// only scored Alice) has nothing left on it.
const BALLOTS = [
    scores(5, 3, 0),
    scores(5, 2, 1),
    scores(4, 0, 3),
    scores(5, 4, 0),
    scores(5, null, null),
].map(s => ({ votes: [{ race_id: 'race0', scores: s }] }) as NewBallot);

describe("Candidate withdrawal", () => {
    let election: Election;

    const setWithdrawn = async (body: object, token: string = testInputs.user1token) => {
        const current = await th.fetchElectionById(election.election_id, testInputs.user1token);
        return th.postRequest(
            `/API/Election/${election.election_id}/setCandidateWithdrawn`,
            { expected_update_date: current.election?.update_date, ...body },
            token,
        );
    };
    const getResults = async () => {
        const res = await th.getRequest(`/API/ElectionResult/${election.election_id}`, testInputs.user1token);
        expect(res.statusCode).toBe(200);
        return res.body.results[0];
    };

    test("a draft election refuses withdrawals", async () => {
        const response = await th.createElection(makeElection('draft'), testInputs.user1token);
        expect(response.statusCode).toBe(200);
        election = response.election;
        const res = await setWithdrawn({ race_id: 'race0', candidate_id: '0', withdrawn: true });
        expect(res.statusCode).toBe(400);
        th.testComplete();
    });

    test("create an open election and cast ballots", async () => {
        const response = await th.createElection(makeElection('open'), testInputs.user1token);
        expect(response.statusCode).toBe(200);
        election = response.election;
        for (const ballot of BALLOTS) {
            const res = await th.submitBallot(
                election.election_id,
                { ...ballot, election_id: election.election_id } as NewBallot,
                testInputs.user1token,
            );
            expect(res.statusCode).toBe(200);
        }
        await waitForQueue();
        const results = await getResults();
        expect(results.elected[0].name).toBe('Alice');
        expect(results.summaryData.nTallyVotes).toBe(5);
        th.testComplete();
    }, 30000);

    test("bad requests are refused", async () => {
        expect((await setWithdrawn({ race_id: 'nope', candidate_id: '0', withdrawn: true })).statusCode).toBe(400);
        expect((await setWithdrawn({ race_id: 'race0', candidate_id: 'nope', withdrawn: true })).statusCode).toBe(400);
        expect((await setWithdrawn({ race_id: 'race0', candidate_id: '0', withdrawn: 'yes' })).statusCode).toBe(400);
        // reinstating someone who never withdrew is a no-op, not a new version
        expect((await setWithdrawn({ race_id: 'race0', candidate_id: '0', withdrawn: false })).statusCode).toBe(400);
        // a missing expected_update_date
        const res = await th.postRequest(
            `/API/Election/${election.election_id}/setCandidateWithdrawn`,
            { race_id: 'race0', candidate_id: '0', withdrawn: true },
            testInputs.user1token,
        );
        expect(res.statusCode).toBe(400);
        th.testComplete();
    });

    test("someone who doesn't own the election can't withdraw a candidate", async () => {
        const res = await setWithdrawn({ race_id: 'race0', candidate_id: '0', withdrawn: true }, testInputs.user2token);
        expect(res.statusCode).toBe(401);
        th.testComplete();
    });

    test("withdrawing the leader keeps them on the ballot but out of the results", async () => {
        const res = await setWithdrawn({ race_id: 'race0', candidate_id: '0', withdrawn: true, audit_note: 'Stepped down' });
        expect(res.statusCode).toBe(200);
        const candidates = res.body.election.races[0].candidates;
        // still listed, so the ballot voters see is unchanged
        expect(candidates.map((c: {candidate_name: string}) => c.candidate_name)).toEqual(['Alice', 'Bob', 'Cara']);
        expect(candidates[0].withdrawn).toBe(true);
        expect(res.body.election.audit_note).toBe('Stepped down');

        const results = await getResults();
        expect(results.summaryData.candidates.map((c: {name: string}) => c.name).sort()).toEqual(['Bob', 'Cara']);
        expect(results.elected[0].name).toBe('Bob');
        // the Alice-only ballot now has no marks, so it counts as an abstention
        expect(results.summaryData.nTallyVotes).toBe(4);
        expect(results.summaryData.nAbstentions).toBe(1);

        // withdrawing twice is refused
        expect((await setWithdrawn({ race_id: 'race0', candidate_id: '0', withdrawn: true })).statusCode).toBe(400);
        th.testComplete();
    });

    test("a voter can still cast a ballot that scores the withdrawn candidate", async () => {
        const res = await th.submitBallot(
            election.election_id,
            { votes: [{ race_id: 'race0', scores: scores(5, 0, 4) }], election_id: election.election_id } as NewBallot,
            testInputs.user2token,
        );
        expect(res.statusCode).toBe(200);
        await waitForQueue();
        th.testComplete();
    }, 30000);

    test("reinstating restores the original tabulation", async () => {
        const res = await setWithdrawn({ race_id: 'race0', candidate_id: '0', withdrawn: false });
        expect(res.statusCode).toBe(200);
        expect(res.body.election.races[0].candidates[0].withdrawn).toBeUndefined();

        const results = await getResults();
        expect(results.elected[0].name).toBe('Alice');
        expect(results.summaryData.nTallyVotes).toBe(6);
        th.testComplete();
    });
});

// Withdrawals can leave a race with fewer candidates than seats. Every voting
// method must still tabulate: whoever is left is elected and the other seats
// go unfilled.
describe("Withdrawing below the number of seats", () => {
    const METHODS = ['STAR', 'STAR_PR', 'Approval', 'Plurality', 'RankedRobin', 'IRV', 'STV'] as const;
    const NAMES = ['Alice', 'Bob', 'Cara', 'Dan'];
    // one ballot's marks per candidate, valid for each kind of method
    const marksFor = (method: typeof METHODS[number], ballot: number): (number | null)[] => {
        if (method === 'Approval') return [[1, 1, 0, 0], [1, 0, 1, 0], [0, 1, 0, 1]][ballot];
        if (method === 'Plurality') return [[1, 0, 0, 0], [1, 0, 0, 0], [0, 1, 0, 0]][ballot];
        if (method === 'STAR' || method === 'STAR_PR') return [[5, 3, 1, 0], [4, 5, 0, 2], [0, 2, 5, 3]][ballot];
        return [[1, 2, 3, 4], [2, 1, 4, 3], [4, 3, 1, 2]][ballot];
    };

    let election: Election;
    const setWithdrawn = async (race_id: string, candidate_id: string) => {
        const current = await th.fetchElectionById(election.election_id, testInputs.user1token);
        const res = await th.postRequest(
            `/API/Election/${election.election_id}/setCandidateWithdrawn`,
            { expected_update_date: current.election?.update_date, race_id, candidate_id, withdrawn: true },
            testInputs.user1token,
        );
        expect(res.statusCode).toBe(200);
    };
    const electedByRace = async () => {
        const res = await th.getRequest(`/API/ElectionResult/${election.election_id}`, testInputs.user1token);
        expect(res.statusCode).toBe(200);
        return res.body.results.map((r: {elected: {name: string}[]}) => r.elected.map(c => c.name).sort());
    };

    test("create a three-seat race per voting method and cast ballots", async () => {
        const response = await th.createElection({
            ...makeElection('open'),
            races: METHODS.map(voting_method => ({
                race_id: voting_method,
                title: `${voting_method} race`,
                num_winners: 3,
                voting_method,
                candidates: NAMES.map((candidate_name, i) => ({ candidate_id: String(i), candidate_name })),
            })) as Race[],
        } as Election, testInputs.user1token);
        expect(response.statusCode).toBe(200);
        election = response.election;
        for (let ballot = 0; ballot < 3; ballot++) {
            const res = await th.submitBallot(
                election.election_id,
                {
                    election_id: election.election_id,
                    votes: METHODS.map(method => ({
                        race_id: method,
                        scores: marksFor(method, ballot).map((score, i) => ({ candidate_id: String(i), score })),
                    })),
                } as NewBallot,
                testInputs.user1token,
            );
            expect(res.statusCode).toBe(200);
        }
        await waitForQueue();
        for (const elected of await electedByRace()) expect(elected).toHaveLength(3);
        th.testComplete();
    }, 30000);

    test("as many candidates as seats: everyone left is elected", async () => {
        for (const method of METHODS) await setWithdrawn(method, '3');
        for (const elected of await electedByRace()) expect(elected).toEqual(['Alice', 'Bob', 'Cara']);
        th.testComplete();
    });

    test("fewer candidates than seats: everyone left is elected and a seat is unfilled", async () => {
        for (const method of METHODS) await setWithdrawn(method, '2');
        for (const elected of await electedByRace()) expect(elected).toEqual(['Alice', 'Bob']);
        th.testComplete();
    });

    test("one candidate left, then none", async () => {
        for (const method of METHODS) await setWithdrawn(method, '1');
        for (const elected of await electedByRace()) expect(elected).toEqual(['Alice']);
        for (const method of METHODS) await setWithdrawn(method, '0');
        for (const elected of await electedByRace()) expect(elected).toEqual([]);
        th.testComplete();
    });
});
