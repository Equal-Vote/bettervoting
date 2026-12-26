import { Kysely, sql, Transaction } from 'kysely';
import { FollowUp } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import { UPDATED_BY_EMAIL_LINK } from '@equal-vote/star-vote-shared/domain_model/VersionInfo';
import { ID_LENGTHS, ID_PREFIXES, makeID } from '@equal-vote/star-vote-shared/utils/makeID';
import { ILoggingContext } from '../Services/Logging/ILogger';
import Logger from '../Services/Logging/Logger';
import { Database } from './Database';
import { EmailHistory, FollowUpChanges, IFollowUpStore } from './IFollowUpStore';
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

    async findOrCreateForElection(election_id: Uid, created_by: string, ctx: ILoggingContext, trx?: Transaction<Database>): Promise<FollowUp> {
        Logger.debug(ctx, `${tableName}.findOrCreateForElection ${election_id}`);
        const db = trx ?? this._postgresClient;
        const find = () => db
            .selectFrom(tableName)
            .where('election_id', '=', election_id)
            .where('head', '=', true)
            .selectAll()
            .executeTakeFirst();

        const existing = await find();
        if (existing) return fromRow(existing);

        const created = await db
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

    async lockEmailsTo(user_id: Uid, ctx: ILoggingContext, trx: Transaction<Database>): Promise<void> {
        Logger.debug(ctx, `${tableName}.lockEmailsTo ${user_id}`);
        await sql`select pg_advisory_xact_lock(hashtext(${`follow-up email:${user_id}`}))`.execute(trx);
    }

    async getEmailHistory(user_id: Uid, ctx: ILoggingContext, trx: Transaction<Database>): Promise<EmailHistory> {
        Logger.debug(ctx, `${tableName}.getEmailHistory ${user_id}`);
        // Every later version repeats these columns and an election is only emailed about once, so its current row is its one email
        const emails = await trx
            .selectFrom(tableName)
            .where('email_sent_to', '=', user_id)
            .where('email_sent_date', 'is not', null)
            .where('head', '=', true)
            .select(['election_id', 'email_sent_date as sent_date'])
            .execute();
        // Any version, because each save adds one, to the owner's Account if only the organization changed
        const savedAccount = await trx
            .selectFrom('accountsDB')
            .where('user_id', '=', user_id)
            .where('updated_by', '=', UPDATED_BY_EMAIL_LINK)
            .select('user_id')
            .limit(1)
            .executeTakeFirst();
        // The owner then is in the election version that was current.
        const savedForm = await trx
            .selectFrom(`${tableName} as f`)
            .where('f.updated_by', '=', UPDATED_BY_EMAIL_LINK)
            .where(eb => eb.or([
                eb('f.email_sent_to', '=', user_id),
                eb(eb.selectFrom('electionDB as e')
                    .whereRef('e.election_id', '=', 'f.election_id')
                    .whereRef('e.update_date', '<=', 'f.update_date')
                    .orderBy('e.update_date', 'desc')
                    .limit(1)
                    .select('e.owner_id'), '=', user_id),
            ]))
            .select('f.follow_up_id')
            .limit(1)
            .executeTakeFirst();
        return { emails: emails.map(fromRow) as EmailHistory['emails'], saved_form: (savedAccount ?? savedForm) !== undefined };
    }

    save(current: FollowUp, changes: FollowUpChanges, info: SaveInfo, ctx: ILoggingContext, trx?: Transaction<Database>): Promise<FollowUp> {
        Logger.debug(ctx, `${tableName}.save ${current.follow_up_id}`);
        const saveIn = (transaction: Transaction<Database>) => saveVersion(transaction, tableName, current, changes, info);
        return trx ? saveIn(trx) : this._postgresClient.transaction().execute(saveIn);
    }
}
