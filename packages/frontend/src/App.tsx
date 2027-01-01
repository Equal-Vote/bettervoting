import { BrowserRouter as Router, Routes, Route } from 'react-router-dom'
import { ThemeContextProvider } from './theme'
import Header from './components/Header'
import Election from './components/Election/Election'
import Sandbox from './components/Sandbox'
import LandingPage from './components/LandingPage'
import { Box, CssBaseline } from '@mui/material'
import { SnackbarContextProvider } from './components/SnackbarContext'
import Footer from './components/Footer'
import { ConfirmDialogProvider } from './components/ConfirmationDialogProvider'
import About from './components/About'
import { AuthSessionContextProvider } from './components/AuthSessionContextProvider'
import ElectionInvitations from './components/Elections/ElectionInvitations'
import ElectionsYouManage from './components/Elections/ElectionsYouManage'
import ElectionsYouVotedIn from './components/Elections/ElectionsYouVotedIn'
import OpenElections from './components/Elections/OpenElections'
import { FeatureFlagContextProvider } from './components/FeatureFlagContextProvider'
import ComposeContextProviders from './components/ComposeContextProviders'
import './i18n/i18n'
import UploadElections from './components/UploadElections'
import Redirect from './components/Redirect'
import FeedbackButton from './components/FeedbackButton'
import { FEEDBACK_URL } from './components/util'
import PublicArchive from './components/Elections/PublicArchive'
import NameMatchingTester from './components/NameMatchingTester'
import StyleGuide from './components/StyleGuide'
import FollowUpBoundary from './components/FollowUp/FollowUpBoundary'
import FollowUpPage from './components/FollowUp/FollowUpPage'
import ScrollToTop from './hooks/scrollToTop'

const App = () => {
  return (
    <Router>
      <ScrollToTop/>
      <ComposeContextProviders providers={[
        FollowUpBoundary,
        FeatureFlagContextProvider,
        ThemeContextProvider,
        AuthSessionContextProvider,
        ConfirmDialogProvider,
        SnackbarContextProvider,
      ]}>
        <CssBaseline />
        {/* Disabling drag over globally so that dragging/dropping images doesn't accidentally open a new tab*/}
        <Box sx={{backgroundColor:'white', display: 'flex', flexDirection: 'column', minHeight: '100vh'}} onDragOver={(e) => e.preventDefault()} onDrop={(e) => e.preventDefault()} >
          <Header />
          <Box
            sx={{
              width: '100%',
            }}>
            <Routes>
              <Route path='/' element={<LandingPage />} />
              <Route path='/new_election' element={<LandingPage />} /> 
                <Route path='/new-election' element={<Redirect href='/new_election'/>} /> 
                <Route path='/newelection' element={<Redirect href='/new_election'/>} /> 
              <Route path='/features' element={<LandingPage />} /> 
              {/* Feedback lives in Fider, a separate app. Direct navigation redirects
                  in place; the nav menu opens it in a new tab via openFeedback(). */}
              <Route path='/feedback' element={<Redirect href={FEEDBACK_URL}/>} />
              <Route path='/about' element={<About />} />
              <Route path='/invitations' element={<ElectionInvitations />} />
              <Route path='/manage' element={<ElectionsYouManage />} />
              <Route path='/vote_history' element={<ElectionsYouVotedIn />} />
                <Route path='/vote-history' element={<Redirect href='/vote_history'/>} /> 
                <Route path='/votehistory' element={<Redirect href='/vote_history'/>} /> 
              <Route path='/upload_elections' element={<UploadElections />} />
                <Route path='/upload-elections' element={<Redirect href='/upload_elections'/>} /> 
                <Route path='/uploadelections' element={<Redirect href='/upload_elections'/>} /> 
              {/* The email's buttons add /yes or /no */}
              <Route path='/follow_up/:token/:answer?' element={<FollowUpPage />} />
              <Route path='/browse' element={<OpenElections />} />
              <Route path='/public_archive' element={<PublicArchive />} />
                <Route path='/public-archive' element={<Redirect href='/public_archive'/>} /> 
                <Route path='/publicarchive' element={<Redirect href='/public_archive'/>} /> 
              {/*Keeping old path for legacy reasons, although we can probably remove it once the domain moves from dev.star.vote*/}
              <Route path='/election/:id/*' element={<Election />} /> 
              <Route path='/:id/*' element={<Election />} />
              <Route path='/sandbox' element={<Sandbox />} />
              <Route path='/volunteer' element={<Redirect href={'https://docs.bettervoting.com/contributions/0_contribution_guide.html'}/>} />
              {/*Redirects*/}
              <Route path='/paper_ballots' element={<Redirect href={'https://docs.bettervoting.com/help/paper_ballots.html'}/>} />
                <Route path='/paper-ballots' element={<Redirect href='/paper_ballots'/>} /> 
                <Route path='/paperballots' element={<Redirect href='/paper_ballots'/>} /> 
              <Route path='/hand_count' element={<Redirect href={'https://docs.bettervoting.com/help/hand_count.html'}/>} />
                <Route path='/hand-count' element={<Redirect href='/hand_count'/>} /> 
                <Route path='/handcount' element={<Redirect href='/handcount'/>} /> 
              <Route path='/ties' element={<Redirect href={'https://docs.bettervoting.com/help/ties.html'}/>} />
              {/*Testing / Internal*/}
              <Route path='/name_match_testing' element={<NameMatchingTester />} />
                <Route path='/name-match-testing' element={<Redirect href='/name_match_testing'/>} /> 
                <Route path='/namematchtesting' element={<Redirect href='/name_match_testing'/>} /> 
              <Route path='/style_guide' element={<StyleGuide/>} />
                <Route path='/style-guide' element={<Redirect href='/style_guide'/>} /> 
                <Route path='/styleguide' element={<Redirect href='/style_guide'/>} /> 
              {/* /query_tool (components/Elections/QueryTool) is disabled until it can sit behind sysadmin auth, see #976 */}
            </Routes>
          </Box>
          <Footer />
          <FeedbackButton />
        </Box>
      </ComposeContextProviders>
    </Router>
  );
}

export default App;
