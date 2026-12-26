// The token in a follow-up link lets anyone edit the answers behind it, so it must not end up anywhere it could be read
import fs from 'fs';
import path from 'path';
import { Election } from '@equal-vote/star-vote-shared/domain_model/Election';
import { isFollowUpUrl, loggableUrl } from '../followUpUrl';
import ServiceLocator from '../ServiceLocator';
import { TestHelper } from './TestHelper';
import testInputs from './testInputs';

const th = new TestHelper();
const ctx = { contextId: 'test' };
const INDEX_HTML = path.join(__dirname, '../../../frontend/index.html');

let count = 0;
const newToken = async (): Promise<string> => {
    const election_id = `private${count++}`;
    await ServiceLocator.electionsDb().createElection({ ...testInputs.Election1, election_id, owner_id: '7bdcad1b-55cd-4cfd-842f-6be3fa89f1c3' } as Election, ctx, 'test');
    return (await ServiceLocator.followUpsDb().findOrCreateForElection(election_id, 'script', ctx)).token!;
};
const get = (url: string) => th.getRequest(url, null);

const consoleOutput: unknown[] = [];
beforeEach(() => {
    consoleOutput.length = 0;
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
        jest.spyOn(console, method).mockImplementation((...args) => { consoleOutput.push(...args.map(String)); });
    }
    // The tests can run without a frontend build
    const { readFile } = fs;
    jest.spyOn(fs, 'readFile').mockImplementation(((file: string, ...rest: [never]) =>
        String(file).endsWith('index.html') ? readFile(INDEX_HTML, ...rest) : readFile(file, ...rest)) as typeof fs.readFile);
});
afterEach(() => {
    jest.restoreAllMocks();
    th.logger.clear();
});

const logs = () => [...th.logger.logs, ...consoleOutput].join('\n');

describe('Follow-up token in the logs', () => {
    // Each one gets a token in place of TOKEN
    const urls = [
        '/API/FollowUp/TOKEN',
        '/API/FollowUp/TOKEN/',
        '/API/FollowUp/TOKEN?a=b',
        '/api/followup/TOKEN',
        '/API/FollowUp/TOKEN%zz',
        '/API/FollowUp/TOKEN/images',
        '/API/%46ollowUp/TOKEN',
        '//API//FollowUp//TOKEN',
        '/follow_up/TOKEN',
        '/follow_up/TOKEN/',
        '/follow_up/TOKEN/yes',
        '/follow_up/TOKEN?utm_source=email',
        '/FOLLOW_UP/TOKEN',
        '/follow%5Fup/TOKEN',
        '/follow%255Fup/TOKEN',
        '/follow_up%2FTOKEN',
        '/%2Ffollow_up%2FTOKEN',
        '/follow_up/TOKEN%zz',
        '/follow-up/TOKEN',
        '/Election/follow_up%2FTOKEN',
        '/?next=/follow_up/TOKEN',
    ];

    it.each(urls)('is never there after opening %s', async url => {
        const token = await newToken();
        await get(url.replace('TOKEN', token));
        expect(logs()).toMatch(/REQUEST: GET .*\[token\]/);
        expect(logs()).toMatch(/RES: GET .*\[token\] +status:/);
        expect(logs()).not.toContain(token);
    });

    it.each(urls)('is never there after a POST to %s', async url => {
        const token = await newToken();
        await th.postRequest(url.replace('TOKEN', token), {}, null);
        expect(logs()).not.toContain(token);
    });

    it('is never there after saving, or when the database fails', async () => {
        const token = await newToken();
        const opened = await get(`/API/FollowUp/${token}`);
        const saved = await th.postRequest(`/API/FollowUp/${token}`, { answers: { ...opened.body.answers, case_study_interest: true }, expected_version: opened.body.version }, null);
        expect(saved.statusCode).toBe(200);
        jest.spyOn(ServiceLocator.followUpsDb(), 'getByToken').mockRejectedValueOnce(new Error('Connection lost'));
        expect((await get(`/API/FollowUp/${token}`)).statusCode).toBe(500);
        expect(logs()).toContain('Connection lost');
        expect(logs()).not.toContain(token);
    });

    it('leaves other addresses as they are', async () => {
        await get('/API/Election/abc123?x=%20y');
        expect(logs()).toContain('REQUEST: GET /API/Election/abc123?x=%20y @');
        expect(loggableUrl('/bcd234/results')).toBe('/bcd234/results');
    });
});

describe('Follow-up page', () => {
    it.each(['/follow_up/TOKEN', '/follow_up/TOKEN/yes', '/Follow_Up/TOKEN/?a=b', '/follow%5Fup/TOKEN'])('is served at %s without a referrer or an election lookup', async url => {
        const lookup = jest.spyOn(ServiceLocator.electionsDb(), 'getElectionByID');
        const res = await get(url.replace('TOKEN', await newToken()));
        expect(res.statusCode).toBe(200);
        expect(res.text).toContain('<title>BetterVoting');
        expect(res.headers['referrer-policy']).toBe('no-referrer');
        expect(lookup).not.toHaveBeenCalled();
    });

    it('is the only page with that referrer policy', async () => {
        expect((await get('/about')).headers['referrer-policy']).toBeUndefined();
    });

    // index.html runs before any of our code is loaded, so it has its own copy of the check
    it('is recognized the same way by the server and by index.html', () => {
        const source = fs.readFileSync(INDEX_HTML, 'utf8').match(/window\.isFollowUpUrl = (function[\s\S]*?\n {6}\});/)![1];
        const inIndexHtml = new Function(`return ${source}`)() as (url: string) => boolean;
        const followUps = ['/follow_up/x', '/FOLLOW_UP/x', '/follow%5Fup/x', '/follow%255fup/x', '/follow_up%2Fx', '/%66ollow_up/x%zz', '/API/FollowUp/x', '/follow-up/x'];
        const others = ['/', '/about', '/bcd234/results', '/bcd234?x=%zz', '/features'];
        for (const isFollowUp of [isFollowUpUrl, inIndexHtml]) {
            expect(followUps.filter(url => !isFollowUp(url))).toEqual([]);
            expect(others.filter(url => isFollowUp(url))).toEqual([]);
        }
    });
});
