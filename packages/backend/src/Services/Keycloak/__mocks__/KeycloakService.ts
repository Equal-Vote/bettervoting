import { ILoggingContext } from '../../Logging/ILogger';
import { KeycloakUserEmail } from '../KeycloakService';

export default class KeycloakService {
    // Every user ID looked up, in order
    public lookups: string[] = [];
    private _users = new Map<string, KeycloakUserEmail>();
    private _unavailable = false;

    // What getUserEmail returns for this user ID. Any other ID is a missing user.
    setUser(userId: string, user: KeycloakUserEmail) {
        this._users.set(userId, user);
    }

    // Makes every lookup throw, as if Keycloak couldn't be reached
    setUnavailable(unavailable = true) {
        this._unavailable = unavailable;
    }

    async getUserEmail(userId: string, _ctx: ILoggingContext): Promise<KeycloakUserEmail | null> {
        this.lookups.push(userId);
        if (this._unavailable) {
            throw new Error('Keycloak user lookup failed: no response (ECONNREFUSED)');
        }
        return this._users.get(userId) ?? null;
    }

    clear() {
        this.lookups = [];
        this._users.clear();
        this._unavailable = false;
    }
}
