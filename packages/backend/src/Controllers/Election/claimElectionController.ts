import ServiceLocator from '../../ServiceLocator';
import Logger from '../../Services/Logging/Logger';
import { permissions } from '@equal-vote/star-vote-shared/domain_model/permissions';
import { expectPermission, hashString } from "../controllerUtils";
import { Unauthorized } from "@curveball/http-errors";
import { IElectionRequest } from "../../IRequest";
import { Response, NextFunction } from 'express';

const ElectionsModel = ServiceLocator.electionsDb();

const className = "election.Controllers";

const claimElection = async (req: IElectionRequest, res: Response, _next: NextFunction) => {
    Logger.info(req, `${className}.claimElection ${req.election.election_id}`);
    // must be logged in
    if(req.user?.typ != 'ID'){
        throw new Unauthorized("User does not have permissions: must be logged in");
    }

    // check for no-op
    if(req.election.owner_id == req.user.sub){
        res.send()
        return;
    }

    // An election with no owner (a "Publish Now" poll made while logged out) grants nobody
    // the owner role, so the claim key alone decides. An election owned by a temp id also
    // needs the owner role: the temp_id cookie, within the temporary access window.
    if(req.election.owner_id != null){
        expectPermission(req.user_auth.roles, permissions.canClaimElection)
    }

    // verify claim key. Both sides must be present: an election stored without a hash
    // must not be claimable by a request that sends no key.
    const claimKey: unknown = req.body.claim_key;
    if(
        typeof claimKey !== 'string' || claimKey === '' ||
        !req.election.claim_key_hash ||
        hashString(claimKey) !== req.election.claim_key_hash
    ){
        throw new Unauthorized("User does not have permissions: claim_key mismatch");
    }

    // Claim doesn't expose the election to the client beforehand, so OCC uses the
    // server's freshly-loaded copy as the expected version.
    const expected_update_date = req.election.update_date as string;
    req.election.owner_id = req.user.sub as string;
    await ElectionsModel.updateElection(req.election, req, `Transferring Ownership`, expected_update_date);

    res.send()
}

export {claimElection}