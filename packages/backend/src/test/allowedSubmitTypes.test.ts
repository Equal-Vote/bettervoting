import 'dotenv/config';

import { Election } from "@equal-vote/star-vote-shared/domain_model/Election";
import { ElectionSettings } from "@equal-vote/star-vote-shared/domain_model/ElectionSettings";
import { Race } from "@equal-vote/star-vote-shared/domain_model/Race";
import { BallotSubmitType, NewBallot } from "@equal-vote/star-vote-shared/domain_model/Ballot";
import crypto from "crypto";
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

const { publicKey } = crypto.generateKeyPairSync("rsa", {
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
