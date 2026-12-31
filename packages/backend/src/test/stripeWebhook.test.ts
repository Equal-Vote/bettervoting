import request from 'supertest';
import Stripe from 'stripe';
import makeApp from '../app';
import ServiceLocator from '../ServiceLocator';
import { ILoggingContext } from '../Services/Logging/ILogger';
import MockStripeService from '../Services/Stripe/MockStripeService';
import { Imsg } from '../Services/Email/IEmail';
import { Transaction, TransactionLineItem } from '@equal-vote/star-vote-shared/domain_model/Transaction';
import { Entitlement } from '@equal-vote/star-vote-shared/domain_model/Entitlement';
import { Election } from '@equal-vote/star-vote-shared/domain_model/Election';
import { pricingConfig } from '@equal-vote/star-vote-shared/config';
import { CheckoutPayment } from '../Services/Stripe/StripeService';

const WEBHOOK_SECRET = 'whsec_test_secret';
process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;

const app = makeApp();
const ctx: ILoggingContext = { contextId: 'stripeWebhook.test' };

// ServiceLocator is jest.mock()'d in tests (see setupTests.ts), so these are the mocks
const stripe = () => ServiceLocator.stripeService() as unknown as MockStripeService;
// The in-memory state of the mock stores (typed structurally: jest forbids importing from __mocks__)
const emails = () => ServiceLocator.emailService() as unknown as { sentEmails: Imsg[]; clear: () => void };
const transactions = () => ServiceLocator.transactionsDb() as unknown as { _transactions: Transaction[] };
const entitlements = () => ServiceLocator.entitlementsDb() as unknown as { _entitlements: Entitlement[] };
const elections = () => ServiceLocator.electionsDb() as unknown as { elections: Election[] };

const SESSION_ID = 'cs_test_webhook_1';
const ELECTION_ID = 'webhook-election';

const voterBlockPrice = (description: string) => ({ currency: 'usd', unit_amount: 600, product_data: { name: 'Increase Voter Limit', description } });

// What Stripe reports for the charge. amount_total differs from the line items' $24.00, to show the receipt uses Stripe's.
const PAYMENT: CheckoutPayment = {
    amount_total: 2350,
    receipt_url: 'https://pay.stripe.com/receipts/payment/test_receipt',
};
const paidSession = { id: SESSION_ID, payment_status: 'paid' as const, customer_email: 'alice@example.com', payment: PAYMENT };

const lineItems: TransactionLineItem[] = [
    {
        entitlement_type: 'voter_limit',
        quantity: 3,
        unit_entitlement: 100,
        price_data: voterBlockPrice('Adds 300 voters (3 blocks of 100) to your election\'s voter limit.'),
    },
    {
        entitlement_type: 'voter_limit',
        quantity: 1,
        unit_entitlement: 100,
        price_data: voterBlockPrice('Adds 100 voters (1 block of 100) to your election\'s voter limit.'),
    },
];

const insertPending = () => ServiceLocator.transactionsDb().insert({
    election_id: ELECTION_ID,
    user_id: 'Alice1234',
    line_items: lineItems,
    stripe_checkout_session_id: SESSION_ID,
    status: 'pending',
    created_date: new Date().toISOString(),
}, ctx);

const getRow = () => ServiceLocator.transactionsDb().getByStripeSessionId(SESSION_ID, ctx);

let eventCount = 0;
// The payload's session is deliberately stale ('unpaid'): the controller must re-fetch it from Stripe
const makeEvent = (type: string) => JSON.stringify({
    id: `evt_test_${++eventCount}`,
    object: 'event',
    type,
    data: { object: { id: SESSION_ID, object: 'checkout.session', payment_status: 'unpaid' } },
});

const postEvent = (body: string, signature = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: WEBHOOK_SECRET })) =>
    request(app)
        .post('/API/StripeWebhook')
        .set('Content-Type', 'application/json')
        .set('Stripe-Signature', signature)
        .send(body);

