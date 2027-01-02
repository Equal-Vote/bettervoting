import Grid from "@mui/material/Grid";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormControl from "@mui/material/FormControl";
import { FormGroup, FormHelperText, Radio, RadioGroup, Box, capitalize, Typography, ToggleButton, ToggleButtonGroup } from "@mui/material";
import { ElectionSettings as IElectionSettings, TermType } from '@equal-vote/star-vote-shared/domain_model/ElectionSettings';
import { Tip } from '~/components/styles';
import { useSubstitutedTranslation, SwitchSetting, SECONDARY_INDENT } from '~/components/util';
import useElection from '~/components/ElectionContextProvider';
import useOptimisticToggle from "~/hooks/useOptimisticToggle";
import { AdminPageNavigation } from '../Sidebar';
import { useSetPublicResults } from '~/hooks/useAPI';
import DialogTextField from '~/components/DialogTextField';
import useAuditConfirm from './useAuditConfirm';
import useFeatureFlags from '~/components/FeatureFlagContextProvider';
import VoterGroupGrid from './VoterGroupGrid';

type ElectionSwitchSettingProps = {
    settingKey: keyof IElectionSettings;
    disabled?: boolean;
    disabledMessage?: string;
    onToggle?: (newValue: boolean) => Promise<boolean>;
    label?: string;
    availableDuringElection?: boolean;
}

// Defined at module scope (not inside ElectionSettings) so its identity stays
// stable across parent re-renders. If it were inline, every parent render
// would create a new function reference and React would unmount/remount the
// MUI Switch, eating its slide animation.
function ElectionSwitchSetting({ settingKey, disabled, disabledMessage, onToggle: onToggleOverride, label, availableDuringElection=false}: ElectionSwitchSettingProps) {
    const { election, updateElection } = useElection();
    const {t} = useSubstitutedTranslation(election.settings.term_type);
    const defaultOnToggle = async (v: boolean) => !! await updateElection(e => { (e.settings as unknown as Record<string, unknown>)[settingKey] = v; });
    const isDisabled = disabled ?? (election.state !== 'draft' && !availableDuringElection);

    const [localToggled, setLocalToggled] = useOptimisticToggle(!!election.settings[settingKey], onToggleOverride ?? defaultOnToggle);

    return <SwitchSetting
        label={label ?? t(`election_settings.${settingKey}`)}
        toggled={localToggled}
        onToggle={setLocalToggled}
        disabled={isDisabled}
        disabledMessage={disabledMessage}
    />;
}

