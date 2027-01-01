import { randomUUID } from 'crypto';
import { BadRequest } from '@curveball/http-errors';
import ServiceLocator from '../../ServiceLocator';
import { ILoggingContext } from '../../Services/Logging/ILogger';
import Logger from '../../Services/Logging/Logger';

// The candidate photos' container, because it's already set up so that anyone can view what's in it.
// The folder tells these images apart from candidate photos, which can be uploaded without a token.
const CONTAINER_NAME = 'candidate-photos';
const FOLDER = 'follow-ups';

// What the form converts images to. Anything else is refused, above all SVG, which can carry script.
const IMAGE_TYPES = [
    { contentType: 'image/png', extension: 'png', signature: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
    { contentType: 'image/jpeg', extension: 'jpg', signature: Buffer.from([0xff, 0xd8, 0xff]) },
];

// Stores an image and returns its address. The caller must have checked the link's token first.
export async function storeImage(file: Buffer, ctx: ILoggingContext): Promise<string> {
    // Goes by the file itself, since the request can claim any type
    const type = IMAGE_TYPES.find(({ signature }) => file.subarray(0, signature.length).equals(signature));
    if (!type) throw new BadRequest('The image has to be a PNG or JPEG file');
    const url = await ServiceLocator.blobService().uploadBufferToBlob(
        CONTAINER_NAME, `${FOLDER}/${randomUUID()}.${type.extension}`, file, type.contentType,
    );
    Logger.info(ctx, `Follow-up image stored: ${url}`);
    return url;
}

// Whether this is an address storeImage returned. Check it before saving one, so that nobody can save any other URL.
export function isStoredImage(url: string): boolean {
    const name = /\/([0-9a-f-]{36}\.(?:png|jpg))$/.exec(url)?.[1];
    return name !== undefined && url === ServiceLocator.blobService().getBlobUrl(CONTAINER_NAME, `${FOLDER}/${name}`);
}
