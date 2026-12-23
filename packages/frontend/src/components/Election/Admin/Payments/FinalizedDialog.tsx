import { Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from '@mui/material';
import { formatCount } from '@equal-vote/star-vote-shared/utils/numberFormat';
import useElection from '~/components/ElectionContextProvider';
import { PrimaryButton, SecondaryButton } from '~/components/styles';
import { electionTermTitle } from './paymentsUtils';

interface FinalizedDialogProps {
    open: boolean;
    paid: boolean; // finalized right after paying: confirm the payment and the new voter limit
    canInvite: boolean; // offer to email the voters now
    onClose: () => void;
    onInvite: () => void;
}

// Shown once the election is finalized, whether or not it was paid for
export default function FinalizedDialog({ open, paid, canInvite, onClose, onInvite }: FinalizedDialogProps) {
    const { election, entitlements } = useElection();
    const term = electionTermTitle(election.settings).toLowerCase();
    return <Dialog open={open} onClose={onClose} fullWidth>
        <DialogTitle>🎉 Your {term} is finalized!</DialogTitle>
        <DialogContent>
            {paid && entitlements &&
                <DialogContentText sx={{ mb: 1 }}>
                    Payment received. Your voter limit is now {formatCount(entitlements.voter_limit)}.
                </DialogContentText>
            }
            {canInvite
                ? <DialogContentText>Would you like to email your voters now? You can also send emails from Manage Voters at any time.</DialogContentText>
                : <DialogContentText>You can share it and manage it from here.</DialogContentText>
            }
        </DialogContent>
        <DialogActions>
            {canInvite
                ? <>
                    <SecondaryButton type='button' fullWidth={false} onClick={onClose}>Not now</SecondaryButton>
                    <PrimaryButton type='button' fullWidth={false} onClick={onInvite}>Email my voters</PrimaryButton>
                </>
                : <PrimaryButton type='button' fullWidth={false} onClick={onClose}>Done</PrimaryButton>
            }
        </DialogActions>
    </Dialog>;
}
