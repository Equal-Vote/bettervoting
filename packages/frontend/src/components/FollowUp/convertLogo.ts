import { createImage } from '../ElectionForm/Candidates/PhotoUtil';

const MAX_LENGTH = 1000;

const loadImage = async (file: Blob) => {
    const url = URL.createObjectURL(file);
    try {
        return await createImage(url) as HTMLImageElement;
    } finally {
        URL.revokeObjectURL(url);
    }
};

// SVGs can be any size without blurring, so this makes the longest side MAX_LENGTH. It also gives a size to SVGs
// that don't have one, which browsers otherwise draw at a size of their own or not at all.
const resizeSvg = async (file: File): Promise<Blob> => {
    const doc = new DOMParser().parseFromString(await file.text(), 'image/svg+xml');
    const svg = doc.documentElement as unknown as SVGSVGElement;
    if (svg.localName !== 'svg' || doc.querySelector('parsererror')) throw new Error('Not a readable SVG');

    let [, , width, height] = (svg.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
    if (!(width > 0 && height > 0)) {
        const image = await loadImage(new Blob([file], { type: 'image/svg+xml' }));
        // What browsers use for an SVG with no size
        width = image.naturalWidth || 300;
        height = image.naturalHeight || 150;
        svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    }
    const scale = MAX_LENGTH / Math.max(width, height);
    svg.setAttribute('width', `${width * scale}`);
    svg.setAttribute('height', `${height * scale}`);
    // These would override the attributes
    svg.style?.removeProperty('width');
    svg.style?.removeProperty('height');
    return new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' });
};

// Converts any image the browser can show to a PNG, which keeps transparency, up to 1000px on its longest side.
// Throws if it isn't an image. Photos don't need this: getImage makes them smaller JPEGs.
export const convertLogo = async (file: File): Promise<Blob> => {
    const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
    const image = await loadImage(isSvg ? await resizeSvg(file) : file);
    const scale = Math.min(1, MAX_LENGTH / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve, reject) =>
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not convert the image')), 'image/png'));
};
