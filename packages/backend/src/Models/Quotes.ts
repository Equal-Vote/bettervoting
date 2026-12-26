import { Kysely, Transaction } from 'kysely';
import { Quote, quoteValidation } from '@equal-vote/star-vote-shared/domain_model/Quote';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import { ID_LENGTHS, ID_PREFIXES, makeID } from '@equal-vote/star-vote-shared/utils/makeID';
import { ILoggingContext } from '../Services/Logging/ILogger';
import Logger from '../Services/Logging/Logger';
import { Database } from './Database';
import { IQuoteStore, QuoteChanges } from './IQuoteStore';
import { fromRow, saveVersion, SaveInfo } from './versionedRecords';

const TABLE_NAME = 'quotesDB';

export const newQuote = () => ({
    quote_id: makeID(ID_PREFIXES.QUOTE, ID_LENGTHS.QUOTE),
    user_id: null,
    follow_up_id: null,
    quote_text: '',
    author_name: null,
    author_title: null,
    author_photo: null,
    organization_name: null,
    source_link: null,
    approval: 'pending' as const,
    first_published_date: null,
    deleted: false,
});

export default class QuotesDB implements IQuoteStore {
    _postgresClient;

    constructor(postgresClient: Kysely<Database>) {
        this._postgresClient = postgresClient;
    }

    async accountHasQuotes(user_id: Uid, ctx: ILoggingContext): Promise<boolean> {
        Logger.debug(ctx, `${TABLE_NAME}.accountHasQuotes ${user_id}`);
        const row = await this._postgresClient
            .selectFrom(TABLE_NAME)
            .where('user_id', '=', user_id)
            .where('head', '=', true)
            .where('deleted', '=', false)
            .select('quote_id')
            .limit(1)
            .executeTakeFirst();
        return row !== undefined;
    }

    async getByFollowUpId(follow_up_id: Uid, ctx: ILoggingContext): Promise<Quote[]> {
        Logger.debug(ctx, `${TABLE_NAME}.getByFollowUpId ${follow_up_id}`);
        const rows = await this._postgresClient
            .selectFrom(TABLE_NAME)
            .where('follow_up_id', '=', follow_up_id)
            .where('head', '=', true)
            .selectAll()
            // When its first version was saved
            .orderBy(eb => eb.selectFrom('quotesDB as versions')
                .whereRef('versions.quote_id', '=', 'quotesDB.quote_id')
                .select(({ fn }) => fn.min('versions.update_date').as('added')))
            .orderBy('quote_id')
            .execute();
        return rows.map(fromRow);
    }

    save(current: Quote | null, changes: QuoteChanges, info: SaveInfo, ctx: ILoggingContext, trx: Transaction<Database>): Promise<Quote> {
        Logger.debug(ctx, `${TABLE_NAME}.save ${current?.quote_id ?? 'new'}`);
        return saveVersion(trx, TABLE_NAME, current, current ? changes : { ...newQuote(), ...changes }, info, quoteValidation);
    }
}
