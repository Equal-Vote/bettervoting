import { BadRequest } from '@curveball/http-errors';
import { NextFunction, Response } from 'express';
import { IRequest } from '../../IRequest';
import Logger from '../../Services/Logging/Logger';
import { storeImage } from './followUpImages';

// Only stores the file. It's part of the answers once its address is saved with them.
export async function uploadFollowUpImageController(req: IRequest & { file?: { buffer: Buffer } }, res: Response, _next: NextFunction) {
    Logger.info(req, 'Upload Follow-up Image Controller');
    if (!req.file) throw new BadRequest('No image file provided');
    res.json({ url: await storeImage(req.file.buffer, req) });
}
