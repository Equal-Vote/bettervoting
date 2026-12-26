import { Kysely, Transaction } from 'kysely';
import { Account } from '@equal-vote/star-vote-shared/domain_model/Account';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import { ILoggingContext } from '../Services/Logging/ILogger';
import Logger from '../Services/Logging/Logger';
import { Database } from './Database';
import { AccountChanges, IAccountStore } from './IAccountStore';
import { fromRow, saveVersion, SaveInfo } from './versionedRecords';

const tableName = 'accountsDB';

export const blankAccount = (user_id: Uid) => ({
    user_id,
    organization_name: null,
    logo: null,
    show_organization: null,
    sector: null,
    approval: 'pending' as const,
    first_published_date: null,
});

export default class AccountsDB implements IAccountStore {
    _postgresClient;

    constructor(postgresClient: Kysely<Database>) {
        this._postgresClient = postgresClient;
    }

    async getByUserId(user_id: Uid, ctx: ILoggingContext): Promise<Account | null> {
        Logger.debug(ctx, `${tableName}.getByUserId ${user_id}`);
        const row = await this._postgresClient
            .selectFrom(tableName)
            .where('user_id', '=', user_id)
            .where('head', '=', true)
            .selectAll()
            .executeTakeFirst();
        return row ? fromRow(row) : null;
    }

    save(user_id: Uid, current: Account | null, changes: AccountChanges, info: SaveInfo, ctx: ILoggingContext, trx: Transaction<Database>): Promise<Account> {
        Logger.debug(ctx, `${tableName}.save ${user_id}`);
        return saveVersion(trx, tableName, current, current ? changes : { ...blankAccount(user_id), ...changes }, info);
    }
}
