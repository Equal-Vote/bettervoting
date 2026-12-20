import Stripe from 'stripe';
import { InternalServerError } from '@curveball/http-errors';

export type CheckoutSessionParams = Stripe.Checkout.SessionCreateParams;

export interface CreatedCheckoutSession {
    id: string;
    url: string;
}

// How the session was paid, from its PaymentIntent's charge. Shown on the receipt.
export interface CheckoutPayment {
    amount_total: number; // cents actually charged
    paid_date: string; // ISO
    method_type: string; // Stripe's payment_method_details.type, e.g. 'card', 'link', 'klarna'
    card_brand?: string; // e.g. 'visa'; only for card payments
    card_last4?: string;
    receipt_url: string | null; // Stripe's hosted receipt
}

// The fields of a Checkout Session that fulfillment reads, as fetched from the Stripe API
export interface RetrievedCheckoutSession {
    id: string;
    payment_status: Stripe.Checkout.Session.PaymentStatus;
    customer_email: string | null;
    // null until there's a charge, e.g. an unpaid session
    payment: CheckoutPayment | null;
}

// Reads the receipt's payment details off a session retrieved with payment_intent.latest_charge expanded
function paymentDetails(session: Stripe.Checkout.Session): CheckoutPayment | null {
    const intent = session.payment_intent;
    const charge = typeof intent === 'object' && intent !== null ? intent.latest_charge : null;
    if (typeof charge !== 'object' || charge === null) return null;
    const details = charge.payment_method_details;
    return {
        amount_total: session.amount_total ?? charge.amount,
        paid_date: new Date(charge.created * 1000).toISOString(),
        method_type: details?.type ?? 'unknown',
        ...(details?.card ? { card_brand: details.card.brand ?? undefined, card_last4: details.card.last4 ?? undefined } : {}),
        receipt_url: charge.receipt_url ?? null,
    };
}

// Checks the Stripe-Signature header against the raw request body. Throws
// Stripe.errors.StripeSignatureVerificationError on a bad signature.
// Pure (no API call), so the mock service shares it.
export function verifyWebhookEvent(rawBody: Buffer, signature: string): Stripe.Event {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret) {
        throw new InternalServerError('Stripe webhook secret is not configured');
    }
    return Stripe.webhooks.constructEvent(rawBody, signature, secret);
}

// Thin wrapper around the Stripe SDK, so controllers depend on this (and tests on its mock)
// rather than on the SDK itself.
export default class StripeService {
    private _client: Stripe | undefined;

    // Created on first use, so the app still starts when STRIPE_SECRET_KEY isn't set;
    // only payment requests fail.
    private client(): Stripe {
        if (this._client == null) {
            const secretKey = process.env.STRIPE_SECRET_KEY;
            if (!secretKey) {
                throw new InternalServerError('Stripe secret key is not configured');
            }
            this._client = new Stripe(secretKey);
        }
        return this._client;
    }

    async createCheckoutSession(params: CheckoutSessionParams): Promise<CreatedCheckoutSession> {
        const session = await this.client().checkout.sessions.create(params);
        // Stripe always returns a url for a hosted (ui_mode: 'hosted') session
        if (!session.url) {
            throw new InternalServerError('Stripe did not return a checkout URL');
        }
        return { id: session.id, url: session.url };
    }

    async retrieveCheckoutSession(id: string): Promise<RetrievedCheckoutSession> {
        const session = await this.client().checkout.sessions.retrieve(id, { expand: ['payment_intent.latest_charge'] });
        return {
            id: session.id,
            payment_status: session.payment_status,
            customer_email: session.customer_details?.email ?? session.customer_email ?? null,
            payment: paymentDetails(session),
        };
    }

    constructWebhookEvent(rawBody: Buffer, signature: string): Stripe.Event {
        return verifyWebhookEvent(rawBody, signature);
    }
}
