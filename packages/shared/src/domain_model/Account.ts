import { Uid } from "./Uid";
import { Approval, APPROVALS, VersionInfo } from "./VersionInfo";

const SECTORS = ['political', 'union', 'club', 'open_source'] as const;
export type Sector = typeof SECTORS[number];

export interface Account extends VersionInfo {
    user_id: Uid; // Keycloak user id
    organization_name: string | null;
    logo: string | null; // URL
    show_organization: boolean | null; // may we show the name and logo? null = unanswered
    sector: Sector | null; // set only by staff
    approval: Approval;
    first_published_date: string | null;
}

export function accountValidation(obj: Account): string | null {
    if (!obj || typeof obj !== 'object') return "Account is missing";
    if (typeof obj.user_id !== 'string' || !obj.user_id) return "Invalid user_id";
    for (const name of ['organization_name', 'logo', 'first_published_date'] as const) {
        if (obj[name] !== null && typeof obj[name] !== 'string') return `Invalid ${name}`;
    }
    if (obj.show_organization !== null && typeof obj.show_organization !== 'boolean') return "Invalid show_organization";
    if (obj.sector !== null && !SECTORS.includes(obj.sector)) return "Invalid sector";
    if (!APPROVALS.includes(obj.approval)) return "Invalid approval";
    return null;
}
