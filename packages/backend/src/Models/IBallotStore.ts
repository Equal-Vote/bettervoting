import { Ballot } from "@equal-vote/star-vote-shared/domain_model/Ballot";
import { Uid } from "@equal-vote/star-vote-shared/domain_model/Uid";
import { Vote } from "@equal-vote/star-vote-shared/domain_model/Vote";
import { ILoggingContext } from "../Services/Logging/ILogger";
import { Kysely, Transaction } from 'kysely';
import { Database } from './Database';

/** The only column tabulation reads off a ballot row. */
export interface BallotVotes {
    votes: Vote[];
}

/** The columns the public audit log reads from every version of a ballot. */
export type BallotVersionRow = Pick<Ballot, 'ballot_id' | 'update_date' | 'history'>;

export interface IBallotStore {
    // Every version (head and non-head) of every ballot in the election, for the audit log
    getBallotVersionsByElectionID: (election_id: string, ctx: ILoggingContext) => Promise<BallotVersionRow[]>;
    submitBallot: (ballot: Ballot, ctx: ILoggingContext, reason: string, db?: Kysely<Database> | Transaction<Database>) => Promise<Ballot>;
    // Replaces the head version whose update_date is `expected_update_date`; throws Conflict otherwise (optimistic concurrency)
    updateBallot: (ballot: Ballot, ctx: ILoggingContext, reason: string, expected_update_date: string, db?: Kysely<Database> | Transaction<Database>) => Promise<Ballot>;
    bulkSubmitBallots: (ballots: Ballot[], ctx: ILoggingContext, reason: string, db?: Kysely<Database> | Transaction<Database>) => Promise<Ballot[]>;
    getBallotByID: (ballot_id: string, ctx: ILoggingContext, db?: Kysely<Database> | Transaction<Database>) => Promise<Ballot | null>;
    getBallotsByElectionID: (election_id: string, ctx: ILoggingContext, db?: Kysely<Database> | Transaction<Database>) => Promise<Ballot[]>;
    // Streams head, submitted ballots in random order (see Ballots.ts for the anonymity rationale)
    streamSubmittedBallotsByElectionID: (election_id: string, ctx: ILoggingContext, db?: Kysely<Database> | Transaction<Database>) => AsyncIterableIterator<Ballot>;
    // Counts the same ballots as streamSubmittedBallotsByElectionID
    countSubmittedBallots: (election_id: string, ctx: ILoggingContext) => Promise<number>;
    // Streams just the votes column of every head ballot, for tabulation
    streamVotesByElectionID: (election_id: string, ctx: ILoggingContext, db?: Kysely<Database> | Transaction<Database>) => AsyncIterableIterator<BallotVotes>;
    getBallotByVoterID: (voter_id: string, election_id: string, ctx: ILoggingContext, db?: Kysely<Database> | Transaction<Database>) => Promise<Ballot | undefined>;
    delete(ballot_id: Uid, ctx: ILoggingContext, reason: string, db?: Kysely<Database> | Transaction<Database>): Promise<boolean>;
    deleteAllBallotsForElectionID: (election_id: string, ctx: ILoggingContext, db?: Kysely<Database> | Transaction<Database>) => Promise<boolean>;
}
