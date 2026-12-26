import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import { ILoggingContext } from '../Services/Logging/ILogger';

export interface IQuoteStore {
    accountHasQuotes: (user_id: Uid, ctx: ILoggingContext) => Promise<boolean>;
}
