import { Transaction } from 'kysely';
import { Quote } from '@equal-vote/star-vote-shared/domain_model/Quote';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import { VersionInfo } from '@equal-vote/star-vote-shared/domain_model/VersionInfo';
import { ILoggingContext } from '../Services/Logging/ILogger';
import { Database } from './Database';
import { SaveInfo } from './versionedRecords';

export type QuoteChanges = Partial<Omit<Quote, 'quote_id' | keyof VersionInfo>>;

export interface IQuoteStore {
    accountHasQuotes: (user_id: Uid, ctx: ILoggingContext) => Promise<boolean>;
    // The current row of every quote from this Follow-up, in the order they were added. Includes deleted ones.
    getByFollowUpId: (follow_up_id: Uid, ctx: ILoggingContext) => Promise<Quote[]>;
    // Adds a row only if something changed. `current` is null for a new quote.
    // Throws Conflict if `current` is no longer the current row.
    save: (current: Quote | null, changes: QuoteChanges, info: SaveInfo, ctx: ILoggingContext, trx: Transaction<Database>) => Promise<Quote>;
}
