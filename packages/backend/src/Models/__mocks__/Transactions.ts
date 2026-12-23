import { Transaction } from '@equal-vote/star-vote-shared/domain_model/Transaction';
import { ILoggingContext } from '../../Services/Logging/ILogger';
import Logger from '../../Services/Logging/Logger';
import { Transaction as KyselyTransaction } from 'kysely';
import { Database } from '../Database';
import { CompleteResult } from '../Transactions';

export default class TransactionsDB {

    _transactions: Transaction[] = [];
    _nextId = 1;

    async tryLockCheckout(_election_id: string, _ctx: ILoggingContext, _trx: KyselyTransaction<Database>): Promise<boolean> {
        return true;
    }

    async getPendingSessionIds(election_id: string, _ctx: ILoggingContext, _trx?: KyselyTransaction<Database>): Promise<string[]> {
        return this._transactions
            .filter(t => t.election_id === election_id && t.status === 'pending')
            .map(t => t.stripe_checkout_session_id);
    }

    async insert(transaction: Omit<Transaction, 'id'>, ctx: ILoggingContext, _trx?: KyselyTransaction<Database>): Promise<void> {
        Logger.debug(ctx, `MockTransactions insert stripe_checkout_session_id=${transaction.stripe_checkout_session_id}`);
        this._transactions.push({ ...transaction, id: this._nextId++ });
    }

    async getByStripeSessionId(stripe_checkout_session_id: string, _ctx: ILoggingContext, _trx?: KyselyTransaction<Database>): Promise<Transaction | null> {
        return this._transactions.find(t => t.stripe_checkout_session_id === stripe_checkout_session_id) ?? null;
    }

    async completeIfPending(stripe_checkout_session_id: string, _ctx: ILoggingContext, _trx: KyselyTransaction<Database>): Promise<CompleteResult> {
        const transaction = this._transactions.find(t => t.stripe_checkout_session_id === stripe_checkout_session_id);
        if (!transaction) return 'not_found';
        if (transaction.status === 'complete') return 'already_complete';
        if (transaction.status === 'expired') return 'expired';
        transaction.status = 'complete';
        transaction.completed_date = new Date().toISOString();
        return 'completed';
    }

    async markExpired(stripe_checkout_session_id: string, _ctx: ILoggingContext, _trx?: KyselyTransaction<Database>): Promise<void> {
        const transaction = this._transactions.find(t => t.stripe_checkout_session_id === stripe_checkout_session_id);
        if (transaction?.status === 'pending') {
            transaction.status = 'expired';
        }
    }
}
