import { BadRequest, Conflict } from '@curveball/http-errors';
import { NextFunction, Response } from 'express';
import { followUpAnswersValidation, SaveFollowUpRequest } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { UPDATED_BY_EMAIL_LINK } from '@equal-vote/star-vote-shared/domain_model/VersionInfo';
import { IRequest } from '../../IRequest';
import { FollowUpChanges } from '../../Models/IFollowUpStore';
import { hasChanges } from '../../Models/versionedRecords';
import ServiceLocator from '../../ServiceLocator';
import Logger from '../../Services/Logging/Logger';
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

    const { followUp } = access;
    const changes: FollowUpChanges = {
        case_study_interest: answers.case_study_interest,
        private_feedback: textOrNull(answers.private_feedback),
    };
    if (hasChanges(followUp, changes)) {
        if (!followUp.first_saved_date) changes.first_saved_date = new Date().toISOString();
        if (changes.private_feedback !== followUp.private_feedback) changes.feedback_read = false;
    }

    // One transaction for the whole page, so that either all of it is saved or none of it. Each save throws Conflict
    // if its record changed since it was read above, so nothing that was saved in between is overwritten.
    // Read everything before starting it: a query outside trx would wait for a second database connection.
    const saved = await ServiceLocator.database().transaction().execute(async trx => ({
        ...access,
        followUp: await ServiceLocator.followUpsDb().save(followUp, changes, info, req, trx),
    }));
    res.json(toForm(saved));
}
