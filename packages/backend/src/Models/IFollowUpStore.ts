import { Transaction } from 'kysely';
import { FollowUp } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import { VersionInfo } from '@equal-vote/star-vote-shared/domain_model/VersionInfo';
import { ILoggingContext } from '../Services/Logging/ILogger';
import { Database } from './Database';
import { SaveInfo } from './versionedRecords';

export type FollowUpChanges = Partial<Omit<FollowUp, 'follow_up_id' | keyof VersionInfo>>;

export interface EmailHistory {
    emails: { election_id: Uid | null, sent_date: string }[]; // one per email sent to this user, whoever owns the election now
    // Whether a form was saved through the link of an election this user owned at the time, or was emailed the link of
    saved_form: boolean;
}

export interface IFollowUpStore {
    getByToken: (token: string, ctx: ILoggingContext) => Promise<FollowUp | null>;
    // Safe to call at the same time as itself: everyone gets the same Follow-up. created_by is stored as updated_by on
    // a new row. It doesn't check who owns the election; see isKeycloakUserId.
    findOrCreateForElection: (election_id: Uid, created_by: string, ctx: ILoggingContext, trx?: Transaction<Database>) => Promise<FollowUp>;
    // Waits until no other transaction holds this user's lock, then holds it until trx ends. Take it before
    // getEmailHistory, so that the history can't change before the next email is recorded.
    lockEmailsTo: (user_id: Uid, ctx: ILoggingContext, trx: Transaction<Database>) => Promise<void>;
    getEmailHistory: (user_id: Uid, ctx: ILoggingContext, trx: Transaction<Database>) => Promise<EmailHistory>;
    // Adds a row only if something changed. Throws Conflict if `current` is no longer the current row.
    save: (current: FollowUp, changes: FollowUpChanges, info: SaveInfo, ctx: ILoggingContext, trx: Transaction<Database>) => Promise<FollowUp>;
}
