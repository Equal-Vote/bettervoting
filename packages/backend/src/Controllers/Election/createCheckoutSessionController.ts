import { Response, NextFunction } from 'express';
import { Transaction as KyselyTransaction } from 'kysely';
import { BadRequest, Conflict } from '@curveball/http-errors';
import { permissions } from '@equal-vote/star-vote-shared/domain_model/permissions';
import { TransactionLineItem } from '@equal-vote/star-vote-shared/domain_model/Transaction';
import { PAYMENT_DISCLAIMER, CatalogPriceData, catalogLineItem, checkoutSummary, getCatalogProduct } from '@equal-vote/star-vote-shared/domain_model/ProductCatalog';
import { pricingConfig } from '@equal-vote/star-vote-shared/config';
import { ElectionEntitlements, EntitlementType } from '@equal-vote/star-vote-shared/domain_model/Entitlement';
import { Database } from '../../Models/Database';
import ServiceLocator from '../../ServiceLocator';
import Logger from '../../Services/Logging/Logger';
import { ILoggingContext } from '../../Services/Logging/ILogger';
import { IElectionRequest } from '../../IRequest';
import { expectPermanentUser, expectPermission } from '../controllerUtils';
import { getElectionEntitlements } from './entitlementUtils';
import { fulfillIfPaid } from '../stripeWebhookController';

const TransactionsModel = ServiceLocator.transactionsDb();
const StripeService = ServiceLocator.stripeService();

const className = 'election.Controllers';

// The catalog's snapshot of a line: what's sent to Stripe and stored on the transaction
type CheckoutLineItem = TransactionLineItem & { price_data: CatalogPriceData };

// Checks the itemized cart against the catalog. A line whose unit_entitlement or unit_amount
// doesn't exactly match the catalog means the client's pricing is stale.
// The cart isn't checked against the current roll: extra headroom is paid for at catalog price.
function expectValidCart(line_items: unknown): CheckoutLineItem[] {
    if (!Array.isArray(line_items) || line_items.length === 0) {
        throw new BadRequest('line_items must be a non-empty array');
    }
    return line_items.map((line, i) => {
        const product = getCatalogProduct(line?.entitlement_type);
        if (!product) {
            throw new BadRequest(`line_items[${i}]: unknown entitlement_type`);
        }
        const quantity = line.quantity;
        if (!Number.isInteger(quantity) || quantity <= 0 || quantity > pricingConfig.MAX_QUANTITY_PER_LINE) {
            throw new BadRequest(`line_items[${i}]: quantity must be an integer from 1 to ${pricingConfig.MAX_QUANTITY_PER_LINE}`);
        }
        const expected = catalogLineItem(product, quantity);
        if (line.unit_entitlement !== expected.unit_entitlement || line.unit_amount !== expected.unit_amount) {
            throw new BadRequest(`line_items[${i}]: pricing doesn't match the current catalog; refresh and try again`);
        }
        return {
            entitlement_type: expected.entitlement_type,
            quantity,
            unit_entitlement: expected.unit_entitlement,
            // Built from the catalog's own price_data, never from client-sent copy
            price_data: product.priceData(quantity),
        };
    });
}

// Grants the election's checkouts that Stripe says were paid but whose webhook hasn't landed (it may never,
// e.g. if it's misconfigured), so a paid checkout can't block the next one. Each grant commits on its own,
// before the new checkout's DB transaction, so it stays granted even if the new checkout is then refused.
async function fulfillPaidCheckouts(election_id: string, ctx: ILoggingContext) {
    for (const session_id of await TransactionsModel.getPendingSessionIds(election_id, ctx)) {
        await fulfillIfPaid(session_id, ctx);
    }
}

