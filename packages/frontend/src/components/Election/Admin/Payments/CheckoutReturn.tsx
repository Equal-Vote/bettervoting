import { useEffect } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Box, CircularProgress, Link, Typography } from '@mui/material';
import useElection from '~/components/ElectionContextProvider';
import useSnackbar from '~/components/SnackbarContext';
import {
    CHECKOUT_CANCEL_PARAM,
    CHECKOUT_SESSION_PARAM,
    PAYMENT_RECEIVED_PARAM,
    clearExpectedEntitlements,
} from './paymentsUtils';
import { useCheckoutConfirmation } from './useCheckoutConfirmation';

// Where the admin lands back from Stripe (/:id/admin). The election's state says where the payment came from:
// a draft was paying to Finalize, so it goes straight on to Publish & Share, which confirms and finalizes in place.
// Anything else was paying for an over-limit upload, confirmed here before reopening Add Voters.
export default function CheckoutReturn() {
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const { election } = useElection();
    const { setSnack } = useSnackbar();

    const electionId = election.election_id;
    const adminPath = `/${electionId}/admin`;
    const fromFinalize = election.state === 'draft';
    const cancelled = params.get(CHECKOUT_CANCEL_PARAM) === 'cancelled';
    const sessionId = params.get(CHECKOUT_SESSION_PARAM);

    useEffect(() => {
        if (cancelled) {
            // Back where they came from, with nothing changed, and told so
            clearExpectedEntitlements(electionId);
            setSnack({ message: 'Checkout cancelled. You were not charged.', severity: 'info', open: true, autoHideDuration: 6000 });
            navigate(fromFinalize ? `${adminPath}/publish` : `${adminPath}/voters`, { replace: true });
        } else if (fromFinalize) {
            navigate(`${adminPath}/publish?${CHECKOUT_SESSION_PARAM}=${encodeURIComponent(sessionId ?? '')}`, { replace: true });
        }
    }, []);

    const phase = useCheckoutConfirmation(!cancelled && !fromFinalize, false, sessionId);
    useEffect(() => {
        if (phase === 'confirmed') navigate(`${adminPath}/voters?${PAYMENT_RECEIVED_PARAM}=1`, { replace: true });
    }, [phase]);

    if (cancelled || fromFinalize) return null;
    return <Box sx={{ maxWidth: 520, mx: 'auto', my: 6, textAlign: 'center' }}>
        {phase === 'slow'
            ? <Alert severity='info' sx={{ textAlign: 'left' }}>
                Stripe hasn&apos;t confirmed your payment yet. This can take a few minutes for some payment methods.
                You can leave this page: once the payment lands, your higher voter limit will apply and you can
                re-submit your list on <Link component={RouterLink} to={`${adminPath}/voters`}>Manage Voters</Link>.
            </Alert>
            : <>
                <CircularProgress />
                <Typography variant='h6' sx={{ mt: 2 }}>Confirming payment…</Typography>
            </>
        }
    </Box>;
}
