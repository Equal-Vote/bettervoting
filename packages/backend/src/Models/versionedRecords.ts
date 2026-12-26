import { BadRequest, Conflict } from '@curveball/http-errors';
import { Kysely, Transaction } from 'kysely';
import { VersionInfo } from '@equal-vote/star-vote-shared/domain_model/VersionInfo';
import { Database } from './Database';
import { hasErrorCode } from '../errorUtils';

// The tables where each save adds a row, and the column that identifies a record in each.
// Every write to them goes through saveVersion.
const RECORD_KEYS = { accountsDB: 'user_id', followUpsDB: 'follow_up_id', quotesDB: 'quote_id' } as const;
export type VersionedTable = keyof typeof RECORD_KEYS;

export interface SaveInfo {
    updated_by: VersionInfo['updated_by'];
    staff_note?: VersionInfo['staff_note'];
}

const CONFLICT_MESSAGE = 'Concurrent write detected, please try again';

const isSame = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// The xyzValidation function beside the record's type
type Validation<R> = (record: R) => string | null;

type Values<R> = Partial<Omit<R, keyof VersionInfo>>;

// Values that are undefined are left alone
export function hasChanges<R extends VersionInfo>(current: R, values: Values<R>): boolean {
    return Object.entries(values).some(([name, value]) => value !== undefined && !isSame(value, current[name as keyof R]));
}

// The row that saving these values adds, or null if they're all the same as the current row's.
// Throws BadRequest if the row wouldn't be valid.
export function nextVersion<R extends VersionInfo>(current: R | null, values: Values<R>, info: SaveInfo, validation?: Validation<R>): R | null {
    if (current && !hasChanges(current, values)) return null;
    const next = {
        ...current,
        ...Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)),
        // Later than the current row even if both are saved in the same millisecond, since it's part of the
        // primary key and tells versions apart
        update_date: Math.max(Date.now(), Number(current?.update_date ?? 0) + 1).toString(),
        head: true,
        updated_by: info.updated_by,
        staff_note: info.staff_note ?? null,
    } as R;
    const validationErr = validation?.(next);
    if (validationErr) throw new BadRequest(validationErr);
    return next;
}

// pg returns timestamps as Date objects, but the domain types (and everything we compare and insert) use ISO strings.
export function fromRow<R>(row: R): R {
    return Object.fromEntries(Object.entries(row as object).map(([name, value]) => [name, value instanceof Date ? value.toISOString() : value])) as R;
}

// Saves a new version of one record: `current` is the row the change is based on, or null for a new record.
// Adds no row if nothing changed. Throws Conflict if `current` is no longer the current row.
// It needs a transaction, so that one Save can cover several records and either all or none are stored.
export async function saveVersion<T extends VersionedTable>(
    trx: Transaction<Database>,
    table: T,
    current: Database[T] | null,
    values: Values<Database[T]>,
    info: SaveInfo,
    validation?: Validation<Database[T]>,
): Promise<Database[T]> {
    const next = nextVersion<Database[T]>(current, values, info, validation);
    if (next === null) return current!;

    // Kysely can't type queries whose table is generic
    const db = trx as unknown as Kysely<Record<string, Record<string, unknown>>>;
    const tableName: string = table;
    const key: string = RECORD_KEYS[table];
    if (current) {
        const result = await db.updateTable(tableName)
            .set({ head: false })
            .where(key, '=', (current as unknown as Record<string, string>)[key])
            .where('head', '=', true)
            .where('update_date', '=', current.update_date)
            .executeTakeFirst();
        if (result.numUpdatedRows === BigInt(0)) throw new Conflict(CONFLICT_MESSAGE);
    }
    try {
        return fromRow(await db.insertInto(tableName)
            .values(next as unknown as Record<string, unknown>)
            .returningAll()
            .executeTakeFirstOrThrow()) as unknown as Database[T];
    } catch (err) {
        // unique_violation: someone else created this record first
        if (hasErrorCode(err, '23505')) throw new Conflict(CONFLICT_MESSAGE);
        throw err;
    }
}
