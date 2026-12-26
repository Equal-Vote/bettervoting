import { Transaction as KyselyTransaction } from 'kysely';
import { Database } from '../Database';
import TransactionsDB from './Transactions';
import EntitlementsDB from './Entitlements';
import FollowUpsDB from './FollowUps';
import AccountsDB from './Accounts';
import QuotesDB from './Quotes';

// Stands in for Kysely's db.transaction().execute() over the in-memory mock stores:
// if the callback throws, the stores are restored to their state before it ran.
// Only the stores a DB transaction currently spans are snapshotted.
export default class MockDatabase {
    constructor(private transactionsDb: TransactionsDB, private entitlementsDb: EntitlementsDB, private followUpsDb: FollowUpsDB, private accountsDb: AccountsDB, private quotesDb: QuotesDB) {}

    transaction() {
        return {
            execute: async <T>(callback: (trx: KyselyTransaction<Database>) => Promise<T>): Promise<T> => {
                const transactions = structuredClone(this.transactionsDb._transactions);
                const entitlements = structuredClone(this.entitlementsDb._entitlements);
                const followUps = structuredClone(this.followUpsDb._rows);
                const accounts = structuredClone(this.accountsDb._rows);
                const quotes = structuredClone(this.quotesDb._rows);
                try {
                    return await callback({} as KyselyTransaction<Database>);
                } catch (err) {
                    this.transactionsDb._transactions = transactions;
                    this.entitlementsDb._entitlements = entitlements;
                    this.followUpsDb._rows = followUps;
                    this.accountsDb._rows = accounts;
                    this.quotesDb._rows = quotes;
                    throw err;
                }
            },
        };
    }
}
