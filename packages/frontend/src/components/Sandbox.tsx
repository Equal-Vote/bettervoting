import { useEffect, useRef, useState } from 'react'
import type { SandboxCount } from './SandboxResults';
import SandboxReportView, { type ReportView } from './SandboxReportView';
import { FormHelperText, Grid, Paper, Link, Stack, Typography } from "@mui/material";
import TextField from "@mui/material/TextField";
import FormControl from "@mui/material/FormControl";
import Select from "@mui/material/Select";
import MenuItem from "@mui/material/MenuItem";
import { InputLabel } from "@mui/material";
import { useGetSandboxResults } from '../hooks/useAPI';
import { VotingMethod } from '@equal-vote/star-vote-shared/domain_model/Race';
import { PrimaryButton } from './styles';

const examples = {
    standard: { candidates: 'A,B,C,D,E', votes: '10:2,1,3,4,5\n10:5,4,3,1,2\n3,2,5,4,1' },
    snacks: { candidates: 'Popcorn,Pretzels,Chips', votes: '5,4,1\n4,3,0\n3,2,2\n2,1,0' },
    ladder: { candidates: 'A,B,C,D', votes: '3,5,0,2\n2,1,3,2\n2,0,3,2' },
    same: { candidates: 'A,B,C,D', votes: '3,5,0,2\n4,1,3,2\n2,0,3,2' },
}

const statusText = {
    editing: 'Previous results · Check the input',
    calculating: 'Previous results · Updating…',
    failed: 'Previous results · Retry needed',
    ready: 'Results up to date',
}

