import 'dotenv/config';

import { Election } from "@equal-vote/star-vote-shared/domain_model/Election";
import { ElectionSettings } from "@equal-vote/star-vote-shared/domain_model/ElectionSettings";
import { Race } from "@equal-vote/star-vote-shared/domain_model/Race";
import { BallotSubmitType, NewBallot } from "@equal-vote/star-vote-shared/domain_model/Ballot";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import ServiceLocator from "../ServiceLocator";
import Logger from "../Services/Logging/Logger";
import testInputs from "./testInputs";
import { TestHelper } from "./TestHelper";

const th = new TestHelper();

afterEach(() => {
    jest.clearAllMocks();
    th.afterEach();
});

// Based on testInputs.Election1, but opened and given a STAR race with two candidates.
// allowed_submit_types is typed loosely so the tests can send values the type forbids.
const makeElection = (allowed_submit_types?: unknown): Election => ({
    ...testInputs.Election1,
    title: "Submit Types Test Election",
    state: "open",
    races: [
        {
            race_id: "race0",
            title: "Best Candidate",
            num_winners: 1,
            voting_method: "STAR",
            candidates: [
                { candidate_id: "cand0", candidate_name: "Alice" },
                { candidate_id: "cand1", candidate_name: "Bob" },
            ],
        },
    ] as Race[],
    settings: {
        voter_access: "open",
        voter_authentication: {},
        ...(allowed_submit_types !== undefined ? { allowed_submit_types } : {}),
    } as ElectionSettings,
} as Election);

// the server fills in the rest of the ballot's fields
const BROWSER_BALLOT = {
    votes: [{ race_id: "race0", scores: [{ candidate_id: "cand0", score: 5 }, { candidate_id: "cand1", score: 0 }] }],
} as unknown as NewBallot;

// The admin upload endpoint takes ballots in ordered-vote format:
// orderedVote = [aliceScore, bobScore, overvote_rank, has_duplicate_rank]
const UPLOAD_BODY = {
    race_order: [{ race_id: "race0", candidate_id_order: ["cand0", "cand1"] }],
    ballots: [{ voter_id: "paper-1", ballot: { orderedVotes: [[5, 0, null, null]] } }],
};
const upload = (id: string) => th.postRequest(`/API/Election/${id}/uploadBallots`, UPLOAD_BODY, testInputs.user1token);

const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

describe("allowed_submit_types: what the setting may hold", () => {
    test.each([
        ["an empty list", []],
        ["an unknown channel", ["submitted_via_browser", "submitted_via_carrier_pigeon"]],
        ["the old discord name", ["submitted_via_discord"]],
        ["a repeated channel", ["submitted_via_browser", "submitted_via_browser"]],
        ["something that isn't a list", "submitted_via_browser"],
    ])("%s is refused", async (_name, value) => {
        const created = await th.createElection(makeElection(value), testInputs.user1token);
        expect(created.statusCode).toBe(400);
        th.testComplete();
    });

    test("leaving it unset is accepted and stays unset", async () => {
        const created = await th.createElection(makeElection(undefined), testInputs.user1token);
        expect(created.statusCode).toBe(200);
        expect(created.election.settings.allowed_submit_types).toBeUndefined();
        th.testComplete();
    });
});

describe("allowed_submit_types: votes cast on the website", () => {
    test("accepted when the setting is unset", async () => {
        const created = await th.createElection(makeElection(undefined), testInputs.user1token);
        const res = await th.submitBallot(created.election.election_id, BROWSER_BALLOT, testInputs.user1token);
        expect(res.statusCode).toBe(200);
        th.testComplete();
    });

    test("accepted when the browser channel is listed", async () => {
        const created = await th.createElection(makeElection(["submitted_via_browser"]), testInputs.user1token);
        const res = await th.submitBallot(created.election.election_id, BROWSER_BALLOT, testInputs.user1token);
        expect(res.statusCode).toBe(200);
        th.testComplete();
    });

    test("refused when the browser channel isn't listed", async () => {
        const created = await th.createElection(makeElection(["submitted_via_admin"]), testInputs.user1token);
        expect(created.statusCode).toBe(200);
        const res = await th.submitBallot(created.election.election_id, BROWSER_BALLOT, testInputs.user1token);
        expect(res.statusCode).toBe(400);
        expect(res.body.error).toContain("submitted_via_browser");
        th.testComplete();
    });

    test("refused on an integration-only election (the bot-only case)", async () => {
        const created = await th.createElection(
            { ...makeElection(["submitted_via_integration"]), auth_key: publicKey },
            testInputs.user1token,
        );
        expect(created.statusCode).toBe(200);
        const res = await th.submitBallot(created.election.election_id, BROWSER_BALLOT, testInputs.user1token);
        expect(res.statusCode).toBe(400);
        expect(res.body.error).toContain("submitted_via_browser");
        th.testComplete();
    });
});

describe("allowed_submit_types: ballots uploaded by an admin", () => {
    test("accepted when the setting is unset, as before the setting existed", async () => {
        const created = await th.createElection(makeElection(undefined), testInputs.user1token);
        const res = await upload(created.election.election_id);
        expect(res.statusCode).toBe(200);
        expect(res.body.responses[0].success).toBe(true);
        th.testComplete();
    });

    test("refused when the admin channel isn't listed", async () => {
        const created = await th.createElection(makeElection(["submitted_via_browser"]), testInputs.user1token);
        const res = await upload(created.election.election_id);
        // the upload endpoint reports each ballot's outcome rather than failing the request
        expect(res.statusCode).toBe(200);
        expect(res.body.responses[0].success).toBe(false);
        th.testComplete();
    });
});