beforeEach(async () => {
    await insertPending();
    elections().elections.push({ election_id: ELECTION_ID, title: 'Board Election' } as Election);
    stripe().setSession(paidSession);
});

afterEach(() => {
    jest.restoreAllMocks();
    stripe().clear();
    emails().clear();
    transactions()._transactions = [];
    entitlements()._entitlements = [];
    elections().elections = [];
});

describe('POST /API/StripeWebhook', () => {
    test('rejects a bad signature with 400', async () => {
        const body = makeEvent('checkout.session.completed');
        const res = await postEvent(body, Stripe.webhooks.generateTestHeaderString({ payload: body, secret: 'whsec_wrong' }));

        expect(res.statusCode).toBe(400);
        expect((await getRow())?.status).toBe('pending');
        expect(entitlements()._entitlements).toHaveLength(0);
    });

    test('completed + paid: completes the row and grants one entitlement per line item', async () => {
        const res = await postEvent(makeEvent('checkout.session.completed'));

        expect(res.statusCode).toBe(200);
        const row = await getRow();
        expect(row?.status).toBe('complete');
        expect(entitlements()._entitlements).toEqual([
            expect.objectContaining({ election_id: ELECTION_ID, transaction_id: row?.id, type: 'voter_limit', amount: 300, source: 'purchase' }),
            expect.objectContaining({ election_id: ELECTION_ID, transaction_id: row?.id, type: 'voter_limit', amount: 100, source: 'purchase' }),
        ]);
    });

    test('a redelivered event grants nothing a second time and sends one receipt', async () => {
        const body = makeEvent('checkout.session.completed');
        expect((await postEvent(body)).statusCode).toBe(200);
        expect((await postEvent(body)).statusCode).toBe(200);
        expect((await postEvent(makeEvent('checkout.session.async_payment_succeeded'))).statusCode).toBe(200);

        expect(entitlements()._entitlements).toHaveLength(2);
        expect(emails().sentEmails).toHaveLength(1);
    });

    test('the receipt is itemized and carries the disclaimer', async () => {
        await postEvent(makeEvent('checkout.session.completed'));

        const [email] = emails().sentEmails;
        expect(email.to).toBe('alice@example.com');
        expect(email.subject).toBe('BetterVoting Payment Receipt for Board Election');
        for (const body of [email.html, email.text]) {
            expect(body).toContain('Increase Voter Limit');
            expect(body).toContain('Adds 300 voters (3 blocks of 100)');
            expect(body).toMatch(/3 (&times;|x) \$6\.00/);
            expect(body).toContain('$18.00');
            expect(body).toMatch(/not tax-deductible/);
        }
    });

    test('the receipt is transactional, so it has no unsubscribe link', async () => {
        await postEvent(makeEvent('checkout.session.completed'));

        const [email] = emails().sentEmails;
        expect(email.html).not.toContain('unsubscribe');
        expect(email.asm).toBeUndefined();
        expect(email.tracking_settings?.subscription_tracking?.enable).toBe(false);
    });

    test('the receipt says what the purchase did to the election, read after the grant', async () => {
        // An earlier purchase, so "from" isn't just the free tier
        entitlements()._entitlements.push({ election_id: ELECTION_ID, type: 'voter_limit', amount: 500, source: 'purchase', created_date: '' } as Entitlement);
        const before = pricingConfig.ENTITLEMENT_DEFAULTS.voter_limit + 500;

        await postEvent(makeEvent('checkout.session.completed'));

        const [email] = emails().sentEmails;
        const summary = `Voter limit increased from ${before.toLocaleString('en-US')} to ${(before + 400).toLocaleString('en-US')} for election`;
        expect(email.html).toContain(summary);
        expect(email.text).toContain(summary);
    });

    test('the receipt totals what Stripe charged and ends with the Stripe receipt link', async () => {
        await postEvent(makeEvent('checkout.session.completed'));

        const [email] = emails().sentEmails;
        for (const body of [email.html, email.text]) {
            expect(body).toContain('$23.50'); // Stripe's amount_total, not the line items' $24.00
            expect(body).not.toContain('$24.00');
            expect(body).toContain('View Stripe receipt');
            expect(body).toContain(PAYMENT.receipt_url);
            // The link comes after the disclaimer
            expect(body.indexOf('View Stripe receipt')).toBeGreaterThan(body.indexOf('not tax-deductible'));
        }
    });

    test('without payment details from Stripe, the receipt totals the line items and leaves out the Stripe receipt link', async () => {
        stripe().setSession({ ...paidSession, payment: null });

        await postEvent(makeEvent('checkout.session.completed'));

        const [email] = emails().sentEmails;
        expect(email.html).toContain('$24.00');
        expect(email.html).not.toContain('Stripe receipt');
    });

    test('completed + unpaid grants nothing; async_payment_succeeded then grants', async () => {
        stripe().setSession({ ...paidSession, payment_status: 'unpaid', payment: null });

        expect((await postEvent(makeEvent('checkout.session.completed'))).statusCode).toBe(200);
        expect((await getRow())?.status).toBe('pending');
        expect(entitlements()._entitlements).toHaveLength(0);
        expect(emails().sentEmails).toHaveLength(0);

        stripe().setSession(paidSession);
        expect((await postEvent(makeEvent('checkout.session.async_payment_succeeded'))).statusCode).toBe(200);
        expect((await getRow())?.status).toBe('complete');
        expect(entitlements()._entitlements).toHaveLength(2);
        expect(emails().sentEmails).toHaveLength(1);
    });

    test('expired marks the row expired', async () => {
        const res = await postEvent(makeEvent('checkout.session.expired'));

        expect(res.statusCode).toBe(200);
        expect((await getRow())?.status).toBe('expired');
    });

    test('a late expired event leaves a completed row complete', async () => {
        await postEvent(makeEvent('checkout.session.completed'));

        expect((await postEvent(makeEvent('checkout.session.expired'))).statusCode).toBe(200);
        expect((await getRow())?.status).toBe('complete');
    });

    test('async_payment_failed marks the row expired and grants nothing', async () => {
        const res = await postEvent(makeEvent('checkout.session.async_payment_failed'));

        expect(res.statusCode).toBe(200);
        expect((await getRow())?.status).toBe('expired');
        expect(entitlements()._entitlements).toHaveLength(0);
    });

    test('other events are acknowledged and ignored', async () => {
        const res = await postEvent(makeEvent('payment_intent.created'));

        expect(res.statusCode).toBe(200);
        expect((await getRow())?.status).toBe('pending');
    });

    test('a failed entitlement insert rolls back the status change so Stripe redelivers', async () => {
        jest.spyOn(ServiceLocator.entitlementsDb(), 'insert').mockRejectedValueOnce(new Error('db down'));

        const res = await postEvent(makeEvent('checkout.session.completed'));

        expect(res.statusCode).toBe(500);
        expect((await getRow())?.status).toBe('pending');
        expect(entitlements()._entitlements).toHaveLength(0);
        expect(emails().sentEmails).toHaveLength(0);

        // The redelivery succeeds
        expect((await postEvent(makeEvent('checkout.session.completed'))).statusCode).toBe(200);
        expect((await getRow())?.status).toBe('complete');
        expect(entitlements()._entitlements).toHaveLength(2);
    });

    test('an unknown session returns non-2xx so Stripe redelivers', async () => {
        transactions()._transactions = [];

        const res = await postEvent(makeEvent('checkout.session.completed'));

        expect(res.statusCode).toBe(500);
        expect(entitlements()._entitlements).toHaveLength(0);
    });

    test('a failed receipt email still returns 200, with the grant committed', async () => {
        jest.spyOn(ServiceLocator.emailService(), 'sendEmails').mockRejectedValueOnce(new Error('sendgrid down'));

        const res = await postEvent(makeEvent('checkout.session.completed'));

        expect(res.statusCode).toBe(200);
        expect((await getRow())?.status).toBe('complete');
        expect(entitlements()._entitlements).toHaveLength(2);
    });
});
