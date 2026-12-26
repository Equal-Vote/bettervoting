import { Conflict } from '@curveball/http-errors';
import { Transaction } from 'kysely';
import { FollowUp } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { Uid } from '@equal-vote/star-vote-shared/domain_model/Uid';
import { UPDATED_BY_EMAIL_LINK } from '@equal-vote/star-vote-shared/domain_model/VersionInfo';
import { ILoggingContext } from '../../Services/Logging/ILogger';
import { Database } from '../Database';
import { newFollowUp } from '../FollowUps';
import { EmailHistory, FollowUpChanges, IFollowUpStore } from '../IFollowUpStore';
import { nextVersion, SaveInfo } from '../versionedRecords';
import AccountsDB from './Accounts';
import ElectionsDB from './Elections';

export default class FollowUpsDB implements IFollowUpStore {

    _rows: FollowUp[] = []; // every version, oldest first

    constructor(private electionsDb: ElectionsDB, private accountsDb: AccountsDB) {}

    async getByToken(token: string, _ctx: ILoggingContext): Promise<FollowUp | null> {
        return structuredClone(this._rows.find(row => row.head && row.token === token) ?? null);
    }

    async findOrCreateForElection(election_id: Uid, created_by: string, _ctx: ILoggingContext, _trx?: Transaction<Database>): Promise<FollowUp> {
        let row = this._rows.find(row => row.head && row.election_id === election_id);
        if (!row) {
            row = newFollowUp(election_id, created_by);
            this._rows.push(row);
        }
        return structuredClone(row);
    }

    // Does nothing: only a real Postgres can show that simultaneous jobs send one email
    async lockEmailsTo(_user_id: Uid, _ctx: ILoggingContext, _trx: Transaction<Database>): Promise<void> {}

    async getEmailHistory(user_id: Uid, _ctx: ILoggingContext, _trx: Transaction<Database>): Promise<EmailHistory> {
        const ownerAt = (row: FollowUp) => [...this.electionsDb.elections, ...this.electionsDb.priorVersions]
            .filter(e => e.election_id === row.election_id && Number(e.update_date) <= Number(row.update_date))
            .sort((a, b) => Number(b.update_date) - Number(a.update_date))[0]?.owner_id;
        return {
            emails: this._rows
                .filter(row => row.head && row.email_sent_to === user_id && row.email_sent_date)
                .map(row => ({ election_id: row.election_id, sent_date: row.email_sent_date! })),
            saved_form: this.accountsDb._rows.some(row => row.updated_by === UPDATED_BY_EMAIL_LINK && row.user_id === user_id)
                || this._rows.some(row => row.updated_by === UPDATED_BY_EMAIL_LINK && (row.email_sent_to === user_id || ownerAt(row) === user_id)),
        };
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
