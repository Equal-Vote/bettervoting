import { Election, getPrecinctFilteredElection, removeHiddenFields } from '@equal-vote/star-vote-shared/domain_model/Election';
import ServiceLocator from '../../ServiceLocator';
import Logger from '../../Services/Logging/Logger';
import { responseErr } from '../../Util';
import { getErrorMessage } from '../../errorUtils';
import { IElectionRequest, IRequest } from '../../IRequest';
import { Response, NextFunction } from 'express';
import { roles } from "@equal-vote/star-vote-shared/domain_model/roles"
import { getPermissions } from '@equal-vote/star-vote-shared/domain_model/permissions';
import { getOrCreateElectionRoll, checkForMissingAuthenticationData, getVoterAuthorization } from "../Roll/voterRollUtils"
import { ElectionRoll } from '@equal-vote/star-vote-shared/domain_model/ElectionRoll';
import { sharedConfig } from '@equal-vote/star-vote-shared/config';
import { hashString } from '../controllerUtils';
import { getVerifiedEmail } from '../verifiedEmail';
import { Conflict } from '@curveball/http-errors';
import { getElectionEntitlements } from './entitlementUtils';

const ElectionsModel =  ServiceLocator.electionsDb();
const accountService = ServiceLocator.accountService();
const className="Elections.Controllers";

const getElectionByID = async (req: IElectionRequest, res: Response, next: NextFunction) => {
    Logger.info(req, `${className}.getElectionByID ${req.params.id}`);
    if (!req.params.id){
        return next();
    }
    try {
        const election = await ElectionsModel.getElectionByID(req.params.id, req);
        if (!election) {
            throw new Error(`Election not found: ${req.params.id}`);
        }

        req.election = election;
        return next();
    } catch (err: unknown) {
        const failMsg = 'Election not found';
        Logger.error(req, `${failMsg} electionId=${req.params.id}: ${getErrorMessage(err)}`);
        return responseErr(res, req, 400, failMsg);
    }
}

const electionExistsByID = async (req: IRequest, res: Response, _next: NextFunction) => {
    // using _id so that router.param() doesn't apply to it
    Logger.info(req, `${className}.getElectionExistsByID ${req.params._id}`);

    res.json({ exists: await ElectionsModel.electionExistsByID(req.params._id, req) })
}

const electionSpecificAuth = async (req: IElectionRequest, res: Response, next: NextFunction) => {
    if (!req.election){
        return next();
    }
    const electionKey = req.election.auth_key;
    if (electionKey == null || electionKey == ""){
        return next();
    }
    // RS256-only. Reject any auth_key that isn't a PEM-encoded RSA public key —
    // including legacy HS256 secrets that may exist in old DB rows. Treat such
    // a row as if the election had no auth_key (fall through unauthenticated)
    // rather than throwing, so admin GETs on legacy rows don't 500.
    if (!electionKey.includes('-----BEGIN PUBLIC KEY')) {
        Logger.warn(req, `${className}.electionSpecificAuth: ignoring non-PEM auth_key`);
        return next();
    }
    let user;
    try {
        user = accountService.extractUserFromRequest(req, electionKey);
    } catch (err: unknown) {
        // A token that doesn't verify. Hand the error to next() ourselves: this runs as a
        // router.param callback, where express-async-handler passes a rejection to the
        // parameter name rather than to next, and the request would never be answered.
        return next(err);
    }
    req.user = user;
    // extractUserFromRequest verifies custom_id_token against the key when the cookie is
    // present (and throws if it doesn't verify); without the cookie it falls back to temp_id.
    req.signed_by_election_key = Boolean(req.cookies?.custom_id_token && user);
    req.electionKeyAuth = true;
    return next();
}

