// Runs against real Postgres; see PostgresTestDatabase for how to turn it on.
jest.unmock('../ServiceLocator');
import { Kysely, Migrator, sql } from 'kysely';
import { Account } from '@equal-vote/star-vote-shared/domain_model/Account';
import { Quote } from '@equal-vote/star-vote-shared/domain_model/Quote';
import { Database } from './Database';
import { createTestDatabase, describeWithPostgres } from '../test/PostgresTestDatabase';
import { saveVersion } from './versionedRecords';
import FollowUpsDB from './FollowUps';
import ServiceLocator from '../ServiceLocator';
import { createMigrator } from '../Migrators/migration-utils';

const MIGRATION = '2026_12_26_follow_ups';
const ctx = { contextId: 'test' };

describeWithPostgres('Account, Follow-up and Quote tables', () => {
    let db: Kysely<Database>;
    let migrator: Migrator;
    let followUps: FollowUpsDB;
    let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;

    beforeAll(async () => {
        testDatabase = await createTestDatabase();
        // ServiceLocator reads these the first time the database is used
        process.env.DATABASE_URL = testDatabase.url;
        process.env.DEV_DATABASE = 'FALSE';
        ({ db, migrator } = createMigrator());
        followUps = ServiceLocator.followUpsDb();
        const { error } = await migrator.migrateToLatest();
        if (error) throw error;
    }, 60_000);

    afterAll(async () => {
        await db?.destroy();
        await testDatabase?.drop();
    });

    const save = <T extends 'accountsDB' | 'followUpsDB' | 'quotesDB'>(...[table, current, values, info]: [T, Database[T] | null, Partial<Database[T]>, { updated_by: string, staff_note?: string }]) =>
        db.transaction().execute(trx => saveVersion(trx, table, current, values, info));
    const rowsOf = async (table: 'accountsDB' | 'followUpsDB' | 'quotesDB', key: string, id: string) =>
        (await sql<Record<string, unknown>>`select * from ${sql.table(table)} where ${sql.ref(key)} = ${id} order by update_date`.execute(db)).rows;
    const outcomes = (results: PromiseSettledResult<unknown>[]) => results.map(r => r.status === 'fulfilled' ? 'saved' : r.reason.httpStatus ?? r.reason).sort();
    const by = { updated_by: 'staff-1' };

    describe('migration', () => {
        const tables = async () => (await db.introspection.getTables()).map(t => t.name);

        it('can be undone and run again', async () => {
            expect(await tables()).toEqual(expect.arrayContaining(['accountsDB', 'followUpsDB', 'quotesDB']));

            const down = await migrator.migrateTo('2026_11_03_audit_note');
            expect(down.error).toBeUndefined();
            expect(down.results).toEqual([expect.objectContaining({ migrationName: MIGRATION, direction: 'Down', status: 'Success' })]);
            const left = await tables();
            expect(left).toContain('electionDB');
            ['accountsDB', 'followUpsDB', 'quotesDB'].forEach(name => expect(left).not.toContain(name));

            expect((await migrator.migrateToLatest()).error).toBeUndefined();
            expect(await tables()).toEqual(expect.arrayContaining(['accountsDB', 'followUpsDB', 'quotesDB']));
        });
    });

    describe('constraints', () => {
        const version = { update_date: '1', head: true, updated_by: 'x' };
        const insert = (table: 'accountsDB' | 'followUpsDB' | 'quotesDB', row: object) =>
            db.insertInto(table).values(row as never).execute();

        it.each([
            ['accountsDB', { user_id: 'c-account' }],
            ['followUpsDB', { follow_up_id: 'c-follow-up' }],
            ['quotesDB', { quote_id: 'c-quote', quote_text: 'Hi' }],
        ] as const)('%s allows one current row per record, and any number of old ones', async (table, row) => {
            await insert(table, { ...row, ...version });
            await expect(insert(table, { ...row, ...version, update_date: '2' })).rejects.toMatchObject({ code: '23505' });
            await insert(table, { ...row, ...version, update_date: '3', head: false });
            await insert(table, { ...row, ...version, update_date: '4', head: false });
        });

        it('allows one Follow-up per election', async () => {
            await insert('followUpsDB', { ...version, follow_up_id: 'c-f1', election_id: 'c-election' });
            await expect(insert('followUpsDB', { ...version, follow_up_id: 'c-f2', election_id: 'c-election' })).rejects.toMatchObject({ code: '23505' });
        });

        it('allows each token once', async () => {
            await insert('followUpsDB', { ...version, follow_up_id: 'c-f3', token: 'c-token' });
            await expect(insert('followUpsDB', { ...version, follow_up_id: 'c-f4', token: 'c-token' })).rejects.toMatchObject({ code: '23505' });
        });

        it('allows many Follow-ups for elections run elsewhere', async () => {
            await insert('followUpsDB', { ...version, follow_up_id: 'c-f5' });
            await expect(insert('followUpsDB', { ...version, follow_up_id: 'c-f6' })).resolves.toBeDefined();
        });
    });

    describe('saveVersion', () => {
        it('adds a row for a real change and keeps the old one', async () => {
            const first = await save('accountsDB', null, { user_id: 's-1', organization_name: 'Co-op' }, by);
            expect(first).toMatchObject({ user_id: 's-1', organization_name: 'Co-op', approval: 'pending', show_organization: null, head: true });

            const second = await save('accountsDB', first, { organization_name: 'Riverside Co-op' }, { updated_by: 'staff-2', staff_note: 'By phone' });
            expect(second).toMatchObject({ organization_name: 'Riverside Co-op', updated_by: 'staff-2', staff_note: 'By phone' });
            expect(Number(second.update_date)).toBeGreaterThan(Number(first.update_date));

            // The note belongs to the save it came with
            await save('accountsDB', second, { show_organization: true }, by);
            expect(await rowsOf('accountsDB', 'user_id', 's-1')).toMatchObject([
                { head: false, organization_name: 'Co-op', updated_by: 'staff-1', staff_note: null },
                { head: false, organization_name: 'Riverside Co-op', updated_by: 'staff-2', staff_note: 'By phone' },
                { head: true, organization_name: 'Riverside Co-op', updated_by: 'staff-1', staff_note: null },
            ]);
        });

        it('adds no row when nothing changed, for every kind of column', async () => {
            const values = {
                follow_up_id: 's-2', case_study_interest: false, private_feedback: 'Good', external_num_voters: 12,
                external_voting_methods: ['STAR', 'IRV'], external_end_date: '2026-12-01T10:00:00.123Z',
            };
            const first = await save('followUpsDB', null, values, by);
            expect(first).toMatchObject(values);
            expect(await save('followUpsDB', first, values, by)).toEqual(first);
            expect(await rowsOf('followUpsDB', 'follow_up_id', 's-2')).toHaveLength(1);

            // and all of them are carried over to the next row
            const second = await save('followUpsDB', first, { external_voting_methods: ['STAR'] }, by);
            expect(second).toMatchObject({ ...values, external_voting_methods: ['STAR'] });
        });

        it('refuses a save based on an old row', async () => {
            const first = await save('quotesDB', null, { quote_id: 's-3', quote_text: 'One' }, by);
            await save('quotesDB', first, { quote_text: 'Two' }, by);
            await expect(save('quotesDB', first, { quote_text: 'Three' }, by)).rejects.toMatchObject({ httpStatus: 409 });
            expect(await rowsOf('quotesDB', 'quote_id', 's-3')).toHaveLength(2);
        });

        it('lets exactly one of many simultaneous saves through', async () => {
            const first = await save('quotesDB', null, { quote_id: 's-4', quote_text: 'One' }, by);
            const results = await Promise.allSettled(['a', 'b', 'c', 'd', 'e'].map(quote_text => save('quotesDB', first, { quote_text }, by)));
            expect(outcomes(results)).toEqual([409, 409, 409, 409, 'saved']);
            expect(await rowsOf('quotesDB', 'quote_id', 's-4')).toHaveLength(2);
        });

        it('refuses all but one of many simultaneous first saves', async () => {
            const results = await Promise.allSettled(['a', 'b', 'c'].map(organization_name => save('accountsDB', null, { user_id: 's-5', organization_name }, by)));
            expect(outcomes(results)).toEqual([409, 409, 'saved']);
        });
    });

    describe('invalid records', () => {
        const accounts = () => ServiceLocator.accountsDb();
        const quotes = () => ServiceLocator.quotesDb();
        const saveAccount = (current: Account | null, changes: object) => db.transaction().execute(trx => accounts().save('v-1', current, changes, by, ctx, trx));
        const saveQuote = (current: Quote | null, changes: object) => db.transaction().execute(trx => quotes().save(current, changes, by, ctx, trx));

        it.each([{ sector: 'bank' }, { approval: null }, { show_organization: 'yes' }, { organization_name: 3 }])('refuses to save an Account with %j', async changes => {
            const account = await accounts().getByUserId('v-1', ctx) ?? await saveAccount(null, { organization_name: 'Co-op' });
            await expect(saveAccount(account, changes)).rejects.toMatchObject({ httpStatus: 400 });
            expect(await rowsOf('accountsDB', 'user_id', 'v-1')).toHaveLength(1);
        });

        it.each([{ quote_text: ' ' }, { approval: 'maybe' }, { author_name: 3 }, { deleted: null }])('refuses to save a quote with %j', async changes => {
            await expect(saveQuote(null, { quote_text: 'Hi', ...changes })).rejects.toMatchObject({ httpStatus: 400 });
            const quote = await saveQuote(null, { quote_text: 'Hi' });
            await expect(saveQuote(quote, changes)).rejects.toMatchObject({ httpStatus: 400 });
            expect(await rowsOf('quotesDB', 'quote_id', quote.quote_id)).toHaveLength(1);
        });
    });

    describe('findOrCreateForElection', () => {
        it('makes one Follow-up, however many callers ask at once', async () => {
            const found = await Promise.all(Array.from({ length: 6 }, () => followUps.findOrCreateForElection('e-1', 'script', ctx)));
            expect(new Set(found.map(f => f.token)).size).toBe(1);
            expect(found[0]).toMatchObject({ election_id: 'e-1', updated_by: 'script', case_study_interest: null, first_saved_date: null, head: true });
            expect(await rowsOf('followUpsDB', 'election_id', 'e-1')).toHaveLength(1);
        });

        it('returns the current row of a Follow-up that has been edited', async () => {
            const created = await followUps.findOrCreateForElection('e-2', 'script', ctx);
            await db.transaction().execute(trx => followUps.save(created, { private_feedback: 'Nice' }, by, ctx, trx));
            expect(await followUps.findOrCreateForElection('e-2', 'script', ctx)).toMatchObject({ token: created.token, private_feedback: 'Nice' });
        });
    });

    it('finds a Follow-up by its own token only', async () => {
        const one = await followUps.findOrCreateForElection('e-3', 'script', ctx);
        const two = await followUps.findOrCreateForElection('e-4', 'script', ctx);
        expect(one.token).toMatch(/^[a-z0-9]{32}$/);
        expect(await followUps.getByToken(one.token!, ctx)).toEqual(one);
        expect(await followUps.getByToken(two.token!, ctx)).toEqual(two);
        expect(await followUps.getByToken('nope', ctx)).toBeNull();
    });
});
