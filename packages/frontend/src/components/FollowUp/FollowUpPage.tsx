import { ReactNode, useEffect, useRef, useState } from 'react';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import { Alert, Box, Button, CircularProgress, FormControlLabel, Radio, RadioGroup, TextField, Typography } from '@mui/material';
import { useParams } from 'react-router';
import { FollowUpAnswers, FollowUpForm as FollowUpFormData } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { useDeleteFollowUpQuote, useGetFollowUp, useSaveFollowUp } from '~/hooks/useAPI';
import { PrimaryButton } from '../styles';
import useSnackbar from '../SnackbarContext';
import { SECONDARY_INDENT, SwitchSetting, useSubstitutedTranslation } from '../util';
import { convertLogo } from './convertLogo';
import { convertPhoto } from './convertPhoto';
import ImageCircle from './ImageCircle';
import { Changes, combineChanges, Draft, dropSaved, fillIn, findChanges, hasChanges, isSaved, noChanges, startingAnswers } from './followUpDraft';
import { lacksText, QuoteDrafts, QuoteId, removeDraft, updateDraft } from './quoteDrafts';
import QuoteSection, { focusQuote } from './QuoteSection';
import Section, { Note } from './Section';
import { getStorageKey, keepUnsaved, readUnsaved } from './unsavedStorage';
import { uploadFollowUpImage } from './uploadFollowUpImage';

const YesNo = ({ label, value, onChange }: { label: string; value: boolean | null; onChange: (value: boolean) => void }) => {
    const { t } = useSubstitutedTranslation();
    return (
        <RadioGroup row aria-label={label} value={value === null ? '' : value ? 'yes' : 'no'} onChange={e => onChange(e.target.value === 'yes')}>
            <FormControlLabel value='yes' control={<Radio />} label={t('follow_up.yes')} />
            <FormControlLabel value='no' control={<Radio />} label={t('follow_up.no')} />
        </RadioGroup>
    );
};

const Message = ({ title, children }: { title: string; children: ReactNode }) => (
    <Box>
        <Typography variant='h4' component='h1' gutterBottom>{title}</Typography>
        <Typography>{children}</Typography>
    </Box>
);

const SavedMark = ({ children }: { children: ReactNode }) => (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: '#2e6b1f', fontSize: 15, fontWeight: 600 }}>
        <CheckCircleIcon sx={{ fontSize: 19 }} />{children}
    </Box>
);

// Links open in a new tab so nobody loses what they've typed
const newWindow = { newWindow: true };

interface SectionProps {
    form: FollowUpFormData; // as last saved
    answers: FollowUpAnswers; // as on screen
    update: (changes: Partial<FollowUpAnswers>) => void;
}

interface LogoSectionProps extends SectionProps {
    isUploading: boolean;
    onPickLogo: (file: File) => void;
}

const LogoSection = ({ form, answers, update, isUploading, onPickLogo }: LogoSectionProps) => {
    const { t } = useSubstitutedTranslation();
    return (
        <Section title={t('follow_up.logo.title')}>
            <Note>{t('follow_up.logo.note')}</Note>
            <YesNo label={t('follow_up.logo.title')} value={answers.show_organization} onChange={show_organization => update({ show_organization })} />
            {answers.show_organization && (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <ImageCircle
                        value={answers.logo} isUploading={isUploading}
                        addLabel={t('follow_up.logo.add')} replaceLabel={t('follow_up.logo.replace')}
                        removeLabel={t('follow_up.logo.remove')} alt={t('follow_up.logo.alt')}
                        onPick={onPickLogo} onRemove={() => update({ logo: null })}
                    />
                    <TextField
                        fullWidth label={t('follow_up.logo.organization_name')}
                        value={answers.organization_name ?? ''} onChange={e => update({ organization_name: e.target.value })}
                    />
                </Box>
            )}
            {form.answers.show_organization && answers.show_organization === false &&
                <Note>{t(form.has_quotes ? 'follow_up.logo.coming_down_with_quotes' : 'follow_up.logo.coming_down')}</Note>}
        </Section>
    );
};

// The settings page switch, but on the left with its label right beside it
const switchOnLeft = {
    '& .MuiFormControlLabel-root': { width: 'auto', flexDirection: 'row', justifyContent: 'flex-start', gap: 1.5, py: 0 },
    '& .MuiFormControlLabel-label': { fontWeight: 600 },
};
const underSwitchLabel = { ml: '54px' }; // the switch's 42px and the 12px gap

