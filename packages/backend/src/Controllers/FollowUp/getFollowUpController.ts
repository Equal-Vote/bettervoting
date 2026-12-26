import { NextFunction, Response } from 'express';
import { IRequest } from '../../IRequest';
import Logger from '../../Services/Logging/Logger';
import { expectFollowUpAccess, toForm } from './followUpUtils';

// Only reads: email scanners and link previews open links too
export async function getFollowUpController(req: IRequest, res: Response, _next: NextFunction) {
    Logger.info(req, 'Get Follow-up Controller');
    res.set('Cache-Control', 'no-store').json(toForm(await expectFollowUpAccess(req.params.token, req)));
}
