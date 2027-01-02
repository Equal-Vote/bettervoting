import { ILoggingContext } from '../Services/Logging/ILogger';
import Logger from '../Services/Logging/Logger';
import { Kysely, Transaction as KyselyTransaction, sql } from 'kysely'
import { Database } from './Database';
import { Transaction } from '@equal-vote/star-vote-shared/domain_model/Transaction';

const tableName = 'transactionsDB';

export type CompleteResult = 'completed' | 'already_complete' | 'expired' | 'not_found';

export default class TransactionsDB {

    _postgresClient;

    constructor(postgresClient: Kysely<Database>) {
        this._postgresClient = postgresClient;
    }

    // Held until trx ends, so only one checkout at a time can be started for an election.
    // Returns false rather than waiting when another request holds it: waiting requests would each tie up a pooled connection.
    async tryLockCheckout(election_id: string, ctx: ILoggingContext, trx: KyselyTransaction<Database>): Promise<boolean> {
        Logger.debug(ctx, `${tableName}.tryLockCheckout election_id=${election_id}`);
        const result = await sql<{ locked: boolean }>`select pg_try_advisory_xact_lock(hashtext(${`checkout:${election_id}`})) as locked`.execute(trx);
        return result.rows[0].locked;
    }

    async getPendingSessionIds(election_id: string, ctx: ILoggingContext, trx?: KyselyTransaction<Database>): Promise<string[]> {
        Logger.debug(ctx, `${tableName}.getPendingSessionIds election_id=${election_id}`);
        const rows = await (trx ?? this._postgresClient)
            .selectFrom(tableName)
            .where('election_id', '=', election_id)
            .where('status', '=', 'pending')
            .select('stripe_checkout_session_id')
            .execute();
        return rows.map(row => row.stripe_checkout_session_id);
    }

    async insert(transaction: Omit<Transaction, 'id'>, ctx: ILoggingContext, trx?: KyselyTransaction<Database>): Promise<void> {
        Logger.debug(ctx, `${tableName}.insert election_id=${transaction.election_id} stripe_checkout_session_id=${transaction.stripe_checkout_session_id}`);
        await (trx ?? this._postgresClient)
            .insertInto(tableName)
            // pg serializes JS arrays as Postgres array literals, not JSON, so jsonb arrays must be stringified
            .values({ ...transaction, line_items: JSON.stringify(transaction.line_items) as unknown as Transaction['line_items'] })
            .execute();
    }

    // Pass trx to read inside a DB transaction, e.g. the row just completed by completeIfPending
    async getByStripeSessionId(stripe_checkout_session_id: string, ctx: ILoggingContext, trx?: KyselyTransaction<Database>): Promise<Transaction | null> {
        Logger.debug(ctx, `${tableName}.getByStripeSessionId`);
        const result = await (trx ?? this._postgresClient)
            .selectFrom(tableName)
            .where('stripe_checkout_session_id', '=', stripe_checkout_session_id)
            .selectAll()
            .executeTakeFirst();
        return result ?? null;
    }

    // Requires a DB transaction: completing a transaction and inserting its entitlements must commit together.
    // Only a pending transaction is completed, so a redelivered webhook can't grant entitlements twice.
    async completeIfPending(stripe_checkout_session_id: string, ctx: ILoggingContext, trx: KyselyTransaction<Database>): Promise<CompleteResult> {
        Logger.debug(ctx, `${tableName}.completeIfPending stripe_checkout_session_id=${stripe_checkout_session_id}`);
        const result = await trx
            .updateTable(tableName)
            .set({ status: 'complete', completed_date: new Date().toISOString() })
            .where('stripe_checkout_session_id', '=', stripe_checkout_session_id)
            .where('status', '=', 'pending')
            .executeTakeFirst();
        if (Number(result.numUpdatedRows) > 0) return 'completed';

        const existing = await trx
            .selectFrom(tableName)
            .where('stripe_checkout_session_id', '=', stripe_checkout_session_id)
            .select('status')
            .executeTakeFirst();
        if (!existing) return 'not_found';
        return existing.status === 'complete' ? 'already_complete' : 'expired';
    }

    async markExpired(stripe_checkout_session_id: string, ctx: ILoggingContext, trx?: KyselyTransaction<Database>): Promise<void> {
        Logger.debug(ctx, `${tableName}.markExpired stripe_checkout_session_id=${stripe_checkout_session_id}`);
        await (trx ?? this._postgresClient)
            .updateTable(tableName)
            .set({ status: 'expired' })
            .where('stripe_checkout_session_id', '=', stripe_checkout_session_id)
            .where('status', '=', 'pending') // never un-complete a paid transaction
            .execute();
    }
}
