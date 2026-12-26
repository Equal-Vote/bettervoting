import { Conflict } from '@curveball/http-errors';
import { Transaction } from 'kysely';
import { Account } from '@equal-vote/star-vote-shared/domain_model/Account';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import { ILoggingContext } from '../../Services/Logging/ILogger';
import { blankAccount } from '../Accounts';
import { Database } from '../Database';
import { AccountChanges, IAccountStore } from '../IAccountStore';
import { nextVersion, SaveInfo } from '../versionedRecords';

export default class AccountsDB implements IAccountStore {

    _rows: Account[] = []; // every version, oldest first

    async getByUserId(user_id: Uid, _ctx: ILoggingContext): Promise<Account | null> {
        return structuredClone(this._rows.find(row => row.head && row.user_id === user_id) ?? null);
    }

    async save(user_id: Uid, current: Account | null, changes: AccountChanges, info: SaveInfo, _ctx: ILoggingContext, _trx: Transaction<Database>): Promise<Account> {
        const next = nextVersion<Account>(current, current ? changes : { ...blankAccount(user_id), ...changes }, info);
        if (!next) return current!;
        const head = this._rows.find(row => row.head && row.user_id === user_id);
        if (head?.update_date !== current?.update_date) throw new Conflict('Concurrent write detected, please try again');
        if (head) head.head = false;
        this._rows.push(next);
        return structuredClone(next);
    }
}
