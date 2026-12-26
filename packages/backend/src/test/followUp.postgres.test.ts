// The parts of the Follow-up API that only a real Postgres can check; followUp.test.ts covers the rest.
// See PostgresTestDatabase for how to turn it on.
jest.unmock('../ServiceLocator');
import express from 'express';
import request from 'supertest';
import { Election } from '@equal-vote/star-vote-shared/domain_model/Election';
import { createFollowUpLink } from '../Controllers/FollowUp';
import { errorCatch } from '../errorCatchMiddleware';
import { createMigrator } from '../Migrators/migration-utils';
import { followUpRouter } from '../Routes/followUp.routes';
import ServiceLocator from '../ServiceLocator';
import { createTestDatabase, describeWithPostgres } from './PostgresTestDatabase';
import testInputs from './testInputs';

const ctx = { contextId: 'test' };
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

    const start = async (election_id: string) => {
        const election = { ...testInputs.Election1, election_id, owner_id: '7bdcad1b-55cd-4cfd-842f-6be3fa89f1c3' } as Election;
        await ServiceLocator.electionsDb().createElection(election, ctx, 'test');
        const url = `/API/FollowUp/${(await createFollowUpLink(election_id, ctx)).split('/').pop()}`;
        const save = (private_feedback: string, expected_version: string) =>
            request(app).post(url).send({ answers: { case_study_interest: true, private_feedback }, expected_version });
        const rows = () => ServiceLocator.database().selectFrom('followUpsDB').where('election_id', '=', election_id).selectAll().orderBy('update_date').execute();
        return { url, save, rows };
    };

    it('saves, comes back, and adds rows only for changes', async () => {
        const { url, save, rows } = await start('pg1');
        const opened = await request(app).get(url);
        expect(opened.body.answers).toEqual({ case_study_interest: null, private_feedback: null });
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
