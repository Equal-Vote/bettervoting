import { Uid } from "./Uid";
import { Approval, VersionInfo } from "./VersionInfo";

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
