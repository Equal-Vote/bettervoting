import { BadRequest, Conflict } from '@curveball/http-errors';
import { NextFunction, Response } from 'express';
import { Account } from '@equal-vote/star-vote-shared/domain_model/Account';
import { FollowUpAnswers, followUpAnswersValidation, isBlankQuote, QuoteEdit, quoteEditsValidation, SaveFollowUpRequest } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { Quote } from '@equal-vote/star-vote-shared/domain_model/Quote';
import { UPDATED_BY_EMAIL_LINK } from '@equal-vote/star-vote-shared/domain_model/VersionInfo';
import { IRequest } from '../../IRequest';
import { AccountChanges } from '../../Models/IAccountStore';
import { FollowUpChanges } from '../../Models/IFollowUpStore';
import { QuoteChanges } from '../../Models/IQuoteStore';
import { hasChanges } from '../../Models/versionedRecords';
import ServiceLocator from '../../ServiceLocator';
import { ILoggingContext } from '../../Services/Logging/ILogger';
import Logger from '../../Services/Logging/Logger';
import { isStoredImage } from './followUpImages';
import { expectFollowUpAccess, FollowUpAccess, formVersion, toForm } from './followUpUtils';

// Each one after the first is for something the page doesn't show having been saved at the same moment
const MAX_ATTEMPTS = 3;

// Postgres can't store null characters in text
const textOrNull = (text: string | null) => text?.replaceAll('\0', '').trim() || null;

// What the edits change. An edit that changes nothing is left out, or saving it would send the quote back to pending.
function findQuoteChanges(edits: QuoteEdit[], quotes: Quote[]): { current: Quote | null, changes: QuoteChanges }[] {
    return edits.filter(edit => !isBlankQuote(edit)).flatMap(edit => {
        const current = quotes.find(quote => quote.quote_id === edit.quote_id && !quote.deleted) ?? null;
        if (edit.quote_id !== null && !current) throw new BadRequest("This quote doesn't exist");
        const clean = (quote: Pick<QuoteEdit, 'quote_text' | 'author_name' | 'author_title' | 'author_photo'>) => ({
            quote_text: textOrNull(quote.quote_text) ?? '',
            author_name: textOrNull(quote.author_name),
            author_title: textOrNull(quote.author_title),
            author_photo: quote.author_photo || null,
        });
        const changes = clean(edit);
        if (!changes.quote_text) throw new BadRequest('A quote needs its text');
        // Both cleaned, so that spaces staff left around a quote don't count as a change by whoever has the link
        if (current && !hasChanges({ ...current, ...clean(current) }, changes)) return [];
        if (changes.author_photo && changes.author_photo !== current?.author_photo && !isStoredImage(changes.author_photo)) {
            throw new BadRequest('The photo has to be uploaded through this page');
        }
        return [{ current, changes: { ...changes, approval: 'pending' as const } }];
    });
}

export async function saveFollowUpController(req: IRequest, res: Response, _next: NextFunction) {
    Logger.info(req, 'Save Follow-up Controller');
    const { answers, quotes: quoteEdits = [], expected_version } = (req.body ?? {}) as SaveFollowUpRequest;
    const { token } = req.params;

    let access = await expectFollowUpAccess(token, req);
    const validationErr = followUpAnswersValidation(answers) ?? quoteEditsValidation(quoteEdits);
    if (validationErr) throw new BadRequest(`Invalid Follow-up: ${validationErr}`);
    if (typeof expected_version !== 'string' || !expected_version) throw new BadRequest('expected_version is required');
    for (let attempt = 1; ; attempt++) {
        if (formVersion(access) !== expected_version) throw new Conflict('Someone else saved changes after this page was opened');
        try {
            res.json(toForm(await saveForm(access, answers, quoteEdits, req)));
            return;
        } catch (err) {
            // A record changed since it was read. Unless that was something the form edits, which the version shows,
            // the save can go ahead with what's there now.
            if (!(err instanceof Conflict) || attempt === MAX_ATTEMPTS) throw err;
            access = await expectFollowUpAccess(token, req);
        }
    }
}

// Saves the page and returns what's stored after it. Throws Conflict if any of it changed since `access` was read.
async function saveForm(access: FollowUpAccess, answers: FollowUpAnswers, quoteEdits: QuoteEdit[], ctx: ILoggingContext): Promise<FollowUpAccess> {
    const info = { updated_by: UPDATED_BY_EMAIL_LINK };
    const { followUp, election, accountId, account } = access;
    const accountChanges: AccountChanges = {
        show_organization: answers.show_organization,
        organization_name: textOrNull(answers.organization_name),
        logo: answers.logo || null,
    };
    const accountChanged = hasChanges((account ?? {}) as Account, accountChanges);
    if (accountChanged) {
        if (!accountId) throw new BadRequest("This election's owner has no login, so there's nowhere to save the organization");
        if (accountChanges.logo && accountChanges.logo !== account?.logo && !isStoredImage(accountChanges.logo)) {
            throw new BadRequest('The logo has to be uploaded through this page');
        }
        accountChanges.approval = 'pending';
    }

    const quoteChanges = findQuoteChanges(quoteEdits, access.quotes);
    const addsQuote = quoteChanges.some(({ current }) => !current);

    const changes: FollowUpChanges = {
        consent_basic_info: answers.consent_basic_info,
        consent_ballots: answers.consent_ballots,
        case_study_interest: answers.case_study_interest,
        private_feedback: textOrNull(answers.private_feedback),
    };
    if (accountChanged || quoteChanges.length > 0 || hasChanges(followUp, changes)) {
        if (!followUp.first_saved_date) changes.first_saved_date = new Date().toISOString();
        if (changes.private_feedback !== followUp.private_feedback) changes.feedback_read = false;
    }

    // One transaction for the whole page, so that either all of it is saved or none of it. Each save throws Conflict
    // if its record changed since it was read above, so nothing that was saved in between is overwritten.
    // Read everything before starting it: a query outside trx would wait for a second database connection.
    return ServiceLocator.database().transaction().execute(async trx => {
        let savedAccount = account;
        // The owner may have changed since the election was read above, and then this is no longer the right Account
        if (accountId && (accountChanged || addsQuote)) {
            const isOwner = await ServiceLocator.electionsDb().lockOwner(election.election_id, accountId, ctx, trx);
            if (!isOwner) throw new Conflict('The election changed while saving');
            if (accountChanged) savedAccount = await ServiceLocator.accountsDb().save(accountId, account, accountChanges, info, ctx, trx);
        }
        const quotes = [...access.quotes];
        for (const { current, changes } of quoteChanges) {
            const links = current ? {} : { user_id: accountId, follow_up_id: followUp.follow_up_id };
            const quote = await ServiceLocator.quotesDb().save(current, { ...changes, ...links }, info, ctx, trx);
            if (current) quotes[quotes.indexOf(current)] = quote;
            else quotes.push(quote);
        }
        return {
            ...access,
            quotes,
            hasQuotes: access.hasQuotes || (accountId !== null && addsQuote),
            followUp: await ServiceLocator.followUpsDb().save(followUp, changes, info, ctx, trx),
            account: savedAccount,
        };
    });
}
