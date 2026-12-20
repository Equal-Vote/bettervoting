import { useEffect, useState } from 'react';
import { itemize } from '@equal-vote/star-vote-shared/domain_model/ProductCatalog';
import useElection from '~/components/ElectionContextProvider';
import { useGetRolls } from '~/hooks/useAPI';
import { clearExpectedEntitlements, entitlementsCover, readExpectedEntitlements } from './paymentsUtils';

const POLL_INTERVAL_MS = 2000;
const SLOW_AFTER_MS = 30_000; // then tell the admin they can leave
const GIVE_UP_AFTER_MS = 10 * 60_000; // keep polling behind the slow message, but not forever

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// idle: not returning from a payment; slow: Stripe hasn't confirmed yet (polling may continue behind it)
export type ConfirmationPhase = 'idle' | 'confirming' | 'slow' | 'confirmed';

// Back from Stripe: polls the election until the webhook's entitlement grant has landed.
// It knows what to wait for from the expectation saved before checkout. Without one (e.g. a different tab),
// coverFullRoll waits until the whole roll is covered (Finalize); otherwise it can't tell, so it goes straight to slow.
export function useCheckoutConfirmation(active: boolean, coverFullRoll: boolean): ConfirmationPhase {
    const { election, refreshElection } = useElection();
    const { makeRequest: fetchRolls } = useGetRolls(election.election_id);
    const [phase, setPhase] = useState<ConfirmationPhase>(active ? 'confirming' : 'idle');
    const electionId = election.election_id;

    useEffect(() => {
        if (!active) return;
        setPhase('confirming');
        const expected = readExpectedEntitlements(electionId);
        if (!expected && !coverFullRoll) {
            setPhase('slow');
            return;
        }

        const granted = async () => {
            const data = await refreshElection();
            if (!data || !data.entitlements) return false;
            if (expected) return entitlementsCover(data.entitlements, expected);
            const rolls = await fetchRolls();
            return !!rolls && itemize({ roll_count: rolls.electionRoll.length }, data.entitlements).length === 0;
        };

        let stopped = false;
        const slowTimer = setTimeout(() => { if (!stopped) setPhase('slow'); }, SLOW_AFTER_MS);
        (async () => {
            const giveUpAt = Date.now() + GIVE_UP_AFTER_MS;
            while (!(await granted())) {
                if (stopped || Date.now() > giveUpAt) return; // the slow message stays up
                await sleep(POLL_INTERVAL_MS);
                if (stopped) return;
            }
            if (stopped) return;
            clearTimeout(slowTimer);
            clearExpectedEntitlements(electionId);
            setPhase('confirmed');
        })();

        return () => {
            stopped = true;
            clearTimeout(slowTimer);
        };
    }, [active]);

    return phase;
}
