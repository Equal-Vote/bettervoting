import { Conflict } from '@curveball/http-errors';
import { Transaction } from 'kysely';
import { Quote } from '@equal-vote/star-vote-shared/domain_model/Quote';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import { ILoggingContext } from '../../Services/Logging/ILogger';
import { Database } from '../Database';
import { IQuoteStore, QuoteChanges } from '../IQuoteStore';
import { newQuote } from '../Quotes';
import { nextVersion, SaveInfo } from '../versionedRecords';

export default class QuotesDB implements IQuoteStore {

    _rows: Quote[] = []; // every version, oldest first

    async accountHasQuotes(user_id: Uid, _ctx: ILoggingContext): Promise<boolean> {
        return this._rows.some(row => row.head && !row.deleted && row.user_id === user_id);
    }

    async getByFollowUpId(follow_up_id: Uid, _ctx: ILoggingContext): Promise<Quote[]> {
        const ids = [...new Set(this._rows.map(row => row.quote_id))]; // in the order they were added
        return structuredClone(ids.map(id => this._rows.find(row => row.head && row.quote_id === id)!).filter(row => row.follow_up_id === follow_up_id));
    }

    async save(current: Quote | null, changes: QuoteChanges, info: SaveInfo, _ctx: ILoggingContext, _trx: Transaction<Database>): Promise<Quote> {
        const next = nextVersion<Quote>(current, current ? changes : { ...newQuote(), ...changes }, info);
        if (!next) return current!;
        const head = this._rows.find(row => row.head && row.quote_id === next.quote_id);
        if (head?.update_date !== current?.update_date) throw new Conflict('Concurrent write detected, please try again');
        if (head) head.head = false;
        this._rows.push(next);
        return structuredClone(next);
    }
}
