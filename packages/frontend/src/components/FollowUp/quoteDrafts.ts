import { isBlankQuote, QuoteEdit, quoteHasText } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';

// The quotes being written: the saved ones being edited, and at most one new one, whose quote_id is null
export type QuoteDrafts = QuoteEdit[];
export type QuoteId = Uid | null;

export const BLANK_QUOTE: QuoteEdit = { quote_id: null, quote_text: '', author_name: null, author_title: null, author_photo: null };

export const findDraft = (drafts: QuoteDrafts, quote_id: QuoteId) => drafts.find(draft => draft.quote_id === quote_id);

export const removeDraft = (drafts: QuoteDrafts, quote_id: QuoteId) => drafts.filter(draft => draft.quote_id !== quote_id);

// Changing a new quote starts it. An edit of a saved one that was cancelled meanwhile, as while its photo uploads, stays
// cancelled.
export const updateDraft = (drafts: QuoteDrafts, quote_id: QuoteId, changes: Partial<QuoteEdit>): QuoteDrafts => {
    if (quote_id === null && !findDraft(drafts, null)) return [...drafts, { ...BLANK_QUOTE, ...changes }];
    return drafts.map(draft => draft.quote_id === quote_id ? { ...draft, ...changes } : draft);
};

// Can't be saved: a new quote with a name, title or photo but no text, or a saved quote whose text was emptied
export const lacksText = (draft: QuoteEdit) => !quoteHasText(draft) && (draft.quote_id !== null || !isBlankQuote(draft));
