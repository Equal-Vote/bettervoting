import { Kysely } from 'kysely';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import { ILoggingContext } from '../Services/Logging/ILogger';
import Logger from '../Services/Logging/Logger';
import { Database } from './Database';
import { IQuoteStore } from './IQuoteStore';

const tableName = 'quotesDB';

export default class QuotesDB implements IQuoteStore {
    _postgresClient;

    constructor(postgresClient: Kysely<Database>) {
        this._postgresClient = postgresClient;
    }

    async accountHasQuotes(user_id: Uid, ctx: ILoggingContext): Promise<boolean> {
        Logger.debug(ctx, `${tableName}.accountHasQuotes ${user_id}`);
        const row = await this._postgresClient
            .selectFrom(tableName)
            .where('user_id', '=', user_id)
            .where('head', '=', true)
            .where('deleted', '=', false)
            .select('quote_id')
            .limit(1)
            .executeTakeFirst();
        return row !== undefined;
    }
}
