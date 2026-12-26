// The parts of the Follow-up API that only a real Postgres can check; followUp.test.ts covers the rest.
// See PostgresTestDatabase for how to turn it on.
jest.unmock('../ServiceLocator');
import express from 'express';
import { sql } from 'kysely';
import request from 'supertest';
import { Election } from '@equal-vote/star-vote-shared/domain_model/Election';
import { FollowUpAnswers } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { createFollowUpLink } from '../Controllers/FollowUp';
import { errorCatch } from '../errorCatchMiddleware';
import { createMigrator } from '../Migrators/migration-utils';
import { followUpRouter } from '../Routes/followUp.routes';
import ServiceLocator from '../ServiceLocator';
import { createTestDatabase, describeWithPostgres } from './PostgresTestDatabase';
import testInputs from './testInputs';

const ctx = { contextId: 'test' };
const OWNER = '7bdcad1b-55cd-4cfd-842f-6be3fa89f1c3';
const blankAnswers: FollowUpAnswers = {
    show_organization: null, organization_name: null, logo: null,
    consent_basic_info: null, consent_ballots: null,
    case_study_interest: null, private_feedback: null,
};
const app = express().use(express.json()).use('/API', followUpRouter).use(errorCatch);

describeWithPostgres('Follow-up API on Postgres', () => {
    let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;

    beforeAll(async () => {
        testDatabase = await createTestDatabase();
        // ServiceLocator reads these the first time the database is used
        process.env.DATABASE_URL = testDatabase.url;
        process.env.DEV_DATABASE = 'FALSE';
        const { error } = await createMigrator().migrator.migrateToLatest();
        if (error) throw error;
    }, 60_000);

    afterAll(async () => {
        await ServiceLocator.database().destroy();
        await testDatabase?.drop();
    });

    const start = async (election_id: string, owner_id = OWNER) => {
        const election = { ...testInputs.Election1, election_id, owner_id } as Election;
        await ServiceLocator.electionsDb().createElection(election, ctx, 'test');
        const url = `/API/FollowUp/${(await createFollowUpLink(election_id, ctx)).split('/').pop()}`;
        const save = (private_feedback: string, expected_version: string) =>
            request(app).post(url).send({ answers: { ...blankAnswers, case_study_interest: true, private_feedback }, expected_version });
        const saveOrganization = (organization_name: string, expected_version: string) =>
            request(app).post(url).send({ answers: { ...blankAnswers, show_organization: true, organization_name }, expected_version });
        const rows = () => ServiceLocator.database().selectFrom('followUpsDB').where('election_id', '=', election_id).selectAll().orderBy('update_date').execute();
        return { url, save, saveOrganization, rows };
    };

    it('saves, comes back, and adds rows only for changes', async () => {
        const { url, save, rows } = await start('pg1');
        const opened = await request(app).get(url);
        expect(opened.body.answers).toEqual(blankAnswers);
        const saved = await save('Null \0 and “quotes”', opened.body.version);
        expect(saved.statusCode).toBe(200);
        expect((await request(app).get(url)).body).toEqual(saved.body);
        expect((await save(saved.body.answers.private_feedback, saved.body.version)).body).toEqual(saved.body);
        expect(await rows()).toMatchObject([
            { head: false, updated_by: 'follow_up_link script', private_feedback: null },
            { head: true, updated_by: 'email link', private_feedback: 'Null  and “quotes”' },
        ]);
        expect((await save('Late', opened.body.version)).statusCode).toBe(409);
    });

    it('lets one of many simultaneous saves through, even more than there are database connections', async () => {
        const { url, save, rows } = await start('pg2');
        const { version } = (await request(app).get(url)).body;
        const results = await Promise.all(Array.from({ length: 30 }, (_, i) => save(`Save ${i}`, version)));
        expect(results.map(r => r.statusCode).sort()).toEqual([200, ...Array(29).fill(409)]);
        expect(await rows()).toHaveLength(2);
    });

    const accountRows = (user_id: string) =>
        ServiceLocator.database().selectFrom('accountsDB').where('user_id', '=', user_id).selectAll().orderBy('update_date').execute();

    it("saves the owner's Account, and adds rows only for changes to it", async () => {
        const owner = '7bdcad1b-55cd-4cfd-842f-000000000001';
        const { url, saveOrganization } = await start('pg4', owner);
        const opened = await request(app).get(url);
        const saved = await saveOrganization('Co-op', opened.body.version);
        expect(saved.statusCode).toBe(200);
        expect((await request(app).get(url)).body).toEqual(saved.body);
        expect((await saveOrganization('Co-op', saved.body.version)).statusCode).toBe(200);
        expect(await accountRows(owner)).toMatchObject([{ head: true, approval: 'pending', organization_name: 'Co-op', show_organization: true }]);
        await saveOrganization('Co-op 2', saved.body.version);
        expect(await accountRows(owner)).toMatchObject([{ head: false }, { head: true, organization_name: 'Co-op 2' }]);
    });

    it('lets one of two saves through when both create the same Account through different elections', async () => {
        const owner = '7bdcad1b-55cd-4cfd-842f-000000000002';
        const pages = [await start('pg5', owner), await start('pg6', owner)];
        const versions = await Promise.all(pages.map(async ({ url }) => (await request(app).get(url)).body.version));
        const results = await Promise.all(pages.map(({ saveOrganization }, i) => saveOrganization(`Name ${i}`, versions[i])));
        expect(results.map(r => r.statusCode).sort()).toEqual([200, 409]);
        expect(await accountRows(owner)).toHaveLength(1);
    });

    it('saves nothing if the owner changes at the same moment', async () => {
        const [owner, next] = ['7bdcad1b-55cd-4cfd-842f-000000000003', '7bdcad1b-55cd-4cfd-842f-000000000004'];
        const { url, saveOrganization, rows } = await start('pg7', owner);
        const { version } = (await request(app).get(url)).body;
        let saving: Promise<request.Response>;
        // What updateElection does, but not committed until the save has read the old owner and waits for this
        await ServiceLocator.database().transaction().execute(async trx => {
            const { update_date, ...election } = await trx.updateTable('electionDB').set({ head: false }).where('election_id', '=', 'pg7').returningAll().executeTakeFirstOrThrow();
            await trx.insertInto('electionDB').values({ ...election, owner_id: next, head: true, update_date: `${Number(update_date) + 1}` }).execute();
            saving = saveOrganization('Co-op', version).then(response => response);
            const waiting = sql<{ count: string }>`select count(*) from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`;
            while ((await waiting.execute(ServiceLocator.database())).rows[0].count === '0') await new Promise(resolve => setTimeout(resolve, 20));
        });
        expect((await saving!).statusCode).toBe(409);
        expect([...await accountRows(owner), ...await accountRows(next)]).toHaveLength(0);
        expect(await rows()).toHaveLength(1);
    });

    it('says whether the owner has quotes', async () => {
        const owner = '7bdcad1b-55cd-4cfd-842f-000000000005';
        const { url } = await start('pg8', owner);
        const hasQuotes = async () => (await request(app).get(url)).body.has_quotes;
        expect(await hasQuotes()).toBe(false);
        await ServiceLocator.database().insertInto('quotesDB').values({
            quote_id: 'q1', user_id: owner, follow_up_id: null, quote_text: 'Great', author_name: null, author_title: null, author_photo: null,
            organization_name: null, source_link: null, approval: 'pending', first_published_date: null, deleted: false,
            update_date: '1', head: true, updated_by: 'test', staff_note: null,
        }).execute();
        expect(await hasQuotes()).toBe(true);
        await ServiceLocator.database().updateTable('quotesDB').set({ deleted: true }).where('quote_id', '=', 'q1').execute();
        expect(await hasQuotes()).toBe(false);
    });

    it('says the election is gone if it was deleted, and keeps the answers', async () => {
        const { url, save, rows } = await start('pg3');
        const { version } = (await request(app).get(url)).body;
        await ServiceLocator.electionsDb().delete('pg3', ctx, 'test');
        expect((await request(app).get(url)).statusCode).toBe(410);
        expect((await save('x', version)).statusCode).toBe(410);
        expect(await rows()).toHaveLength(1);
        await expect(createFollowUpLink('pg3', ctx)).rejects.toThrow('not found');
    });
});