describe("allowed_submit_types: the integration channel needs an auth_key", () => {
    const INTEGRATION: BallotSubmitType[] = ["submitted_via_browser", "submitted_via_integration"];

    test("creating an election that allows it without an auth_key is refused", async () => {
        const created = await th.createElection(makeElection(INTEGRATION), testInputs.user1token);
        expect(created.statusCode).toBe(400);
        expect(JSON.stringify(created.err)).toContain("auth_key");
        th.testComplete();
    });

    test("creating an election that allows it with an auth_key is accepted", async () => {
        const created = await th.createElection({ ...makeElection(INTEGRATION), auth_key: publicKey }, testInputs.user1token);
        expect(created.statusCode).toBe(200);
        expect(created.election.settings.allowed_submit_types).toEqual(INTEGRATION);
        th.testComplete();
    });

    test("editing a draft without an auth_key to allow it is refused", async () => {
        const created = await th.createElection({ ...makeElection(undefined), state: "draft" }, testInputs.user1token);
        expect(created.statusCode).toBe(200);
        const edited = await th.editElection({
            ...created.election,
            settings: { ...created.election.settings, allowed_submit_types: INTEGRATION },
        }, testInputs.user1token);
        expect(edited.statusCode).toBe(400);
        expect(JSON.stringify(edited.err)).toContain("auth_key");
        th.testComplete();
    });
});

describe("allowed_submit_types: fixed once the election leaves draft", () => {
    test("an open election's channels can't be edited", async () => {
        const created = await th.createElection(makeElection(["submitted_via_admin"]), testInputs.user1token);
        expect(created.statusCode).toBe(200);
        const edited = await th.editElection({
            ...created.election,
            settings: { ...created.election.settings, allowed_submit_types: ["submitted_via_browser"] },
        }, testInputs.user1token);
        expect(edited.statusCode).toBe(400);
        th.testComplete();
    });
});

describe("allowed_submit_types: ballots sent by an integration", () => {
    // ServiceLocator is jest.mock()'d (see setupTests.ts). The mock AccountService only
    // checks token signatures when `verify` is on, and these tests are about signatures.
    const accountService = ServiceLocator.accountService() as unknown as { verify: boolean };
    beforeAll(() => { accountService.verify = true; });
    afterAll(() => { accountService.verify = false; });

    const sign = (sub: string, key = privateKey) => jwt.sign({ sub }, key, { algorithm: "RS256" });
    const botToken = sign("the-bot");
    const vote = (id: string, customToken: string | null, tempId: string | null = null) =>
        th.postRequest(`/API/Election/${id}/vote`, { ballot: BROWSER_BALLOT }, null, customToken, tempId);
    // how the stored ballots were labelled, in the order they were cast
    const storedSubmitTypes = async (id: string) => {
        const ballots = await ServiceLocator.ballotsDb().getBallotsByElectionID(id, Logger.createContext("test"));
        return (ballots ?? []).map(b => b.history?.[b.history.length - 1]?.action_type);
    };
    // one vote per voter id; for a signed vote the voter id is the token's sub
    const makeBotElection = (allowed_submit_types?: BallotSubmitType[]): Election => {
        const election = makeElection(allowed_submit_types);
        return {
            ...election,
            auth_key: publicKey,
            settings: { ...election.settings, voter_authentication: { voter_id: true } },
        };
    };

    test("a bot-only election takes signed votes, one per signed voter, and nothing from the website", async () => {
        const created = await th.createElection(makeBotElection(["submitted_via_integration"]), null, botToken);
        expect(created.statusCode).toBe(200);
        const id = created.election.election_id;

        expect((await vote(id, sign("slack:T1:U1"))).statusCode).toBe(200);
        expect((await vote(id, sign("slack:T1:U2"))).statusCode).toBe(200);
        expect(await storedSubmitTypes(id)).toEqual(["submitted_via_integration", "submitted_via_integration"]);

        // the same signed voter again
        expect((await vote(id, sign("slack:T1:U1"))).statusCode).toBe(400);

        // a website visitor, who is identified by a temp_id cookie
        const fromWebsite = await vote(id, null, "v-website-visitor");
        expect(fromWebsite.statusCode).toBe(400);
        expect(fromWebsite.body.error).toContain("submitted_via_browser");

        expect((await storedSubmitTypes(id)).length).toBe(2);
        th.testComplete();
    });

    test("a token signed with some other key is refused", async () => {
        const created = await th.createElection(makeBotElection(["submitted_via_integration"]), null, botToken);
        const other = crypto.generateKeyPairSync("rsa", {
            modulusLength: 2048,
            publicKeyEncoding: { type: "spki", format: "pem" },
            privateKeyEncoding: { type: "pkcs8", format: "pem" },
        });
        const res = await vote(created.election.election_id, sign("slack:T1:U1", other.privateKey));
        expect(res.statusCode).toBe(401);
        th.testComplete();
    });

    test("an election taking both labels each vote by how it arrived", async () => {
        const created = await th.createElection(
            makeBotElection(["submitted_via_browser", "submitted_via_integration"]), null, botToken);
        const id = created.election.election_id;
        expect((await vote(id, sign("slack:T1:U1"))).statusCode).toBe(200);
        expect((await vote(id, null, "v-website-visitor")).statusCode).toBe(200);
        expect(await storedSubmitTypes(id)).toEqual(["submitted_via_integration", "submitted_via_browser"]);
        th.testComplete();
    });

    test("without the integration channel listed, a signed vote is a browser vote as before", async () => {
        const created = await th.createElection(makeBotElection(undefined), null, botToken);
        const id = created.election.election_id;
        expect((await vote(id, sign("slack:T1:U1"))).statusCode).toBe(200);
        expect(await storedSubmitTypes(id)).toEqual(["submitted_via_browser"]);
        th.testComplete();
    });
});
