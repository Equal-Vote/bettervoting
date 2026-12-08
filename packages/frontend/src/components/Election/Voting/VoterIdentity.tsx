import { Box, Link, Paper, Typography } from "@mui/material";
import { PrimaryButton, SecondaryButton } from "../../styles";

// Enough of the address for its owner to recognize it, not enough for someone
// reading over their shoulder (or holding a forwarded link) to learn it.
export const maskEmail = (email: string): string => {
  const at = email.lastIndexOf('@');
  if (at <= 0) return '•••';
  return `${email[0]}•••${email.slice(at)}`;
}

// Shown in place of the ballot when the server can't tell which voter this
// browser is. Without it the voter fills in every race and is refused at submit.
export const MissingVoterId = ({ t, electionId, onRetry }: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: (key: string, v?: object) => any,
  electionId: string,
  onRetry: () => void,
}) => (
  <Paper elevation={3} sx={{ p: 3, maxWidth: 600, margin: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
    <Typography variant="h5" component="h1" sx={{ fontWeight: 'bold' }}>
      {t('ballot.missing_voter_id.title')}
    </Typography>
    <Typography>{t('ballot.missing_voter_id.description')}</Typography>
    <Typography>{t('ballot.missing_voter_id.other_id')}</Typography>
    <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
      <PrimaryButton onClick={onRetry}>{t('ballot.missing_voter_id.retry')}</PrimaryButton>
      <SecondaryButton href={`/${electionId}`}>{t('ballot.missing_voter_id.election_page')}</SecondaryButton>
    </Box>
  </Paper>
)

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
