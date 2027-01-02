import Logger from "../../Services/Logging/Logger";
import { BadRequest } from "@curveball/http-errors";
import { IElectionRequest } from "../../IRequest";
import { Response, NextFunction } from 'express';
import { describeVoterIdRequest } from "../../Services/Logging/requestDiagnostics";

const COOKIE_STATES = ['absent', 'empty', 'present'];
// Anything older than this reads the same for diagnosis ("long ago")
const MAX_MINUTES = 60 * 24 * 60;

/**
 * The ballot page calls this when it refuses to show a ballot because the
 * browser has no voter ID the server accepts (none, or one not on the roll). It only writes a log line: what the page itself could
 * see (which the server can't), next to what the request carried. Every field is
 * an enum, a boolean or a bounded number, so nothing identifying can be sent.
 */
// The endpoint is open to anyone, so cap how much it can write. Past the cap a
// report is dropped silently; real refusals come nowhere near it.
const MAX_REPORTS_PER_MINUTE = 120;
let windowStart = 0;
let reportsInWindow = 0;
const underLimit = () => {
    const now = Date.now();
    if (now - windowStart >= 60_000) { windowStart = now; reportsInWindow = 0; }
    return ++reportsInWindow <= MAX_REPORTS_PER_MINUTE;
}

const reportMissingVoterId = async (req: IElectionRequest, res: Response, _next: NextFunction) => {
    const { cookie, cookies_enabled, minutes_since_link, link_was_this_election } = req.body ?? {};
    if (!COOKIE_STATES.includes(cookie)) {
        throw new BadRequest('cookie must be one of ' + COOKIE_STATES.join(', '));
    }
    if (typeof cookies_enabled !== 'boolean') {
        throw new BadRequest('cookies_enabled must be a boolean');
    }
    // null: this browser has no record of a voting link ever being opened in it
    if (minutes_since_link !== null && !(Number.isInteger(minutes_since_link) && minutes_since_link >= 0)) {
        throw new BadRequest('minutes_since_link must be a non-negative integer or null');
    }
    if (link_was_this_election !== null && typeof link_was_this_election !== 'boolean') {
        throw new BadRequest('link_was_this_election must be a boolean or null');
    }
    const minutes = minutes_since_link === null ? 'never' : Math.min(minutes_since_link, MAX_MINUTES);
    if (underLimit()) Logger.info(req, `Ballot page refused: page_cookie=${cookie} cookies_enabled=${cookies_enabled} minutes_since_link=${minutes} link_was_this_election=${link_was_this_election} ${describeVoterIdRequest(req)}`);
    res.status(204).end();
}

export {
    reportMissingVoterId,
}
