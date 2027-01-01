import { Uid } from "./Uid";
import { Approval, APPROVALS, VersionInfo } from "./VersionInfo";

export interface Quote extends VersionInfo {
    quote_id: Uid;
    user_id: Uid | null; // the Account it belongs to, if any
    follow_up_id: Uid | null; // the Follow-up it came from, if any
    quote_text: string;
    author_name: string | null;
    author_title: string | null;
    author_photo: string | null; // URL
    organization_name: string | null; // only for quotes with no Account
    source_link: string | null; // only for quotes with no Account
    approval: Approval;
    first_published_date: string | null;
    deleted: boolean;
}

export function quoteValidation(obj: Quote): string | null {
    if (!obj || typeof obj !== 'object') return "Quote is missing";
    if (typeof obj.quote_id !== 'string' || !obj.quote_id) return "Invalid quote_id";
    if (typeof obj.quote_text !== 'string') return "Invalid quote_text";
    if (!obj.quote_text.trim()) return "A quote needs its text";
    for (const name of ['user_id', 'follow_up_id', 'author_name', 'author_title', 'author_photo', 'organization_name', 'source_link', 'first_published_date'] as const) {
        if (obj[name] !== null && typeof obj[name] !== 'string') return `Invalid ${name}`;
    }
    if (!APPROVALS.includes(obj.approval)) return "Invalid approval";
    if (typeof obj.deleted !== 'boolean') return "Invalid deleted";
    return null;
}
