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

export type ReportView = 'charts' | 'text' | 'full';

interface Props {
    count: SandboxCount;
    current: boolean;
    view: ReportView;
    onChange: (view: ReportView) => void;
}

export default function SandboxReportView({ count, current, view, onChange }: Props) {
    const { results, candidates, rows } = count;
    if (results.votingMethod !== 'STAR' || count.nWinners !== 1) return <SandboxResults count={count} />;
    const textView = view !== 'charts';
    const report = textView ? starReport(results, candidates, rows, view === 'full') : [];
    const comparison = textView ? compareFinalists(results, view === 'full') : null;

    return (
        <>
            <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 2 }}>
                <ToggleButtonGroup size="small" exclusive aria-label="Report view" value={view}
                    onChange={(_, value) => { if (value) onChange(value); }}
                    sx={{ '& button': { px: { xs: 1, sm: 2 }, textTransform: 'none', fontWeight: 600 },
                        '& button.Mui-selected, & button.Mui-selected:hover': { bgcolor: '#175847', color: 'white' } }}>
                    <ToggleButton value="charts">Charts</ToggleButton>
                    <ToggleButton value="text">Text report</ToggleButton>
                    <ToggleButton value="full">Full report</ToggleButton>
                </ToggleButtonGroup>
                {comparison && <Link href="#compare-tiebreaks" sx={{ color: '#175847' }}>Compare tiebreaks ↓</Link>}
                {textView && <Box>
                    <Button size="small" startIcon={<Download />} sx={{ color: '#175847', textTransform: 'none' }}
                        disabled={!current} aria-describedby="sandbox-download-note" onClick={() => download(report.flat().join('\n'))}>Download .txt</Button>
                    <Typography id="sandbox-download-note" variant="caption" component="p">
                        {current ? 'Includes practice ballots' : 'Wait for updated results'}
                    </Typography>
                </Box>}
            </Stack>
            {view === 'full' && <Typography variant="body2" sx={{ mb: 1.5 }}>
                See how the scores add up, compare each pair of candidates and check where other methods disagree.
            </Typography>}
            {textView ? (
                <>
                    <Box component="pre" aria-label="BetterVoting STAR text report" sx={{
                        bgcolor: '#222834', color: '#f4f7fb', p: { xs: 2, md: 3 }, m: 0, borderRadius: 2,
                        font: '0.95rem/1.55 ui-monospace, monospace', whiteSpace: 'pre-wrap',
                        overflowX: 'auto', overflowWrap: 'anywhere',
                        textAlign: 'left', '@media print': { color: 'black', bgcolor: 'white', whiteSpace: 'pre-wrap' },
                    }}>{report.map((line, i) => (
                        <span key={i}>
                            {i > 0 && '\n'}
                            {Array.isArray(line) ? (
                                <Box component="span" sx={{
                                    display: 'inline-block', verticalAlign: 'top', maxWidth: '100%',
                                    whiteSpace: 'pre', overflowX: 'auto',
                                    '@media print': { whiteSpace: 'pre-wrap', overflow: 'visible' },
                                }}>{line.join('\n')}</Box>
                            ) : line}
                        </span>
                    ))}</Box>
                    <Typography variant="body2" sx={{ my: 1.5, color: 'text.secondary' }}>
                        BetterVoting counted these ballots.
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
