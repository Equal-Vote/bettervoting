import express, { Request } from 'express';
import request from 'supertest';
import { Election } from '@equal-vote/star-vote-shared/domain_model/Election';
import { errorCatch } from '../errorCatchMiddleware';
import ServiceLocator from '../ServiceLocator';
import { tokenRateLimit } from '../tokenRateLimit';
import { TestHelper } from './TestHelper';
import testInputs from './testInputs';

const th = new TestHelper();
const ctx = { contextId: 'test' };

afterEach(() => {
    jest.restoreAllMocks();
    th.logger.clear();
});

describe('Follow-up rate limit', () => {
    let count = 0;
    const newToken = async () => {
        const election_id = `limited${count++}`;
        await ServiceLocator.electionsDb().createElection({ ...testInputs.Election1, election_id, owner_id: '7bdcad1b-55cd-4cfd-842f-6be3fa89f1c3' } as Election, ctx, 'test');
        return (await ServiceLocator.followUpsDb().findOrCreateForElection(election_id, 'script', ctx)).token!;
    };
    const open = (path: string) => th.getRequest(`/API/FollowUp/${path}`, null);

    it('refuses too many requests with one token, while other tokens still work', async () => {
        const [token, other] = [await newToken(), await newToken()];
        for (let i = 0; i < 60; i++) expect((await open(token)).statusCode).toBe(200);

        const refused = await open(token);
        expect(refused.statusCode).toBe(429);
        expect(refused.body.error).toMatch(/^This link has been used too many times\. Please try again in 10 minutes/);
        expect(Number(refused.headers['retry-after'])).toBeGreaterThan(500);
        expect((await th.postRequest(`/API/FollowUp/${token}`, {}, null)).statusCode).toBe(429);
        expect(th.logger.logs.join('\n')).not.toContain(token);

        expect((await open(other)).statusCode).toBe(200);
    });

    it('counts reading, saving, and every path under the token together, however the address is written', async () => {
        const token = await newToken();
        const encoded = `%${token.charCodeAt(0).toString(16)}${token.slice(1)}`;
        for (let i = 0; i < 12; i++) {
            await open(token);
            await th.postRequest(`/API/FollowUp/${token}`, {}, null);
            await th.postRequest(`/api/followup/${token}/images`, {}, null);
            await open(`${token}/?a=${i}`);
            await open(encoded);
        }
        expect((await open(token)).statusCode).toBe(429);
        expect((await th.postRequest(`/API/FollowUp/${token}/images`, {}, null)).statusCode).toBe(429);
    });
});

describe('tokenRateLimit', () => {
    const makeApp = (options: Parameters<typeof tokenRateLimit>[0]) => {
        const app = express();
        app.use('/:token', tokenRateLimit(options), (_req: Request, res) => { res.json({}); });
        app.use(errorCatch);
        return async (token: string) => (await request(app).get(`/${token}`)).statusCode;
    };

    it('allows requests again once the time is up', async () => {
        const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
        const open = makeApp({ limit: 2, windowMinutes: 10, maxTokens: 10 });
        expect([await open('a'), await open('a'), await open('a')]).toEqual([200, 200, 429]);
        now.mockReturnValue(1_000_000 + 599_000);
        expect(await open('a')).toBe(429);
        now.mockReturnValue(1_000_000 + 600_000);
        expect([await open('a'), await open('a'), await open('a')]).toEqual([200, 200, 429]);
    });

    // What it keeps can only be seen from outside by which tokens it has forgotten
    it('remembers a limited number of tokens, and forgets the oldest first', async () => {
        const open = makeApp({ limit: 1, windowMinutes: 10, maxTokens: 3 });
        for (const token of ['a', 'b', 'c']) expect(await open(token)).toBe(200);
        for (const token of ['a', 'b', 'c']) expect(await open(token)).toBe(429);
        expect(await open('d')).toBe(200);
        expect([await open('b'), await open('c'), await open('d')]).toEqual([429, 429, 429]);
        expect(await open('a')).toBe(200);
    });
});
