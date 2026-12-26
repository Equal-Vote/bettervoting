import { BadRequest } from '@curveball/http-errors';
import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { IRequest } from '../../IRequest';
import Logger from '../../Services/Logging/Logger';
import { upload } from '../uploadImageController';
import { storeImage } from './followUpImages';
import { expectFollowUpAccess } from './followUpUtils';

// Goes before readImage, so that nobody without a valid link can make us hold a file in memory
export async function checkFollowUpAccess(req: IRequest, _res: Response, next: NextFunction) {
    await expectFollowUpAccess(req.params.token, req);
    next();
}

// Reads the file into memory, with the same size limit and refused types as candidate photos
export function readImage(req: Request, res: Response, next: NextFunction) {
    upload.single('file')(req, res, (err: unknown) => {
        if (!(err instanceof multer.MulterError)) return next(err);
        const { code } = err as { code: string };
        next(new BadRequest(code === 'LIMIT_FILE_SIZE' ? 'The image is larger than 5 MB' : 'The image has to be a PNG or JPEG file'));
    });
}

// Only stores the file. It's part of the answers once its address is saved with them.
export async function uploadFollowUpImageController(req: IRequest & { file?: { buffer: Buffer } }, res: Response, _next: NextFunction) {
    Logger.info(req, 'Upload Follow-up Image Controller');
    if (!req.file) throw new BadRequest('No image file provided');
    res.json({ url: await storeImage(req.file.buffer, req) });
}
