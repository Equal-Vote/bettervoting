import { ReactNode } from 'react';
import { Typography } from '@mui/material';

interface Props {
    children: ReactNode;
    sx?: object;
}

export default function Note({ children, sx = {} }: Props) {
    return <Typography sx={{ fontSize: 15, color: 'text.secondary', ...sx }}>{children}</Typography>;
}
