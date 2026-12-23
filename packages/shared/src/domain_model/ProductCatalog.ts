import { ElectionEntitlements, EntitlementType } from "./Entitlement";
import { pricingConfig } from "../config/PricingConfig";
import { formatCount } from "../utils/numberFormat";

const { BLOCK_SIZE, PRICE_PER_BLOCK_CENTS } = pricingConfig;

// Shown on Stripe's checkout page after the customer pays, and on the receipt
export const PAYMENT_DISCLAIMER = 'This payment is a program service fee to Equal Vote. It is not tax-deductible.';

const MAX_TITLE_LENGTH = 200;

// The Stripe Checkout `line_items[].price_data` shape the catalog produces. Declared here
// (rather than imported from the stripe package) so the frontend can use the catalog too.
export interface CatalogPriceData {
    currency: 'usd';
    unit_amount: number; // cents per unit
    product_data: {
        name: string;
        description: string;
        images?: string[];
    };
}

// A line in the itemized cart: what the frontend shows in its confirmation and posts to
// POST /Election/:id/CheckoutSession, which checks it against the catalog.
// Every unit_* field is per unit; the line's totals are that times quantity.
export interface CartLineItem {
    entitlement_type: EntitlementType;
    quantity: number;
    unit_entitlement: number; // entitlement each unit grants, e.g. voters per block
    unit_amount: number; // cents per unit
}

// The parts of an election's state that decide what it needs to buy.
// After finalize, the frontend passes a roll_count that includes the pending upload.
export interface ItemizeState {
    roll_count: number;
}

export interface CatalogProduct {
    entitlement_type: EntitlementType;
    name: string; // names the unit being bought, so Stripe's "Qty" reads naturally
    image?: string; // absolute URL; Stripe shows it on the hosted checkout page
    unit_entitlement: number; // entitlement each unit grants
    unit_amount: number; // cents per unit
    // Checkout copy for this product's effect on the election, e.g. "Increase voter limit from 100 to 700"
    describeChange: (from: number, to: number) => string;
    // Receipt copy for the same change once it's been granted, e.g. "Voter limit increased from 100 to 700"
    describeGranted: (from: number, to: number) => string;
    // Built per line so the description can state the line's total effect
    priceData: (quantity: number) => CatalogPriceData;
    // How many units the election needs to cover its state; 0 when it needs none
    quantityNeeded: (state: ItemizeState, entitlements: ElectionEntitlements) => number;
}

const voterBlock: CatalogProduct = {
    entitlement_type: 'voter_limit',
    name: `Increase Voter Limit`,
    unit_entitlement: BLOCK_SIZE,
    unit_amount: PRICE_PER_BLOCK_CENTS,
    describeChange: (from, to) => `Increase voter limit from ${formatCount(from)} to ${formatCount(to)}`,
    describeGranted: (from, to) => `Voter limit increased from ${formatCount(from)} to ${formatCount(to)}`,
    priceData(quantity) {
        const blocks = quantity === 1 ? '1 block' : `${formatCount(quantity)} blocks`;
        return {
            currency: 'usd',
            unit_amount: this.unit_amount,
            product_data: {
                name: this.name,
                description: `Adds ${formatCount(quantity * this.unit_entitlement)} voters (${blocks} of ${formatCount(this.unit_entitlement)}) to your election's voter limit.`,
                ...(this.image ? { images: [this.image] } : {}),
            },
        };
    },
    quantityNeeded: (state, entitlements) =>
        Math.ceil(Math.max(0, state.roll_count - entitlements.voter_limit) / BLOCK_SIZE),
};

// One entry per product, keyed by the entitlement type it grants.
// Fulfillment isn't per product: every product's effect is entitlement rows.
export const productCatalog: Record<EntitlementType, CatalogProduct> = {
    voter_limit: voterBlock,
};

export function getCatalogProduct(entitlement_type: unknown): CatalogProduct | undefined {
    if (typeof entitlement_type !== 'string' || !Object.hasOwn(productCatalog, entitlement_type)) return undefined;
    return productCatalog[entitlement_type as EntitlementType];
}

// The catalog's line item for buying `quantity` units of a product
export function catalogLineItem(product: CatalogProduct, quantity: number): CartLineItem {
    return {
        entitlement_type: product.entitlement_type,
        quantity,
        unit_entitlement: product.unit_entitlement,
        unit_amount: product.unit_amount,
    };
}

// The line items an election needs to cover its state, given its current entitlements
export function itemize(state: ItemizeState, entitlements: ElectionEntitlements): CartLineItem[] {
    return Object.values(productCatalog)
        .map(product => ({ product, quantity: product.quantityNeeded(state, entitlements) }))
        .filter(({ quantity }) => quantity > 0)
        .map(({ product, quantity }) => catalogLineItem(product, quantity));
}

// What a cart costs, in cents
export function cartTotal(lineItems: Pick<CartLineItem, 'quantity' | 'unit_amount'>[]): number {
    return lineItems.reduce((total, { quantity, unit_amount }) => total + quantity * unit_amount, 0);
}

// The election's entitlements once a cart is paid for and fulfilled
export function entitlementsAfter(
    entitlements: ElectionEntitlements,
    lineItems: Pick<CartLineItem, 'entitlement_type' | 'quantity' | 'unit_entitlement'>[],
): ElectionEntitlements {
    const after = { ...entitlements };
    lineItems.forEach(({ entitlement_type, quantity, unit_entitlement }) => {
        after[entitlement_type] += quantity * unit_entitlement;
    });
    return after;
}

type SummaryLineItem = Pick<CartLineItem, 'entitlement_type' | 'quantity' | 'unit_entitlement'>;

// How much of each entitlement the line items add, summed across lines of the same type
function addedEntitlements(lineItems: SummaryLineItem[]): [EntitlementType, number][] {
    const added: Partial<Record<EntitlementType, number>> = {};
    lineItems.forEach(({ entitlement_type, quantity, unit_entitlement }) => {
        added[entitlement_type] = (added[entitlement_type] ?? 0) + quantity * unit_entitlement;
    });
    return Object.entries(added) as [EntitlementType, number][];
}

// Long titles are cut so the summaries stay well inside Stripe's custom_text limit
const shortTitle = (title: string) => title.length > MAX_TITLE_LENGTH ? `${title.slice(0, MAX_TITLE_LENGTH - 1)}…` : title;

// The checkout's summary line, shown by Stripe's Pay button: which election the purchase is
// for, and where each entitlement ends up, e.g. 'Increase voter limit from 100 to 700 for election "Board Election 2027".'
// `entitlements` is the election's current state, so "from" can be stale if another checkout is paid in between.
export function checkoutSummary(title: string, lineItems: SummaryLineItem[], entitlements: ElectionEntitlements): string {
    const changes = addedEntitlements(lineItems).map(([type, amount]) =>
        productCatalog[type].describeChange(entitlements[type], entitlements[type] + amount));
    return `${changes.join('; ')} for election "${shortTitle(title)}".`;
}

// The receipt's summary line, e.g. 'Voter limit increased from 100 to 700 for election "Board Election 2027".'
// `granted` is read once the grant has committed, so "from" is exact even if another
// checkout was paid in between (unlike checkoutSummary's, which is computed before payment).
export function grantedSummary(title: string, lineItems: SummaryLineItem[], granted: ElectionEntitlements): string {
    const changes = addedEntitlements(lineItems).map(([type, amount]) =>
        productCatalog[type].describeGranted(granted[type] - amount, granted[type]));
    return `${changes.join('; ')} for election "${shortTitle(title)}".`;
}
