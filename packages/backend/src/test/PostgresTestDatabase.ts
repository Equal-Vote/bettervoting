import { Client } from 'pg';

// Tests that need a real Postgres (unique indexes, concurrent writes, migrations) run only when
// TEST_DATABASE_URL points at a server, and are skipped otherwise. They never touch the database in
// that URL: each run creates its own beside it and drops it at the end.
//
//   TEST_DATABASE_URL=postgresql://postgres:<password>@localhost:5432/postgres npm test
const serverUrl = process.env.TEST_DATABASE_URL;

export const describeWithPostgres = serverUrl ? describe : describe.skip;

async function runOnServer(statement: string) {
    const client = new Client({ connectionString: serverUrl });
    await client.connect();
    try {
        await client.query(statement);
    } finally {
        await client.end();
    }
}

export async function createTestDatabase(): Promise<{ url: string, drop: () => Promise<void> }> {
    const name = `bettervoting_test_${process.pid}_${Date.now()}`;
    await runOnServer(`CREATE DATABASE ${name}`);
    const url = new URL(serverUrl!);
    url.pathname = `/${name}`;
    return {
        url: url.toString(),
        drop: () => runOnServer(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`),
    };
}