// Expires the election's unpaid checkouts, so a tab left open on one can't be paid as well as the new one.
// Refuses if one has been submitted but not granted: Stripe is still processing it, or it was paid just now.
async function closePendingCheckouts(election_id: string, ctx: ILoggingContext, trx: KyselyTransaction<Database>) {
    for (const session_id of await TransactionsModel.getPendingSessionIds(election_id, ctx, trx)) {
        if (await StripeService.expireCheckoutSession(session_id) === 'complete') {
            throw new Conflict('A payment for this election is already being processed. Refresh in a moment to see your new limits');
        }
        await TransactionsModel.markExpired(session_id, ctx, trx);
    }
}

// The client sends the entitlements it priced the cart against. If they've changed (e.g. a purchase
// completed in another tab), the cart would buy more than the admin needs.
function expectCurrentEntitlements(pricedAgainst: unknown, current: ElectionEntitlements) {
    if (pricedAgainst === undefined) return;
    if (typeof pricedAgainst !== 'object' || pricedAgainst === null) {
        throw new BadRequest('entitlements must be an object');
    }
    const priced = pricedAgainst as Partial<ElectionEntitlements>;
    if ((Object.keys(current) as EntitlementType[]).some(type => priced[type] !== current[type])) {
        throw new Conflict("This election's limits have changed since this page loaded. Refresh to see the current cost");
    }
}

const createCheckoutSession = async (req: IElectionRequest, res: Response, _next: NextFunction) => {
    const election_id = req.election.election_id;
    Logger.info(req, `${className}.createCheckoutSession ${election_id}`);
    expectPermission(req.user_auth.roles, permissions.canEditElection);
    // A transaction is tied to an account (and finalizing needs one anyway)
    expectPermanentUser(req.user, "Create an account to make a purchase for this election");
    const user_id = req.user?.sub as string; // expectPermanentUser guarantees it

    const lineItems = expectValidCart(req.body?.line_items);
    const pricedAgainst = req.body?.entitlements;

    await fulfillPaidCheckouts(election_id, req);

    // One open checkout per election, so two tabs can't both be paid
    const url = await ServiceLocator.database().transaction().execute(async (trx) => {
        if (!await TransactionsModel.tryLockCheckout(election_id, req, trx)) {
            throw new Conflict('Another checkout for this election is being started; try again in a moment');
        }
        await closePendingCheckouts(election_id, req, trx);

        // Read after the pending checkouts: one paid before then is counted here, and one paid after was caught above
        const entitlements = await getElectionEntitlements(election_id, req, trx);
        expectCurrentEntitlements(pricedAgainst, entitlements);

        const returnUrl = `${ServiceLocator.globalData().mainUrl}/${election_id}/admin`;
        const session = await StripeService.createCheckoutSession({
            mode: 'payment',
            submit_type: 'pay', // never 'donate': this is a service fee, not a donation
            // ACH takes days to clear, and the entitlement isn't granted until it does, which would confuse admins
            excluded_payment_method_types: ['us_bank_account'],
            // Stripe prefills (and locks) the email with the account's, so it doesn't ask for one.
            // Left out when the token has none, so Stripe asks instead.
            ...(req.user?.email ? { customer_email: req.user.email } : {}),
            line_items: lineItems.map(({ price_data, quantity }) => ({ price_data, quantity })),
            client_reference_id: election_id,
            metadata: { election_id, user_id },
            custom_text: {
                submit: { message: checkoutSummary(req.election.title, lineItems, entitlements) },
                after_submit: { message: PAYMENT_DISCLAIMER },
            },
            success_url: `${returnUrl}?checkout_session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${returnUrl}?checkout=cancelled`,
        });

        // The row needs the session id, so it's inserted after the session is created. If the insert
        // or commit fails the URL is never returned, so nobody can pay, and Stripe expires the unused session.
        await TransactionsModel.insert({
            election_id,
            user_id,
            line_items: lineItems,
            stripe_checkout_session_id: session.id,
            status: 'pending',
            created_date: new Date().toISOString(),
        }, req, trx);
        return session.url;
    });

    res.json({ url });
};

export {
    createCheckoutSession
};
