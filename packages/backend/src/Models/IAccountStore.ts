import { Transaction } from 'kysely';
import { Account } from '@equal-vote/star-vote-shared/domain_model/Account';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import { VersionInfo } from '@equal-vote/star-vote-shared/domain_model/VersionInfo';
import { ILoggingContext } from '../Services/Logging/ILogger';
import { Database } from './Database';
import { SaveInfo } from './versionedRecords';

export type AccountChanges = Partial<Omit<Account, 'user_id' | keyof VersionInfo>>;

export interface IAccountStore {
    // null if nothing was ever saved for this user
    getByUserId: (user_id: Uid, ctx: ILoggingContext) => Promise<Account | null>;
    // Adds a row only if something changed. `current` is null for a user's first Account row.
    // Throws Conflict if `current` is no longer the current row.
    save: (user_id: Uid, current: Account | null, changes: AccountChanges, info: SaveInfo, ctx: ILoggingContext, trx: Transaction<Database>) => Promise<Account>;
}
