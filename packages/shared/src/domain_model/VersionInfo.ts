// Stored on every row of the tables where each save adds a row (Account, Follow-up and Quote).
// The rows with head=false are the history of what people agreed to.
export interface VersionInfo {
    update_date: string; // Date.now() of the save, like elections. Always increases between a record's saves
    head: boolean;       // true only on the record's current row
    updated_by: string;  // a staff member's user id, UPDATED_BY_EMAIL_LINK, or the name of the code that made the row
    staff_note: string | null; // only staff may see this
}

export const UPDATED_BY_EMAIL_LINK = 'email link';

// Items that need approval are public only while their current row is approved
export const APPROVALS = ['pending', 'approved', 'denied'] as const;
export type Approval = typeof APPROVALS[number];
