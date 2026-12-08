import ServiceLocator from '../../ServiceLocator';
import Logger from '../../Services/Logging/Logger';
import { permissions } from '@equal-vote/star-vote-shared/domain_model/permissions';
import { expectPermission, expectUpdateDate } from "../controllerUtils";
import { parseAuditNote } from "../auditNote";
import { BadRequest } from "@curveball/http-errors";
import { Election } from '@equal-vote/star-vote-shared/domain_model/Election';
import { IElectionRequest } from "../../IRequest";
import { Response, NextFunction } from 'express';

const ElectionsModel = ServiceLocator.electionsDb();

const className = "election.Controllers";

/**
 * Mark a candidate as withdrawn (or reinstate them) after the election has been
 * finalized. The ballot voters see is unchanged; tabulation leaves the candidate
 * out (see RaceProjection). The audit log picks the change up from the election
 * version this writes, so no separate log entry is needed.
 */
const setCandidateWithdrawn = async (req: IElectionRequest, res: Response, _next: NextFunction) => {
    Logger.info(req, `${className}.setCandidateWithdrawn ${req.election.election_id}`);
    expectPermission(req.user_auth.roles, permissions.canEditElectionState)

    const { race_id, candidate_id, withdrawn } = req.body ?? {};
    if (typeof race_id !== 'string' || race_id.length === 0) {
        throw new BadRequest('race_id is required')
    }
    if (typeof candidate_id !== 'string' || candidate_id.length === 0) {
        throw new BadRequest('candidate_id is required')
    }
    if (typeof withdrawn !== 'boolean') {
        throw new BadRequest('withdrawn not provided or incorrect type')
    }

    const election: Election = req.election
    // A draft has no ballots and isn't audit logged; the candidate can simply
    // be deleted there.
    if (election.state === 'draft') {
        throw new BadRequest('A candidate can only be withdrawn after the election is finalized; edit the race instead')
    }

    const race = election.races.find(r => r.race_id === race_id);
    if (!race) {
        throw new BadRequest('Invalid Race ID')
    }
    const candidate = race.candidates.find(c => c.candidate_id === candidate_id);
    if (!candidate) {
        throw new BadRequest('Invalid Candidate ID')
    }
    // Refuse a no-op rather than write a version (and an audit note) that
    // records nothing.
    if (!!candidate.withdrawn === withdrawn) {
        throw new BadRequest(withdrawn ? 'Candidate is already withdrawn' : 'Candidate is not withdrawn')
    }
    if (withdrawn) {
        candidate.withdrawn = true
    } else {
        delete candidate.withdrawn
    }

    const expected_update_date = expectUpdateDate(req);
    const updatedElection = await ElectionsModel.updateElection(
        election,
        req,
        withdrawn ? 'Candidate Withdrawn' : 'Candidate Reinstated',
        expected_update_date,
        parseAuditNote(req),
    );
    if (!updatedElection) {
        const failMsg = 'could not update candidate withdrawal'
        Logger.info(req, failMsg);
        throw new BadRequest(failMsg)
    }

    res.json({ election: updatedElection })
}

export {
    setCandidateWithdrawn,
}
