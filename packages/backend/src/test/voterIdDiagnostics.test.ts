import 'dotenv/config';
import { IRequest } from "../IRequest";
import { describeClient, describeVoterIdRequest, voterIdCookieState } from "../Services/Logging/requestDiagnostics";
import { TestHelper } from "./TestHelper";
import testInputs from "./testInputs";

const fakeReq = (ua: string, cookies: Record<string, string> = {}, extra: object = {}) =>
    ({ headers: { 'user-agent': ua }, cookies, ...extra }) as unknown as IRequest;

const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPHONE_GOOGLE_APP = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/345.0 Mobile/15E148 Safari/604.1';
const IPHONE_WEBVIEW = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const ANDROID_FB = 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/470.0;]';
const WINDOWS_EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 Edg/126.0';
const MAC_FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:128.0) Gecko/20100101 Firefox/128.0';

describe("voter ID request diagnostics", () => {
    test("the user agent is reduced to a family, never logged raw", () => {
        expect(describeClient(fakeReq(IPHONE_SAFARI))).toBe('browser=safari os=ios in_app=none');
        expect(describeClient(fakeReq(IPHONE_GOOGLE_APP))).toBe('browser=safari os=ios in_app=google-app');
        expect(describeClient(fakeReq(IPHONE_WEBVIEW))).toBe('browser=other os=ios in_app=ios-webview');
        expect(describeClient(fakeReq(ANDROID_FB))).toBe('browser=chrome os=android in_app=facebook');
        expect(describeClient(fakeReq(WINDOWS_EDGE))).toBe('browser=edge os=windows in_app=none');
        expect(describeClient(fakeReq(MAC_FIREFOX))).toBe('browser=firefox os=mac in_app=none');
        expect(describeClient(fakeReq(''))).toBe('browser=none os=other in_app=none');
    });

    test("tells a missing cookie from a blank one", () => {
        expect(voterIdCookieState(fakeReq('', {}))).toBe('absent');
        expect(voterIdCookieState(fakeReq('', { voter_id: '' }))).toBe('empty');
        expect(voterIdCookieState(fakeReq('', { voter_id: '%%%' }))).toBe('undecodable');
        expect(voterIdCookieState(fakeReq('', { voter_id: btoa('secret-voter-id') }))).toBe('present');
    });

    test("the log fragment never contains the voter ID or the raw user agent", () => {
        const line = describeVoterIdRequest(fakeReq(IPHONE_GOOGLE_APP, { voter_id: btoa('secret-voter-id'), temp_id: 'x' }, { user: { email: 'a@b.c' } }));
        expect(line).toMatch(/^voter_id_cookie=present voter=\[h:[0-9a-f]{12}\] cookies_sent=2 account=true fetch_site=unknown browser=safari os=ios in_app=google-app$/);
        expect(line).not.toContain('secret-voter-id');
        expect(line).not.toContain(btoa('secret-voter-id'));
        expect(line).not.toContain('a@b.c');
        expect(describeVoterIdRequest(fakeReq(MAC_FIREFOX))).toBe('voter_id_cookie=absent cookies_sent=0 account=false fetch_site=unknown browser=firefox os=mac in_app=none');
    });
});

describe("POST /Election/:id/voterIdReport", () => {
    const th = new TestHelper();
    afterEach(() => { jest.clearAllMocks(); th.afterEach(); });
    let electionId = '';
    const report = (body: object) => th.postRequest(`/API/Election/${electionId}/voterIdReport`, body, null);
    const valid = { cookie: 'absent', cookies_enabled: true, minutes_since_link: 75, link_was_this_election: true };

    test("accepts a well-formed report from a signed-out browser and stores nothing", async () => {
        const response = await th.createElection({ ...testInputs.IDRollElection, state: 'open' }, testInputs.user1token);
        expect(response.statusCode).toBe(200);
        electionId = response.election.election_id;
        expect((await report(valid)).statusCode).toBe(204);
        expect((await report({ ...valid, cookie: 'empty', minutes_since_link: null, link_was_this_election: null })).statusCode).toBe(204);
        th.testComplete();
    });

    test("refuses anything that isn't an enum, a boolean or a whole number", async () => {
        expect((await report({ ...valid, cookie: 'v-12345' })).statusCode).toBe(400);
        expect((await report({ ...valid, cookies_enabled: 'yes' })).statusCode).toBe(400);
        expect((await report({ ...valid, minutes_since_link: 'someone@example.org' })).statusCode).toBe(400);
        expect((await report({ ...valid, minutes_since_link: -1 })).statusCode).toBe(400);
        expect((await report({ ...valid, link_was_this_election: 'x' })).statusCode).toBe(400);
        expect((await report({})).statusCode).toBe(400);
        th.testComplete();
    });
});
