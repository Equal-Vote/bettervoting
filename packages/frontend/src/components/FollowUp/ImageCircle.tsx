import { Box, Button, CircularProgress } from '@mui/material';
import { useSubstitutedTranslation } from '../util';

const SIZE = 72;

interface Props {
    value: string | null; // the image's address
    addLabel: string;
    replaceLabel: string;
    alt: string;
    isUploading: boolean;
    onPick: (file: File) => void;
    onRemove: () => void;
}

// Choose the circle to add or replace an image. The image is shown whole, since a circle would crop wide logos.
export default function ImageCircle({ value, addLabel, replaceLabel, alt, isUploading, onPick, onRemove }: Props) {
    const { t } = useSubstitutedTranslation();
    return (
        <Box sx={{ textAlign: 'center', flexShrink: 0, width: SIZE }}>
            <Box component='label' sx={{
                width: SIZE, height: SIZE, position: 'relative', overflow: 'hidden', cursor: isUploading ? 'default' : 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'text.secondary', fontSize: 14, lineHeight: 1.2,
                ...(value ? {} : { borderRadius: '50%', border: '2px dashed #888', bgcolor: '#f3f6f7', px: 1.5 }),
                '&:hover': { bgcolor: '#e6ecee' },
                '&:focus-within': { outline: '3px solid #02627C', outlineOffset: 2 },
            }}>
                {isUploading ? <CircularProgress size={28} />
                    : value ? <Box component='img' src={value} alt={alt} sx={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
                    : addLabel}
                <Box
                    component='input' type='file' accept='image/*' disabled={isUploading}
                    aria-label={value ? replaceLabel : addLabel}
                    sx={{ position: 'absolute', opacity: 0, width: '1px', height: '1px' }}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                        const file = e.target.files?.[0];
                        e.target.value = ''; // so that choosing the same file again still counts as a change
                        if (file) onPick(file);
                    }}
                />
            </Box>
            {value && !isUploading && <Button size='small' sx={{ textTransform: 'none', minWidth: 0 }} onClick={onRemove}>{t('follow_up.logo.remove')}</Button>}
        </Box>
    );
}
