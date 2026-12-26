import { Kysely, Transaction } from 'kysely';
import { FollowUp } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import { ID_LENGTHS, ID_PREFIXES, makeID } from '@equal-vote/star-vote-shared/utils/makeID';
import { ILoggingContext } from '../Services/Logging/ILogger';
import Logger from '../Services/Logging/Logger';
import { Database } from './Database';
import { FollowUpChanges, IFollowUpStore } from './IFollowUpStore';
import { fromRow, nextVersion, saveVersion, SaveInfo } from './versionedRecords';

const tableName = 'followUpsDB';

export function newFollowUp(election_id: Uid, created_by: string): FollowUp {
    return nextVersion<FollowUp>(null, {
        follow_up_id: makeID(ID_PREFIXES.FOLLOW_UP, ID_LENGTHS.FOLLOW_UP),
        election_id,
        consent_basic_info: null,
        consent_ballots: null,
        case_study_interest: null,
        private_feedback: null,
        feedback_read: false,
        token: makeID('', ID_LENGTHS.FOLLOW_UP_TOKEN),
        email_sent_date: null,
        email_sent_to: null,
        first_saved_date: null,
        external_title: null,
        external_end_date: null,
        external_num_voters: null,
        external_voting_methods: null,
        external_num_races: null,
        external_source_link: null,
        external_ballot_file: null,
    }, { updated_by: created_by })!;
}

// Never log a token: it lets whoever reads the logs edit the answers.
export default class FollowUpsDB implements IFollowUpStore {
    _postgresClient;

    constructor(postgresClient: Kysely<Database>) {
        this._postgresClient = postgresClient;
    }

    async getByToken(token: string, ctx: ILoggingContext): Promise<FollowUp | null> {
        Logger.debug(ctx, `${tableName}.getByToken`);
        const row = await this._postgresClient
            .selectFrom(tableName)
            .where('token', '=', token)
            .where('head', '=', true)
            .selectAll()
            .executeTakeFirst();
        return row ? fromRow(row) : null;
    }

    async findOrCreateForElection(election_id: Uid, created_by: string, ctx: ILoggingContext): Promise<FollowUp> {
        Logger.debug(ctx, `${tableName}.findOrCreateForElection ${election_id}`);
        const find = () => this._postgresClient
            .selectFrom(tableName)
            .where('election_id', '=', election_id)
            .where('head', '=', true)
            .selectAll()
            .executeTakeFirst();

        const existing = await find();
        if (existing) return fromRow(existing);

        const created = await this._postgresClient
            .insertInto(tableName)
            .values(newFollowUp(election_id, created_by))
            .onConflict(conflict => conflict.column('election_id').where('head', '=', true).doNothing())
            .returningAll()
            .executeTakeFirst();
        // No row means someone else created it in the meantime
        const row = created ?? await find();
        if (!row) throw new Error(`Could not find or create the Follow-up for election ${election_id}`);
        return fromRow(row);
    }

    save(current: FollowUp, changes: FollowUpChanges, info: SaveInfo, ctx: ILoggingContext, trx?: Transaction<Database>): Promise<FollowUp> {
        Logger.debug(ctx, `${tableName}.save ${current.follow_up_id}`);
        const saveIn = (transaction: Transaction<Database>) => saveVersion(transaction, tableName, current, changes, info);
        return trx ? saveIn(trx) : this._postgresClient.transaction().execute(saveIn);
    }
}
