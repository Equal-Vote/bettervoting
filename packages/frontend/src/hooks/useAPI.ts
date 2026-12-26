import { Election, NewElection } from "@equal-vote/star-vote-shared/domain_model/Election";
import { VoterAuth } from '@equal-vote/star-vote-shared/domain_model/VoterAuth';
import { ElectionEntitlements } from '@equal-vote/star-vote-shared/domain_model/Entitlement';
import { CartLineItem } from '@equal-vote/star-vote-shared/domain_model/ProductCatalog';
import { ElectionRoll, ElectionRollResponse } from "@equal-vote/star-vote-shared/domain_model/ElectionRoll";
import useFetch from "./useFetch";
import { VotingMethod } from "@equal-vote/star-vote-shared/domain_model/Race";
import { ElectionResults } from "@equal-vote/star-vote-shared/domain_model/ITabulators";
import { Ballot, NewBallot, AnonymizedBallot, NewBallotWithVoterID, BallotSubmitStatus } from "@equal-vote/star-vote-shared/domain_model/Ballot";
import { email_request_data } from "@equal-vote/star-vote-backend/src/Controllers/Election/sendEmailController"
import { DeleteFollowUpQuoteRequest, DeleteFollowUpQuoteResponse, FollowUpForm, SaveFollowUpRequest } from "@equal-vote/star-vote-shared/domain_model/FollowUp";
import { WriteInCandidate, WriteInData } from "@equal-vote/star-vote-shared/domain_model/WriteIn";

export const useGetElection = (electionID: string | undefined) => {
    return useFetch<undefined, {
        election: Election,
        precinctFilteredElection: Election,
        voterAuth: VoterAuth,
        entitlements?: ElectionEntitlements // admin-only
    }>(`/API/Election/${electionID}`, 'get')
}

export const useElectionExists = (electionID: string | undefined) => {
    return useFetch<undefined, { exists: boolean | string}>(`/API/Election/${electionID}/exists`, 'get')
}

// Admin-initiated events may carry the optional explanation the admin typed
// when taking the action (see useAuditConfirm); absent when none was given.
export type HistoryEvent =
    | { type: 'state_change'; timestamp: string; from: string | null; to: string; audit_note?: string }
    | { type: 'preliminary_results_change'; timestamp: string; to: boolean; audit_note?: string }
    | { type: 'ballots_milestone'; timestamp: string; count: number }
    | { type: 'upload_ballots'; timestamp: string; count: number; audit_note?: string }
    | { type: 'ballots_edited_milestone'; timestamp: string; count: number }
    | { type: 'voter_id_revealed'; timestamp: string; audit_note?: string };

// Optional explanation for an action recorded in the public audit log
export type AuditNoteBody = { audit_note?: string }

// The follow-up page explains these itself: link not found, someone else saved first, election deleted, and too many requests
export const useGetFollowUp = (token: string) => {
    return useFetch<undefined, FollowUpForm>(`/API/FollowUp/${token}`, 'get', null, [404, 410, 429])
}

export const useSaveFollowUp = (token: string, successMessage: string) => {
    return useFetch<SaveFollowUpRequest, FollowUpForm>(`/API/FollowUp/${token}`, 'post', successMessage, [404, 409, 410, 429])
}

export const useDeleteFollowUpQuote = (token: string, successMessage: string) => {
    return useFetch<DeleteFollowUpQuoteRequest, DeleteFollowUpQuoteResponse>(`/API/FollowUp/${token}/quotes/delete`, 'post', successMessage)
}

export const useGetElectionHistory = (electionID: string | undefined) => {
    return useFetch<undefined, {
        election_id: string,
        finalized_at: string,
        events: HistoryEvent[]
    }>(`/API/Election/${electionID}/history`, 'get')
}

