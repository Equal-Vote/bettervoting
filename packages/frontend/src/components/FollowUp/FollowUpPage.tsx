import { ReactNode, useEffect, useState } from 'react';
import { Alert, Box, CircularProgress, FormControlLabel, Radio, RadioGroup, TextField, Typography } from '@mui/material';
import { useParams } from 'react-router';
import { FollowUpAnswers } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { useGetFollowUp, useSaveFollowUp } from '~/hooks/useAPI';
import { PrimaryButton } from '../styles';
import { useSubstitutedTranslation } from '../util';

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
    <Box component='section' sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        <Typography component='h2' sx={{ fontSize: 20, fontWeight: 700, lineHeight: 1.3 }}>{title}</Typography>
        {children}
    </Box>
);

const Note = ({ children }: { children: ReactNode }) => <Typography sx={{ fontSize: 15, color: 'text.secondary' }}>{children}</Typography>;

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

function FollowUpForm({ token }: { token: string }) {
    const { t } = useSubstitutedTranslation();
    const { errorStatus: loadError, isPending: isLoading, makeRequest: fetchFollowUp } = useGetFollowUp(token);
    const { errorStatus: saveError, isPending: isSaving, makeRequest: saveFollowUp } = useSaveFollowUp(token, t('follow_up.saved'));
    const [answers, setAnswers] = useState<FollowUpAnswers | null>(null);
    const [version, setVersion] = useState('');

    useEffect(() => {
        const load = async () => {
            const form = await fetchFollowUp();
            if (!form) return;
            setAnswers(form.answers);
            setVersion(form.version);
        };
        load();
    }, []);

    if (loadError === 404) return <Message title={t('follow_up.not_found_title')}>{t('follow_up.not_found')}</Message>;
    if (loadError === 410) return <Message title={t('follow_up.deleted_title')}>{t('follow_up.deleted')}</Message>;
    if (loadError === 429) return <Message title={t('follow_up.too_many_title')}>{t('follow_up.too_many')}</Message>;
    if (!answers) return isLoading ? <CircularProgress /> : <></>;

    const update = (changes: Partial<FollowUpAnswers>) => setAnswers(current => ({ ...current, ...changes }));
    const save = async () => {
        const form = await saveFollowUp({ answers, expected_version: version });
        // Whatever happens, what's on screen stays as they typed it
        if (form) setVersion(form.version);
    };

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <Typography variant='h4' component='h1'>{t('follow_up.heading')}</Typography>
                <Typography>{t('follow_up.intro')}</Typography>
            </Box>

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
                <PrimaryButton sx={{ px: 5 }} disabled={isSaving} onClick={save}>{t('follow_up.save')}</PrimaryButton>
            </Box>
        </Box>
    );
}

export default function FollowUpPage() {
    const { token } = useParams();
    return (
        <Box sx={{ width: '100%', maxWidth: 640, mx: 'auto', px: 2, py: 5 }}>
            {/* key: a different link starts over with its own answers */}
            <FollowUpForm key={token} token={token} />
        </Box>
    );
}
