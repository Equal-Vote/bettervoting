import { BadRequest, NotFound } from '@curveball/http-errors';
import { NextFunction, Response } from 'express';
import { DeleteFollowUpQuoteRequest, DeleteFollowUpQuoteResponse } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { UPDATED_BY_EMAIL_LINK } from '@equal-vote/star-vote-shared/domain_model/VersionInfo';
import { IRequest } from '../../IRequest';
import ServiceLocator from '../../ServiceLocator';
import Logger from '../../Services/Logging/Logger';
import { expectFollowUpAccess, formVersion } from './followUpUtils';

// Works even on a page that's out of date: taking back a quote always applies right away
export async function deleteFollowUpQuoteController(req: IRequest, res: Response, _next: NextFunction) {
    Logger.info(req, 'Delete Follow-up Quote Controller');
    const { quote_id, expected_version } = (req.body ?? {}) as DeleteFollowUpQuoteRequest;
    const access = await expectFollowUpAccess(req.params.token, req);
    if (typeof quote_id !== 'string' || !quote_id) throw new BadRequest('quote_id is required');
    if (typeof expected_version !== 'string' || !expected_version) throw new BadRequest('expected_version is required');
    // Only looks among this Follow-up's own quotes
    const current = access.quotes.find(quote => quote.quote_id === quote_id);
    if (!current) throw new NotFound('Quote not found');

    // Adds no row if someone else already deleted it
    const deleted = await ServiceLocator.database().transaction().execute(trx =>
        ServiceLocator.quotesDb().save(current, { deleted: true }, { updated_by: UPDATED_BY_EMAIL_LINK }, req, trx));

    const { accountId } = access;
    const isUpToDate = formVersion(access) === expected_version;
    const response: DeleteFollowUpQuoteResponse = {
        has_quotes: accountId !== null && await ServiceLocator.quotesDb().accountHasQuotes(accountId, req),
        // From what was read before deleting, so that it doesn't cover anything saved since
        version: isUpToDate
            ? formVersion({ ...access, quotes: access.quotes.map(quote => quote === current ? deleted : quote) })
            : expected_version,
    };
    res.json(response);
}