const ShareSection = ({ form, answers, update }: SectionProps) => {
    const { t } = useSubstitutedTranslation();
    return (
        <Section title={t('follow_up.share.title')}>
            <Typography>{t('follow_up.share.why', newWindow)}</Typography>
            {/* skipProcessing: a title could contain what we use for links in our own text */}
            <Note>{t('follow_up.share.what', { title: form.election_title, skipProcessing: true })}</Note>
            {!form.results_are_public && <Note sx={{ fontWeight: 600 }}>{t('follow_up.share.private_results')}</Note>}
            <Box sx={{ ...switchOnLeft, mt: 1 }}>
                <SwitchSetting
                    label={t('follow_up.share.basic_info')} toggled={answers.consent_basic_info}
                    onToggle={on => update(on ? { consent_basic_info: true } : { consent_basic_info: false, consent_ballots: false })}
                />
                <Note sx={underSwitchLabel}>{t('follow_up.share.basic_info_note')}</Note>
                <Box sx={{ ml: SECONDARY_INDENT, mt: 2 }}>
                    <SwitchSetting
                        label={t('follow_up.share.ballots')} toggled={answers.consent_ballots} disabled={!answers.consent_basic_info}
                        onToggle={consent_ballots => update({ consent_ballots })}
                    />
                    <Note sx={underSwitchLabel}>{t('follow_up.share.ballots_note')}</Note>
                </Box>
            </Box>
        </Section>
    );
};

interface OlderChangesProps {
    canFillIn: boolean;
    leftOver: QuoteDrafts;
    onFillIn: () => void;
    onDiscard: () => void;
}

