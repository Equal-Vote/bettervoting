// Stores a PNG or JPEG and returns its address, which is part of the answers once it's saved with them.
// Throws the server's explanation, or an error with no message if it gave none.
export const uploadFollowUpImage = async (token: string, image: Blob): Promise<string> => {
    const body = new FormData();
    body.append('file', image);
    const response = await fetch(`/API/FollowUp/${token}/images`, { method: 'post', body });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.url) throw new Error(result?.error);
    return result.url;
};
