import { flushSync } from 'react-dom';
import { Box, Button, TextField, Typography } from '@mui/material';
import { QuoteEdit, SavedQuote } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import useConfirm from '../ConfirmationDialogProvider';
import { useSubstitutedTranslation } from '../util';
import ImageCircle from './ImageCircle';
import Section, { Note } from './Section';
import { blankQuote, findDraft, lacksText, QuoteDrafts, QuoteId, removeDraft, updateDraft } from './quoteDrafts';

const textFieldId = (quote_id: QuoteId) => `quote-text-${quote_id ?? 'new'}`;
export const focusQuote = (quote_id: QuoteId) => document.getElementById(textFieldId(quote_id))?.focus();

const smallButton = { textTransform: 'none', minWidth: 0 };

interface CardProps {
    draft: QuoteEdit;
    onChange: (changes: Partial<QuoteEdit>) => void;
    showLacksText: boolean;
    isUploading: boolean;
    onPickPhoto: (file: File) => void;
    disabled: boolean;
}

// Laid out like the finished quote card: photo on the left, words and name on the right
const QuoteCard = ({ draft, onChange, showLacksText, isUploading, onPickPhoto, disabled }: CardProps) => {
    const { t } = useSubstitutedTranslation();
    const showError = showLacksText && lacksText(draft);
    return (
        <Box sx={{ display: 'flex', gap: 2, mt: 0.5 }}>
            <ImageCircle
                value={draft.author_photo} isUploading={isUploading} disabled={disabled} crop
                addLabel={t('follow_up.quote.add_photo')} replaceLabel={t('follow_up.quote.replace_photo')}
                removeLabel={t('follow_up.quote.remove_photo')} alt={t('follow_up.quote.photo_alt')}
                onPick={onPickPhoto} onRemove={() => onChange({ author_photo: null })}
            />
            <Box sx={{ flex: 1, minWidth: 0, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1 }}>
                <TextField
                    id={textFieldId(draft.quote_id)} label={t('follow_up.quote.text')} multiline minRows={2} disabled={disabled} sx={{ gridColumn: '1 / -1' }}
                    value={draft.quote_text} onChange={e => onChange({ quote_text: e.target.value })}
                    error={showError}
                    helperText={showError && t(draft.quote_id === null ? 'follow_up.quote.lacks_text' : 'follow_up.quote.saved_lacks_text')}
                />
                <TextField
                    size='small' label={t('follow_up.quote.name')} disabled={disabled}
                    value={draft.author_name ?? ''} onChange={e => onChange({ author_name: e.target.value })}
                />
                <TextField
                    size='small' label={t('follow_up.quote.author_title')} disabled={disabled}
                    value={draft.author_title ?? ''} onChange={e => onChange({ author_title: e.target.value })}
                />
            </Box>
        </Box>
    );
};

interface Props {
    saved: SavedQuote[];
    drafts: QuoteDrafts;
    updateDrafts: (change: (current: QuoteDrafts) => QuoteDrafts) => void;
    showLacksText: boolean; // after trying to save quotes with no text
    isUploading: (quote_id: QuoteId) => boolean;
    onPickPhoto: (quote_id: QuoteId, file: File) => void;
    onDelete: (quote_id: string) => void;
    disabled: boolean;
}

export default function QuoteSection({ saved, drafts, updateDrafts, showLacksText, isUploading, onPickPhoto, onDelete, disabled }: Props) {
    const { t } = useSubstitutedTranslation();
    const confirm = useConfirm();
    const listed = saved.filter(({ quote_id }) => !findDraft(drafts, quote_id));
    const edited = saved.map(({ quote_id }) => findDraft(drafts, quote_id)).filter(draft => draft !== undefined);
    // The first quote's card is there from the start
    const added = findDraft(drafts, null) ?? (saved.length === 0 ? blankQuote : undefined);

    const write = (draft: QuoteEdit) => {
        // Now rather than later, so that the card is there to focus
        flushSync(() => updateDrafts(current => [...removeDraft(current, draft.quote_id), draft]));
        focusQuote(draft.quote_id);
    };
    const confirmDelete = async (quote_id: string) => {
        const confirmed = await confirm({
            title: t('follow_up.quote.delete_title'),
            message: t('follow_up.quote.delete_message'),
            cancel: t('follow_up.quote.delete_cancel'),
            submit: t('follow_up.quote.delete_confirm'),
        });
        if (confirmed) onDelete(quote_id);
    };
    const deleteButton = (quote_id: string, describedBy?: string) => (
        <Button size='small' color='error' sx={smallButton} disabled={disabled} aria-describedby={describedBy} onClick={() => confirmDelete(quote_id)}>
            {t('follow_up.quote.delete')}
        </Button>
    );
    const card = (draft: QuoteEdit) => (
        <QuoteCard
            draft={draft} onChange={changes => updateDrafts(current => updateDraft(current, draft.quote_id, changes))}
            showLacksText={showLacksText} disabled={disabled}
            isUploading={isUploading(draft.quote_id)} onPickPhoto={file => onPickPhoto(draft.quote_id, file)}
        />
    );

    return (
        <Section title={t('follow_up.quote.title')}>
            <Typography>{t('follow_up.quote.question')}</Typography>
            {listed.length > 0 && <Box>
                {listed.map(quote => {
                    const textId = `saved-quote-${quote.quote_id}`;
                    return (
                        <Box key={quote.quote_id} sx={{ py: 1.5, borderBottom: '1px solid #ddd' }}>
                            <Typography id={textId} sx={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>“{quote.quote_text}”</Typography>
                            <Note sx={{ overflowWrap: 'anywhere' }}>{[quote.author_name || t('follow_up.quote.no_name'), quote.author_title].filter(Boolean).join(', ')}</Note>
                            <Button size='small' sx={{ ...smallButton, ml: -0.5, mr: 1 }} disabled={disabled} aria-describedby={textId} onClick={() => write(quote)}>
                                {t('follow_up.quote.edit')}
                            </Button>
                            {deleteButton(quote.quote_id, textId)}
                        </Box>
                    );
                })}
            </Box>}
            {(edited.length > 0 || added) && <Note>{t('follow_up.quote.note')}</Note>}
            {edited.map(draft => (
                <Box key={draft.quote_id}>
                    {card(draft)}
                    {/* Lines up with the fields: the 72px circle and the 16px gap */}
                    <Box sx={{ ml: '84px', mt: 0.5 }}>
                        <Button size='small' sx={{ ...smallButton, mr: 1 }} disabled={disabled} onClick={() => updateDrafts(current => removeDraft(current, draft.quote_id))}>
                            {t('keyword.cancel')}
                        </Button>
                        {deleteButton(draft.quote_id)}
                    </Box>
                </Box>
            ))}
            {added ? card(added) : (
                <Button variant='outlined' sx={{ textTransform: 'none', alignSelf: 'flex-start' }} disabled={disabled} onClick={() => write(blankQuote)}>
                    {t('follow_up.quote.add_another')}
                </Button>
            )}
        </Section>
    );
}
