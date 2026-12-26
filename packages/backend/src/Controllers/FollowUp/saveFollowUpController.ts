import { BadRequest, Conflict } from '@curveball/http-errors';
import { NextFunction, Response } from 'express';
import { Account } from '@equal-vote/star-vote-shared/domain_model/Account';
import { followUpAnswersValidation, SaveFollowUpRequest } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { UPDATED_BY_EMAIL_LINK } from '@equal-vote/star-vote-shared/domain_model/VersionInfo';
import { IRequest } from '../../IRequest';
import { AccountChanges } from '../../Models/IAccountStore';
import { FollowUpChanges } from '../../Models/IFollowUpStore';
import { hasChanges } from '../../Models/versionedRecords';
import ServiceLocator from '../../ServiceLocator';
import Logger from '../../Services/Logging/Logger';
import { isStoredImage } from './followUpImages';
import { expectFollowUpAccess, formVersion, toForm } from './followUpUtils';

// Postgres can't store null characters in text
const textOrNull = (text: string | null) => text?.replaceAll('\0', '').trim() || null;

export async function saveFollowUpController(req: IRequest, res: Response, _next: NextFunction) {
    Logger.info(req, 'Save Follow-up Controller');
    const { answers, expected_version } = (req.body ?? {}) as SaveFollowUpRequest;
    const { token } = req.params;
    const info = { updated_by: UPDATED_BY_EMAIL_LINK };

    const access = await expectFollowUpAccess(token, req);
    const validationErr = followUpAnswersValidation(answers);
    if (validationErr) throw new BadRequest(`Invalid Follow-up: ${validationErr}`);
    if (typeof expected_version !== 'string' || !expected_version) throw new BadRequest('expected_version is required');
    if (formVersion(access) !== expected_version) throw new Conflict('Someone else saved changes after this page was opened');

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

    const changes: FollowUpChanges = {
        consent_basic_info: answers.consent_basic_info,
        consent_ballots: answers.consent_ballots,
        case_study_interest: answers.case_study_interest,
        private_feedback: textOrNull(answers.private_feedback),
    };
    if (accountChanged || hasChanges(followUp, changes)) {
        if (!followUp.first_saved_date) changes.first_saved_date = new Date().toISOString();
        if (changes.private_feedback !== followUp.private_feedback) changes.feedback_read = false;
    }

    // One transaction for the whole page, so that either all of it is saved or none of it. Each save throws Conflict
    // if its record changed since it was read above, so nothing that was saved in between is overwritten.
    // Read everything before starting it: a query outside trx would wait for a second database connection.
    const saved = await ServiceLocator.database().transaction().execute(async trx => {
        let savedAccount = account;
        // The owner may have changed since the election was read above, and then this is no longer the right Account
        if (accountId && accountChanged) {
            const isOwner = await ServiceLocator.electionsDb().lockOwner(election.election_id, accountId, req, trx);
            if (!isOwner) throw new Conflict('The election changed while saving');
            savedAccount = await ServiceLocator.accountsDb().save(accountId, account, accountChanges, info, req, trx);
        }
        return {
            ...access,
            followUp: await ServiceLocator.followUpsDb().save(followUp, changes, info, req, trx),
            account: savedAccount,
        };
    });
    res.json(toForm(saved));
}