// What they hadn't saved when someone else did
const OlderChanges = ({ canFillIn, leftOver, onFillIn, onDiscard }: OlderChangesProps) => {
    const { t } = useSubstitutedTranslation();
    return (
        <Alert severity='warning'>
            {canFillIn && <Box>{t('follow_up.older.notice')}</Box>}
            {leftOver.length > 0 && <Box sx={{ mt: canFillIn ? 1 : 0 }}>
                {t('follow_up.older.left_over')}
                {leftOver.map((quote, i) => (
                    <Box key={i} sx={{ mt: 0.5, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
                        “{quote.quote_text}” {[quote.author_name, quote.author_title].filter(Boolean).join(', ')}
                    </Box>
                ))}
            </Box>}
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
                {canFillIn && <Button size='small' variant='outlined' color='inherit' sx={{ textTransform: 'none' }} onClick={onFillIn}>{t('follow_up.older.fill_in')}</Button>}
                <Button size='small' color='inherit' sx={{ textTransform: 'none' }} onClick={onDiscard}>{t('follow_up.older.discard')}</Button>
            </Box>
        </Alert>
    );
};

type ImageId = 'logo' | QuoteId; // a quote's id stands for its photo

function FollowUpForm({ token, linkAnswer }: { token: string; linkAnswer?: string }) {
    const { t } = useSubstitutedTranslation();
    const { setSnack } = useSnackbar();
    const { errorStatus: loadError, isPending: isLoading, makeRequest: fetchFollowUp } = useGetFollowUp(token);
    const { errorStatus: saveError, isPending: isSaving, makeRequest: saveFollowUp } = useSaveFollowUp(token);
    const { isPending: isDeleting, makeRequest: deleteFollowUpQuote } = useDeleteFollowUpQuote(token, t('follow_up.quote.deleted'));
    const [draft, setDraft] = useState<Draft | null>(null);
    const [form, setForm] = useState<FollowUpFormData | null>(null); // as last saved
    const [uploads, setUploads] = useState<ImageId[]>([]); // in progress
    const [isUntouched, setIsUntouched] = useState(true); // the page shows only what's saved and the link's answer
    const [isRestored, setIsRestored] = useState(false); // it shows unsaved changes from an earlier visit
    const [older, setOlder] = useState<Changes>(noChanges); // unsaved changes to answers that someone else has since changed
    const [storageKey, setStorageKey] = useState<string | null>(null);
    const [isKept, setIsKept] = useState(false); // whether the browser stored the unsaved changes
    const headingRef = useRef<HTMLHeadingElement>(null);
    const [showLacksText, setShowLacksText] = useState(false); // since they tried to save a quote without its text

    useEffect(() => {
        const load = async () => {
            const [loaded, key] = await Promise.all([fetchFollowUp(), getStorageKey(token)]);
            if (!loaded) return;
            const unsaved = readUnsaved(key);
            const isCurrent = unsaved?.version === loaded.version;
            const current = isCurrent ? unsaved.current : noChanges;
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
    const changes = form && draft ? findChanges(form, draft) : noChanges;
    // The logo answer is the owner's, so it can also have been saved through the link of another of their elections
    const hasSavedAnswer = isReturning || (form !== null && form.answers.show_organization !== null);
    // With nothing saved to differ from, having come from the email's Yes or No isn't worth a reminder by itself
    const isUnsaved = hasChanges(changes) && (hasSavedAnswer || !isUntouched);

    useEffect(() => {
        if (!form) return;
        const isKept = keepUnsaved(storageKey, { version: form.version, current: isUnsaved ? changes : noChanges, older });
        setIsKept(isKept);
        // The link's answer has done its work. Without it in the address, a reload shows what was saved or kept, even
        // if that's another answer by now. Following the link again does answer again.
        const isSettled = isUnsaved ? isKept : hasSavedAnswer;
        if (isSettled && window.location.pathname.startsWith(`/follow_up/${token}/`)) {
            window.history.replaceState(window.history.state, '', `/follow_up/${token}`);
        }
    }, [form, draft, older, isUnsaved, storageKey]);

    if (loadError === 404) return <Message title={t('follow_up.not_found_title')}>{t('follow_up.not_found')}</Message>;
    if (loadError === 410) return <Message title={t('follow_up.deleted_title')}>{t('follow_up.deleted')}</Message>;
    if (loadError === 429) return <Message title={t('follow_up.too_many_title')}>{t('follow_up.too_many')}</Message>;
    if (!draft || !form) return isLoading ? <CircularProgress /> : <></>;

    const { answers, quotes } = draft;
    const isUpToDate = isReturning && !isUnsaved && !hasChanges(older) && uploads.length === 0;

    const change = (changeDraft: (current: Draft) => Draft) => {
        setIsUntouched(false);
        setDraft(changeDraft);
    };
    const update = (changes: Partial<FollowUpAnswers>) => change(current => ({ ...current, answers: { ...current.answers, ...changes } }));
    const updateQuotes = (changeQuotes: (current: QuoteDrafts) => QuoteDrafts) => change(current => ({ ...current, quotes: changeQuotes(current.quotes) }));
    const goToTop = () => {
        headingRef.current.focus({ preventScroll: true });
        window.scrollTo(0, 0);
    };
    const save = async () => {
        const quoteLackingText = quotes.find(lacksText);
        setShowLacksText(quoteLackingText !== undefined);
        if (quoteLackingText) return focusQuote(quoteLackingText.quote_id);

        const saved = await saveFollowUp({ answers, quotes, expected_version: form.version });
        // If it fails, what's on screen stays as they typed it
        if (!saved) return;
        setForm(saved);
        setDraft(current => ({
            // Anything they changed while it was saving stays, and is unsaved
            answers: { ...startingAnswers(saved.answers), ...findChanges({ ...form, answers }, current).answers },
            // They're in the list of saved quotes now. Nothing can have been typed in them meanwhile: they're disabled.
            quotes: [],
        }));
        setSnack(current => ({ ...current, open: false })); // It may still show an error from an earlier try
        setOlder(noChanges);
        setIsRestored(false);
        goToTop();
    };
    const filledIn = fillIn(form, draft, older);
    const addOlder = () => {
        change(() => filledIn.draft);
        setOlder({ answers: {}, quotes: filledIn.leftOver });
        setIsRestored(true);
        goToTop();
    };
    const discardOlder = () => {
        setOlder(noChanges);
        goToTop();
    };
    // Saves nothing else on the page, and leaves it as it is
    const deleteQuote = async (quote_id: string) => {
        const deleted = await deleteFollowUpQuote({ quote_id, expected_version: form.version });
        if (!deleted) return;
        setForm(current => ({ ...current, ...deleted, quotes: current.quotes.filter(quote => quote.quote_id !== quote_id) }));
        updateQuotes(current => removeDraft(current, quote_id));
    };
    const uploadImage = async (id: ImageId, file: File, convert: (file: File) => Promise<Blob>, onUploaded: (url: string) => void) => {
        const showError = (message: string) => setSnack({ message, severity: 'error', open: true, autoHideDuration: null });
        setUploads(current => [...current, id]);
        const image = await convert(file).catch(() => null);
        if (image) {
            try {
                onUploaded(await uploadFollowUpImage(token, image));
            } catch (err) {
                showError(err.message || t('follow_up.image_upload_failed'));
            }
        } else {
            showError(t('follow_up.image_unreadable'));
        }
        setUploads(current => current.filter(upload => upload !== id));
    };
    const uploadLogo = (file: File) => uploadImage('logo', file, convertLogo, logo => update({ logo }));
    const uploadPhoto = (quote_id: QuoteId, file: File) =>
        uploadImage(quote_id, file, convertPhoto, author_photo => updateQuotes(current => updateDraft(current, quote_id, { author_photo })));

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                {/* Focused after saving, so that a screen reader and the keyboard continue from the top too */}
                <Typography variant='h4' component='h1' ref={headingRef} tabIndex={-1} sx={{ outline: 'none' }}>
                    {t(isReturning ? 'follow_up.heading_saved' : 'follow_up.heading')}
                </Typography>
                {/* Always there, because a screen reader only announces what changes inside it. Empty, it only takes back the gap. */}
                <Box role='status' sx={{ '&:empty': { mt: -1 } }}>{isUpToDate && <SavedMark>{t('follow_up.saved')}</SavedMark>}</Box>
                <Typography>{t(isReturning ? 'follow_up.intro_saved' : 'follow_up.intro')}</Typography>
                {isRestored && isUnsaved && <Alert severity='warning'>{t('follow_up.restored')}</Alert>}
                {hasChanges(older) && <OlderChanges
                    canFillIn={Object.keys(older.answers).length > 0 || older.quotes.length > filledIn.leftOver.length}
                    leftOver={filledIn.leftOver} onFillIn={addOlder} onDiscard={discardOlder}
                />}
            </Box>

            <LogoSection form={form} answers={answers} update={update} isUploading={uploads.includes('logo')} onPickLogo={uploadLogo} />
            <ShareSection form={form} answers={answers} update={update} />
            <QuoteSection
                saved={form.quotes} drafts={quotes} updateDrafts={updateQuotes} showLacksText={showLacksText}
                isUploading={quote_id => uploads.includes(quote_id)} onPickPhoto={uploadPhoto}
                onDelete={deleteQuote} disabled={isSaving || isDeleting}
            />

            <Section title={t('follow_up.case_study.title')}>
                <Typography>{t('follow_up.case_study.why')}</Typography>
                <Note>{t('follow_up.case_study.note', newWindow)}</Note>
                <YesNo label={t('follow_up.case_study.title')} value={answers.case_study_interest} onChange={case_study_interest => update({ case_study_interest })} />
            </Section>

            <Section title={t('follow_up.feedback.title')}>
                <TextField
                    multiline minRows={2} fullWidth
                    value={answers.private_feedback ?? ''}
                    onChange={e => update({ private_feedback: e.target.value })}
                    slotProps={{ htmlInput: { 'aria-label': t('follow_up.feedback.title') } }}
                />
                <Note>{t('follow_up.feedback.note')}</Note>
            </Section>

            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
                {saveError === 409 && <Alert severity='warning'>{t(isKept ? 'follow_up.conflict_kept' : 'follow_up.conflict')}</Alert>}
                {saveError === 410 && <Alert severity='warning'>{t('follow_up.deleted_title')}. {t('follow_up.deleted')}</Alert>}
                {saveError === 404 && <Alert severity='warning'>{t('follow_up.not_found_title')}. {t('follow_up.not_found')}</Alert>}
                {saveError === 429 && <Alert severity='warning'>{t('follow_up.too_many_save')}</Alert>}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <PrimaryButton sx={{ px: 5 }} disabled={isSaving || isDeleting || uploads.length > 0} onClick={save}>{t('follow_up.save')}</PrimaryButton>
                    <Typography role='status' sx={{ color: '#8a4b00', fontWeight: 600, '&:empty': { ml: -2 } }}>{isUnsaved && t('follow_up.unsaved')}</Typography>
                    {isUpToDate && <SavedMark>{t('follow_up.saved_short')}</SavedMark>}
                </Box>
            </Box>
        </Box>
    );
}

export default function FollowUpPage() {
    const { token, answer } = useParams();
    return (
        // 640px and the padding on both sides
        <Box sx={{ width: '100%', maxWidth: 672, mx: 'auto', px: 2, py: 5, '& a': { color: 'primary.main' } }}>
            {/* key: a different link starts over with its own answers */}
            <FollowUpForm key={token} token={token} linkAnswer={answer} />
        </Box>
    );
}
