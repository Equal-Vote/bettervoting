import { useCookie } from "~/hooks/useCookie";
import useAuthSession from "../AuthSessionContextProvider";
import { PrimaryButton } from "../styles";
import ElectionStateWarning from "./ElectionStateWarning"
import useElection from "../ElectionContextProvider";
import { useClaimElection } from "~/hooks/useAPI";
import useSnackbar from "../SnackbarContext";

// Shown to whoever published this election with "Publish Now" while logged out. Such an
// election has no owner, and the browser that created it holds a claim key. Logging in
// from that browser moves the election into the account.
const ClaimElectionWarning = () => {
    const authSession = useAuthSession();
    const {election, refreshElection, t} = useElection();
    const { setSnack } = useSnackbar();
    // null default: don't create an empty cookie for every election a voter visits
    const [claimKey, setClaimKey] = useCookie(`${election.election_id}_claim_key`, null);
    const {makeRequest: claim} = useClaimElection(election.election_id);

    if(election.owner_id != null || !claimKey) return <></>

    const onClaim = async () => {
        if(!authSession.isLoggedIn()){
            // ElectionsYouManage finishes the claim once the user is back from logging in
            sessionStorage.setItem('election_to_claim', election.election_id)
            authSession.openLogin()
            return;
        }
        const res = await claim({claim_key: claimKey});
        if(res === false) return;
        setClaimKey(null);
        setSnack({
            message: t('claim_election_warning.claimed'),
            severity: 'success',
            open: true,
            autoHideDuration: 6000,
        })
        await refreshElection();
    }

    return (
        <ElectionStateWarning
            title="claim_election_warning.title"
            description="claim_election_warning.description"
            hideIcon
        >
            <PrimaryButton onClick={onClaim} sx={{width: 242, m: 'auto'}}>
                {t(authSession.isLoggedIn() ? 'claim_election_warning.claim' : 'nav.sign_in')}
            </PrimaryButton>
        </ElectionStateWarning>
    );
}

export default ClaimElectionWarning;
