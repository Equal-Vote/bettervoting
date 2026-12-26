import http from 'http';
import { AddressInfo } from 'net';
import { inspect } from 'util';
import KeycloakService from '../Services/Keycloak/KeycloakService';
import Logger from '../Services/Logging/Logger';
import { TestLoggerImpl } from '../Services/Logging/TestLoggerImpl';
import testInputs from './testInputs';

const USER_ID = testInputs.keycloakUserId;
const ctx = Logger.createContext('keycloakService.test');

type Reply = { status: number; body: unknown };

// Stands in for Keycloak over real HTTP. The replies are copied from Keycloak 24.0.1.
let server: http.Server;
let requests: { path: string; authorization?: string; body: string }[];
let tokenReplies: Reply[];
let userReply: Reply;

const tokenReply = (token: string, expires_in = 300): Reply => ({ status: 200, body: { access_token: token, expires_in, token_type: 'Bearer' } });
const found = (overrides: object = {}): Reply => ({ status: 200, body: { id: USER_ID, username: 'alice', email: 'alice@example.com', emailVerified: true, ...overrides } });

const TOKEN_PATH = '/realms/Dev/protocol/openid-connect/token';
const tokenRequests = () => requests.filter(r => r.path === TOKEN_PATH);

const originalEnv = process.env;
beforeEach(async () => {
    requests = [];
    tokenReplies = [tokenReply('token-1')];
    userReply = found();
    server = http.createServer((req, res) => {
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', () => {
            requests.push({ path: req.url ?? '', authorization: req.headers.authorization, body });
            const reply = req.url === TOKEN_PATH
                ? (tokenReplies.length > 1 ? tokenReplies.shift() as Reply : tokenReplies[0])
                : userReply;
            res.writeHead(reply.status, { 'Content-Type': 'application/json' });
            res.end(typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body));
        });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    process.env = {
        ...originalEnv,
        KEYCLOAK_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/realms/Dev/protocol/openid-connect`,
        KEYCLOAK_USER_LOOKUP_CLIENT_ID: 'user-lookup',
        KEYCLOAK_USER_LOOKUP_CLIENT_SECRET: 'lookup-secret',
    };
});

afterEach(async () => {
    process.env = originalEnv;
    jest.useRealTimers();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
});

describe('KeycloakService.getUserEmail', () => {
    test("returns the user's email and whether it's verified", async () => {
        const user = await new KeycloakService().getUserEmail(USER_ID, ctx);

        expect(user).toEqual({ email: 'alice@example.com', emailVerified: true });
        expect(requests[1]).toMatchObject({ path: `/admin/realms/Dev/users/${USER_ID}`, authorization: 'Bearer token-1' });
    });

    test('counts a user with no email or verified flag as unverified', async () => {
        userReply = { status: 200, body: { id: USER_ID, username: 'alice' } };

        expect(await new KeycloakService().getUserEmail(USER_ID, ctx)).toEqual({ email: null, emailVerified: false });
    });

    test('returns null when Keycloak has no such user', async () => {
        userReply = { status: 404, body: { error: 'User not found' } };

        expect(await new KeycloakService().getUserEmail(USER_ID, ctx)).toBeNull();
    });

    // 'count' and '..' would reach other admin endpoints
    test.each(['v-abc123', 'count', '..', '', USER_ID.toUpperCase()])('returns null without asking Keycloak for %p, which is not a Keycloak user ID', async (id) => {
        expect(await new KeycloakService().getUserEmail(id, ctx)).toBeNull();
        expect(requests).toEqual([]);
    });

    test.each([
        ['a server error', { status: 503, body: 'down' }],
        ['a missing role', { status: 403, body: { error: 'unknown_error' } }],
        ['a 404 that is not about the user', { status: 404, body: { error: 'Realm not found.' } }],
        ['a 404 from a proxy', { status: 404, body: '<html>Not Found</html>' }],
        ['a reply that is not JSON', { status: 200, body: '<html>Welcome</html>' }],
        ['a reply for another user', { status: 200, body: { id: 'other', email: 'other@example.com' } }],
    ])('throws on %s', async (_name, reply) => {
        userReply = reply;

        await expect(new KeycloakService().getUserEmail(USER_ID, ctx)).rejects.toThrow('Keycloak user lookup failed');
    });

    test.each([
        ['is refused', { status: 401, body: { error: 'unauthorized_client' } }],
        ['has no token in it', { status: 200, body: {} }],
    ])('throws when the token request %s', async (_name, reply) => {
        tokenReplies = [reply];

        await expect(new KeycloakService().getUserEmail(USER_ID, ctx)).rejects.toThrow('Keycloak user lookup failed');
    });

    test("throws when Keycloak can't be reached", async () => {
        process.env.KEYCLOAK_URL = 'http://127.0.0.1:1/realms/Dev/protocol/openid-connect';

        await expect(new KeycloakService().getUserEmail(USER_ID, ctx)).rejects.toThrow('Keycloak user lookup failed');
    });

    test.each(['KEYCLOAK_URL', 'KEYCLOAK_USER_LOOKUP_CLIENT_ID', 'KEYCLOAK_USER_LOOKUP_CLIENT_SECRET'])('without %s, only the lookup fails', async (name) => {
        delete process.env[name];
        const service = new KeycloakService();

        await expect(service.getUserEmail(USER_ID, ctx)).rejects.toThrow('Keycloak user lookup failed');
        expect(requests).toEqual([]);
    });

    describe('access token', () => {
        test('is reused until it expires', async () => {
            jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask'] });
            tokenReplies = [tokenReply('token-1', 300), tokenReply('token-2', 300)];
            const service = new KeycloakService();

            await service.getUserEmail(USER_ID, ctx);
            jest.setSystemTime(Date.now() + 200_000);
            await service.getUserEmail(USER_ID, ctx);
            expect(tokenRequests()).toHaveLength(1);

            jest.setSystemTime(Date.now() + 100_000);
            await service.getUserEmail(USER_ID, ctx);
            expect(tokenRequests()).toHaveLength(2);
            expect(requests[requests.length - 1].authorization).toBe('Bearer token-2');
        });

        test('is requested once for lookups made at the same time', async () => {
            const service = new KeycloakService();

            await Promise.all([service.getUserEmail(USER_ID, ctx), service.getUserEmail(USER_ID, ctx)]);

            expect(tokenRequests()).toHaveLength(1);
        });

        test('is requested again after a failed token request', async () => {
            tokenReplies = [{ status: 503, body: '' }, tokenReply('token-2')];
            const service = new KeycloakService();

            await expect(service.getUserEmail(USER_ID, ctx)).rejects.toThrow();
            expect(await service.getUserEmail(USER_ID, ctx)).toMatchObject({ emailVerified: true });
        });

        // e.g. after Keycloak's keys change, or the role was granted after the token was issued
        test.each([401, 403])('is replaced after Keycloak refuses it with a %i', async (status) => {
            tokenReplies = [tokenReply('token-1'), tokenReply('token-2')];
            const service = new KeycloakService();
            userReply = { status, body: {} };
            await expect(service.getUserEmail(USER_ID, ctx)).rejects.toThrow();

            userReply = found();
            await service.getUserEmail(USER_ID, ctx);

            expect(requests[requests.length - 1].authorization).toBe('Bearer token-2');
        });
    });

    test('keeps emails and credentials out of the logs and the errors it throws', async () => {
        const logger = new TestLoggerImpl().setup();
        const service = new KeycloakService();
        const errors: unknown[] = [];

        await service.getUserEmail(USER_ID, ctx);
        // Failures whose replies carry the values we have to keep out
        for (const reply of [{ status: 500, body: 'alice@example.com token-1 lookup-secret' }, found({ id: 'other' })]) {
            userReply = reply;
            await service.getUserEmail(USER_ID, ctx).catch(err => errors.push(err));
        }
        tokenReplies = [{ status: 401, body: 'lookup-secret' }];
        await new KeycloakService().getUserEmail(USER_ID, ctx).catch(err => errors.push(err));

        expect(errors).toHaveLength(3);
        const output = logger.logs.join('\n') + errors.map(err => inspect(err, { depth: null, showHidden: true })).join('\n');
        expect(output).toContain('KeycloakService.getUserEmail');
        expect(output).not.toMatch(/alice|token-1|lookup-secret/);
    });
});
