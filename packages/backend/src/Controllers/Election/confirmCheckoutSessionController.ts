import { Response, NextFunction } from 'express';
import { NotFound } from '@curveball/http-errors';
import { permissions } from '@equal-vote/star-vote-shared/domain_model/permissions';
import ServiceLocator from '../../ServiceLocator';
import Logger from '../../Services/Logging/Logger';
import { IElectionRequest } from '../../IRequest';
import { expectPermission } from '../controllerUtils';
import { fulfillIfPaid } from '../stripeWebhookController';

const className = 'election.Controllers';

// Called by the checkout return page: asks Stripe whether the session was paid and, if it was, grants it,
// in case the webhook hasn't landed (or never will, e.g. when it's misconfigured).
// Responds with the transaction's status afterwards: 'complete' once its entitlements are granted.
const confirmCheckoutSession = async (req: IElectionRequest, res: Response, _next: NextFunction) => {
    const election_id = req.election.election_id;
    const session_id = req.params.session_id;
    Logger.info(req, `${className}.confirmCheckoutSession ${election_id} ${session_id}`);
    expectPermission(req.user_auth.roles, permissions.canEditElection);

    const TransactionsModel = ServiceLocator.transactionsDb();
    const transaction = await TransactionsModel.getByStripeSessionId(session_id, req);
    if (!transaction || transaction.election_id !== election_id) {
        throw new NotFound('Checkout session not found for this election');
    }
    if (transaction.status !== 'pending') {
        res.json({ status: transaction.status });
        return;
    }

    await fulfillIfPaid(session_id, req);
    const after = await TransactionsModel.getByStripeSessionId(session_id, req);
    res.json({ status: after?.status ?? transaction.status });
};

export {
    confirmCheckoutSession
};
