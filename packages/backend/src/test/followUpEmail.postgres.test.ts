// What only a real Postgres and pg-boss can check about the follow-up email; followUpEmail.test.ts covers the rest.
// See PostgresTestDatabase for how to turn it on.
jest.unmock('../ServiceLocator');
import { Pool } from 'pg';
import { Election } from '@equal-vote/star-vote-shared/domain_model/Election';
import { FOLLOW_UP_EMAIL_QUEUE, handleFollowUpEmailEvent, scheduleFollowUpEmail } from '../Controllers/FollowUp';
import { createMigrator } from '../Migrators/migration-utils';
import ServiceLocator from '../ServiceLocator';
import { EventHandler } from '../Services/EventQueue/IEventQueue';
import PGBossEventQueue from '../Services/EventQueue/PGBossEventQueue';
import { createTestDatabase, describeWithPostgres } from './PostgresTestDatabase';
import testInputs from './testInputs';

const ctx = { contextId: 'test' };
const OWNER = '7bdcad1b-55cd-4cfd-842f-6be3fa89f1c3';
const DAY_MS = 24 * 60 * 60 * 1000;

describeWithPostgres('Follow-up email on Postgres', () => {
    let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
    let pool: Pool;
    let sendEmails: jest.SpyInstance;
    let getUserEmail: jest.SpyInstance;

    beforeAll(async () => {
        testDatabase = await createTestDatabase();
        process.env.DATABASE_URL = testDatabase.url;
        process.env.DEV_DATABASE = 'FALSE';
        process.env.SENDGRID_FOLLOW_UP_GROUP_ID = '777';
        const { error } = await createMigrator().migrator.migrateToLatest();
        if (error) throw error;
        pool = new Pool({ connectionString: testDatabase.url });
        pool.on('error', () => {}); // dropping the database ends its connections
    }, 60_000);

    afterAll(async () => {
        await pool.end();
        await ServiceLocator.database().destroy();
        await testDatabase?.drop();
    });

    beforeEach(() => {
        sendEmails = jest.spyOn(ServiceLocator.emailService(), 'sendEmails').mockResolvedValue(undefined);
        getUserEmail = jest.spyOn(ServiceLocator.keycloakService(), 'getUserEmail').mockResolvedValue({ email: 'owner@example.com', emailVerified: true });
    });

    afterEach(() => jest.restoreAllMocks());

    const addElection = async (election_id: string, end_time: Date) => {
        const election = { ...testInputs.Election1, election_id, owner_id: OWNER, state: 'finalized', end_time } as Election;
        await ServiceLocator.electionsDb().createElection(election, ctx, 'test');
        return election;
    };
    const versions = (election_id: string) => ServiceLocator.database().selectFrom('followUpsDB').where('election_id', '=', election_id).selectAll().orderBy('update_date').execute();

    const start = async () => new PGBossEventQueue().init({ connectionString: testDatabase.url }, ctx);
    const stop = (queue: PGBossEventQueue) => queue._boss.stop({ graceful: false, destroy: true });
    const job = async () => (await pool.query(`SELECT * FROM pgboss.job WHERE name = $1`, [FOLLOW_UP_EMAIL_QUEUE])).rows[0];
    // Has the same effect as time passing: everything pg-boss knows happened that much longer ago
    const passDays = (days: number) => pool.query(`UPDATE pgboss.job SET startafter = startafter - $1 * interval '1 day',
        createdon = createdon - $1 * interval '1 day', keepuntil = keepuntil - $1 * interval '1 day', startedon = startedon - $1 * interval '1 day'
        WHERE name = $2`, [days, FOLLOW_UP_EMAIL_QUEUE]);
    // What pg-boss runs every few minutes: expiring, archiving and deleting
    const maintain = async (queue: PGBossEventQueue) => {
        const boss = queue._boss as unknown as Record<'expire' | 'archive' | 'purge', () => Promise<void>>;
        await boss.expire();
        await boss.archive();
        await boss.purge();
    };
    const until = async (isDone: () => Promise<boolean> | boolean) => {
        const deadline = Date.now() + 15_000;
        while (!await isDone()) {
            if (Date.now() > deadline) throw new Error('Timed out');
            await new Promise(resolve => setTimeout(resolve, 100));
        }
    };

    it('waits months for its time through maintenance and restarts, retries while Keycloak is down, and sends once', async () => {
        let queue = await start();
        jest.spyOn(ServiceLocator, 'eventQueue').mockImplementation(async () => queue);
        const end_time = new Date(Date.now() + 200 * DAY_MS);
        try {
            await scheduleFollowUpEmail(await addElection('fue1', end_time), ctx);
            const added = await job();
            expect(added).toMatchObject({ state: 'created', data: { election_id: 'fue1' } });
            expect(added.startafter.getTime()).toBe(end_time.getTime() + 2 * DAY_MS);

            await passDays(201.9);
            await stop(queue);
            queue = await start();
            queue.subscribe(FOLLOW_UP_EMAIL_QUEUE, handleFollowUpEmailEvent as EventHandler);
            await maintain(queue);
            await new Promise(resolve => setTimeout(resolve, 2000));
            expect(await job()).toMatchObject({ id: added.id, state: 'created' });
            expect(sendEmails).not.toHaveBeenCalled();

            getUserEmail.mockRejectedValue(new Error('Keycloak user lookup failed'));
            await passDays(0.2);
            await until(async () => (await job()).state === 'retry');
            const failed = await job();
            expect(failed.startafter.getTime() - Date.now()).toBeGreaterThan(50_000);
            expect(failed.retrylimit).toBe(10);
            expect(await versions('fue1')).toEqual([]);

            await maintain(queue);
            getUserEmail.mockResolvedValue({ email: 'owner@example.com', emailVerified: true });
            await passDays(0.1);
            await until(async () => (await job()).state === 'completed');
            expect(sendEmails).toHaveBeenCalledTimes(1);
            expect(await versions('fue1')).toMatchObject([
                { head: false, email_sent_date: null, updated_by: 'follow-up email' },
                { head: true, email_sent_to: OWNER, updated_by: 'follow-up email' },
            ]);
        } finally {
            await stop(queue);
        }
    }, 60_000);

    it('sends once when many runs overlap', async () => {
        await addElection('fue2', new Date());
        const runs = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => handleFollowUpEmailEvent({ id: `${i}`, data: { election_id: 'fue2' } })));
        expect(runs.some(r => r.status === 'fulfilled')).toBe(true);
        expect(sendEmails).toHaveBeenCalledTimes(1);
        expect(await versions('fue2')).toHaveLength(2);
    });

    it('does nothing for an election that was deleted', async () => {
        await addElection('fue3', new Date());
        await ServiceLocator.electionsDb().delete('fue3', ctx, 'test');
        await handleFollowUpEmailEvent({ id: '1', data: { election_id: 'fue3' } });
        expect(sendEmails).not.toHaveBeenCalled();
        expect(await versions('fue3')).toEqual([]);
    });
});
