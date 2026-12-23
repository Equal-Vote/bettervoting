import { ElectionState } from "./ElectionStates";
import { timeZones, TimeZone } from "./Util";
import { getVoterAuthenticationMode } from "./VoterAuthenticationMode";
import { BALLOT_SUBMIT_TYPES, BallotSubmitType } from "./Ballot";

export interface registration_field {
  field_name: string;
  field_type: 'text' | 'photo';
  help_text?: string;
}

export interface authentication {
  voter_id?: boolean;
  email?: boolean;
  phone?: boolean;
  registration_data?: [registration_field];
  registration_api_endpoint?: string;
  address?: boolean;
  ip_address?: boolean
}
const TermTypes = ['poll', 'election'] as const;
export type TermType = typeof TermTypes[number];
export type VoterAccess = 'open' | 'closed' | 'registration';
export type InvitationType = 'email' | 'address';

// What an election accepts when it doesn't set allowed_submit_types: the two channels
// that existed before the setting did, so elections created earlier behave as they always have.
export const DEFAULT_ALLOWED_SUBMIT_TYPES: readonly BallotSubmitType[] = ['submitted_via_browser', 'submitted_via_admin'];

export const allowsSubmitType = (settings: ElectionSettings, submitType: BallotSubmitType): boolean =>
  (settings.allowed_submit_types ?? DEFAULT_ALLOWED_SUBMIT_TYPES).includes(submitType);

export interface ElectionSettings {
    voter_access?:         VoterAccess;  //   Who is able to vote in election?
    voter_authentication: authentication; // How will voters be authenticated?
    invitation?:          InvitationType; // How will invites be sent? Requires voter_access='closed'
    reminders?:           boolean; //   Send reminders to voters who haven't voted? Requires voter_access='closed'
    ballot_updates?:	    boolean; //		allows voters to update their ballots before election ends
    public_results?:	    boolean; //		allows public to view results
    time_zone?:           TimeZone; // Time zone for displaying election start/end times
    random_candidate_order?: boolean; // Randomize order of candidates on the ballot
    require_instruction_confirmation?: boolean; // Require voter to confirm that they've read the instructions in order to vote
    break_ties_randomly?: boolean; // whether true ties should be broken randomly
    term_type?: TermType; // whether poll or election should be used as the term
    max_rankings?: number; // maximum rank limit for ranked choice voting
    email_campaign_count?: number;
    contact_email?: string; // Public contact email for voters to reach out to
    exhaust_on_N_repeated_skipped_marks?: number; // number of skipped ranks before exhausting
    draggable_ballot?: boolean; // Use draggable interface for IRV ballots
    // Whether results may be revealed while the election is still taking votes. Off unless
    // set, and only editable in draft, so voters in an election without it know nobody
    // sees a tally before it closes. See canRevealResults / resultsAreRevealed.
    allow_preliminary_results?: boolean;
    allowed_submit_types?: BallotSubmitType[]; // Channels ballots may arrive by; unset means DEFAULT_ALLOWED_SUBMIT_TYPES
    voter_groups?: string[]; // Named voter groups for this election (FF_PRECINCTS)
    voter_groups_enabled?: boolean; // Whether voter groups are active (FF_PRECINCTS)
}
type ElectionForResults = { state: ElectionState, settings: Pick<ElectionSettings, 'public_results' | 'allow_preliminary_results'> };

// No more votes can come in, so a tally is the final result rather than a preliminary one.
export const votingIsOver = (election: Pick<ElectionForResults, 'state'>) =>
  election.state === 'closed' || election.state === 'archived';

// Whether an admin may reveal the results right now: always once voting is over, and
// before that only in an election that was set up to allow preliminary results.
export const canRevealResults = (election: ElectionForResults) =>
  votingIsOver(election) || election.settings.allow_preliminary_results === true;