export const useGetElections = () => {
    return useFetch<undefined, {
        elections_as_official: Election[] | null,
        elections_as_unsubmitted_voter: Election[] | null,
        elections_as_submitted_voter: Election[] | null,
        open_elections: Election[] | null,
        public_archive_elections: Election[] | null
    }>('/API/Elections', 'get')
}

export const useQueryElections = () => {
    return useFetch<{start_time: Date, end_time: Date}, {
        open_elections: Election[] | null,
        closed_elections: Election[] | null,
        popular_elections: Election[] | null,
        vote_counts: {v: number, election_id: string}[] | null,
    }>('/API/QueryElections', 'post')
}

export const usePostElection = () => {
    return useFetch<{ Election: NewElection }, { election: Election }>('/API/Elections', 'post')
}

export const useGetGlobalElectionStats = () => {
    return useFetch<undefined, { elections: number, votes: number }>('/API/GlobalElectionStats', 'get')
}

export const useEditElection = (election_id: string | undefined) => {
    return useFetch<{ Election: Election, expected_update_date: string }, { election: Election }>(`/API/Election/${election_id}/edit`, 'post')
}

// A send request returns a plan, not a confirmation: the emails are scheduled
// and released at the configured rate, so "Emails Sent!" would be false and
// would invite a retry. Say what was queued and how long it will take.
export type SendPlan = { queued: number, ratePerMinute: number, etaMinutes: number }
export const describeQueuedSend = (plan: SendPlan): string => {
    const n = plan.queued.toLocaleString();
    const m = plan.etaMinutes;
    const eta = m < 1 ? 'under a minute' : m < 90 ? `about ${Math.ceil(m)} minutes` : `about ${(m / 60).toFixed(1)} hours`;
    return `Queued ${n} ${plan.queued === 1 ? 'email' : 'emails'} — sending over ${eta}`;
}

export const useSendEmails = (electionID: string | undefined) => {
    return useFetch<email_request_data, SendPlan>(
        `/API/Election/${electionID}/sendEmails`,
        'post',
        describeQueuedSend,
    )
}

export const useGetRolls = (electionID: string | undefined) => {
    return useFetch<undefined, { election: Election, electionRoll: ElectionRoll[] }>(`/API/Election/${electionID}/rolls`, 'get')
}

export const useLookupVoter = (election_id: string) => {
    return useFetch<{ voter_id?: string, email?: string }, { electionRollEntry: ElectionRollResponse }>(
        `/API/Election/${election_id}/rolls/lookup`, 'post')
}

export const useRevealVoterId = (election_id: string) => {
    return useFetch<{ email: string } & AuditNoteBody, { voter_id: string, email: string, warning: string }>(`/API/Election/${election_id}/rolls/revealVoterId`, 'post')
}

export const useGetRoll = (electionId: string, voterId) => {
    return useFetch<undefined, {electionRollEntry: ElectionRoll} >(`/API/Election/${electionId}/rolls/${voterId}`, 'get')
}

export const usePutElectionRoles = (election_id: string) => {
    return useFetch<{ admin_ids: string[], audit_ids: string[], credential_ids: string[], expected_update_date: string }, object>(
        `/API/Election/${election_id}/roles/`,
        'put',
        'Election Roles Saved!',)
}

export const usePostRolls = (election_id: string) => {
    return useFetch<{ electionRoll: ElectionRoll[] }, object>(`/API/Election/${election_id}/rolls/`, 'post')
}

export const useClearRolls = (election_id: string) => {
    return useFetch<undefined, { election: Election, cleared: number }>(
        `/API/Election/${election_id}/rolls/`,
        'delete',
        'Voter List Cleared!',
    )
}

export const useSetPublicResults = (election_id: string) => {
    return useFetch<{ public_results: boolean, expected_update_date: string } & AuditNoteBody, { election: Election }>(`/API/Election/${election_id}/setPublicResults`, 'post')
}

export const useDeleteAllBallots = (election_id: string) => {
    return useFetch<undefined, { election: Election }>(`/API/Election/${election_id}/ballots`, 'delete')
}

