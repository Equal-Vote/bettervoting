const KEYCLOAK_USER_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

// Keycloak's user ids are UUIDs, which it always writes in lowercase, and an election's owner_id is a copy of one. Any
// other owner_id is a temporary visitor's ("v-..."), a placeholder or missing, and its owner never logged in.
// Uppercase doesn't count: Keycloak, our owner checks and the Account table all compare ids exactly.
export function isKeycloakUserId(id: string | null | undefined): id is string {
    return KEYCLOAK_USER_ID.test(id ?? '');
}
