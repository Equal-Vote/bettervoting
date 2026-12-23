import { Kysely, sql } from 'kysely'

// settings.allow_preliminary_results decides whether an election's results may be shown
// while it can still take votes. It is off unless set. Before it existed, every admin
// could reveal results at any time, so every existing election gets it turned on and
// keeps the behavior it was created with. This reveals nothing: public_results is left
// alone. Only the current version of each election is touched; older versions are
// history and are never served.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Kysely's documented migration pattern: migrations must stay decoupled from the current (evolving) Database schema type
export async function up(db: Kysely<any>): Promise<void> {
    await sql`
        UPDATE "electionDB"
        SET settings = (settings::jsonb || '{"allow_preliminary_results": true}'::jsonb)::json
        WHERE head = true
    `.execute(db)
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Kysely's documented migration pattern: migrations must stay decoupled from the current (evolving) Database schema type
export async function down(db: Kysely<any>): Promise<void> {
    await sql`
        UPDATE "electionDB"
        SET settings = (settings::jsonb - 'allow_preliminary_results')::json
        WHERE (settings->>'allow_preliminary_results') IS NOT NULL
    `.execute(db)
}