export const useFinalizeElection = (election_id: string) => {
    return useFetch<{ expected_update_date: string } & AuditNoteBody, { election: Election }>(`/API/Election/${election_id}/finalize`, 'post')
}

export const useCreateCheckoutSession = (election_id: string) => {
    return useFetch<{ line_items: CartLineItem[], entitlements: ElectionEntitlements }, { url: string }>(`/API/Election/${election_id}/CheckoutSession`, 'post')
}

export const useClaimElection = (election_id: string) => {
    return useFetch<{ claim_key: string }, undefined >(`/API/Election/${election_id}/claim`, 'post')
}

export const useArchiveEleciton = (election_id: string) => {
    return useFetch<{ expected_update_date: string } & AuditNoteBody, { election: Election }>(`/API/Election/${election_id}/archive`, 'post')
}

export const useSetOpenState = (election_id: string) => {
    return useFetch<{ open: boolean, expected_update_date: string } & AuditNoteBody, { election: Election }>(`/API/Election/${election_id}/setOpenState`, 'post')
}

export const useApproveRoll = (election_id: string) => {
    return useFetch<{ electionRollEntry: ElectionRoll }, object>(`/API/Election/${election_id}/rolls/approve`, 'post')
}

export const useFlagRoll = (election_id: string) => {
    return useFetch<{ electionRollEntry: ElectionRoll }, object>(`/API/Election/${election_id}/rolls/flag`, 'post')
}

export const useUnflagRoll = (election_id: string) => {
    return useFetch<{ electionRollEntry: ElectionRoll }, object>(`/API/Election/${election_id}/rolls/unflag`, 'post')
}

export const useInvalidateRoll = (election_id: string) => {
    return useFetch<{ electionRollEntry: ElectionRoll }, object>(`/API/Election/${election_id}/rolls/invalidate`, 'post')
}

export const useGetBallot = (election_id: string, ballot_id: string | undefined) => {
    return useFetch<undefined, { ballot: Ballot }>(`/API/Election/${election_id}/ballot/${ballot_id}`, 'get')
}

export const useGetBallots = (election_id: string | undefined) => {
    return useFetch<undefined, { election: Election, ballots: Ballot[] }>(`/API/Election/${election_id}/ballots`, 'get')
}

export const useGetAnonymizedBallots = (election_id: string | undefined) => {
    return useFetch<undefined, { ballots: AnonymizedBallot[] }>(`/API/Election/${election_id}/anonymizedBallots`, 'get')
}

export const useGetResults = (election_id: string | undefined) => {
    return useFetch<undefined, {election: Election, results: ElectionResults[]}>(`/API/ElectionResult/${election_id}`, 'get')
}

export const usePostBallot = (election_id: string | undefined) => {
    return useFetch<{ ballot: NewBallot }, {ballot: Ballot}>(`/API/Election/${election_id}/vote`, 'post')
}

export const useUploadBallots = (election_id: string | undefined) => {
    return useFetch<{ ballots: NewBallotWithVoterID[] } & AuditNoteBody, {responses: BallotSubmitStatus[]}>(`/API/Election/${election_id}/uploadBallots`, 'post')
}

export const useGetWriteIns = (election_id: string) => {
    return useFetch<undefined, { write_in_data: WriteInData[] }>(
        `/API/Election/${election_id}/getWriteIns`, 'get')
}

export const useSetWriteInResults = (election_id: string) => {
    return useFetch<{ write_in_results: { race_id: string, write_in_candidates: WriteInCandidate[] } }, { election: Election }>(
        `/API/Election/${election_id}/setWriteInResults`, 'post')
}

export const useGetSandboxResults = () => {
    return useFetch<{
        cvr: number[][],
        candidates: string[],
        num_winners: number,
        votingMethod: VotingMethod}, { results: ElectionResults, nWinners: number, candidates: string[]}>
        (`/API/Sandbox`, 'post')
}