// Whether the results are visible to everyone right now. public_results alone is not
// enough: an election that doesn't allow preliminary results shows nothing while votes
// can still come in, however public_results came to be set (reopened after revealing,
// set through the API when the election was created).
export const resultsAreRevealed = (election: ElectionForResults) =>
  election.settings.public_results === true && canRevealResults(election);

function settingsCompatiblityValidation(settings: ElectionSettings): string {
    let errorMsg = ''
    if (settings.ballot_updates) {
        if (settings.voter_access == 'open') {
            errorMsg += 'Ballot updating is not permitted on open access elections.  ';
        }
        if (settings.invitation != 'email') {
            errorMsg += 'Ballot updating is only permitted on email list elections.  ';
        }
    }
    return errorMsg;
}

export function electionSettingsValidation(obj:ElectionSettings): string | null {
  if (!obj){
    return "ElectionSettings is null";
  }
  // VoterAuthenticationMode is the single source of truth for the
  // {voter_access, voter_authentication, invitation} triple.
  try {
    getVoterAuthenticationMode(obj);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  if (obj.reminders && typeof obj.reminders !== 'boolean'){
    return "Invalid Reminders";
  }
  if (obj.ballot_updates && typeof obj.ballot_updates !== 'boolean') {
    return "Invalid Ballot Updates";
  }
  if (obj.public_results && typeof obj.public_results !== 'boolean'){
    return "Invalid Public Results";
  }
  
  if (obj.time_zone && !(timeZones.includes(obj.time_zone))){
    //return `Invalid Time Zone: ${obj.time_zone}`;
    obj.time_zone = 'America/Los_Angeles'
  }
  if (obj.random_candidate_order && typeof obj.random_candidate_order !== 'boolean'){
    return "Invalid Random Candidate Order";
  }
  if (obj.require_instruction_confirmation && typeof obj.require_instruction_confirmation !== 'boolean'){
    return "Invalid Require Instruction Confirmation";
  }
  if (obj.break_ties_randomly && typeof obj.break_ties_randomly !== 'boolean'){
    return "Invalid Break Ties Randomly";
  }
  if (obj.term_type && !TermTypes.includes(obj.term_type)){
    return "Invalid Term Type";
  }
  // max_rankings is optional, but when set it must be a positive integer.
  if (obj.max_rankings !== undefined && (typeof obj.max_rankings !== 'number' || !Number.isInteger(obj.max_rankings) || obj.max_rankings < 1)){
   return "Invalid Max Rankings";
  }
  if (obj.draggable_ballot && typeof obj.draggable_ballot !== 'boolean'){
    return "Invalid Draggable Ballot";
  }
  if (obj.allow_preliminary_results !== undefined && typeof obj.allow_preliminary_results !== 'boolean'){
    return "Invalid Allow Preliminary Results";
  }
  if (obj.allowed_submit_types !== undefined) {
    if (!Array.isArray(obj.allowed_submit_types)) {
      return "Invalid Allowed Submit Types";
    }
    if (obj.allowed_submit_types.length === 0) {
      return "allowed_submit_types must not be empty";
    }
    const validTypes: readonly string[] = BALLOT_SUBMIT_TYPES;
    if (!obj.allowed_submit_types.every((t: unknown) => typeof t === 'string' && validTypes.includes(t))) {
      return "Invalid Allowed Submit Types value";
    }
    if (new Set(obj.allowed_submit_types).size !== obj.allowed_submit_types.length) {
      return "allowed_submit_types must not repeat a value";
    }
  }
  if (obj.voter_groups_enabled !== undefined && typeof obj.voter_groups_enabled !== 'boolean'){
    return "Invalid Voter Groups Enabled";
  }
  if (obj.voter_groups !== undefined) {
    if (!Array.isArray(obj.voter_groups)) return "Invalid Voter Groups";
    if (obj.voter_groups.some(g => typeof g !== 'string')) return "Invalid Voter Group Name";
  }

  const compatibilityError = settingsCompatiblityValidation(obj);
  if (compatibilityError) {
    return compatibilityError;
  }
  return null;
}
