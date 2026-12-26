import { FollowUpAnswers, FollowUpForm, isBlankQuote, QuoteAnswers } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { QuoteDrafts } from './quoteDrafts';

// What's on the page. Plain data, so that it can be stored.
export interface Draft {
    answers: FollowUpAnswers;
    quotes: QuoteDrafts;
}

// Only what differs from the saved answers
export interface Changes {
    answers: Partial<FollowUpAnswers>;
    quotes: QuoteDrafts;
}

export const noChanges: Changes = { answers: {}, quotes: [] };

export const hasChanges = ({ answers, quotes }: Changes) => Object.keys(answers).length > 0 || quotes.length > 0;

// Before they're saved, the sharing switches show as on without anyone having chosen that
export const isSaved = ({ answers }: FollowUpForm) => answers.consent_basic_info !== null && answers.consent_ballots !== null;

// What the page starts with: the saved answers, except that the sharing switches start on until they're saved either way
export const startingAnswers = (saved: FollowUpAnswers): FollowUpAnswers => {
    const consent_basic_info = saved.consent_basic_info ?? true;
    return { ...saved, consent_basic_info, consent_ballots: consent_basic_info && (saved.consent_ballots ?? true) };
};

// The server trims text too, and saves empty text as null
const comparable = (value: string | boolean | null) => typeof value === 'string' ? value.trim() || null : value;

const quoteFields = ['quote_text', 'author_name', 'author_title', 'author_photo'] as const;
const isSameQuote = (a: QuoteAnswers, b: QuoteAnswers) => quoteFields.every(field => comparable(a[field]) === comparable(b[field]));

export const findChanges = (form: FollowUpForm, { answers, quotes }: Draft): Changes => {
    const start = startingAnswers(form.answers);
    return {
        answers: Object.fromEntries(Object.entries(answers).filter(([name, value]) => comparable(value) !== comparable(start[name as keyof FollowUpAnswers]))),
        quotes: quotes.filter(draft => {
            const saved = form.quotes.find(quote => quote.quote_id === draft.quote_id);
            return saved ? !isSameQuote(draft, saved) : !isBlankQuote(draft);
        }),
    };
};

// A new quote the same as a saved one was saved after all: its save went through, but the page never heard back
export const dropSaved = (form: FollowUpForm, changes: Changes): Changes => {
    const { answers, quotes } = findChanges(form, { answers: { ...startingAnswers(form.answers), ...changes.answers }, quotes: changes.quotes });
    return { answers, quotes: quotes.filter(quote => quote.quote_id !== null || !form.quotes.some(saved => isSameQuote(saved, quote))) };
};

// Older changes first. This can leave several edits of one quote, and several new quotes.
export const combineChanges = (older: Changes, newer: Changes): Changes => ({
    answers: { ...older.answers, ...newer.answers },
    quotes: [...older.quotes, ...newer.quotes],
});

// Adds older changes to the page, keeping what was changed on it since. The page has room for one edit of each saved
// quote and one new quote, so the rest is left over, as are edits of quotes that were deleted.
export const fillIn = (form: FollowUpForm, draft: Draft, older: Changes): { draft: Draft, leftOver: QuoteDrafts } => {
    const newer = findChanges(form, draft);
    const answers = { ...draft.answers, ...older.answers, ...newer.answers };
    const added: QuoteDrafts = [];
    const leftOver: QuoteDrafts = [];
    for (const quote of [...older.quotes].reverse()) {
        const exists = quote.quote_id === null || form.quotes.some(saved => saved.quote_id === quote.quote_id);
        const isTaken = [...newer.quotes, ...added].some(other => other.quote_id === quote.quote_id);
        (exists && !isTaken ? added : leftOver).unshift(quote);
    }
    return { draft: { answers: { ...answers, consent_ballots: answers.consent_basic_info && answers.consent_ballots }, quotes: [...added, ...newer.quotes] }, leftOver };
};
