import { Transaction } from 'kysely';
import { FollowUp } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import { VersionInfo } from '@equal-vote/star-vote-shared/domain_model/VersionInfo';
import { ILoggingContext } from '../Services/Logging/ILogger';
import { Database } from './Database';
import { SaveInfo } from './versionedRecords';

export type FollowUpChanges = Partial<Omit<FollowUp, 'follow_up_id' | keyof VersionInfo>>;

export interface IFollowUpStore {
    getByToken: (token: string, ctx: ILoggingContext) => Promise<FollowUp | null>;
    // Safe to call at the same time as itself: everyone gets the same Follow-up. created_by is stored as updated_by on
    // a new row. It doesn't check who owns the election; see ownerHasLogin.
    findOrCreateForElection: (election_id: Uid, created_by: string, ctx: ILoggingContext) => Promise<FollowUp>;
    // Adds a row only if something changed. Throws Conflict if `current` is no longer the current row.
    save: (current: FollowUp, changes: FollowUpChanges, info: SaveInfo, ctx: ILoggingContext, trx?: Transaction<Database>) => Promise<FollowUp>;
}
