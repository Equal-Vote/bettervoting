import BallotsDB from "../Models/__mocks__/Ballots";
import ElectionsDB from "../Models/__mocks__/Elections";
import ElectionRollDB from "../Models/__mocks__/ElectionRolls";
import EmailEventsDB from "../Models/__mocks__/EmailEvents";
import EntitlementsDB from "../Models/__mocks__/Entitlements";
import TransactionsDB from "../Models/__mocks__/Transactions";
import FollowUpsDB from "../Models/__mocks__/FollowUps";
import AccountsDB from "../Models/__mocks__/Accounts";
import QuotesDB from "../Models/__mocks__/Quotes";
import MockDatabase from "../Models/__mocks__/Database";
import EmailService from "../Services/Email/__mocks__/EmailService";
import BlobService from "../Services/Blob/__mocks__/BlobService";
import MockStripeService from "../Services/Stripe/MockStripeService";
import CastVoteStore from "../Models/__mocks__/CastVoteStore";
import { IBallotStore } from "../Models/IBallotStore";
import { IElectionRollStore } from "../Models/IElectionRollStore";
import { MockEventQueue } from "../Services/EventQueue/MockEventQueue";
import AccountService from "../Services/Account/__mocks__/AccountService"
import KeycloakService from "../Services/Keycloak/__mocks__/KeycloakService";
import GlobalData from "../Services/GlobalData";

let _ballotsDb:IBallotStore;
let _electionsDb:ElectionsDB;
let _electionRollDb:IElectionRollStore;
let _emailEventsDb:EmailEventsDB;
let _entitlementsDb:EntitlementsDB;
let _transactionsDb:TransactionsDB;
let _followUpsDb:FollowUpsDB;
let _accountsDb:AccountsDB;
let _quotesDb:QuotesDB;
let _emailService:EmailService;
let _blobService:BlobService;
let _stripeService:MockStripeService;
let _castVoteStore:CastVoteStore;
let _eventQueue:MockEventQueue;
let _accountService:AccountService;
let _keycloakService:KeycloakService;
let _globalData:GlobalData;
let _database:MockDatabase;

function ballotsDb():IBallotStore {
    if (_ballotsDb == null){
        _ballotsDb = new BallotsDB();
    }
    return _ballotsDb;
}

function electionsDb():ElectionsDB {
    if (_electionsDb == null){
        _electionsDb = new ElectionsDB();
    }
    return _electionsDb;
}

function electionRollDb():IElectionRollStore {
    if (_electionRollDb == null){
        _electionRollDb = new ElectionRollDB();
    }
    return _electionRollDb;
}

function emailEventsDb():EmailEventsDB {
    if (_emailEventsDb == null){
        _emailEventsDb = new EmailEventsDB();
    }
    return _emailEventsDb;
}

function entitlementsDb():EntitlementsDB {
    if (_entitlementsDb == null){
        _entitlementsDb = new EntitlementsDB();
    }
    return _entitlementsDb;
}

function transactionsDb():TransactionsDB {
    if (_transactionsDb == null){
        _transactionsDb = new TransactionsDB();
    }
    return _transactionsDb;
}

function accountsDb():AccountsDB {
    if (_accountsDb == null) {
        _accountsDb = new AccountsDB();
    }
    return _accountsDb;
}

function quotesDb():QuotesDB {
    if (_quotesDb == null) {
        _quotesDb = new QuotesDB();
    }
    return _quotesDb;
}

function followUpsDb():FollowUpsDB {
    if (_followUpsDb == null){
        _followUpsDb = new FollowUpsDB(electionsDb(), accountsDb());
    }
    return _followUpsDb;
}

// Only supports transaction(); see MockDatabase
function database():MockDatabase {
    if (_database == null){
        _database = new MockDatabase(transactionsDb(), entitlementsDb(), followUpsDb(), accountsDb(), quotesDb());
    }
    return _database;
}

function emailService():EmailService {
    if (_emailService == null){
        _emailService = new EmailService();
    }
    return _emailService;
}

function blobService():BlobService {
    if (_blobService == null) {
        _blobService = new BlobService();
    }
    return _blobService;
}

function stripeService():MockStripeService {
    if (_stripeService == null) {
        _stripeService = new MockStripeService();
    }
    return _stripeService;
}

function castVoteStore():CastVoteStore {
    if (_castVoteStore == null){
        _castVoteStore = new CastVoteStore(ballotsDb(), electionRollDb());
    }
    return _castVoteStore;
}

async function eventQueue():Promise<MockEventQueue> {
    if (_eventQueue == null){
        _eventQueue = new MockEventQueue();
    }
    return _eventQueue;
}


function accountService():AccountService {
    if (_accountService == null){
        _accountService = new AccountService();
    }
    return _accountService;
}

function keycloakService():KeycloakService {
    if (_keycloakService == null){
        _keycloakService = new KeycloakService();
    }
    return _keycloakService;
}

function globalData():GlobalData {
    if (_globalData == null){
        _globalData = new GlobalData();
    }
    return _globalData;
}

export  default { ballotsDb, electionsDb, electionRollDb, emailEventsDb, entitlementsDb, transactionsDb, followUpsDb, accountsDb, quotesDb, emailService, blobService, stripeService, castVoteStore, accountService, keycloakService, globalData, eventQueue, database };
