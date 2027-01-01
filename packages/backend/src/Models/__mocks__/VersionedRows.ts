import { Conflict } from '@curveball/http-errors';
import { VersionInfo } from '@equal-vote/star-vote-shared/domain_model/VersionInfo';
import { nextVersion } from '../versionedRecords';

// What the mocks of the stores that add a row on each save have in common: saveVersion, in memory
export default class VersionedRows<R extends VersionInfo> {

    _rows: R[] = []; // every version, oldest first

    constructor(private key: keyof R) {}

    protected findHead(isMatch: (row: R) => boolean): R | null {
        return structuredClone(this._rows.find(row => row.head && isMatch(row)) ?? null);
    }

    protected saveVersion(...[current, values, info, validation]: Parameters<typeof nextVersion<R>>): R {
        const next = nextVersion<R>(current, values, info, validation);
        if (!next) return current!;
        const head = this._rows.find(row => row.head && row[this.key] === next[this.key]);
        if (head?.update_date !== current?.update_date) throw new Conflict('Concurrent write detected, please try again');
        if (head) head.head = false;
        this._rows.push(next);
        return structuredClone(next);
    }
}