export default function ElectionSettings() {
    const { election, updateElection, enqueueWrite, refreshElection } = useElection()
    const min_rankings = 3;
    const max_rankings = Number(process.env.REACT_APP_MAX_BALLOT_RANKS) ? Number(process.env.REACT_APP_MAX_BALLOT_RANKS) : 8;
    const default_rankings = Number(process.env.REACT_APP_DEFAULT_BALLOT_RANKS) ? Number(process.env.REACT_APP_DEFAULT_BALLOT_RANKS) : 6;

    const {t} = useSubstitutedTranslation(election.settings.term_type, {min_rankings, max_rankings});

    const { makeRequest: makePublicResultsRequest } = useSetPublicResults(election.election_id)
    const auditConfirm = useAuditConfirm()

    const [publicResults, setPublicResults] = useOptimisticToggle(
        election.settings.public_results ?? false,
        async (v) => {
            // Returning false reverts the switch to its committed value.
            const audit = await auditConfirm(t(v ? 'audit_confirm.preliminary_on' : 'audit_confirm.preliminary_off'));
            if (!audit) return false;
            const res = await enqueueWrite(expected_update_date =>
                makePublicResultsRequest({ public_results: v, expected_update_date, ...audit })
            );
            // updateElection updates the context as a side effect of building its
            // request body, but this write doesn't go through it, so the context
            // would keep the pre-write value until the next GET — leaving this page
            // and coming back would re-mount the switch showing the old setting.
            if (res) await refreshElection();
            return !!res && res.election?.settings?.public_results === v;
        }
    );

    // is_public is a top-level Election column, not an entry in Election.settings, so
    // this can't use ElectionSwitchSetting (which writes into election.settings).
    const [isPublic, setIsPublic] = useOptimisticToggle(
        !!election.is_public,
        async (v) => !!await updateElection(e => { e.is_public = v; })
    );

    // getOpenElections filters on settings.voter_access == 'open' in addition to
    // is_public, so on a voter-list election the flag would have no visible effect.
    const browsable = election.settings.voter_access === 'open';
    const flags = useFeatureFlags();

    // Inclusive [min_rankings, max_rankings] — drives the rank-limit selector below.
    const rankOptions = Array.from({ length: max_rankings - min_rankings + 1 }, (_, i) => min_rankings + i);

    // Two settings only do something for certain voting methods. When no race uses those
    // methods they move to a greyed-out section at the bottom of the page, so nobody
    // wonders what they do to an election they don't apply to.
    const hasRcvRace = election.races.some(race => race.voting_method === 'IRV');
    const hasRankedRace = election.races.some(race => ['IRV', 'STV', 'RankedRobin'].includes(race.voting_method));

    // Both settings are behind feature flags. A choice that was already saved stays visible
    // without the flag. Finalization also writes the default limit on elections that never
    // chose one, so the default doesn't count as a choice.
    const rankLimitValue = election.settings.max_rankings ?? default_rankings;
    const showDraggable = flags.isSet('DRAGGABLE_BALLOT') || !!election.settings.draggable_ballot;
    const showRankLimit = flags.isSet('RANK_LIMIT') || rankLimitValue !== default_rankings;
    const draggableNotUsed = showDraggable && !hasRcvRace;
    const rankLimitNotUsed = showRankLimit && !hasRankedRace;

    // max_rankings is set for every election (defaulting to default_rankings), so there
    // is no toggle in front of it.
    const rankLimit = (
        <Box sx={{ py: 1 }}>
            <Typography component='div' sx={{ fontWeight: 500, mb: 1 }}>
                {t('tips.max_rankings.title')}
                <Tip name='max_rankings' values={{ min_rankings, max_rankings }} />
            </Typography>
            <ToggleButtonGroup
                value={rankLimitValue}
                exclusive
                disabled={election.state !== 'draft' || !hasRankedRace}
                aria-label='Rank Limit'
                // Ignore null: clicking the active button would otherwise deselect
                // it. max_rankings must stay set, so we never let it become undefined.
                onChange={(_, v: number | null) => {
                    if (v !== null) updateElection(e => e.settings.max_rankings = v);
                }}
                sx={{
                    // Indent only the buttons (not the label above) so they read
                    // as nested under the heading.
                    ml: SECONDARY_INDENT,
                    flexWrap: 'wrap',
                    gap: 1,
                    // Detach the grouped border-radius/border-collapse so buttons
                    // render as standalone chips that wrap cleanly on mobile.
                    '& .MuiToggleButtonGroup-grouped': {
                        m: 0,
                        border: '1px solid',
                        borderColor: 'primary.main',
                        borderRadius: 1,
                        // Default ToggleButton text is text.secondary (gray) and
                        // reads as disabled; use the accent color so it looks active.
                        color: 'primary.main',
                        fontWeight: 600,
                        '&.Mui-selected': {
                            backgroundColor: 'primary.main',
                            color: 'primary.contrastText',
                            '&:hover': { backgroundColor: 'primary.dark' },
                        },
                        // Disabled chips (the election has left draft, or no race is ranked)
                        // must still be readable: MUI's own disabled colour is very faint and
                        // drops the border between chips.
                        '&.Mui-disabled': {
                            border: '1px solid',
                            borderColor: 'action.disabled',
                            color: 'text.secondary',
                        },
                        '&.Mui-selected.Mui-disabled': {
                            backgroundColor: 'text.secondary',
                            borderColor: 'text.secondary',
                            color: 'common.white',
                        },
                    },
                }}
            >
                {rankOptions.map((n) => (
                    <ToggleButton
                        key={n}
                        value={n}
                        aria-label={`${n} ranks`}
                        // Snug single-digit chip; 44px tall keeps a mobile touch target.
                        sx={{ minWidth: 40, minHeight: 44, px: 0, py: 0.5 }}
                    >
                        {n}
                    </ToggleButton>
                ))}
            </ToggleButtonGroup>
        </Box>
    );

    return <>
        <Grid size={12} sx={{ m: 0, my: 0, p: 1 }}>
            <FormControl disabled={election.state !== 'draft'} component="fieldset" variant="standard" sx={{width: '100%'}}>
                <FormGroup>
                    <DialogTextField
                        label={t('election_settings.contact_email')}
                        value={election.settings.contact_email ?? ''}
                        disabled={election.state !== 'draft'}
                        type='text'
                        placeholder='support@example.com'
                        emptyDisplay='Click to add a support email for voters'
                        onCommit={async (v) => updateElection(e => e.settings.contact_email = v)}
                        ariaLabel='Contact Email'
                    />

                    <Box sx={{mt: 2, mb: 2}}>
                        <Typography component='span'>
                            {t('wizard.term_question')}
                            <Tip name='polls_vs_elections'/>
                        </Typography>
                        <RadioGroup row sx={{ ml: SECONDARY_INDENT }}>
                            {['poll', 'election'].map( (type, i) =>
                                <FormControlLabel
                                    key={i}
                                    control={<Radio
                                        onChange={() => updateElection(e => e.settings.term_type = type as TermType)}
                                        checked={election.settings.term_type === type}
                                        value={t(`keyword.${type}.election`)}
                                    />}
                                    label={capitalize(t(`keyword.${type}.election`))}
                                />
                            )}
                        </RadioGroup>
                    </Box>

                    <ElectionSwitchSetting settingKey="random_candidate_order" />
                    <ElectionSwitchSetting settingKey="ballot_updates" />
                    <ElectionSwitchSetting settingKey="require_instruction_confirmation" />
                    {showDraggable && hasRcvRace && <ElectionSwitchSetting settingKey="draggable_ballot" />}
                    {/* Note: this can't use ElectionSwitchSetting because we need to use the results from makePublicResultsRequest as the source of truth */}
                    <SwitchSetting
                        label={election.state === 'closed' || election.state === 'archived' ? t('election_settings.public_results') : t('election_settings.preliminary_results')}
                        toggled={publicResults}
                        onToggle={setPublicResults}
                    />
                    {/* Also can't use ElectionSwitchSetting — is_public lives on the
                        election, not on election.settings. */}
                    <SwitchSetting
                        label={t('election_settings.is_public')}
                        toggled={isPublic}
                        onToggle={setIsPublic}
                        disabled={election.state !== 'draft' || !browsable}
                        disabledMessage={browsable ? undefined : t('disabled_msgs.is_public_when_voter_list')}
                    />
                    {showRankLimit && hasRankedRace && rankLimit}
                    {flags.isSet('PRECINCTS') && (
                        <Box sx={{ py: 0.5 }}>
                            {/* Voter groups are assigned per row of the voter list, so they
                                mean nothing on an election anyone with the link can vote in. */}
                            <ElectionSwitchSetting
                                settingKey="voter_groups_enabled"
                                label={t('election_settings.voter_groups')}
                                disabled={election.state !== 'draft' || browsable}
                                disabledMessage={browsable ? t('disabled_msgs.voter_groups_when_open') : undefined}
                            />
                            {election.settings.voter_groups_enabled && !browsable && (
                                <Box sx={{ ml: SECONDARY_INDENT }}><VoterGroupGrid /></Box>
                            )}
                        </Box>
                    )}
                    {(draggableNotUsed || rankLimitNotUsed) && (
                        <Box
                            role='group'
                            aria-label={t('election_settings.not_used.title')}
                            sx={{ mt: 3, p: 2, borderRadius: 1, backgroundColor: 'action.hover', color: 'text.secondary' }}
                        >
                            <Typography component='div' sx={{ fontWeight: 600 }}>
                                {t('election_settings.not_used.title')}
                            </Typography>
                            <Typography variant='body2' sx={{ mb: 1 }}>
                                {t('election_settings.not_used.description')}
                            </Typography>
                            {draggableNotUsed && (
                                <ElectionSwitchSetting
                                    settingKey="draggable_ballot"
                                    disabled
                                    disabledMessage={t('election_settings.not_used.draggable_ballot')}
                                />
                            )}
                            {rankLimitNotUsed && <>
                                {rankLimit}
                                <FormHelperText sx={{ mt: 0, ml: SECONDARY_INDENT, fontStyle: 'italic' }}>
                                    {t('election_settings.not_used.max_rankings')}
                                </FormHelperText>
                            </>}
                        </Box>
                    )}
                </FormGroup>
            </FormControl>
        </Grid>

        <AdminPageNavigation />
    </>
}
