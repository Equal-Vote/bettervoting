import { Quote } from '@equal-vote/star-vote-shared/domain_model/Quote';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import { ILoggingContext } from '../../Services/Logging/ILogger';
import { IQuoteStore } from '../IQuoteStore';

export default class QuotesDB implements IQuoteStore {

    _rows: Quote[] = []; // every version, oldest first

    async accountHasQuotes(user_id: Uid, _ctx: ILoggingContext): Promise<boolean> {
        return this._rows.some(row => row.head && !row.deleted && row.user_id === user_id);
    }
}