const electionPostAuthMiddleware = async (req: IElectionRequest, res: Response, next: NextFunction) => {
    Logger.info(req, `${className}.electionPostAuthMiddleware ${req.params.id}`);
    try {
        // Update Election State
        let election = req.election;
        if (!election){
            const failMsg = "Election not found";
            Logger.info(req, `${failMsg} electionId=${req.params.id}`);
            return responseErr(res, req, 400, failMsg);
        }

        election = await updateElectionStateIfNeeded(req, election);

        req.election = election;

        req.user_auth = {
            roles: [],
            permissions: []
        }
        // HACK: The convention is the only way we can tell if an election is owned by a temp_id or a logged in user
        // temp_id follows v-abc123, whereas keycloak is a uuid
        // we should only allow temporary edit permissions on elections that follow the temp_id convention
        // this alleviates any concerns that someone could gain edit access by tweaking their local temp_id cookie
        const ownerIsTempUser = !req.election.owner_id || req.election.owner_id.startsWith('v-');
        const hoursSinceCreate = (new Date().getTime() - new Date(election.create_date).getTime()) / (1000 * 60 * 60)
        const tempUserAuth =
            ownerIsTempUser && 
            req.election.owner_id == req.cookies.temp_id &&
            hoursSinceCreate < sharedConfig.TEMPORARY_ACCESS_HOURS &&
            hashString(req.cookies[`${req.election.election_id}_claim_key`]) === req.election.claim_key_hash;

        // we demand typ isn't TEMP_ID to prevent people from spoofing owner_id equality with unverified temp_id cookies
        if (req.user && req.election){
          if((req.election.owner_id == req.user.sub && req.user.typ !== 'TEMP_ID') || tempUserAuth){
            req.user_auth.roles.push(roles.owner)
          }
          // Roles granted by email only go to a caller whose email is verified; otherwise
          // anyone could register an account under an admin's address and inherit the role.
          const verifiedEmail = getVerifiedEmail(req.user);
          if (verifiedEmail !== null) {
            if (req.election.admin_ids && req.election.admin_ids.includes(verifiedEmail)){
              req.user_auth.roles.push(roles.admin)
            }
            if (req.election.audit_ids && req.election.audit_ids.includes(verifiedEmail)){
              req.user_auth.roles.push(roles.auditor)
            }
            if (req.election.credential_ids && req.election.credential_ids.includes(verifiedEmail)){
              req.user_auth.roles.push(roles.credentialer)
            }
          }
        }
        req.user_auth.permissions = getPermissions(req.user_auth.roles)
        Logger.debug(req, `done with electionPostAuthMiddleware...`);
        Logger.debug(req,req.user_auth);
        return next();
    } catch (err: unknown) {
        const failMsg = "Could not modify election";
        Logger.error(req, `${failMsg} ${getErrorMessage(err)}`);
        return responseErr(res, req, 500, failMsg);
    }
}

async function updateElectionStateIfNeeded(req:IRequest, election:Election):Promise<Election> {
    if (election.state === 'draft') {
        return election;
    }

    const currentTime = new Date();
    let stateChange = false;
    let stateChangeMsg = "";

    if (election.state === 'finalized') {
        let openElection = false;
        if (election.start_time) {
            const startTime = new Date(election.start_time);
            if (currentTime.getTime() > startTime.getTime()) {
                openElection = true;
            }
        } else {
            openElection = true;
        }
        if (openElection){
            stateChange = true;
            election.state = 'open';
            stateChangeMsg = `Election ${election.election_id} Transitioning to Open From ${election.state} (start time = ${election.start_time})`;
        }
    }
    if (election.state === 'open') {
        if (election.end_time) {
            const endTime = new Date(election.end_time);
            if (currentTime.getTime() > endTime.getTime()) {
                stateChange = true;
                election.state = 'closed';
                stateChangeMsg = `Election ${election.election_id} transitioning to Closed From ${election.state} (end time = ${election.end_time})`;
            }
        }
    }
    if (stateChange) {
        const expected_update_date = election.update_date as string;
        try {
            election = await ElectionsModel.updateElection(election, req, stateChangeMsg, expected_update_date);
            Logger.info(req, stateChangeMsg);
        } catch (err: unknown) {
            // Concurrent GETs can both decide to transition state. Whichever loses
            // the OCC race re-reads to get the version that the winner installed.
            if (err instanceof Conflict) {
                Logger.info(req, `Lost state-transition race for ${election.election_id}, refetching`);
                const refreshed = await ElectionsModel.getElectionByID(election.election_id, req);
                if (refreshed) return refreshed;
            }
            throw err;
        }
    }
    return election;
}

const returnElection = async (req: IElectionRequest, res: Response, _next: NextFunction) => {
    Logger.info(req, `${className}.returnElection ${req.params.id}`)
    const election = req.election;
    
    const missingAuthData = checkForMissingAuthenticationData(req, election, req)
    let roll:ElectionRoll|null = null
    if (missingAuthData === null) {
        roll = await getOrCreateElectionRoll(req, election, req);
    }
    const voterAuthorization = getVoterAuthorization(roll,missingAuthData)
    // auth_key is a PEM public key, harmless to leak, but we still hide it from
    // non-editors to avoid fingerprinting integrations across elections. Anyone
    // with canEditElection does read-modify-write edits, so they must get it back
    // or their PUT would persist undefined and wipe it (updateElection inserts the
    // row verbatim). Keep this list in sync with permissions.canEditElection.
    const requesterRoles: string[] = req.user_auth?.roles ?? [];
    const canEdit = requesterRoles.includes(roles.owner)
        || requesterRoles.includes(roles.admin)
        || requesterRoles.includes(roles.system_admin);
    if (!canEdit) {
        removeHiddenFields(election)
    }
    res.json({
        election: election,
        precinctFilteredElection: getPrecinctFilteredElection(election, roll),
        voterAuth: { authorized_voter: voterAuthorization.authorized_voter, has_voted: voterAuthorization.has_voted, required: voterAuthorization.required, roles: req.user_auth.roles, permissions: req.user_auth.permissions },
        // Admin-only: entitlements describe what the election has paid for, which voters have no need to see
        ...(canEdit && { entitlements: await getElectionEntitlements(election.election_id, req) }),
    })
}

export  {
    returnElection,
    getElectionByID,
    electionSpecificAuth,
    electionPostAuthMiddleware,
    electionExistsByID
}
