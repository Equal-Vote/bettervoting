import { ReactNode, useEffect, useState } from 'react';
import { Alert, Box, CircularProgress, FormControlLabel, Radio, RadioGroup, TextField, Typography } from '@mui/material';
import { useParams } from 'react-router';
import { FollowUpAnswers, FollowUpForm as FollowUpFormData } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { useDeleteFollowUpQuote, useGetFollowUp, useSaveFollowUp } from '~/hooks/useAPI';
import { PrimaryButton } from '../styles';
import useSnackbar from '../SnackbarContext';
import { SECONDARY_INDENT, SwitchSetting, useSubstitutedTranslation } from '../util';
import { convertLogo } from './convertLogo';
import { convertPhoto } from './convertPhoto';
import ImageCircle from './ImageCircle';
import { lacksText, QuoteDrafts, QuoteId, removeDraft, updateDraft } from './quoteDrafts';
import QuoteSection, { focusQuote } from './QuoteSection';
import Section, { Note } from './Section';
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

// What the page starts with: the saved answers, except that the sharing switches start on until they're saved
// either way, and the link itself can answer the first question.
const startingAnswers = (saved: FollowUpAnswers, linkAnswer?: string): FollowUpAnswers => {
    const consent_basic_info = saved.consent_basic_info ?? true;
    return {
        ...saved,
        consent_basic_info,
        consent_ballots: consent_basic_info && (saved.consent_ballots ?? true),
        show_organization: linkAnswer === 'yes' ? true : linkAnswer === 'no' ? false : saved.show_organization,
    };
};

type ImageId = 'logo' | QuoteId; // a quote's id stands for its photo

// Everything on the page that isn't saved yet. Plain data, so that all of it can be stored.
interface Draft {
    answers: FollowUpAnswers;
    quotes: QuoteDrafts;
}

function FollowUpForm({ token, linkAnswer }: { token: string; linkAnswer?: string }) {
    const { t } = useSubstitutedTranslation();
    const { setSnack } = useSnackbar();
    const { errorStatus: loadError, isPending: isLoading, makeRequest: fetchFollowUp } = useGetFollowUp(token);
    const { errorStatus: saveError, isPending: isSaving, makeRequest: saveFollowUp } = useSaveFollowUp(token, t('follow_up.saved'));
    const { isPending: isDeleting, makeRequest: deleteFollowUpQuote } = useDeleteFollowUpQuote(token, t('follow_up.quote.deleted'));
    const [draft, setDraft] = useState<Draft | null>(null);
    const [form, setForm] = useState<FollowUpFormData | null>(null); // as last saved
    const [uploads, setUploads] = useState<ImageId[]>([]); // in progress
    const [showLacksText, setShowLacksText] = useState(false); // since they tried to save a quote without its text

    useEffect(() => {
        const load = async () => {
            const loaded = await fetchFollowUp();
            if (!loaded) return;
            setDraft({ answers: startingAnswers(loaded.answers, linkAnswer), quotes: [] });
            setForm(loaded);
        };
        load();
    }, []);

    if (loadError === 404) return <Message title={t('follow_up.not_found_title')}>{t('follow_up.not_found')}</Message>;
    if (loadError === 410) return <Message title={t('follow_up.deleted_title')}>{t('follow_up.deleted')}</Message>;
    if (loadError === 429) return <Message title={t('follow_up.too_many_title')}>{t('follow_up.too_many')}</Message>;
    if (!draft || !form) return isLoading ? <CircularProgress /> : <></>;

    const { answers, quotes } = draft;
    const update = (changes: Partial<FollowUpAnswers>) => setDraft(current => ({ ...current, answers: { ...current.answers, ...changes } }));
    const updateQuotes = (change: (current: QuoteDrafts) => QuoteDrafts) => setDraft(current => ({ ...current, quotes: change(current.quotes) }));
    const save = async () => {
        const quoteLackingText = quotes.find(lacksText);
        setShowLacksText(quoteLackingText !== undefined);
        if (quoteLackingText) return focusQuote(quoteLackingText.quote_id);

        const saved = await saveFollowUp({ answers, quotes, expected_version: form.version });
        // If it fails, what's on screen stays as they typed it
        if (!saved) return;
        setForm(saved);
        // They're in the list of saved quotes now. Nothing can have been typed in them meanwhile: they're disabled.
        updateQuotes(() => []);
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
                <Typography variant='h4' component='h1'>{t('follow_up.heading')}</Typography>
                <Typography>{t('follow_up.intro')}</Typography>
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
                {saveError === 409 && <Alert severity='warning'>{t('follow_up.conflict')}</Alert>}
                {saveError === 410 && <Alert severity='warning'>{t('follow_up.deleted_title')}. {t('follow_up.deleted')}</Alert>}
                {saveError === 404 && <Alert severity='warning'>{t('follow_up.not_found_title')}. {t('follow_up.not_found')}</Alert>}
                {saveError === 429 && <Alert severity='warning'>{t('follow_up.too_many_save')}</Alert>}
                <PrimaryButton sx={{ px: 5 }} disabled={isSaving || isDeleting || uploads.length > 0} onClick={save}>{t('follow_up.save')}</PrimaryButton>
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
