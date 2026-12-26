import { ILoggingContext } from '../Logging/ILogger';
import Logger from '../Logging/Logger';

export interface KeycloakUserEmail {
    email: string | null;
    emailVerified: boolean;
}

interface KeycloakConfig {
    tokenUrl: string;
    usersUrl: string;
    clientId: string;
    clientSecret: string;
}

interface CachedToken {
    value: Promise<string>;
    expiresAt: number; // Infinity while the request is under way, 0 once it has failed
}

const REQUEST_TIMEOUT_MS = 10_000;
// Replace a token this long before it expires, so it can't expire on its way to Keycloak
const TOKEN_EXPIRY_MARGIN_MS = 30_000;

// Keycloak's user IDs are UUIDs. Anything else, like a temporary owner's v-abc123, never logged in.
const KEYCLOAK_USER_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

// Callers log these errors, and pg-boss stores them with the failed job, so the message must
// never include a response body, an email address or a credential.
function lookupError(reason: string): Error {
    return new Error(`Keycloak user lookup failed: ${reason}`);
}

// Read on each lookup rather than at startup, so the server still starts without them
function readConfig(): KeycloakConfig {
    const clientId = process.env.KEYCLOAK_USER_LOOKUP_CLIENT_ID;
    const clientSecret = process.env.KEYCLOAK_USER_LOOKUP_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
        throw lookupError('KEYCLOAK_USER_LOOKUP_CLIENT_ID and KEYCLOAK_USER_LOOKUP_CLIENT_SECRET must both be set');
    }
    // KEYCLOAK_URL looks like https://host/realms/Dev/protocol/openid-connect
    const [, base, realm] = process.env.KEYCLOAK_URL?.match(/^(.+)\/realms\/([^/]+)\/protocol\/openid-connect$/) ?? [];
    if (!base) {
        throw lookupError('KEYCLOAK_URL is missing or not an openid-connect URL');
    }
    return {
        tokenUrl: `${process.env.KEYCLOAK_URL}/token`,
        usersUrl: `${base}/admin/realms/${realm}/users`,
        clientId,
        clientSecret,
    };
}

async function request(url: string, init: RequestInit): Promise<{ status: number; body: Record<string, unknown> | null }> {
    try {
        const res = await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
        const text = await res.text();
        return { status: res.status, body: parseObject(text) };
    } catch (err: unknown) {
        // Leave out the message: fetch puts the token in it if the header is invalid.
        // The reason for a network error, like ECONNREFUSED, is in the cause.
        const { name, cause } = err as Error & { cause?: { code?: string } };
        throw lookupError(`no response (${cause?.code ?? name})`);
    }
}

function parseObject(text: string): Record<string, unknown> | null {
    try {
        const parsed: unknown = JSON.parse(text);
        return typeof parsed === 'object' && parsed !== null ? parsed as Record<string, unknown> : null;
    } catch {
        return null;
    }
}

export default class KeycloakService {
    private _token: CachedToken | undefined;

    // Looks up a user's current email by their Keycloak user ID, e.g. an election's owner_id.
    // Returns null if there's no such user, so there's no point trying again. Throws if we couldn't
    // find out (Keycloak is unreachable, refused us or isn't configured), so it's worth a retry.
    async getUserEmail(userId: string, ctx: ILoggingContext): Promise<KeycloakUserEmail | null> {
        Logger.debug(ctx, `KeycloakService.getUserEmail ${userId}`);
        if (!KEYCLOAK_USER_ID.test(userId)) return null;

        const config = readConfig();
        const token = await this.accessToken(config);
        const { status, body } = await request(`${config.usersUrl}/${userId}`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        // The token may be stale: Keycloak's keys changed, or view-users was granted after it was issued
        if (status === 401 || status === 403) this._token = undefined;
        // A wrong realm or a proxy that hides /admin is also a 404, and doesn't mean the user is missing
        if (status === 404 && body?.error === 'User not found') return null;
        if (status !== 200) throw lookupError(`user request returned HTTP ${status}`);
        if (body?.id !== userId) throw lookupError('user request returned an unexpected body');
        return {
            email: typeof body.email === 'string' ? body.email : null,
            emailVerified: body.emailVerified === true,
        };
    }

    // Caches the promise rather than the token, so simultaneous lookups share one request
    private accessToken(config: KeycloakConfig): Promise<string> {
        if (this._token && Date.now() < this._token.expiresAt) return this._token.value;
        const token: CachedToken = {
            expiresAt: Infinity,
            value: this.requestToken(config).then(({ value, expiresIn }) => {
                token.expiresAt = Date.now() + expiresIn * 1000 - TOKEN_EXPIRY_MARGIN_MS;
                return value;
            }, (err: unknown) => {
                token.expiresAt = 0;
                throw err;
            }),
        };
        this._token = token;
        return token.value;
    }

    private async requestToken({ tokenUrl, clientId, clientSecret }: KeycloakConfig): Promise<{ value: string; expiresIn: number }> {
        const { status, body } = await request(tokenUrl, {
            method: 'POST',
            body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret }),
        });
        if (status !== 200) throw lookupError(`token request returned HTTP ${status}`);
        if (typeof body?.access_token !== 'string' || typeof body.expires_in !== 'number') throw lookupError('token request returned an unexpected body');
        return { value: body.access_token, expiresIn: body.expires_in };
    }
}
