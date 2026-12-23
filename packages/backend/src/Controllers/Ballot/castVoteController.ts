import { Election } from "@equal-vote/star-vote-shared/domain_model/Election";
import { Ballot, ballotValidation, NewBallot, OrderedNewBallot, RaceCandidateOrder, BallotSubmitType } from '@equal-vote/star-vote-shared/domain_model/Ballot';
import { allowsSubmitType } from '@equal-vote/star-vote-shared/domain_model/ElectionSettings';
import ServiceLocator from "../../ServiceLocator";
import Logger from "../../Services/Logging/Logger";
import { BadRequest, Conflict, InternalServerError, Unauthorized } from "@curveball/http-errors";
import { ILoggingContext } from "../../Services/Logging/ILogger";
import { randomUUID } from "crypto";
import { Receipt } from "../../Services/Email/EmailTemplates"
import { getOrCreateElectionRoll, checkForMissingAuthenticationData, getVoterAuthorization } from "../Roll/voterRollUtils"
import { innerGetGlobalElectionStats } from "../Election";
import { IElectionRequest } from "../../IRequest";
import { Response, NextFunction } from 'express';
import { io } from "../../socketHandler";
import { Server } from "socket.io";
import { expectPermission } from "../controllerUtils";
import { permissions } from "@equal-vote/star-vote-shared/domain_model/permissions";
import { OrderedVoteFormatError, orderedVotesToVotes } from "@equal-vote/star-vote-shared/domain_model/OrderedVoteCodec";
import { makeUniqueID, ID_LENGTHS, ID_PREFIXES } from "@equal-vote/star-vote-shared/utils/makeID";
import { getErrorMessage } from '../../errorUtils';
import { getVerifiedEmail } from "../verifiedEmail";
import { parseAuditNote } from '../auditNote';

const ElectionsModel = ServiceLocator.electionsDb();
const BallotModel = ServiceLocator.ballotsDb();
import { CastVoteEvent } from "../../Models/CastVoteStore";
const EventQueue = ServiceLocator.eventQueue();
const EmailService = ServiceLocator.emailService();
const AccountService = ServiceLocator.accountService();


const castVoteEventQueue = "castVoteEvent";

// auditNote: the admin's optional explanation for an upload. Stamped on every
// ballot the request submits; the public audit log reports the batch once.
async function makeBallotEvent(req: IElectionRequest, targetElection: Election, inputBallot: NewBallot, submitType: BallotSubmitType, voter_id?: string, adminUsername?: string, auditNote: string | null = null){
    inputBallot.election_id = targetElection.election_id;
    let roll = null;
    // skip voter roll & validation steps while in draft mode
    // TODO: we may be able to shortcut further for elections that don't require authentication
    //       ^ that could be huge when creating elections from a set of ballots
    if(targetElection.state !== 'draft' && req.election.ballot_source !== 'prior_election') {
        // The election decides which channels its ballots may arrive by. Drafts and
        // prior-election archives are exempt along with the rest of this block.
        if (!allowsSubmitType(targetElection.settings, submitType)) {
            throw new BadRequest(`Ballot submission type '${submitType}' is not allowed for this election`);
        }

        const missingAuthData = checkForMissingAuthenticationData(req, targetElection, req, voter_id)
        if (missingAuthData !== null) {
            throw new Unauthorized(missingAuthData);
        }

        // skipping state check since this is allowed when uploading ballots, and it's already explicitly checked for individual ballots
        roll = await getOrCreateElectionRoll(req, targetElection, req, voter_id, true);
        const voterAuthorization = getVoterAuthorization(roll,missingAuthData)

        assertVoterMayVote(voterAuthorization, targetElection, req);

        //TODO: currently we have both a value on the input Ballot, and the route param.
        //do we want to keep both?  enforce that they match?
        if (roll) {
            inputBallot.precinct = roll.precinct
        }
        const validationErr = ballotValidation(targetElection, inputBallot);
        if (validationErr){
            const errMsg = `Invalid Ballot: ${validationErr}`;
            Logger.info(req, errMsg);
            throw new BadRequest(errMsg);
        }
    }

    //some ballot info should be server-authorative
    // TODO: move to db trigger
    inputBallot.date_submitted = Date.now();
    inputBallot.status = 'submitted';
    // preserve the ballot id if it's already provided from prior election
    let updatableBallot;
    if (targetElection.settings.ballot_updates && targetElection.state !== 'draft') {
        try {
            updatableBallot = await BallotModel.getBallotByVoterID(roll!.voter_id, inputBallot.election_id, req);
        } catch(e: unknown) {
            const msg = "Error searching for prior ballot";
            Logger.error(req, msg, e);
            throw new InternalServerError(msg);
        }
    }
    // History is server-authoritative too: the public audit log derives
    // "admin uploaded ballots" events from `submitted_via_admin` entries in it, so
    // whatever the client sent is discarded. A new ballot starts empty; an update
    // continues from the stored ballot's history, not the client's copy.
    inputBallot.history = updatableBallot ? [...(updatableBallot.history ?? [])] : [];
    if (updatableBallot) {
        inputBallot.ballot_id = updatableBallot.ballot_id;
    } else if(!inputBallot.ballot_id || targetElection.ballot_source != 'prior_election') {
        inputBallot.ballot_id = await makeUniqueID(
            ID_PREFIXES.BALLOT,
            ID_LENGTHS.BALLOT,
            async (id: string) => await BallotModel.getBallotByID(id, req) !== null
        );
    }
    inputBallot.history.push({
        action_type: submitType,
        actor: roll===null ? '' : roll.voter_id ,
        timestamp:inputBallot.date_submitted,
        ...(submitType === 'submitted_via_admin' && auditNote ? { audit_note: auditNote } : {}),
    });

    if (roll != null){
        roll.ballot_id = String(inputBallot.ballot_id);
        roll.submitted = true;
        if (roll.history == null){
            roll.history = [];
        }
        roll.history.push({
            action_type: updatableBallot ? "update": "submit",
            // Use admin username if submitted via admin, otherwise use voter_id
            actor: (submitType === 'submitted_via_admin' && adminUsername) ? adminUsername : (roll===null ? '' : roll.voter_id),
            timestamp:inputBallot.date_submitted,
        });
    }


    if(req.election.ballot_source !== 'prior_election') Logger.debug(req, "Submit Ballot:", inputBallot);

    return {
        requestId: req.contextId ? req.contextId : randomUUID(),
        inputBallot: inputBallot as Ballot,
        roll: roll || undefined,
        userEmail: undefined as string | undefined,
        isBallotUpdate: !!updatableBallot,
        // The version this update was built from; the store refuses to replace any other.
        expected_ballot_update_date: updatableBallot ? String(updatableBallot.update_date) : undefined,
    }
}

