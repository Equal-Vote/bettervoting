import { IRequest } from "../../IRequest";
import { logSafeHash } from "./logSafeHash";

// Coarse, non-identifying descriptions of a request, for working out why a
// voter's browser didn't present a voter ID. Nothing here is a raw header: the
// user agent is reduced to a family, and a voter ID only ever appears through
// logSafeHash.

const firstMatch = (ua: string, table: [RegExp, string][], fallback: string) =>
    table.find(([pattern]) => pattern.test(ua))?.[1] ?? fallback;

// Order matters: Edge and Samsung also say "Chrome", and every iOS browser says "Safari".
const BROWSERS: [RegExp, string][] = [
    [/EdgA?\/|EdgiOS\//, 'edge'],
    [/SamsungBrowser\//, 'samsung'],
    [/DuckDuckGo\//, 'duckduckgo'],
    [/FxiOS\/|Firefox\//, 'firefox'],
    [/CriOS\/|Chrome\//, 'chrome'],
    [/Safari\//, 'safari'],
];
const SYSTEMS: [RegExp, string][] = [
    [/iPhone|iPad|iPod/, 'ios'],
    [/Android/, 'android'],
    [/Windows/, 'windows'],
    [/Macintosh|Mac OS X/, 'mac'],
    [/CrOS/, 'chromeos'],
    [/Linux/, 'linux'],
];
// Browsers embedded in another app keep their own cookie jar, separate from the
// browser the voter thinks they are using. Not all can be seen: Gmail and Mail on
// iOS open links in a Safari view whose user agent is Safari's, so in_app=none
// does not rule an embedded browser out.
const EMBEDDERS: [RegExp, string][] = [
    [/GSA\//, 'google-app'],
    [/FBAN|FBAV|FB_IAB/, 'facebook'],
    [/Instagram/, 'instagram'],
    [/LinkedInApp/, 'linkedin'],
    [/Line\//, 'line'],
    [/MicroMessenger/, 'wechat'],
    [/Slack/, 'slack'],
    [/Discord/, 'discord'],
    [/; wv\)/, 'android-webview'],
];

export function describeClient(req: IRequest): string {
    const ua = String(req.headers?.['user-agent'] ?? '').slice(0, 512);
    let inApp = firstMatch(ua, EMBEDDERS, 'none');
    // An iOS web view has "AppleWebKit" and "Mobile" but no "Safari/" token.
    if (inApp === 'none' && /iPhone|iPad|iPod/.test(ua) && /AppleWebKit/.test(ua) && !/Safari\//.test(ua)) inApp = 'ios-webview';
    return `browser=${ua ? firstMatch(ua, BROWSERS, 'other') : 'none'} os=${firstMatch(ua, SYSTEMS, 'other')} in_app=${inApp}`;
}

export type VoterIdCookieState = 'absent' | 'empty' | 'undecodable' | 'present';

export function voterIdCookieState(req: IRequest): VoterIdCookieState {
    const raw = req.cookies?.voter_id;
    if (raw === undefined || raw === null) return 'absent';
    if (typeof raw !== 'string' || raw.length === 0) return 'empty';
    try {
        return atob(raw).length > 0 ? 'present' : 'empty';
    } catch {
        return 'undecodable';
    }
}

/**
 * One log fragment saying what the request carried in place of a usable voter
 * ID: whether the cookie was missing or blank, whether the browser sent any
 * cookies at all (none means cookies are blocked or this is a fresh browser),
 * and what kind of browser it was.
 */
export function describeVoterIdRequest(req: IRequest): string {
    const state = voterIdCookieState(req);
    const voter = state === 'present' ? ` voter=${logSafeHash(atob(req.cookies.voter_id))}` : '';
    const cookieCount = Object.keys(req.cookies ?? {}).length;
    const fetchSite = String(req.headers?.['sec-fetch-site'] ?? 'unknown').replace(/[^a-z-]/g, '').slice(0, 16) || 'unknown';
    return `voter_id_cookie=${state}${voter} cookies_sent=${cookieCount} account=${!!req.user?.email} fetch_site=${fetchSite} ${describeClient(req)}`;
}