const Sandbox = () => {
    const params = new URLSearchParams(window.location.search)
    const example = params.get('example')
    const initial = example === 'snacks' || example === 'ladder' || example === 'same'
        ? examples[example] : examples.standard
    const [view, setView] = useState<ReportView>('charts')

    const { makeRequest } = useGetSandboxResults()
    const [count, setCount] = useState<SandboxCount | null>(null)
    const [status, setStatus] = useState<keyof typeof statusText>('calculating')
    const latestRequest = useRef(0)

    const [candidates, setCandidates] = useState(initial.candidates)
    const [cvr, setCvr] = useState(initial.votes)
    const [nWinners, setNWinners] = useState(1)
    const [votingMethod, setVotingMethod] = useState<VotingMethod>('STAR')
    const [errorText, setErrorText] = useState('')

    const getResults = async () => {
        // A later edit (including an invalid one) supersedes earlier responses.
        const request = ++latestRequest.current
        // Retain the previous response and its own ballots together while editing.
        setStatus('editing')
        const names = candidates.split(',').map(name => name.trim())
        if (names.some(name => !name) || new Set(names).size !== names.length) {
            return setErrorText('Enter a different name for each candidate.')
        }
        if (!Number.isInteger(nWinners) || nWinners < 1 || nWinners > names.length) {
            return setErrorText('Choose at least one winner and no more winners than candidates.')
        }

        const rows: number[][] = []
        const maxScore = votingMethod === 'STAR' || votingMethod === 'STAR_PR' ? 5
            : votingMethod === 'Approval' || votingMethod === 'Plurality' ? 1 : null
        const lines = cvr.trim().split('\n')
        for (const [index, line] of lines.entries()) {
            const parts = line.trim().split(':')
            const copies = parts.length === 1 ? 1 : Number(parts[0])
            const fields = parts.at(-1).trim().split(/\s*,\s*|\s+/)
            if (parts.length > 2 || !Number.isSafeInteger(copies) || copies < 1 || (parts.length === 2 && !/^\d+$/.test(parts[0].trim()))) {
                return setErrorText(`“${parts[0]}” is not a number of ballots. Enter a positive whole number on line ${index + 1}.`)
            }
            if (fields.length !== names.length) {
                return setErrorText(`Line ${index + 1} needs one value per candidate.`)
            }
            const row = fields.map(Number)
            if (fields.includes('') || !row.every(Number.isSafeInteger)) {
                return setErrorText(`Scores must be whole numbers. Check line ${index + 1}.`)
            }
            if (row.some(value => value < 0 || (maxScore !== null && value > maxScore))) {
                const hint = maxScore === null ? 'Rankings cannot be negative.' : `Use scores between 0 and ${maxScore}.`
                return setErrorText(`${hint} Check line ${index + 1}.`)
            }
            // Even a single-digit mark takes at least two bytes per cell in
            // JSON. Reject impossible repeat counts before expanding them.
            if ((rows.length + copies) * (2 * names.length + 2) > 500 * 1024) {
                return setErrorText('The expanded ballots exceed the Sandbox request size. Use fewer copies.')
            }
            for (let i = 0; i < copies; i++) rows.push(row)
        }
        setErrorText('')
        setStatus('calculating')
        const response = await makeRequest({
            cvr: rows, candidates: names, num_winners: nWinners, votingMethod,
        })
        if (request !== latestRequest.current) return
        if (!response) {
            setStatus('failed')
            return setErrorText('Could not load results. Select Get Results to try again.')
        }
        setCount({ ...response, rows })
        setStatus('ready')
    }

    useEffect(() => {
        getResults()
    }, [nWinners, cvr, votingMethod, candidates])

    return (
        <Grid container component="main" spacing={3} sx={{ p: { xs: 1.5, md: 4 }, maxWidth: 1750, mx: 'auto' }}>
            <Grid size={{ xs: 12, md: 4 }}>
                <Grid container spacing={2} sx={{ px: { xs: 0, md: 1 } }}>
                    <Grid size={12}>
                        <Typography component="h1" variant="h4">Voting Sandbox</Typography>
                        <Typography sx={{ mt: 1 }}>Try practice ballots and see how the results change.</Typography>
                    </Grid>
                    <Grid size={12}>
                        <FormControl fullWidth>
                            <InputLabel variant="standard" id="method-label">
                                Voting Method
                            </InputLabel>
                            <Select
                                labelId="method-label"
                                name="Voting Method"
                                label="Voting Method"
                                value={votingMethod}
                                onChange={(e) => setVotingMethod(e.target.value as VotingMethod)}
                            >
                                <MenuItem key="STAR" value="STAR">
                                    STAR
                                </MenuItem>
                                <MenuItem key="STAR_PR" value="STAR_PR">
                                    STAR-PR
                                </MenuItem>
                                <MenuItem key="RankedRobin" value="RankedRobin">
                                    Ranked Robin
                                </MenuItem>
                                <MenuItem key="Approval" value="Approval">
                                    Approval
                                </MenuItem>
                                <MenuItem key="Plurality" value="Plurality">
                                    Plurality
                                </MenuItem>
                                <MenuItem key="IRV" value="IRV">
                                    Ranked Choice Voting (IRV)
                                </MenuItem>
                                <MenuItem key="STV" value="STV">
                                    Single Transferable Vote (STV)
                                </MenuItem>
                            </Select>
                        </FormControl>
                    </Grid>
                    <Grid size={12}>

                        <InputLabel variant="standard" htmlFor="num-winners">
                            Number of Winners
                        </InputLabel>
                        <TextField
                            id="num-winners"
                            name="Number Of Winners"
                            type="number"
                            value={Number.isNaN(nWinners) ? '' : nWinners}
                            onChange={(e) => setNWinners(e.target.value === '' ? NaN : Number(e.target.value))}
                        />
                    </Grid>
                    <Grid size={12}>
                        <InputLabel variant="standard" htmlFor="candidates">
                            Candidates
                        </InputLabel>
                        <TextField
                            fullWidth
                            id="candidates"
                            name="candidates"
                            multiline
                            type="text"
                            value={candidates}
                            helperText="Separate candidate names with commas."
                            onChange={(e) => setCandidates(e.target.value)}
                        />
                    </Grid>
                    <Grid size={12}>
                        <InputLabel variant="standard" htmlFor="cvr">
                            Votes
                        </InputLabel>
                        <TextField
                            fullWidth
                            id="cvr"
                            name="cvr"
                            multiline
                            rows="5"
                            type="text"
                            value={cvr}
                            helperText="Enter one ballot per line, in candidate order. Start a line with “10:” to repeat that ballot ten times."
                            onChange={(e) => setCvr(e.target.value)}
                        />
                        <FormHelperText error role="alert">
                            {errorText}
                        </FormHelperText>
                    </Grid>
                    <Grid size={12}>
                        <PrimaryButton onClick={getResults}>Get Results</PrimaryButton>
                    </Grid>
                    <Grid size={12}>
                        <Typography component="h2" variant="h6">Try a STAR example</Typography>
                        <Typography variant="body2">Each opens in a new tab.</Typography>
                        <Stack spacing={1} sx={{ mt: 1, alignItems: 'flex-start', '& a': { color: '#175847' } }}>
                            <Link target="_blank" rel="noopener" href="?example=snacks">Four snack ballots ↗</Link>
                            <Link target="_blank" rel="noopener" href="?example=ladder">A three-way tie for second ↗</Link>
                            <Link target="_blank" rel="noopener" href="?example=same">Change one score in the tie ↗</Link>
                            <Link href="https://masiarek.github.io/star-secure-spec/phase1/play.html?scenario=breakfast"
                                target="_blank" rel="noopener noreferrer">Explore tiebreaks in the STAR Voting Lab ↗</Link>
                        </Stack>
                        <Typography variant="body2" sx={{ mt: 1 }}>The Lab opens a separate example. Your ballots stay here.</Typography>
                    </Grid>
                </Grid>
            </Grid>
            <Grid size={{ xs: 12, md: 8 }}>
                <Paper elevation={3} sx={{ p: { xs: 1.5, md: 3 }, '@media print': { boxShadow: 'none' } }}>
                    {count ? (
                        <>
                            <Typography role="status" variant="body2" sx={{
                                px: 1, py: 0.75, mb: 1.5, fontWeight: 600, borderRadius: 1,
                                color: status === 'ready' ? '#175847' : '#734309',
                                bgcolor: status === 'ready' ? '#f0f7f1' : '#fff3d8',
                            }}>{statusText[status]}</Typography>
                            <SandboxReportView count={count} current={status === 'ready'} view={view} onChange={setView} />
                        </>
                    ) : (
                        <Typography role="status">{errorText || 'Calculating results…'}</Typography>
                    )}
                </Paper>
            </Grid>
        </Grid>
    )
}
export default Sandbox
