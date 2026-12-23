import Grid from "@mui/material/Grid";
import { Alert, Box, CircularProgress } from "@mui/material";
import { Typography } from "@mui/material";
import { PrimaryButton } from "../../styles";
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { cartTotal, itemize } from '@equal-vote/star-vote-shared/domain_model/ProductCatalog';
import { formatCount } from '@equal-vote/star-vote-shared/utils/numberFormat';
import ShareButton from "../ShareButton";
import { useEffect, useState } from "react";
import { useGetRolls, useSetOpenState, useSetPublicResults } from "../../../hooks/useAPI";
import { SwitchSetting } from '../../util';
import useAuditConfirm from './useAuditConfirm';
import useElection from '../../ElectionContextProvider';
import useAuthSession from '../../AuthSessionContextProvider';
import { AdminPageNavigation } from '../Sidebar';
import useSnackbar from '../../SnackbarContext';
import useOptimisticToggle from '~/hooks/useOptimisticToggle';
import { canRevealResults, votingIsOver } from '@equal-vote/star-vote-shared/domain_model/ElectionSettings';
import useFeatureFlags from '~/components/FeatureFlagContextProvider';
import { canInviteNow, useFinalize } from './useFinalize';
import { useCheckout } from './Payments/useCheckout';
import FinalizeCostSection from './Payments/FinalizeCostSection';
import FinalizeDialog from './Payments/FinalizeDialog';
import FinalizedDialog from './Payments/FinalizedDialog';
import { CHECKOUT_SESSION_PARAM, electionTermTitle, FINALIZE_COST_ID } from './Payments/paymentsUtils';
import { useCheckoutConfirmation } from './Payments/useCheckoutConfirmation';

