import { ReactNode, useEffect, useState } from 'react';
import { Alert, Box, CircularProgress, FormControlLabel, Radio, RadioGroup, TextField, Typography } from '@mui/material';
import { useParams } from 'react-router';
import { FollowUpAnswers, FollowUpForm as FollowUpFormData } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { useGetFollowUp, useSaveFollowUp } from '~/hooks/useAPI';
import { PrimaryButton } from '../styles';
import useSnackbar from '../SnackbarContext';
import { SECONDARY_INDENT, SwitchSetting, useSubstitutedTranslation } from '../util';
import { convertLogo } from './convertLogo';
import ImageCircle from './ImageCircle';
import { uploadFollowUpImage } from './uploadFollowUpImage';

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
    <Box component='section' sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        <Typography component='h2' sx={{ fontSize: 20, fontWeight: 700, lineHeight: 1.3 }}>{title}</Typography>
        {children}
    </Box>
);

const Note = ({ children, sx = {} }: { children: ReactNode; sx?: object }) => <Typography sx={{ fontSize: 15, color: 'text.secondary', ...sx }}>{children}</Typography>;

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
                        addLabel={t('follow_up.logo.add')} replaceLabel={t('follow_up.logo.replace')} alt={t('follow_up.logo.alt')}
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

function FollowUpForm({ token, linkAnswer }: { token: string; linkAnswer?: string }) {
    const { t } = useSubstitutedTranslation();
    const { setSnack } = useSnackbar();
    const { errorStatus: loadError, isPending: isLoading, makeRequest: fetchFollowUp } = useGetFollowUp(token);
    const { errorStatus: saveError, isPending: isSaving, makeRequest: saveFollowUp } = useSaveFollowUp(token, t('follow_up.saved'));
    const [answers, setAnswers] = useState<FollowUpAnswers | null>(null);
    const [form, setForm] = useState<FollowUpFormData | null>(null); // as last saved
    const [isUploading, setIsUploading] = useState(false);

    useEffect(() => {
        const load = async () => {
            const loaded = await fetchFollowUp();
            if (!loaded) return;
            setAnswers(startingAnswers(loaded.answers, linkAnswer));
            setForm(loaded);
        };
        load();
    }, []);

    if (loadError === 404) return <Message title={t('follow_up.not_found_title')}>{t('follow_up.not_found')}</Message>;
    if (loadError === 410) return <Message title={t('follow_up.deleted_title')}>{t('follow_up.deleted')}</Message>;
    if (loadError === 429) return <Message title={t('follow_up.too_many_title')}>{t('follow_up.too_many')}</Message>;
    if (!answers || !form) return isLoading ? <CircularProgress /> : <></>;

    const update = (changes: Partial<FollowUpAnswers>) => setAnswers(current => ({ ...current, ...changes }));
    const save = async () => {
        const saved = await saveFollowUp({ answers, expected_version: form.version });
        // Whatever happens, what's on screen stays as they typed it
        if (saved) setForm(saved);
    };
    const uploadLogo = async (file: File) => {
        const showError = (message: string) => setSnack({ message, severity: 'error', open: true, autoHideDuration: null });
        setIsUploading(true);
        const image = await convertLogo(file).catch(() => null);
        if (image) {
            try {
                update({ logo: await uploadFollowUpImage(token, image) });
            } catch (err) {
                showError(err.message || t('follow_up.image_upload_failed'));
            }
        } else {
            showError(t('follow_up.image_unreadable'));
        }
        setIsUploading(false);
    };

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <Typography variant='h4' component='h1'>{t('follow_up.heading')}</Typography>
                <Typography>{t('follow_up.intro')}</Typography>
            </Box>

            <LogoSection form={form} answers={answers} update={update} isUploading={isUploading} onPickLogo={uploadLogo} />
            <ShareSection form={form} answers={answers} update={update} />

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
                <PrimaryButton sx={{ px: 5 }} disabled={isSaving || isUploading} onClick={save}>{t('follow_up.save')}</PrimaryButton>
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
