import { resultsAreRevealed } from '@equal-vote/star-vote-shared/domain_model/ElectionSettings';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import { Paper } from "@mui/material";
import ShareButton from "./ShareButton";
import VoterAuth from "./VoterAuth";
import { useSubstitutedTranslation } from '../util';
import useElection from '../ElectionContextProvider';
import DraftWarning from "./DraftWarning";
import SupportBlurb from './SupportBlurb';
import { PrimaryButton, SecondaryButton } from '../styles';
import { FormattedDescription } from '../FormattedDescription';
import { AdminPageNavigation } from './Sidebar';
import { allowsSubmitType } from '@equal-vote/star-vote-shared/domain_model/ElectionSettings';

const ElectionHome = () => {
  const { election, voterAuth } = useElection();

  const {t} = useSubstitutedTranslation(election.settings.term_type, {time_zone: election.settings.time_zone});

  const canUpdateBallot = (voterAuth.has_voted == true && election.settings.ballot_updates);
  // When the election doesn't take ballots from the website there is nothing to do here but read and see results
  const online = allowsSubmitType(election.settings, 'submitted_via_browser');

  return (
    <>
      <DraftWarning/>
      {election && voterAuth &&
        <Paper 
          elevation={3}
          sx={{
            p: 3,
            maxWidth: 600,
            minHeight: 400,
            minWidth: {xs: 0, md: '500px'},
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            margin: 'auto'
          }}
        >
          {/* Only show share button if election voter access is not closed  */}
          {election.settings.voter_access !== 'closed' &&
            <Box sx={{ m: 1, display: 'flex', justifyContent: 'flex-end' }}>
              <Box sx={{ maxWidth: 200 }}>
                <ShareButton url={`${window.location.origin}/${election.election_id}`} />
              </Box>
            </Box>
          }
          <Box sx={{ flexGrow: 0 }}>
            <Typography align='center' gutterBottom variant="h3" component="h3" sx={{ fontWeight: 'bold' }}>
              {election.title}
            </Typography>
          </Box>

          <Box sx={{ flexGrow: 1 }}>
            <FormattedDescription
              description={election.description}
              align='center'
            />
          </Box>

          {online && <VoterAuth />}

          {!online && (election.state === 'open' || election.state === 'draft') &&
            <Box sx={{ p: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
              <Typography align='center'>{t('election_home.no_online_voting')}</Typography>
              {election.settings.public_results === true &&
              <SecondaryButton href={`/${String(election?.election_id)}/results`} sx={{mx: 'auto', width: '90%', p:3}}>
                  {t('election_home.view_results')}
              </SecondaryButton>
              }
            </Box>
          }

          {election.state === 'finalized' && election.start_time &&
            <Box sx={{ flexGrow: 1 }}>
              <Typography align='center' variant="h6" component="h6">
                {t('election_home.start_time',{datetime: election.start_time})}
              </Typography>
            </Box>
          }

          {online && election.state === 'open' && <>
            {election.end_time &&
              <Box sx={{ flexGrow: 1 }}>
                < Typography align='center' variant="h6" component="h6">
                  {t('election_home.end_time',{datetime: election.end_time})}
                </Typography>
              </Box>}
            {
              (voterAuth.has_voted == false || canUpdateBallot) && voterAuth.authorized_voter && !voterAuth.required &&

              <Box sx={{ p: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 5 }}>
                <PrimaryButton fullWidth href={`/${String(election?.election_id)}/vote`} name='vote' >
                  <Typography align='center' variant="h3" component="h3" sx={{ p: 2, fontWeight: "bold" }}>
                    {/*display edit ballot or vote text conditionally*/}
                    {voterAuth.has_voted ? t('editable_ballots.edit_vote') : t('election_home.vote')}
                  </Typography>
                </PrimaryButton>
                {resultsAreRevealed(election) &&
                <SecondaryButton href={`/${String(election?.election_id)}/results`} sx={{mx: 'auto', width: '90%', p:3}}>
                    {t('election_home.or_view_results')}
                </SecondaryButton>
                }
              </Box>
              }
            </>}
          {online && election.state === 'draft' && <>
            <Box sx={{ p: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
              <PrimaryButton fullWidth href={`/${String(election?.election_id)}/vote`} name='vote' >
                <Typography align='center' variant="h3" component="h3" sx={{ p: 2, fontWeight: "bold" }}>
                  {t('election_home.vote')}
                </Typography>
              </PrimaryButton >
              {resultsAreRevealed(election) &&
              <SecondaryButton href={`/${String(election?.election_id)}/results`} sx={{mx: 'auto', width: '90%', p:3}}>
                  {t('election_home.or_view_results')}
              </SecondaryButton >
              }
            </Box>
          </>}

          {election.state === 'closed' && election.end_time &&
            <Box sx={{ flexGrow: 1 }}>
              <Typography align='center' variant="h6" component="h6">
                  {t('election_home.ended_time',{
                      datetime: election.end_time
                  })}
              </Typography>
            </Box>
          }
          {voterAuth.has_voted == true && !canUpdateBallot &&
            <Box sx={{ p: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 5 }}>
              <Typography align='center' variant="h6" component="h6">
                {t('election_home.ballot_submitted')}
              </Typography>
            </Box>
          }
          {/* Show results button only if results are revealed and voter has voted or election is closed */}
          {(resultsAreRevealed(election) &&
            (election.state === 'open' && voterAuth.has_voted && !canUpdateBallot) || election.state === 'closed') &&
            <SecondaryButton href={`/${String(election?.election_id)}/results`} sx={{mx: 'auto', width: '90%', p:3}}>
              {t('election_home.view_results')}
            </SecondaryButton>
          }
          {election.state === 'archived' &&
            <Box sx={{ flexGrow: 1 }}>
              <Typography align='center' variant="h6" component="h6">
                {t('election_home.archived')}
              </Typography>
            </Box>
          }
        </Paper>
      }
      <SupportBlurb/>
      <AdminPageNavigation />
    </>
  )
}

export default ElectionHome