const PublishAndShare = () => {
    const authSession = useAuthSession()
    const { t, election, entitlements, refreshElection: fetchElection, permissions, enqueueWrite } = useElection()
    const flags = useFeatureFlags()
    const paymentsEnabled = flags.isSet('PAYMENTS')

    const finalize = useFinalize()
    const { startCheckout, isPending: checkoutPending } = useCheckout()
    const [finalizeDialogOpen, setFinalizeDialogOpen] = useState(false)
    // Set once finalized: the success dialog, and whether it followed a payment
    const [finalized, setFinalized] = useState<{ paid: boolean } | null>(null)
    const navigate = useNavigate()
    const { setSnack } = useSnackbar()

    // Back from paying to Finalize (CheckoutReturn sends Stripe's return here): confirm the payment
    // in place of the Finalize button, then finalize and show the success dialog
    const [searchParams, setSearchParams] = useSearchParams()
    const [returnedFromCheckout] = useState(() => searchParams.has(CHECKOUT_SESSION_PARAM) && election.state === 'draft')
    const [checkoutSessionId] = useState(() => searchParams.get(CHECKOUT_SESSION_PARAM) || null)
    const confirmation = useCheckoutConfirmation(returnedFromCheckout, true, checkoutSessionId)
    const [finalizingPaid, setFinalizingPaid] = useState(false)
    useEffect(() => {
        if (confirmation !== 'confirmed') return
        (async () => {
            setFinalizingPaid(true)
            const ok = await finalize()
            setFinalizingPaid(false)
            setSearchParams({}, { replace: true })
            if (ok) setFinalized({ paid: true })
        })()
    }, [confirmation])
    useEffect(() => {
        // A stale return link (e.g. reloaded after finalizing): drop the param
        if (!returnedFromCheckout && searchParams.has(CHECKOUT_SESSION_PARAM)) setSearchParams({}, { replace: true })
    }, [])

    // Finalize is where the voter limit is enforced (validateEntitlements), so price it (or warn) before the 402
    const checkVoterLimit = election.state === 'draft' && election.settings.voter_access === 'closed' && entitlements !== undefined
    const { data: rollData, makeRequest: fetchRolls } = useGetRolls(election.election_id)
    useEffect(() => {
        if (checkVoterLimit) fetchRolls()
    }, [checkVoterLimit])
    const rollCount = rollData?.electionRoll.length
    const overVoterLimit = checkVoterLimit && rollCount !== undefined && rollCount > entitlements.voter_limit
    // What finalizing costs: the cost section and the Finalize dialog both show this
    const showCost = paymentsEnabled && checkVoterLimit && rollCount !== undefined
    const lineItems = showCost ? itemize({ roll_count: rollCount }, entitlements) : []
    // Until the roll is priced, Finalize can't know whether to confirm or proceed to payment
    const pricingPending = paymentsEnabled && checkVoterLimit && rollCount === undefined

    // Re-prices finalizing from the server's current voters and limits, since either can change after this page
    // loads (e.g. in another tab). Returns null, having told the admin why, if they need to look again before going on;
    // the refetch has already updated the cost on the page.
    const [recheckingCost, setRecheckingCost] = useState(false)
    const recheckCost = async () => {
        const stop = (message: string) => {
            setFinalizeDialogOpen(false) // the cost is on the page behind it
            setSnack({ message, severity: 'warning', open: true, autoHideDuration: null })
            return null
        }
        setRecheckingCost(true)
        try {
            const fresh = await fetchElection()
            if (!fresh) return null // useFetch already showed the error
            if (fresh.election.state !== 'draft') {
                return stop(`This ${electionTermTitle(fresh.election.settings).toLowerCase()} has already been finalized.`)
            }
            if (fresh.election.settings.voter_access !== 'closed' || !fresh.entitlements) {
                return { lineItems: [], entitlements: fresh.entitlements }
            }
            const rolls = await fetchRolls()
            if (!rolls) return null
            const freshItems = itemize({ roll_count: rolls.electionRoll.length }, fresh.entitlements)
            if (cartTotal(freshItems) !== cartTotal(lineItems)) {
                return stop('The cost to finalize has changed since this page loaded. Please review the updated cost.')
            }
            return { lineItems: freshItems, entitlements: fresh.entitlements }
        } finally {
            setRecheckingCost(false)
        }
    }

    // Publish & Share#finalize-cost (linked from Manage Voters and Add Voters) scrolls to the cost once it's rendered
    const location = useLocation()
    useEffect(() => {
        if (showCost && location.hash === `#${FINALIZE_COST_ID}`) {
            document.getElementById(FINALIZE_COST_ID)?.scrollIntoView({ behavior: 'smooth' })
        }
    }, [location.hash, showCost])

    const { makeRequest: setOpenState } = useSetOpenState(election.election_id)
    const { makeRequest: setPublicResultsRequest } = useSetPublicResults(election.election_id)

    const auditConfirm = useAuditConfirm()

    const hasPermission = (requiredPermission: string) => {
        return (permissions && permissions.includes(requiredPermission))
    }

    if (!hasPermission('canEditElectionState')) return <Box sx={{ width: "100%" }}>
        <Typography align='center' variant="h5" sx={{ color: 'error.main', pl: 2 }}>
            {t('admin_home.admin_access_denied')}
        </Typography>
    </Box>

    const finalizeElection = async () => {
        // With payments, the Finalize dialog is the only confirm, owed or not (no audit-log prompt on top of it)
        if (paymentsEnabled) {
            if (await recheckCost()) setFinalizeDialogOpen(true)
            return
        }
        // Without payments: the audited confirm
        const audit = await auditConfirm(t('admin_home.finalize_confirm'))
        if (!audit) return
        if (await finalize(audit)) setFinalized({ paid: false })
    }

    // The Finalize dialog's confirm: pay first when something is owed, otherwise finalize as usual.
    // Checked again here, as the dialog may have been open a while. The server's 409 and 402 are the backstops.
    const onFinalizeConfirmed = async () => {
        const cost = await recheckCost()
        if (!cost) return
        if (cost.lineItems.length > 0) {
            await startCheckout(cost.lineItems, cost.entitlements)
            return
        }
        setFinalizeDialogOpen(false)
        if (await finalize()) setFinalized({ paid: false })
    }

    // Replaces the Finalize button while a return from Stripe is confirmed and finalized
    const confirmingPayment = returnedFromCheckout && (confirmation === 'confirming' || confirmation === 'confirmed' || finalizingPaid)
    const PaymentStatus = () => confirmation === 'slow'
        ? <Grid size={12} sx={{ p: 1, pt: 2 }}>
            <Alert severity='info'>
                Stripe hasn&apos;t confirmed your payment yet. This can take a few minutes for some payment methods.
                You can leave this page: once the payment lands, the cost above will show as covered and you can finalize.
            </Alert>
        </Grid>
        : <Grid size={12} sx={{ p: 1, pt: 3, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
            <CircularProgress size={24} />
            <Typography variant='h6'>{finalizingPaid ? 'Payment confirmed. Finalizing…' : 'Confirming your payment…'}</Typography>
        </Grid>

    const FinalizeSection = () => <Box sx={{maxWidth: 800}}>
        <Grid size={12} sx={{ p: 1, pt: 3, pb: 0 }}>
            <Typography align='center' variant="body1" sx={{ pl: 2 }}>
                {t('admin_home.finalize_description')}
            </Typography>
            {!hasPermission('canEditElectionState') &&
                <Typography align='center' variant="body1" sx={{ color: 'error.main', pl: 2 }}>
                    {t('admin_home.permissions_error')}
                </Typography>
            }
        </Grid>
        {showCost && <FinalizeCostSection lineItems={lineItems} rollCount={rollCount} entitlements={entitlements} />}
        {!paymentsEnabled && overVoterLimit &&
            // Stop-gap for when FF_PAYMENTS is off: the itemized cost section replaces it
            <Grid size={12} sx={{ p: 1, pt: 2, pb: 0 }}>
                <Typography align='center' variant="body1" sx={{ color: 'error.main', pl: 2 }}>
                    {`Your election has ${formatCount(rollCount)} voters, exceeds your ${formatCount(entitlements.voter_limit)} voter limit. Please reach out to elections@equal.vote for an override.`}
                </Typography>
            </Grid>
        }
        {(confirmingPayment || confirmation === 'slow') ? <PaymentStatus /> :
        <Grid size={12} sx={{ p: 1, pt: 0, display: 'flex', alignItems: 'center' }}>
            <PrimaryButton
                disabled={election.title.length === 0 || election.races.length === 0 || !hasPermission('canEditElectionState') || !authSession.isLoggedIn() || pricingPending || recheckingCost}
                fullWidth
                onClick={() => finalizeElection()}
                sx={{mt: 2}}
            >
                <Typography align='center' variant="h4" sx={{ fontWeight: 'bold' }}>
                   {t('admin_home.finalize_button')}
                </Typography>
            </PrimaryButton>
        </Grid>
        }
        {!authSession.isLoggedIn() && 
        <Grid size={12} sx={{ p: 1, pt: 0, display: 'flex', alignItems: 'center' }}>
            <Typography align='center' variant="body1" sx={{ pl: 2, m:'auto' }}>
                {/* I'm setting an href here and an onClick, so that the url styling will work like other a-href components*/}
                <a href='#free-account-text' id='free-account-text' onClick={() => {
                    sessionStorage.setItem('election_to_claim', election.election_id)
                    authSession.openLogin()
                }}>
                    Create a free account
                </a>
                &nbsp;to finalize your election!
            </Typography>
        </Grid>}
    </Box>

    const [isOpen, setIsOpen] = useOptimisticToggle(election.state === 'open', async (toggled) => {
        // Returning false reverts the switch to its committed value.
        const audit = await auditConfirm(t(toggled ? 'audit_confirm.open' : 'audit_confirm.close'));
        if (!audit) return false;
        const res = await enqueueWrite(expected_update_date => setOpenState({ open: toggled, expected_update_date, ...audit }));
        // Same as setPublicResults in ElectionSettings: this write bypasses
        // updateElection, so nothing folds the new state into the context.
        // Stale election.state also mislabels the sidebar (Preview vs Live Ballot).
        if (res) await fetchElection();
        return !!res;
    });
    
    // The server's answer is the source of truth, and this write doesn't go through
    // updateElection, so refetch to fold the new value into the election context.
    const [publicResults, setPublicResults] = useOptimisticToggle(election.settings.public_results ?? false, async (toggled) => {
        // The switch reads the same whenever it is used. What changes is the dialog:
        // revealing while votes can still come in means preliminary results, and the
        // dialog says what that does and links to the page about it.
        const dialog = !toggled ? 'hide_results' : votingIsOver(election) ? 'reveal_results' : 'reveal_results_while_open';
        const audit = await auditConfirm({
            title: t(`audit_confirm.${dialog}.title`),
            message: dialog === 'reveal_results_while_open' ? t('audit_confirm.reveal_results_while_open.message', { newWindow: true }) : undefined,
        });
        if (!audit) return false;
        const res = await enqueueWrite(expected_update_date => setPublicResultsRequest({ public_results: toggled, expected_update_date, ...audit }));
        if (res) await fetchElection();
        return !!res && res.election?.settings?.public_results === toggled;
    });

    const hasScheduledTimes = !!(election.start_time || election.end_time);
    const canEditState = permissions?.includes('canEditElectionState') ?? false;

    return <>
        {(election.state === 'finalized' || election.state === 'open' || election.state === 'closed') && (
            <Box sx={{ m: 0, my: 0, p: 1 }}>
                <SwitchSetting
                    label={t('admin_home.election_is_open')}
                    toggled={isOpen}
                    onToggle={setIsOpen}
                    disabled={hasScheduledTimes || !canEditState}
                    disabledMessage={hasScheduledTimes ? "Open/close is managed automatically based on start and end time" : undefined}
                />
                {election.state === 'closed' && election.end_time && (
                    <Typography variant="body2">{t('admin_home.header_ended_time', {datetime: election.end_time})}</Typography>
                )}
                {election.state === 'open' && election.end_time && (
                    <Typography variant="body2">{t('admin_home.header_end_time', {datetime: election.end_time})}</Typography>
                )}
                {election.state === 'finalized' && election.start_time && (
                    <Typography variant="body2">{t('admin_home.header_start_time', {datetime: election.start_time})}</Typography>
                )}
                {/* Until the election is closed this only works in an election set up to
                    allow preliminary results; the server refuses it otherwise. Hiding is
                    never blocked. */}
                <SwitchSetting
                    label={t('election_settings.public_results')}
                    toggled={publicResults}
                    onToggle={setPublicResults}
                    disabled={!canEditState || (!publicResults && !canRevealResults(election))}
                    disabledMessage={canRevealResults(election) ? undefined : t('disabled_msgs.reveal_results_when_open')}
                />
            </Box>
        )}

        {(election.state !== 'draft' && election.state !== 'finalized') && 
            <Box sx={{width: '100%', maxWidth: 300}}>
                <ShareButton url={`${window.location.origin}/${election.election_id}`} />
            </Box>
        }
        {election.state === 'draft' && <FinalizeSection /> }
        <FinalizeDialog
            open={finalizeDialogOpen}
            lineItems={lineItems}
            pending={checkoutPending || recheckingCost}
            onCancel={() => setFinalizeDialogOpen(false)}
            onConfirm={onFinalizeConfirmed}
        />
        <FinalizedDialog
            open={finalized !== null}
            paid={finalized?.paid ?? false}
            canInvite={canInviteNow(election.settings, election.start_time, election.end_time)}
            onClose={() => setFinalized(null)}
            onInvite={() => {
                setFinalized(null)
                navigate(`/${election.election_id}/admin/voters`)
            }}
        />
        <AdminPageNavigation />
    </>
}

export default PublishAndShare
