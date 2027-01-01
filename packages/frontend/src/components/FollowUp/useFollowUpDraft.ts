import { useEffect, useState } from 'react';
import { DeleteFollowUpQuoteResponse, FollowUpAnswers, FollowUpForm } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { useGetFollowUp } from '~/hooks/useAPI';
import { Changes, combineChanges, Draft, dropSaved, fillIn, findChanges, hasChanges, isSaved, NO_CHANGES, startingAnswers } from './followUpDraft';
import { QuoteDrafts, removeDraft } from './quoteDrafts';
import { getStorageKey, keepUnsaved, readUnsaved } from './unsavedStorage';

// Loads the form behind a link, and keeps track of what's on the page and which of it isn't saved. Unsaved changes are
// kept in the browser. It saves nothing itself: tell it about a save or a deleted quote with markSaved and markDeleted.
export default function useFollowUpDraft(token: string, linkAnswer?: string) {
    const { errorStatus: loadError, isPending: isLoading, makeRequest: fetchFollowUp } = useGetFollowUp(token);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [form, setForm] = useState<FollowUpForm | null>(null); // as last saved
    const [isUntouched, setIsUntouched] = useState(true); // the page shows only what's saved and the link's answer
    const [isRestored, setIsRestored] = useState(false); // it shows unsaved changes from an earlier visit
    const [older, setOlder] = useState<Changes>(NO_CHANGES); // unsaved changes to answers that someone else has since changed
    const [storageKey, setStorageKey] = useState<string | null>(null);
    const [isKept, setIsKept] = useState(false); // whether the browser stored the unsaved changes

    useEffect(() => {
        const load = async () => {
            const [loaded, key] = await Promise.all([fetchFollowUp(), getStorageKey(token)]);
            if (!loaded) return;
            const unsaved = readUnsaved(key);
            const isCurrent = unsaved?.version === loaded.version;
            const current = isCurrent ? unsaved.current : NO_CHANGES;
            const { draft } = fillIn(loaded, { answers: startingAnswers(loaded.answers), quotes: [] }, current);
            if (linkAnswer === 'yes' || linkAnswer === 'no') draft.answers.show_organization = linkAnswer === 'yes';
            setDraft(draft);
            setForm(loaded);
            setStorageKey(key);
            setIsUntouched(!hasChanges(current));
            setIsRestored(hasChanges(current));
            if (unsaved) setOlder(dropSaved(loaded, isCurrent ? unsaved.older : combineChanges(unsaved.older, unsaved.current)));
        };
        load();
    }, []);

    const isReturning = form !== null && isSaved(form);
    const changes = form && draft ? findChanges(form, draft) : NO_CHANGES;
    // The logo answer is the owner's, so it can also have been saved through the link of another of their elections
    const hasSavedAnswer = isReturning || (form !== null && form.answers.show_organization !== null);
    // With nothing saved to differ from, having come from the email's Yes or No isn't worth a reminder by itself
    const isUnsaved = hasChanges(changes) && (hasSavedAnswer || !isUntouched);

    useEffect(() => {
        if (!form) return;
        const isKept = keepUnsaved(storageKey, { version: form.version, current: isUnsaved ? changes : NO_CHANGES, older });
        setIsKept(isKept);
        // The link's answer has done its work. Without it in the address, a reload shows what was saved or kept, even
        // if that's another answer by now. Following the link again does answer again.
        const isSettled = isUnsaved ? isKept : hasSavedAnswer;
        if (isSettled && window.location.pathname.startsWith(`/follow_up/${token}/`)) {
            window.history.replaceState(window.history.state, '', `/follow_up/${token}`);
        }
    }, [form, draft, older, isUnsaved, storageKey]);

    const change = (changeDraft: (current: Draft) => Draft) => {
        setIsUntouched(false);
        setDraft(changeDraft);
    };
    const update = (changes: Partial<FollowUpAnswers>) => change(current => ({ ...current, answers: { ...current.answers, ...changes } }));
    const updateQuotes = (changeQuotes: (current: QuoteDrafts) => QuoteDrafts) => change(current => ({ ...current, quotes: changeQuotes(current.quotes) }));

    // `sent` is what was on the page when they pressed Save
    const markSaved = (saved: FollowUpForm, sent: Draft) => {
        setForm(saved);
        setDraft(current => ({
            // Anything they changed while it was saving stays, and is unsaved
            answers: { ...startingAnswers(saved.answers), ...findChanges({ ...form, answers: sent.answers }, current).answers },
            // They're in the list of saved quotes now. Nothing can have been typed in them meanwhile: they're disabled.
            quotes: [],
        }));
        setOlder(NO_CHANGES);
        setIsRestored(false);
    };
    // Leaves everything else on the page as it is
    const markDeleted = (quote_id: string, deleted: DeleteFollowUpQuoteResponse) => {
        setForm(current => ({ ...current, ...deleted, quotes: current.quotes.filter(quote => quote.quote_id !== quote_id) }));
        updateQuotes(current => removeDraft(current, quote_id));
    };

    const filledIn = form && draft ? fillIn(form, draft, older) : null;
    const fillInOlder = () => {
        change(() => filledIn.draft);
        setOlder({ answers: {}, quotes: filledIn.leftOver });
        setIsRestored(true);
    };
    const discardOlder = () => setOlder(NO_CHANGES);

    return {
        loadError, isLoading, form, draft, isReturning, isUnsaved, isRestored, isKept,
        update, updateQuotes, markSaved, markDeleted,
        older: {
            exists: hasChanges(older),
            canFillIn: filledIn !== null && (Object.keys(older.answers).length > 0 || older.quotes.length > filledIn.leftOver.length),
            leftOver: filledIn?.leftOver ?? [], // the page has no room for these
            fillIn: fillInOlder,
            discard: discardOlder,
        },
    };
}
