import { CreateTableBuilder, Kysely, sql } from 'kysely'

// Each save adds a row, and only a record's current row has head=true (like electionDB).
const addVersionColumns = <T extends string, C extends string>(table: CreateTableBuilder<T, C>) => table
    .addColumn('update_date', 'varchar', (col) => col.notNull())
    .addColumn('head', 'boolean', (col) => col.notNull())
    .addColumn('updated_by', 'varchar', (col) => col.notNull())
    .addColumn('staff_note', 'text')

const addApprovalColumns = <T extends string, C extends string>(table: CreateTableBuilder<T, C>) => table
    .addColumn('approval', 'varchar', (col) => col.notNull().defaultTo('pending'))
    .addColumn('first_published_date', 'timestamptz')

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Kysely's documented migration pattern: migrations must stay decoupled from the current (evolving) Database schema type
export async function up(db: Kysely<any>): Promise<void> {
    await addVersionColumns(addApprovalColumns(db.schema
        .createTable('accountsDB')
        .addColumn('user_id', 'varchar', (col) => col.notNull())
        .addColumn('organization_name', 'text')
        .addColumn('logo', 'text')
        .addColumn('show_organization', 'boolean')
        .addColumn('sector', 'varchar')))
        .addPrimaryKeyConstraint('accountsDB_pkey', ['user_id', 'update_date'])
        .execute()

    await addVersionColumns(db.schema
        .createTable('followUpsDB')
        .addColumn('follow_up_id', 'varchar', (col) => col.notNull())
        // Null for elections run elsewhere
        .addColumn('election_id', 'varchar')
        .addColumn('consent_basic_info', 'boolean')
        .addColumn('consent_ballots', 'boolean')
        .addColumn('case_study_interest', 'boolean')
        .addColumn('private_feedback', 'text')
        .addColumn('feedback_read', 'boolean', (col) => col.notNull().defaultTo(false))
        .addColumn('token', 'varchar')
        .addColumn('email_sent_date', 'timestamptz')
        .addColumn('email_sent_to', 'varchar')
        .addColumn('first_saved_date', 'timestamptz')
        .addColumn('external_title', 'text')
        .addColumn('external_end_date', 'timestamptz')
        .addColumn('external_num_voters', 'integer')
        .addColumn('external_voting_methods', 'jsonb')
        .addColumn('external_num_races', 'integer')
        .addColumn('external_source_link', 'text')
        .addColumn('external_ballot_file', 'text'))
        .addPrimaryKeyConstraint('followUpsDB_pkey', ['follow_up_id', 'update_date'])
        .execute()

    await addVersionColumns(addApprovalColumns(db.schema
        .createTable('quotesDB')
        .addColumn('quote_id', 'varchar', (col) => col.notNull())
        // Both links are optional: staff can add a quote found elsewhere
        .addColumn('user_id', 'varchar')
        .addColumn('follow_up_id', 'varchar')
        .addColumn('quote_text', 'text', (col) => col.notNull())
        .addColumn('author_name', 'text')
        .addColumn('author_title', 'text')
        .addColumn('author_photo', 'text')
        .addColumn('organization_name', 'text')
        .addColumn('source_link', 'text')
        .addColumn('deleted', 'boolean', (col) => col.notNull().defaultTo(false))))
        .addPrimaryKeyConstraint('quotesDB_pkey', ['quote_id', 'update_date'])
        .execute()

    const uniqueAmongHeads = (table: string, column: string, indexName: string) => db.schema
        .createIndex(indexName)
        .on(table)
        .column(column)
        .unique()
        .where(sql.ref('head'), '=', true)
        .execute()

    await uniqueAmongHeads('accountsDB', 'user_id', 'accountsDB_unique_head')
    await uniqueAmongHeads('followUpsDB', 'follow_up_id', 'followUpsDB_unique_head')
    await uniqueAmongHeads('quotesDB', 'quote_id', 'quotesDB_unique_head')
    // Postgres never treats two nulls as equal, so any number of Follow-ups can have no election or token
    await uniqueAmongHeads('followUpsDB', 'election_id', 'followUpsDB_unique_election')
    await uniqueAmongHeads('followUpsDB', 'token', 'followUpsDB_unique_token')
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Kysely's documented migration pattern: migrations must stay decoupled from the current (evolving) Database schema type
export async function down(db: Kysely<any>): Promise<void> {
    await db.schema.dropTable('quotesDB').execute()
    await db.schema.dropTable('followUpsDB').execute()
    await db.schema.dropTable('accountsDB').execute()
}