const mapOrderedNewBallot = (ballot: OrderedNewBallot, raceOrder: RaceCandidateOrder[]): NewBallot => {
    const {orderedVotes, ...subBallot} = ballot;
    try {
        return {
            ...subBallot,
            votes: orderedVotesToVotes(orderedVotes, raceOrder)
        }
    } catch (err: unknown) {
        if (err instanceof OrderedVoteFormatError) throw new BadRequest(err.message);
        throw err;
    }
}
async function uploadBallotsController(req: IElectionRequest, res: Response, _next: NextFunction) {
    Logger.info(req, "Upload Ballots Controller");

    expectPermission(req.user_auth.roles, permissions.canUploadBallots);

    //TODO: if it's a public_archive item, also check canUpdatePublicArchive instead

    const targetElection = req.election;
    if (targetElection == null){
        const errMsg = "Invalid Ballot: invalid election Id";
        Logger.info(req, errMsg);
        throw new BadRequest(errMsg);
    }
    const auditNote = parseAuditNote(req);

    const events = await Promise.all(
        req.body.ballots.map(({ballot, voter_id} : {ballot: OrderedNewBallot, voter_id: string}) =>
            makeBallotEvent(
                req,
                targetElection,
                structuredClone(
                    mapOrderedNewBallot(ballot, req.body.race_order as RaceCandidateOrder[])
                ),
                'submitted_via_admin',
                voter_id,
                req.user?.username, // Pass admin username for audit trail
                auditNote
            ).catch((err) => ({
                error: err,
                ballot: ballot
            }))
        )
    );

    const output = events.map((event, i) => ({
        voter_id: req.body.ballots[i].voter_id,
        success: !('error' in event),
        message: ('error' in event)? event.error : 'Success'
    }))

    try {
        // if it's a prior election bypass the queue system
        // we're less concerned about race conditions for a prior election
        if(targetElection.ballot_source == 'prior_election'){
            // we only need to submit the ballot
            // we don't need to update the roll since all the voter_auth fields are set to false
            await BallotModel.bulkSubmitBallots(
                events.filter(event => !('error' in event)).map(event => event.inputBallot),
                req,
                `Admin submits a ballot for prior election`
            )
        } else {
            const validEvents = events.filter((event) => !('error' in event)) as CastVoteEvent[];
            const successfullySavedEvents: CastVoteEvent[] = [];
            for (const event of validEvents) {
                const ctx = Logger.createContext(event.requestId);
                try {
                    await ServiceLocator.castVoteStore().submitBallotEvent(event, ctx);
                    successfullySavedEvents.push(event);
                } catch (e: unknown) {
                    const message = getErrorMessage(e);
                    Logger.error(req, `Could not upload ballot for ${event.roll?.voter_id || event.inputBallot.user_id || 'unknown'}: ${message}`);
                    const index = events.indexOf(event);
                    if (index !== -1) {
                        output[index].success = false;
                        output[index].message = message;
                    }
                }
            }
            if (successfullySavedEvents.length > 0) {
                await (await EventQueue).publishBatch(castVoteEventQueue, successfullySavedEvents);
            }
        }
    }catch(err: unknown){
        const msg = `Could not upload ballots`;
        Logger.error(req, `${msg}: ${getErrorMessage(err)}`);
        throw new InternalServerError(msg)
    }

    if(io != null){ // necessary for tests
        (io as Server).to('landing_page').emit('updated_stats', await innerGetGlobalElectionStats(req));
    }

    res.status(200).json({ responses: output} );
    Logger.debug(req, "CastVoteController done, saved event to store");
};

