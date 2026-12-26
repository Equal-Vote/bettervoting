import { Account } from "./Account";
import { Quote } from "./Quote";
import { Uid } from "./Uid";
import { VersionInfo } from "./VersionInfo";

export interface FollowUp extends VersionInfo {
    follow_up_id: Uid;
    election_id: Uid | null; // null for elections run elsewhere

    // null = unanswered
    consent_basic_info: boolean | null;
    consent_ballots: boolean | null;
    case_study_interest: boolean | null;

    private_feedback: string | null; // only the owner's link and staff may see this
    feedback_read: boolean; // whether staff have read the current feedback

    token: string | null; // secret: whoever has it can edit the answers. null for elections run elsewhere
    email_sent_date: string | null;
    email_sent_to: Uid | null; // user id
    first_saved_date: string | null; // when the form was first saved

    // Only for elections run elsewhere. Facts about our own elections are always read live.
    external_title: string | null;
    external_end_date: string | null;
    external_num_voters: number | null;
    external_voting_methods: string[] | null;
    external_num_races: number | null;
    external_source_link: string | null;
    external_ballot_file: string | null; // where the file is stored
}

// What someone with the link can fill in. The Account is the one of the election's current owner.
export type AccountAnswers = Pick<Account, 'show_organization' | 'organization_name' | 'logo'>;
export type FollowUpAnswers = AccountAnswers
    & Pick<FollowUp, 'consent_basic_info' | 'consent_ballots' | 'case_study_interest' | 'private_feedback'>;

export const QUOTE_FIELDS = ['quote_text', 'author_name', 'author_title', 'author_photo'] as const;
export type QuoteAnswers = Pick<Quote, typeof QUOTE_FIELDS[number]>;
export interface SavedQuote extends QuoteAnswers {
    quote_id: Uid;
}
export interface QuoteEdit extends QuoteAnswers {
    quote_id: Uid | null; // null adds a quote
}

// All that the link's API returns. List fields here one by one: a FollowUp row also holds things the
// person with the link must not see.
export interface FollowUpForm {
    answers: FollowUpAnswers;
    quotes: SavedQuote[]; // the ones that came from this Follow-up, in the order they were added
    election_title: string;
    results_are_public: boolean;
    has_quotes: boolean; // whether the owner's Account has any quotes
    version: string; // opaque: send it back as expected_version when saving
}

export interface SaveFollowUpRequest {
    answers: FollowUpAnswers;
    quotes?: QuoteEdit[]; // only those to add or change. Leaving one out doesn't delete it
    expected_version: string;
}

export interface DeleteFollowUpQuoteRequest {
    quote_id: Uid;
    expected_version: string;
}

export interface DeleteFollowUpQuoteResponse {
    has_quotes: boolean;
    // What the page should send with its next save. If the page was already out of date it still is, so that its next
    // save is refused instead of overwriting what someone else saved.
    version: string;
}

export function followUpAnswersValidation(obj: FollowUpAnswers): string | null {
    if (!obj || typeof obj !== 'object') {
        return "Answers are missing";
    }
    for (const name of ['show_organization', 'consent_basic_info', 'consent_ballots', 'case_study_interest'] as const) {
        if (obj[name] !== null && typeof obj[name] !== 'boolean') return `Invalid ${name}`;
    }
    for (const name of ['organization_name', 'logo', 'private_feedback'] as const) {
        if (obj[name] !== null && typeof obj[name] !== 'string') return `Invalid ${name}`;
    }
    if (obj.consent_ballots && !obj.consent_basic_info) {
        return "Ballots can only be shared together with basic information";
    }
    return null;
}

export const quoteHasText = (quote: QuoteAnswers): boolean => quote.quote_text.trim() !== '';

// Nothing was typed or added, not even a photo
export const isBlankQuote = (quote: QuoteAnswers): boolean =>
    !quoteHasText(quote) && !quote.author_name?.trim() && !quote.author_title?.trim() && !quote.author_photo;

export function quoteEditsValidation(obj: QuoteEdit[]): string | null {
    if (!Array.isArray(obj)) return "Quotes must be a list";
    for (const quote of obj) {
        if (!quote || typeof quote !== 'object') return "Invalid quote";
        if (typeof quote.quote_text !== 'string') return "Invalid quote_text";
        for (const name of ['quote_id', ...QUOTE_FIELDS] as const) {
            if (quote[name] !== null && typeof quote[name] !== 'string') return `Invalid ${name}`;
        }
        // Someone who gave only a name, title or photo has to hear that it isn't saved
        if (!quoteHasText(quote) && !(quote.quote_id === null && isBlankQuote(quote))) return "A quote needs its text";
    }
    return null;
}

export function deleteFollowUpQuoteRequestValidation(obj: DeleteFollowUpQuoteRequest): string | null {
    if (!obj || typeof obj !== 'object') return "Request is missing";
    for (const name of ['quote_id', 'expected_version'] as const) {
        if (typeof obj[name] !== 'string' || !obj[name]) return `${name} is required`;
    }
    return null;
}
