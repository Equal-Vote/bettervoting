import 'dotenv/config';
import { Election } from '@equal-vote/star-vote-shared/domain_model/Election';
import { TestHelper } from "./TestHelper";
import testInputs from "./testInputs";
import { hashString } from '../Controllers/controllerUtils';
import jwt from "jsonwebtoken";

// Claiming requires a real login: Keycloak ID tokens carry typ 'ID', which the shared
// test tokens leave out.
const aliceToken = jwt.sign({ email: 'Alice@email.com', sub: 'Alice1234', typ: 'ID' }, "privateKey");
const bobToken = jwt.sign({ email: 'Bob@email.com', sub: 'Bob2345', typ: 'ID' }, "privateKey");

const th = new TestHelper();

afterEach(() => {
    jest.clearAllMocks();
    th.afterEach();
});

const claim = (electionId: string, body: object, userToken: string | null, tempId: string | null = null, extraCookies: Record<string, string> = {}) =>
    th.postRequest(`/API/Election/${electionId}/claim`, body, userToken, null, tempId, extraCookies);

// The wizard's "Publish Now", used while logged out, creates a finalized election with no
// owner and keeps a claim key in the browser. Logging in later and presenting that key
// moves the election into the account.
describe("Claim an ownerless election", () => {
    const claimKey = 'claim-key-for-ownerless-poll';
    const ownerlessElection: Election = {
        ...testInputs.TempElection,
        state: 'finalized',
        owner_id: null,
        claim_key_hash: hashString(claimKey),
    };
    let electionId = "";

    test("Logged out user publishes an ownerless election, responds 200", async () => {
        const response = await th.createElection(ownerlessElection, null, null, 'v-tempDanny4567');
        expect(response.statusCode).toBe(200);
        expect(response.election.owner_id).toBeNull();
        electionId = response.election.election_id;
        th.testComplete();
    });

    test("Holding the claim key cookie does not make a logged out user the owner", async () => {
        const cookies = { [`${electionId}_claim_key`]: claimKey };
        for (const tempId of ['v-tempDanny4567', null]) {
            const response = await th.fetchElectionById(electionId, null, null, tempId, cookies);
            expect(response.statusCode).toBe(200);
            expect(response.voterAuth.roles).toEqual([]);
        }
        th.testComplete();
    });

    test("Logged out user cannot claim, responds 401", async () => {
        const response = await claim(electionId, { claim_key: claimKey }, null, 'v-tempDanny4567');
        expect(response.statusCode).toBe(401);
        th.testComplete();
    });

    test("Logged in user with the wrong key cannot claim, responds 401", async () => {
        const response = await claim(electionId, { claim_key: 'not-the-key' }, aliceToken);
        expect(response.statusCode).toBe(401);
        th.testComplete();
    });

    test("Logged in user with no key cannot claim, responds 401", async () => {
        const response = await claim(electionId, {}, aliceToken);
        expect(response.statusCode).toBe(401);
        const after = await th.fetchElectionById(electionId, aliceToken);
        expect(after.election.owner_id).toBeNull();
        th.testComplete();
    });

    test("Logged in user with the key claims it, responds 200", async () => {
        const response = await claim(electionId, { claim_key: claimKey }, aliceToken);
        expect(response.statusCode).toBe(200);
        const after = await th.fetchElectionById(electionId, aliceToken);
        expect(after.election.owner_id).toBe('Alice1234');
        expect(after.election.state).not.toBe('draft');
        expect(after.voterAuth.roles).toContain('owner');
        th.testComplete();
    });

    test("Once claimed, another account with the key cannot take it, responds 401", async () => {
        const response = await claim(electionId, { claim_key: claimKey }, bobToken);
        expect(response.statusCode).toBe(401);
        const after = await th.fetchElectionById(electionId, aliceToken);
        expect(after.election.owner_id).toBe('Alice1234');
        th.testComplete();
    });
});

describe("An ownerless election stored without a claim key hash", () => {
    let electionId = "";
    test("cannot be claimed by sending no key, responds 401", async () => {
        const created = await th.createElection(
            { ...testInputs.TempElection, state: 'finalized', owner_id: null },
            null, null, 'v-tempDanny4567'
        );
        expect(created.statusCode).toBe(200);
        electionId = created.election.election_id;

        for (const body of [{}, { claim_key: '' }, { claim_key: null }]) {
            const response = await claim(electionId, body, aliceToken);
            expect(response.statusCode).toBe(401);
        }
        const after = await th.fetchElectionById(electionId, aliceToken);
        expect(after.election.owner_id).toBeNull();
        th.testComplete();
    });
});

// Unchanged behaviour: a draft owned by a temp id is claimed with the temp_id cookie
// (which grants the owner role) plus the claim key.
describe("Claim a draft owned by a temp id", () => {
    const tempId = 'v-tempErin5678';
    const claimKey = 'claim-key-for-erin';
    let electionId = "";
    test("Temp user creates a draft, responds 200", async () => {
        const response = await th.createElection(
            { ...testInputs.TempElection, state: 'draft', owner_id: tempId, claim_key_hash: hashString(claimKey) },
            null, null, tempId
        );
        expect(response.statusCode).toBe(200);
        electionId = response.election.election_id;
        th.testComplete();
    });

    test("An account holding only the key, without the browser's cookies, cannot claim it", async () => {
        const response = await claim(electionId, { claim_key: claimKey }, bobToken);
        expect(response.statusCode).toBe(401);
        th.testComplete();
    });
});
