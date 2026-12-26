import { getImage } from '../ElectionForm/Candidates/PhotoUtil';

// Converts a photo the way candidate photos are, to a small JPEG. Throws if it isn't an image.
export const convertPhoto = async (file: File): Promise<Blob> => {
    const url = URL.createObjectURL(file);
    try {
        const image = await getImage(url) as Blob | null;
        if (!image) throw new Error('Could not convert the image');
        return image;
    } finally {
        URL.revokeObjectURL(url);
    }
};
