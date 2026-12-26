import { FollowUpAnswers, QuoteEdit } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { Changes, hasChanges } from './followUpDraft';

// Keeps unsaved answers in this browser. They include private feedback, and others may use the browser too, so they're
// kept under a hash of the link's token (which can't be turned back into the link), and not forever. Storage can be
// missing, blocked, full or changed by something else: then nothing is kept, and the page works without it.

export interface Unsaved {
    version: string; // of the saved answers that `current` changes
    current: Changes; // what was on the page
    older: Changes; // from before someone else saved, and not filled in again or discarded
}

// Counted from the last time they were on the page
const DAYS_KEPT = 30;
const KEY_PREFIX = 'follow_up_unsaved_';
const FORMAT = 1; // Increase it when Unsaved changes, so that what's stored in the old format is ignored

interface Stored extends Unsaved {
    format: typeof FORMAT;
    expires: number;
}

const answerTypes: Record<keyof FollowUpAnswers, 'boolean' | 'string'> = {
    show_organization: 'boolean', organization_name: 'string', logo: 'string',
    consent_basic_info: 'boolean', consent_ballots: 'boolean',
    case_study_interest: 'boolean', private_feedback: 'string',
};
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isTextOrNull = (value: unknown) => value === null || typeof value === 'string';
const isQuote = (value: unknown): value is QuoteEdit => isObject(value) && typeof value.quote_text === 'string'
    && [value.quote_id, value.author_name, value.author_title, value.author_photo].every(isTextOrNull);
const isChanges = (value: unknown): value is Changes => isObject(value)
    && isObject(value.answers) && Object.entries(value.answers).every(([name, answer]) => Object.hasOwn(answerTypes, name) && (answer === null || typeof answer === answerTypes[name as keyof FollowUpAnswers]))
    && Array.isArray(value.quotes) && value.quotes.every(isQuote);

const parse = (text: string | null): Stored | null => {
    try {
        const value: unknown = JSON.parse(text ?? 'null');
        const isValid = isObject(value) && value.format === FORMAT && typeof value.expires === 'number' && value.expires > Date.now()
            && typeof value.version === 'string' && isChanges(value.current) && isChanges(value.older);
        return isValid ? value as unknown as Stored : null;
    } catch {
        return null;
    }
};

// null if the browser can't hash, as on a page without https
export const getStorageKey = async (token: string): Promise<string | null> => {
    try {
        const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
        return KEY_PREFIX + Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
    } catch {
        return null;
    }
};

export const readUnsaved = (key: string | null): Unsaved | null => {
    try {
        return key && parse(localStorage.getItem(key));
    } catch {
        return null;
    }
};

// Returns whether it's kept. With no changes, removes what was kept before.
export const keepUnsaved = (key: string | null, unsaved: Unsaved): boolean => {
    if (!key) return false;
    try {
        if (hasChanges(unsaved.current) || hasChanges(unsaved.older)) {
            const stored: Stored = { ...unsaved, format: FORMAT, expires: Date.now() + DAYS_KEPT * 24 * 60 * 60 * 1000 };
            localStorage.setItem(key, JSON.stringify(stored));
        } else {
            localStorage.removeItem(key);
        }
        return true;
    } catch {
        return false;
    }
};

// Of every link, also when it's never opened again
export const removeExpired = () => {
    try {
        Object.keys(localStorage)
            .filter(key => key.startsWith(KEY_PREFIX) && !parse(localStorage.getItem(key)))
            .forEach(key => localStorage.removeItem(key));
    } catch {
        // No storage, so nothing is kept in it
    }
};
