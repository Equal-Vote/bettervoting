import { Transaction } from 'kysely';
import { Quote, quoteValidation } from '@equal-vote/star-vote-shared/domain_model/Quote';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import { ILoggingContext } from '../../Services/Logging/ILogger';
import { Database } from '../Database';
import { IQuoteStore, QuoteChanges } from '../IQuoteStore';
import { newQuote } from '../Quotes';
import { SaveInfo } from '../versionedRecords';
import VersionedRows from './VersionedRows';

export default class QuotesDB extends VersionedRows<Quote> implements IQuoteStore {

    constructor() {
        super('quote_id');
    }

    async accountHasQuotes(user_id: Uid, _ctx: ILoggingContext): Promise<boolean> {
        return this._rows.some(row => row.head && !row.deleted && row.user_id === user_id);
    }

    async getByFollowUpId(follow_up_id: Uid, _ctx: ILoggingContext): Promise<Quote[]> {
        const ids = [...new Set(this._rows.map(row => row.quote_id))]; // in the order they were added
        return structuredClone(ids.map(id => this._rows.find(row => row.head && row.quote_id === id)!).filter(row => row.follow_up_id === follow_up_id));
    }

    async save(current: Quote | null, changes: QuoteChanges, info: SaveInfo, _ctx: ILoggingContext, _trx: Transaction<Database>): Promise<Quote> {
        return this.saveVersion(current, current ? changes : { ...newQuote(), ...changes }, info, quoteValidation);
    }
}
