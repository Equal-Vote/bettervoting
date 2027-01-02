import { useFinalizeElection } from '~/hooks/useAPI';
import useElection from '~/components/ElectionContextProvider';
import { AuditConfirmResult } from './useAuditConfirm';

// The finalize call, shared by Publish & Share's Finalize button and its return from Stripe.
// Returns false if it failed (useFetch already showed the error, e.g. the 402 when the roll is over the voter limit).
export function useFinalize() {
    const { election, refreshElection, enqueueWrite } = useElection();
    const { makeRequest: finalize } = useFinalizeElection(election.election_id);

    return async (audit: AuditConfirmResult = {}): Promise<boolean> => {
        try {
            const res = await enqueueWrite(expected_update_date => finalize({ expected_update_date, ...audit }));
            if (!res) return false;
            await refreshElection();
            return true;
        } catch (err) {
            console.error(err);
            return false;
        }
    };
}

// Whether to offer emailing the voters once the election is finalized: invitations go out by email,
// and voting is open now (no start time yet to come, no end time already past)
export function canInviteNow(settings: { voter_access?: string; invitation?: string }, start_time?: Date | string, end_time?: Date | string): boolean {
    const now = Date.now();
    return settings.voter_access === 'closed'
        && settings.invitation === 'email'
        && (!start_time || now > new Date(start_time).getTime())
        && (!end_time || now < new Date(end_time).getTime());
}
