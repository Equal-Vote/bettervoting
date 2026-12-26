import { Conflict } from '@curveball/http-errors';
import { Transaction } from 'kysely';
import { FollowUp } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import { ILoggingContext } from '../../Services/Logging/ILogger';
import { Database } from '../Database';
import { newFollowUp } from '../FollowUps';
import { FollowUpChanges, IFollowUpStore } from '../IFollowUpStore';
import { nextVersion, SaveInfo } from '../versionedRecords';

export default class FollowUpsDB implements IFollowUpStore {

    _rows: FollowUp[] = []; // every version, oldest first

    async getByToken(token: string, _ctx: ILoggingContext): Promise<FollowUp | null> {
        return structuredClone(this._rows.find(row => row.head && row.token === token) ?? null);
    }

    async findOrCreateForElection(election_id: Uid, created_by: string, _ctx: ILoggingContext): Promise<FollowUp> {
        let row = this._rows.find(row => row.head && row.election_id === election_id);
        if (!row) {
            row = newFollowUp(election_id, created_by);
            this._rows.push(row);
        }
        return structuredClone(row);
    }

    async save(current: FollowUp, changes: FollowUpChanges, info: SaveInfo, _ctx: ILoggingContext, _trx?: Transaction<Database>): Promise<FollowUp> {
        const next = nextVersion<FollowUp>(current, changes, info);
        if (!next) return current;
        const head = this._rows.find(row => row.head && row.follow_up_id === current.follow_up_id);
        if (head?.update_date !== current.update_date) throw new Conflict('Concurrent write detected, please try again');
        head.head = false;
        this._rows.push(next);
        return structuredClone(next);
    }
}
