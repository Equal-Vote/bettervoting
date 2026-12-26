// Anyone who has a follow-up link's token can edit the answers behind it, so addresses that contain one must be
// recognized however they're written: the page or its API, any letter case, encoded characters, or cut-up slashes.
// Dependency-free, so the logger can use it.

const FOLLOW_UP = /follow([\W_]?)up/i;

// Unlike decodeURIComponent, this doesn't throw on a malformed address. %25 is an encoded %, so %255F is an _ encoded twice.
const decode = (url: string) => url.replace(/%(?:25)*([0-9a-f]{2})/gi, (_match, hex) => String.fromCharCode(parseInt(hex, 16)));

// frontend/index.html has a copy of this, because it needs it before any code is loaded
export function isFollowUpUrl(url: string): boolean {
    return FOLLOW_UP.test(decode(url));
}

// Leaves out everything in a follow-up address instead of looking for the token in it, so that no spelling gets past
export function loggableUrl(url: string): string {
    const match = decode(url).match(FOLLOW_UP);
    if (!match) return url;
    return match[1] ? '/follow_up/[token]' : '/API/FollowUp/[token]';
}
