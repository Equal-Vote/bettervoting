import { ElectionEntitlements } from "../domain_model/Entitlement";

const FREE_TIER_LIMIT = 100;

// What every election gets before any entitlement rows are added
const ENTITLEMENT_DEFAULTS: ElectionEntitlements = {
    voter_limit: FREE_TIER_LIMIT,
};

export const pricingConfig = {
    FREE_TIER_LIMIT,
    BLOCK_SIZE: 100,
    PRICE_PER_BLOCK_CENTS: 600,
    // Upper bound on a checkout line's quantity (10,000,000 voters at BLOCK_SIZE 100), so an absurd cart
    // gets a 400 from us rather than a Stripe error surfacing as a bare 500
    MAX_QUANTITY_PER_LINE: 100_000,
    ENTITLEMENT_DEFAULTS,
};
