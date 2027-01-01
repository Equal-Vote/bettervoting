import { ReactNode } from 'react';
import { Box, Typography } from '@mui/material';

export default function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <Box component='section' sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            <Typography component='h2' sx={{ fontSize: 20, fontWeight: 700, lineHeight: 1.3 }}>{title}</Typography>
            {children}
        </Box>
    );
}
