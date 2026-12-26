import { Uid } from "./Uid";
import { VersionInfo } from "./VersionInfo";

export interface FollowUp extends VersionInfo {
    follow_up_id: Uid;
    election_id: Uid | null; // null for elections run elsewhere

    // null = unanswered
    consent_basic_info: boolean | null;
    consent_ballots: boolean | null;
    case_study_interest: boolean | null;

    private_feedback: string | null; // only the owner's link and staff may see this
    feedback_read: boolean; // whether staff have read the current feedback

    token: string | null; // secret: whoever has it can edit the answers. null for elections run elsewhere
    email_sent_date: string | null;
    email_sent_to: Uid | null; // user id
    first_saved_date: string | null; // when the form was first saved

    // Only for elections run elsewhere. Facts about our own elections are always read live.
    external_title: string | null;
    external_end_date: string | null;
    external_num_voters: number | null;
    external_voting_methods: string[] | null;
    external_num_races: number | null;
    external_source_link: string | null;
    external_ballot_file: string | null; // where the file is stored
}

// What someone with the link can fill in
export type FollowUpAnswers = Pick<FollowUp, 'case_study_interest' | 'private_feedback'>;

// All that the link's API returns. List fields here one by one: a FollowUp row also holds things the
// person with the link must not see.
export interface FollowUpForm {
    answers: FollowUpAnswers;
    version: string; // opaque: send it back as expected_version when saving
}

export interface SaveFollowUpRequest {
    answers: FollowUpAnswers;
    expected_version: string;
}

export function followUpAnswersValidation(obj: FollowUpAnswers): string | null {
    if (!obj || typeof obj !== 'object') {
        return "Answers are missing";
    }
    if (obj.case_study_interest !== null && typeof obj.case_study_interest !== 'boolean') {
        return "Invalid case_study_interest";
    }
    if (obj.private_feedback !== null && typeof obj.private_feedback !== 'string') {
        return "Invalid private_feedback";
    }
    return null;
}
