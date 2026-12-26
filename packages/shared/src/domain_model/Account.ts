import { Uid } from "./Uid";
import { Approval, VersionInfo } from "./VersionInfo";

export type Sector = 'political' | 'union' | 'club' | 'open_source';

export interface Account extends VersionInfo {
    user_id: Uid; // Keycloak user id
    organization_name: string | null;
    logo: string | null; // URL
    show_organization: boolean | null; // may we show the name and logo? null = unanswered
    sector: Sector | null; // set only by staff
    approval: Approval;
    first_published_date: string | null;
}
