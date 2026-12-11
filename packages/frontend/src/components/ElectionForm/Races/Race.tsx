import { useState } from "react"
import Typography from '@mui/material/Typography';
import { Box, Button, capitalize, Chip, Paper, Tooltip } from "@mui/material"
import IconButton from '@mui/material/IconButton'
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import VisibilityIcon from '@mui/icons-material/Visibility';
import DrawIcon from '@mui/icons-material/Draw';
import RaceForm from './RaceForm';
import useElection from '../../ElectionContextProvider';
import { ContentCopy } from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { Race as IRace } from "@equal-vote/star-vote-shared/domain_model/Race";
import { ID_LENGTHS, ID_PREFIXES, makeID } from "@equal-vote/star-vote-shared/utils/makeID";
import { useDeleteAllBallots, useSetCandidateWithdrawn } from "~/hooks/useAPI";
import { Candidate } from "@equal-vote/star-vote-shared/domain_model/Candidate";
import useAuditConfirm from "~/components/Election/Admin/useAuditConfirm";
import useConfirm from "~/components/ConfirmationDialogProvider";

export interface NewRace extends Omit<IRace, 'voting_method'> {
    voting_method: "STAR" | "STAR_PR" | "Approval" | "RankedRobin" | "IRV" | "Plurality" | "STV" | ""
}
interface RaceProps {
    race: IRace
    race_index: number
}

export default function Race({ race, race_index }: RaceProps) {
    const { election, updateElection, refreshElection, enqueueWrite, permissions, t } = useElection()
    const { makeRequest: setCandidateWithdrawn } = useSetCandidateWithdrawn(election.election_id);
    const auditConfirm = useAuditConfirm();
    const { makeRequest: deleteAllBallots } = useDeleteAllBallots(election.election_id);
    const confirm = useConfirm();
    const navigate = useNavigate();
    const [open, setOpen] = useState(false);

    const onSave = async (editedRace) => {
        const updated = await updateElection(election => {
            election.races[race_index] = editedRace
        });
        if (!updated) return false;
        const cleared = await enqueueWrite(() => deleteAllBallots());
        if (!cleared) return false;
        await refreshElection();
        return true;
    }

    const onDuplicate = async () => {
        const race = election.races[race_index];
        const updated = await updateElection(election => {
            election.races.push({
                ...race,
                title: 'Copy Of ' + race.title,
                race_id: makeID(ID_PREFIXES.RACE, ID_LENGTHS.RACE)
            })
        });
        if (!updated) return false;
        const cleared = await enqueueWrite(() => deleteAllBallots());
        if (!cleared) return false;
        await refreshElection();
        return true;
    }

    const onDelete = async () => {
        const confirmed = await confirm({ title: 'Confirm', message: 'Are you sure?' })
        if (!confirmed) return false;
        const updated = await updateElection(election => {
            election.races.splice(race_index, 1)
        });
        if (!updated) return false;
        const cleared = await enqueueWrite(() => deleteAllBallots());
        if (!cleared) return false;
        await refreshElection();
        return true;
    }

    // Once the election is finalized the race can't be edited, but a candidate
    // can still withdraw: they stay on the ballot and are left out of tabulation.
    const onSetWithdrawn = async (candidate: Candidate, withdrawn: boolean) => {
        const audit = await auditConfirm(t(
            withdrawn ? 'audit_confirm.withdraw_candidate' : 'audit_confirm.reinstate_candidate',
            { name: candidate.candidate_name, race_title: race.title, returnObjects: true },
        ));
        if (!audit) return;
        const res = await enqueueWrite(expected_update_date => setCandidateWithdrawn({
            race_id: race.race_id,
            candidate_id: candidate.candidate_id,
            withdrawn,
            expected_update_date,
            ...audit,
        }));
        // this write bypasses updateElection, so fold the new version into the context
        if (res) await refreshElection();
    }
    const canWithdraw = election.state !== 'draft' && (permissions?.includes('canEditElectionState') ?? false);
    const showWithdrawals = canWithdraw || race.candidates.some(c => c.withdrawn);

    return (
        <Paper elevation={4} sx={{ width: '100%'}}>
            <Box sx={{ display: 'flex', bgcolor: 'background.paper', borderRadius: 10, alignItems: 'center' }}>
                <Box sx={{ width: '100%', pl: 2 }}>
                    <Typography variant="h5" component="h5">{`${capitalize(t('race'))} #${race_index+1}: ${race.title}`} </Typography>
                </Box>
                <Box sx={{ flexShrink: 1, p: 1 }}>
                    <Tooltip title='Duplicate'>
                        <IconButton
                            aria-label='Duplicate'
                            onClick={onDuplicate}
                            disabled={election.state !== 'draft'}>
                            <ContentCopy />
                        </IconButton>
                    </Tooltip>
                </Box>
                {race.enable_write_in && (
                    <Box sx={{ flexShrink: 1, p: 1 }}>
                        <Tooltip title='Manage Write-Ins'>
                            <IconButton
                                aria-label={`Manage Write-Ins: ${race.title}`}
                                onClick={() => navigate(`/${election.election_id}/admin/writeins/${race.race_id}`)}>
                                <DrawIcon />
                            </IconButton>
                        </Tooltip>
                    </Box>
                )}
                <Box sx={{ flexShrink: 1, p: 1 }}>
                    <Tooltip title='Edit'>
                        <IconButton
                            aria-label={`Edit Race: ${race.title}`}
                            onClick={() => setOpen(true)}>
                            {election.state === 'draft' ? <EditIcon /> : <VisibilityIcon />}
                        </IconButton>
                    </Tooltip>
                </Box>
                <Box sx={{ flexShrink: 1, p: 1 }}>
                    <Tooltip title='Delete'>
                        <IconButton
                            aria-label={`Delete Race: ${race.title}`}
                            color="error"
                            onClick={onDelete}
                            disabled={election.state !== 'draft'}>
                            <DeleteIcon />
                        </IconButton>
                    </Tooltip>
                </Box>

            </Box>
            {election.state !== 'draft' && showWithdrawals &&
                <Box sx={{ px: 2, pb: 1 }}>
                    {race.candidates.map(candidate => (
                        <Box key={candidate.candidate_id} sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 36 }}>
                            <Typography sx={{ flexGrow: 1, textDecoration: candidate.withdrawn ? 'line-through' : undefined, color: candidate.withdrawn ? 'text.secondary' : undefined }}>
                                {candidate.candidate_name}
                            </Typography>
                            {candidate.withdrawn && <Chip size='small' label={t('admin_home.candidate_withdrawn')} />}
                            {canWithdraw &&
                                <Button
                                    size='small'
                                    aria-label={`${t(candidate.withdrawn ? 'admin_home.reinstate_candidate' : 'admin_home.withdraw_candidate')}: ${candidate.candidate_name}`}
                                    onClick={() => onSetWithdrawn(candidate, !candidate.withdrawn)}>
                                    {t(candidate.withdrawn ? 'admin_home.reinstate_candidate' : 'admin_home.withdraw_candidate')}
                                </Button>
                            }
                        </Box>
                    ))}
                    {canWithdraw &&
                        <Typography variant='body2' sx={{ color: 'text.secondary' }}>{t('admin_home.withdraw_help')}</Typography>
                    }
                </Box>
            }
            <RaceForm
                raceIndex={race_index}
                onConfirm={async (editedRace) => (await onSave(editedRace) && setOpen(false))}
                onCancel={() => setOpen(false)}
                dialogOpen={open}
                styling='Dialog'
            />
        </Paper >
    )
}
