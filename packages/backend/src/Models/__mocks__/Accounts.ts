import { Transaction } from 'kysely';
import { Account, accountValidation } from '@equal-vote/star-vote-shared/domain_model/Account';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import { ILoggingContext } from '../../Services/Logging/ILogger';
import { blankAccount } from '../Accounts';
import { Database } from '../Database';
import { AccountChanges, IAccountStore } from '../IAccountStore';
import { SaveInfo } from '../versionedRecords';
import VersionedRows from './VersionedRows';

export default class AccountsDB extends VersionedRows<Account> implements IAccountStore {

    constructor() {
        super('user_id');
    }

    async getByUserId(user_id: Uid, _ctx: ILoggingContext): Promise<Account | null> {
        return this.findHead(row => row.user_id === user_id);
    }

    async save(user_id: Uid, current: Account | null, changes: AccountChanges, info: SaveInfo, _ctx: ILoggingContext, _trx: Transaction<Database>): Promise<Account> {
        return this.saveVersion(current, current ? changes : { ...blankAccount(user_id), ...changes }, info, accountValidation);
    }
}
