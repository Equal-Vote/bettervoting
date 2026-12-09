import { useEffect } from "react";
import { Link, Paper, Typography } from "@mui/material";

// Written when a personal voting link is opened (see VoterAuth): when, and for
// which election. Never the voter ID. It outlives the one-hour voter_id cookie,
// which is what lets a refusal say whether that cookie expired, was lost, or was
// never set in this browser at all.
const LINK_OPENED_KEY = 'voter_link_opened';

export const noteVoterLinkOpened = (electionId: string) => {
  try {
    localStorage.setItem(LINK_OPENED_KEY, JSON.stringify({ at: Date.now(), election_id: electionId }));
  } catch {
    // storage blocked: the report below then says "never", which is itself a clue
  }
}

// Tell the server what this page can see about the missing voter ID. It only
// writes a log line; every field is an enum, a boolean or a number.
const reportMissingVoterId = (electionId: string) => {
  let cookie: 'absent' | 'empty' | 'present' = 'absent';
  const entry = document.cookie.split(';').map(c => c.trim()).find(c => c.startsWith('voter_id='));
  if (entry !== undefined) cookie = entry.length > 'voter_id='.length ? 'present' : 'empty';
  let minutes_since_link: number | null = null;
  let link_was_this_election: boolean | null = null;
  try {
    const saved = JSON.parse(localStorage.getItem(LINK_OPENED_KEY) ?? 'null');
    if (saved && typeof saved.at === 'number') {
      minutes_since_link = Math.max(0, Math.round((Date.now() - saved.at) / 60000));
      link_was_this_election = saved.election_id === electionId;
    }
  } catch {
    // leave both null
  }
  fetch(`/API/Election/${electionId}/voterIdReport`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cookie, cookies_enabled: navigator.cookieEnabled, minutes_since_link, link_was_this_election }),
  }).catch(() => { /* diagnostics only */ });
}

// Enough of the address for its owner to recognize it, not enough for someone
// reading over their shoulder (or holding a forwarded link) to learn it.
export const maskEmail = (email: string): string => {
  const at = email.lastIndexOf('@');
  if (at <= 0) return '•••';
  return `${email[0]}•••${email.slice(at)}`;
}

// Shown in place of the ballot when the server can't tell which voter this
// browser is. Without it the voter fills in every race and is refused at submit.
export const MissingVoterId = ({ t, electionId }: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: (key: string, v?: object) => any,
  electionId: string,
}) => {
  useEffect(() => { reportMissingVoterId(electionId) }, [electionId]);
  return <Paper elevation={3} sx={{ p: 3, maxWidth: 600, margin: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
    <Typography variant="h5" component="h1" sx={{ fontWeight: 'bold' }}>
      {t('ballot.missing_voter_id.title')}
    </Typography>
    <Typography>{t('ballot.missing_voter_id.description')}</Typography>
    {/* No button: the remedy is the emailed link, which this page can't open
        for the voter. The election page only helps someone with an ID to type. */}
    <Typography variant="body2">
      {t('ballot.missing_voter_id.other_id')}
      {' '}
      <Link href={`/${electionId}`}>{t('ballot.missing_voter_id.election_page')}</Link>
    </Typography>
  </Paper>
}

// Says whose ballot this is, so a voter who opened someone else's link (a
// forwarded email, a shared address, a shared computer) can notice and back out.
export const VotingAs = ({ t, email, onNotMe }: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: (key: string, v?: object) => any,
  email?: string,
  onNotMe: () => void,
}) => (
  <Typography role="status" sx={{ textAlign: 'center', mt: 1, mb: 1 }}>
    {email ? t('ballot.voting_as.email', { email: maskEmail(email) }) : t('ballot.voting_as.voter_id')}
    {' '}
    <Link component="button" type="button" onClick={onNotMe} sx={{ verticalAlign: 'baseline' }}>
      {t('ballot.voting_as.not_you')}
    </Link>
  </Typography>
)
