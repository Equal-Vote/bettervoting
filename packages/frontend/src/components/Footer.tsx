import Container from '@mui/material/Container';
import Typography from '@mui/material/Typography';
import Link from '@mui/material/Link';
import Grid from '@mui/material/Grid';
import { Facebook, Instagram, X, GitHub } from '@mui/icons-material';
import { Box, Tooltip } from '@mui/material';
import { useSubstitutedTranslation, MailTo } from './util';

const blueskyProfiles = [
	{ name: 'STAR Voting', handle: 'starvoting.bsky.social' },
	{ name: 'Equal Vote Coalition', handle: 'equalvote.bsky.social' },
];

export default function Footer() {
	const { t } = useSubstitutedTranslation();
	return (
		<Box
			sx={{
				backgroundColor: 'black',
				color: 'white',
				p: 6,
				width: '100%',
				mt: 'auto',
				'@media print': {
					display: 'none'
				}
			}}
		>
			<Container maxWidth="lg">
				<Grid container spacing={5}>
					<Grid size={{ xs: 12, md: 4 }}>
						<Typography
							variant="h6"
              component="h2"
							gutterBottom
							sx={{
								textAlign: { xs: 'center', md: 'left' },
							}}
						>
							{t('footer.project_title')}
						</Typography>
						<Typography
							variant="body2"
							sx={{ textAlign: 'left' }}
						>
							{t('footer.project_description', {newWindow: true})}
						</Typography>
						<br/>
						<Link
							href="https://www.starvoting.org/"
							target = "_blank"
							sx={{
								color: 'var(--brand-pop)',
								textDecoration: 'underline',
							}}
						>
							starvoting.org
						</Link>
						<br />
            <Tooltip title="Equal Vote Coalition" arrow placement="top">
              <Link
                href="https://www.equal.vote/"
				target = "_blank"
                sx={{ 
                  color: 'var(--brand-pop)',
                  textDecoration: 'underline',
                }}
              >
                equal.vote
              </Link>
            </Tooltip>
            <br />
              <MailTo>
				elections@equal.vote
			  </MailTo>
					</Grid>
					<Grid size={{ xs: 12, md: 4 }}>
						<Typography
							variant="h6"
              component="h2"
							gutterBottom
							sx={{
								pl: 1,
								pr: 1,
								textAlign: { xs: 'center', md: 'left' },
							}}
						>
							{t('footer.about_us_title')}
						</Typography>
						<Typography
							variant="body2"
							sx={{
								pl: 1,
								pr: 1,
							}}
						>
							{t('footer.about_us_description')}
						</Typography>
					</Grid>
					<Grid size={{ xs: 12, md: 4 }}>
						<Box
							component="img"
							alt="Equal Vote Coalition Logo"
							src="/images/evc_logo.png"
							
							sx={{
								width: '100%',
								padding: 2,
								background: 'black',
							}}
						/>
						<Typography
							variant="body2"
							gutterBottom
							sx={{
								pl: 1,
								pr: 1,
								textAlign: {
									xs: 'center',
									md: 'left',
								},
								marginTop: 2,
							}}
						>
							{t('footer.social_action')}
						</Typography>
						<Box
							sx={{
								display: 'flex',
								justifyContent: {
									xs: 'center',
									md: 'flex-start',
								},
							}}
						>
							<Link
								aria-label="STAR Voting Facebook page"
								href="https://www.facebook.com/STARVoting"
								target = "_blank"
								color="inherit"
								sx={{ pl: 1, pr: 1 }}
							>
								<Facebook />
							</Link>
							<Link
								aria-label="STAR Voting Instagram page"
								href="https://www.instagram.com/starvoting/"
								target = "_blank"
								color="inherit"
								sx={{ pl: 1, pr: 1 }}
							>
								<Instagram />
							</Link>
							<Link
								aria-label="STAR Voting X page"
								href="https://twitter.com/5starvoting"
								target = "_blank"
								color="inherit"
								sx={{ pl: 1, pr: 1 }}
							>
								<X />
							</Link>
							<Link
								aria-label="Equal Vote GitHub"
								href="https://github.com/Equal-Vote"
								target = "_blank"
								color="inherit"
								sx={{ pl: 1, pr: 1 }}
							>
								<GitHub />
							</Link>
						</Box>
						<Box
							role="group"
							aria-label="Bluesky"
							sx={{
								display: 'flex',
								flexDirection: 'column',
								alignItems: { xs: 'center', md: 'flex-start' },
								px: 1,
								mt: 2,
							}}
						>
							<Typography variant="body2" sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
								<img src="/images/bluesky.svg" alt="" width="22" height="20" />
								Bluesky
							</Typography>
							{blueskyProfiles.map(({ name, handle }) => (
								<Link
									key={handle}
									href={`https://bsky.app/profile/${handle}`}
									aria-label={`${name} on Bluesky`}
									target="_blank"
									rel="noopener noreferrer"
									variant="body2"
									sx={{ color: 'var(--brand-pop)', py: 0.5 }}
								>
									{name}
								</Link>
							))}
						</Box>
					</Grid>
				</Grid>
				{/* Commenting out copyright until that's figured out */}
				{/* <Box sx={{ mt: 5 }}>
          <Typography variant="body2" color="text.secondary" align="center">
            {"Copyright © "}
            <Link color="inherit" href="https://your-website.com/">
              Your Website
            </Link>{" "}
            {new Date().getFullYear()}
            {"."}
          </Typography>
        </Box> */}
			</Container>
		</Box>
	);
}
