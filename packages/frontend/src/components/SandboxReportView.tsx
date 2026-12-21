import { Box, Button, Link, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { Download } from '@mui/icons-material';
import SandboxResults, { SandboxCount } from './SandboxResults';
import { compareFinalists, starReport } from './sandboxStarReport';

function download(text: string) {
    const link = document.createElement('a');
    link.download = 'bettervoting-sandbox-star.txt';
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

interface Props {
    count: SandboxCount;
    current: boolean;
    textView: boolean;
    onChange: (showText: boolean) => void;
}

export default function SandboxReportView({ count, current, textView, onChange }: Props) {
    const { results, candidates, rows } = count;
    if (results.votingMethod !== 'STAR' || count.nWinners !== 1) return <SandboxResults count={count} />;
    const report = textView ? starReport(results, candidates, rows) : '';
    const comparison = textView ? compareFinalists(results) : null;

    return (
        <>
            <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 2 }}>
                <ToggleButtonGroup size="small" exclusive aria-label="Report view" value={textView ? 'text' : 'charts'}
                    onChange={(_, value) => { if (value) onChange(value === 'text'); }}
                    sx={{ '& button': { px: 2, textTransform: 'none', fontWeight: 600 },
                        '& button.Mui-selected, & button.Mui-selected:hover': { bgcolor: '#175847', color: 'white' } }}>
                    <ToggleButton value="charts">Charts</ToggleButton>
                    <ToggleButton value="text">Text report</ToggleButton>
                </ToggleButtonGroup>
                {comparison && <Link href="#compare-tiebreaks" sx={{ color: '#175847' }}>Compare tiebreaks ↓</Link>}
                {textView && <Box>
                    <Button size="small" startIcon={<Download />} sx={{ color: '#175847', textTransform: 'none' }}
                        disabled={!current} aria-describedby="sandbox-download-note" onClick={() => download(report)}>Download .txt</Button>
                    <Typography id="sandbox-download-note" variant="caption" component="p">
                        {current ? 'Includes practice ballots' : 'Wait for updated results'}
                    </Typography>
                </Box>}
            </Stack>
            {textView ? (
                <>
                    <Box component="pre" aria-label="BetterVoting STAR text report" sx={{
                        bgcolor: '#222834', color: '#f4f7fb', p: { xs: 2, md: 3 }, m: 0, borderRadius: 2,
                        font: '0.95rem/1.55 ui-monospace, monospace', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
                        textAlign: 'left', '@media print': { color: 'black', bgcolor: 'white' },
                    }}>{report}</Box>
                    <Typography variant="body2" sx={{ my: 1.5, color: 'text.secondary' }}>
                        BetterVoting counted these ballots. Larry Hastings’ starvote inspired the report format.
                    </Typography>
                    {comparison && <Box id="compare-tiebreaks" tabIndex={-1} sx={{ bgcolor: '#f0f7f1', borderLeft: '4px solid #30705b',
                        p: 2, scrollMarginTop: '6rem', overflowWrap: 'anywhere' }}>
                        <Typography component="h2" variant="h6">What if we used a different tiebreak?</Typography>
                        <Typography>{comparison}</Typography>
                    </Box>}
                </>
            ) : results.summaryData.nTallyVotes === 0 ? (
                <Typography>No ballots to tally. Each ballot gives every choice the same score. Try giving two choices different scores.</Typography>
            ) : <SandboxResults count={count} />}
        </>
    );
}