async function castVoteController(req: IElectionRequest, res: Response, _next: NextFunction) {
    Logger.info(req, "Cast Vote Controller");

    const targetElection = req.election;
    if (targetElection == null){
        const errMsg = "Invalid Ballot: invalid election Id";
        Logger.info(req, errMsg);
        throw new BadRequest(errMsg);
    }
 
    if ((targetElection.state!=='open' && targetElection.state!=='draft')){
        Logger.info(req, "Ballot Rejected. Election not open.", targetElection);
        throw new BadRequest("Election is not open");
    }

    // A vote that arrives with a token signed by the election's auth_key comes from the
    // integration holding that key. It counts as an integration ballot on an election that
    // lists that channel; elsewhere it stays a browser ballot, as it was before channels existed.
    const submitType: BallotSubmitType =
        req.signed_by_election_key && allowsSubmitType(targetElection.settings, 'submitted_via_integration')
            ? 'submitted_via_integration'
            : 'submitted_via_browser';
    const event = await makeBallotEvent(req, targetElection, req.body.ballot, submitType)

    event.userEmail = receiptRecipient(req, targetElection, event.roll?.email);

    const ctx = Logger.createContext(event.requestId);
    try {
        await ServiceLocator.castVoteStore().submitBallotEvent(event, ctx);
    } catch (e: unknown) {
        const message = getErrorMessage(e);
        if (message === "ALREADY_VOTED") {
            Logger.info(req, "Ballot Rejected. User has already voted.");
            throw new BadRequest("User has already voted");
        }
        if (message === "CONCURRENT_BALLOT_UPDATE_DETECTED" || message === "CONCURRENT_ROLL_EDIT_DETECTED") {
            Logger.info(req, `Ballot Rejected: ${message}`);
            throw new Conflict("Concurrent edit detected, please retry.");
        }
        throw e;
    }

    await (await EventQueue).publish(castVoteEventQueue, event);

    if(io != null){ // necessary for tests
        (io as Server).to('landing_page').emit('updated_stats', await innerGetGlobalElectionStats(req));
    }

    // Scrub ballot_id to prevent voters from creating receipts (vote buying/coercion)
    const scrubbedBallot = {
        ...event.inputBallot,
        ballot_id: undefined
    };

    res.status(200).json({ ballot: scrubbedBallot} );
    Logger.debug(req, "CastVoteController done, saved event to store");
};


// Who gets the receipt email. The server never mails an address the caller typed in
// (the old `receiptEmail` body field let anyone make us email arbitrary people). It uses:
//  - the roll's email on a closed election, where an election official entered it; or
//  - the verified email of the voter's own BetterVoting account.
// On open elections the roll's email is whatever identity the request presented, which on
// an auth_key election is signed by the election's creator, so it is not used.
function receiptRecipient(req: IElectionRequest, election: Election, rollEmail: string | undefined): string | undefined {
    if (election.settings.voter_access === 'closed' && rollEmail) return rollEmail;
    // Read the account from the id_token directly: on auth_key elections req.user is the
    // election-key identity, not the BetterVoting account.
    return getVerifiedEmail(AccountService.extractUserFromRequest(req)) ?? undefined;
}

async function handleCastVoteEvent(job: { id: string; data: CastVoteEvent; }):Promise<void> {
    const event = job.data;
    const ctx = Logger.createContext(event.requestId);
    if (event.userEmail) {
        const targetElection = await ElectionsModel.getElectionByID(event.inputBallot.election_id, ctx);
        if (targetElection == null){
            throw new InternalServerError("Target Election null: " + ctx.contextId);
        }
        const savedBallot = await BallotModel.getBallotByID(event.inputBallot.ballot_id, ctx);
        if (!savedBallot) {
            throw new InternalServerError("Ballot not found: " + event.inputBallot.ballot_id);
        }
        const url = ServiceLocator.globalData().mainUrl;
        const receipt = Receipt(targetElection, event.userEmail, savedBallot, url, event.roll)
        await EmailService.sendEmails([receipt])
    }
}

function assertVoterMayVote(voterAuthorization: ReturnType<typeof getVoterAuthorization>, election: Election, ctx:ILoggingContext ): void{
    Logger.debug(ctx, "assert voter may vote");
    if (voterAuthorization.authorized_voter === false){
        throw new Unauthorized("User not authorized to vote");
    }
    if (voterAuthorization.has_voted === true && !(election.settings.ballot_updates === true)){
        throw new BadRequest("User has already voted");
    }
    Logger.debug(ctx, "Voter authorized");
}

export {
    castVoteController,
    uploadBallotsController,
    handleCastVoteEvent
}
