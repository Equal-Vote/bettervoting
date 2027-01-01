import { Router } from 'express';
const electionsRouter = Router();

import {
    returnElection,
    getElectionByID,
    electionSpecificAuth,
    electionPostAuthMiddleware,
    electionExistsByID,
    archiveElection,
    createElectionController,
    deleteElection,
    editElection,
    editElectionRoles,
    finalizeElection,
    createCheckoutSession,
    confirmCheckoutSession,
    getElectionHistory,
    getElectionResults,
    getElections,
    getGlobalElectionStats,
    getSandboxResults,
    setOpenState,
    setPublicResults,
    sendEmailsController,
    queryElections,
    claimElection,
    setWriteInResults,
} from '../Controllers/Election';
import {upload, uploadImageController} from '../Controllers/uploadImageController';
import asyncHandler from 'express-async-handler';

/**
 * @swagger
 * /Election/{id}:
 *   get:
 *     summary: Get election by ID
 *     tags: [Elections]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The election ID
 *     responses:
 *       200:
 *         description: The election description by ID
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               $ref: '#/components/schemas/Election'
 *       404:
 *         description: Election not found 
*/

electionsRouter.get('/Election/:id', asyncHandler(returnElection));

/**
 * @swagger
 * /Election/{id}/history:
 *   get:
 *     summary: Public audit log of an election since finalization
 *     tags: [Elections]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The election ID
 *     responses:
 *       200:
 *         description: |
 *           Sequence of events that have occurred at or after the moment the
 *           election was finalized. Event types are state_change,
 *           preliminary_results_change, ballots_milestone, upload_ballots,
 *           ballots_edited_milestone, and voter_id_revealed. Designed so that
 *           close/reopen patterns, admin ballot uploads, and break-glass voter
 *           ID reveals are publicly visible. Ballot-related events are
 *           truncated to the UTC day and counts are reported on a milestone
 *           ladder; no voter IDs, ballot IDs, or vote contents are returned.
 *           Admin-initiated events may carry an `audit_note`: the optional
 *           explanation the admin entered when taking the action.
 *       403:
 *         description: Election was created before the audit-log cutoff date and the caller is not one of its admins (canEditElection), so the log is not public
 *       404:
 *         description: Election has not been finalized
 */
electionsRouter.get('/Election/:id/history', asyncHandler(getElectionHistory));

/** 
 * @swagger
 * /Election/{_id}/exists:
 *   get:
 *     summary: Check if election exists by ID
 *     tags: [Elections]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The election ID
 *     responses:
 *       200:
 *         description: Election exists
 *         content: 
 *          application/json:
 *           schema:
 *            type: object
 *            properties:
 *             exists:
 *              type: boolean
 * 
 *       404:
 *         description: Election not found
 */
electionsRouter.get('/Election/:_id/exists', asyncHandler(electionExistsByID))

/** 
 * @swagger
 * /Election/{id}/claim:
 *   get:
 *     summary: Claims a election that was created without an account
 *     tags: [Elections]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The election ID
 * 
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               claim_key:
 *                 type: string
 * 
 *     responses:
 *       200:
 *         description: If claim was successful
 * 
 *       404:
 *         description: Election not found
 */
electionsRouter.post('/Election/:id/claim', asyncHandler(claimElection))

/**
 * @swagger
 * /Election/{id}:
 *  delete:
 *    summary: Delete election by ID
 *    tags: [Elections]
 *    security:
 *      - ApiKeyAuth: []

 *    parameters:
 *      - in: path
 *        name: id
 *        schema:
 *          type: string
 *        required: true
 *        description: The election ID
 *    responses:
 *      200:
 *        description: Election deleted
 *      404:
 *        description: Election not found
*/
electionsRouter.delete('/Election/:id', asyncHandler(deleteElection))

 
/** 
 * @swagger
 * /Elections:
 *   get:
 *     summary: Get all elections
 *     tags: [Elections]
 *     responses:
 *       200:
 *         description: List of elections
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 elections_as_official:
 *                   oneOf:
 *                     - type: array
 *                       items:
 *                         $ref: '#/components/schemas/Election'
 *                     - type: null
 *                 elections_as_unsubmitted_voter:
 *                   oneOf:
 *                     - type: array
 *                       items:
 *                         $ref: '#/components/schemas/Election'
 *                     - type: null
 *                     - type: undefined
 *                 elections_as_submitted_voter:
 *                   oneOf:
 *                     - type: array
 *                       items:
 *                         $ref: '#/components/schemas/Election'
 *                     - type: null
 *                 open_elections:
 *                   oneOf:
 *                     - type: array
 *                       items:
 *                         $ref: '#/components/schemas/Election'
 *                     - type: null
  */
 electionsRouter.get('/Elections', asyncHandler(getElections))
 
/** 
 * @swagger
 * /Elections:
 *   post:
 *     summary: Create a new election
 *     tags: [Elections]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *                 Election:
 *                  $ref: '#/components/schemas/NewElection'
 *     responses:
 *       200:
 *         description: Election created
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 election:
 *                   type: object
 *                   $ref: '#/components/schemas/Election'
 *  */
 electionsRouter.post('/Elections/', asyncHandler(createElectionController))
 
/** 
 * @swagger
 * /QueryElections:
 *   get:
 *     summary: Query Elections based on time range (sys-admin only; currently disabled, always returns 401)
 *     tags: [Elections]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               start_time:
 *                 type: date
 *               end_time:
 *                 type: date
 *     responses:
 *       200:
 *         description: List of elections
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 open_elections:
 *                   oneOf:
 *                     - type: array
 *                       items:
 *                         $ref: '#/components/schemas/Election'
 *                     - type: null
 *                 closed_elections:
 *                   oneOf:
 *                     - type: array
 *                       items:
 *                         $ref: '#/components/schemas/Election'
 *                     - type: null
 *                     - type: undefined
 *                 popular_elections:
 *                   oneOf:
 *                     - type: array
 *                       items:
 *                         $ref: '#/components/schemas/Election'
 *                     - type: null
 *                 vote_counts:
 *                   oneOf:
 *                     - type: array
 *                       items:
 *                         type: object
 *                     - type: null
  */
 electionsRouter.post('/QueryElections', asyncHandler(queryElections))
 
 /**
 *
 * @swagger
 * /GlobalElectionStats:
 *   get:
 *     summary: Get global election statistics
 *     tags: [Elections]
 *     responses:
 *       200:
 *         description: Global election statistics
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 elections:
 *                   type: number
 *                   description: Total elections (legacy_elections + sum of per-method elections)
 *                 votes:
 *                   type: number
 *                   description: Total votes cast (legacy_votes + sum of per-method votes)
 *                 legacy_elections:
 *                   type: number
 *                   description: Elections imported from classic star.vote
 *                 legacy_votes:
 *                   type: number
 *                   description: Votes imported from classic star.vote
 *                 star_elections:
 *                   type: number
 *                   description: Elections using STAR voting
 *                 star_votes:
 *                   type: number
 *                   description: Votes cast in STAR elections
 *                 rcv_elections:
 *                   type: number
 *                   description: Elections using Ranked Choice Voting (IRV)
 *                 rcv_votes:
 *                   type: number
 *                   description: Votes cast in RCV elections
 *                 approval_elections:
 *                   type: number
 *                   description: Elections using Approval voting
 *                 approval_votes:
 *                   type: number
 *                   description: Votes cast in Approval elections
 *                 ranked_robin_elections:
 *                   type: number
 *                   description: Elections using Ranked Robin voting
 *                 ranked_robin_votes:
 *                   type: number
 *                   description: Votes cast in Ranked Robin elections
 *                 star_pr_elections:
 *                   type: number
 *                   description: Elections using STAR Proportional Representation
 *                 star_pr_votes:
 *                   type: number
 *                   description: Votes cast in STAR PR elections
 *                 choose_one_elections:
 *                   type: number
 *                   description: Elections using Plurality voting
 *                 choose_one_votes:
 *                   type: number
 *                   description: Votes cast in Plurality elections
 *                 stv_elections:
 *                   type: number
 *                   description: Elections using Single Transferable Vote
 *                 stv_votes:
 *                   type: number
 *                   description: Votes cast in STV elections
 *                 multi_method_elections:
 *                   type: number
 *                   description: Elections with races using multiple different voting methods
 *                 multi_method_votes:
 *                   type: number
 *                   description: Votes cast in multi-method elections
 *  */
 electionsRouter.get('/GlobalElectionStats', asyncHandler(getGlobalElectionStats))
/** 
 * @swagger
 * /Election/{id}/edit:
 *   post:
 *     summary: Edit an election
 *     tags: [Elections]
 *     security:
 *      - ApiKeyAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The election ID
 *     requestBody:
 *      content:
 *       application/json:
 *        schema:
 *          type: object
 *          properties:
 *           Election:
 *             $ref: '#/components/schemas/Election'
 *     responses:
 *       200:
 *         description: Election edited
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 election:
 *                   type: object
 *                   $ref: '#/components/schemas/Election'
 *                 voterAuth:
 *                   type: object
 *                   properties:
 *                     authorized_voter:
 *                       type: boolean
 *                     has_voted:
 *                       type: boolean
 *                     roles:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/roles'
 *                     permissions:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/permissions'
 *       404:
 *         description: Election not found */
 electionsRouter.post('/Election/:id/edit', asyncHandler(editElection))

 /** 
 * @swagger
 * /Election/{id}/roles:
 *   put:
 *     summary: Edit election roles
 *     security:
 *      - ApiKeyAuth: []
 *     tags: [Elections]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The election ID
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               admin_ids:
 *                type: array
 *                items: 
 *                 type: string
 *               audit_ids:
 *                type: array
 *                items: 
 *                 type: string
 *               credential_ids:
 *                type: array
 *                items: 
 *                 type: string
 *     responses:
 *       200:
 *         description: Roles edited
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 election:
 *                   type: object
 *                   $ref: '#/components/schemas/Election'
 *       404:
 *         description: Election not found */
 electionsRouter.put('/Election/:id/roles', asyncHandler(editElectionRoles))
 
/** 
 * @swagger
 * /ElectionResult/{id}:
 *   get:
 *     summary: Get election results by ID
 *     tags: [Elections]
 *     security:
 *      - ApiKeyAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The election ID
 *     responses:
 *       200:
 *         description: Election results
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 election:
 *                   type: object
 *                   $ref: '#/components/schemas/Election'
 *                 results:
 *                   type: object
 *                   $ref: '#/components/schemas/ElectionResults'
 *       404:
 *         description: Election not found */
 electionsRouter.get('/ElectionResult/:id', asyncHandler(getElectionResults))
 

/** 
 * @swagger
 * /Election/{id}/finalize:
 *   post:
 *     summary: Finalize an election
 *     tags: [Elections]
 *     security:
 *      - ApiKeyAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The election ID
 *     requestBody:
 *      content:
 *        application/json:
 *          schema:
 *            type: object
 *            properties:
 *                expected_update_date:
 *                  type: string
 *                audit_note:
 *                  type: string
 *                  description: Optional explanation shown in the public audit log (max 1000 characters)
 *     responses:
 *       200:
 *         description: Election finalized
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 election:
 *                   type: object
 *                   $ref: '#/components/schemas/Election'
 *       404:
 *         description: Election not found */
electionsRouter.post('/Election/:id/finalize',asyncHandler(finalizeElection))

/**
 * @swagger
 * /Election/{id}/CheckoutSession:
 *   post:
 *     summary: Start a Stripe Checkout Session to buy entitlements (e.g. voter-limit blocks) for an election
 *     tags: [Elections]
 *     security:
 *      - ApiKeyAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The election ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               line_items:
 *                 type: array
 *                 description: The itemized cart; each line must exactly match the product catalog's pricing
 *                 items:
 *                   type: object
 *                   properties:
 *                     entitlement_type:
 *                       type: string
 *                       example: voter_limit
 *                     quantity:
 *                       type: integer
 *                       example: 3
 *                       description: Number of units (e.g. voter blocks)
 *                     unit_entitlement:
 *                       type: integer
 *                       description: Entitlement each unit grants (e.g. voters per block)
 *                       example: 200
 *                     unit_amount:
 *                       type: integer
 *                       description: Price per unit in cents
 *                       example: 1000
 *               entitlements:
 *                 type: object
 *                 description: The election's entitlements the cart was priced against. If given and they've since changed, the request is rejected with 409
 *                 properties:
 *                   voter_limit:
 *                     type: integer
 *                     example: 100
 *     responses:
 *       200:
 *         description: The hosted Stripe Checkout URL to redirect to
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 url:
 *                   type: string
 *       400:
 *         description: The cart is empty or doesn't match the catalog
 *       401:
 *         description: Not signed in, or can't edit this election
 *       409:
 *         description: An earlier payment is still being processed, another checkout is being started, or the election's entitlements have changed */
electionsRouter.post('/Election/:id/CheckoutSession', asyncHandler(createCheckoutSession))

/**
 * @swagger
 * /Election/{id}/CheckoutSession/{session_id}/confirm:
 *   post:
 *     summary: Ask Stripe whether a checkout was paid and, if so, grant it without waiting on the webhook
 *     tags: [Elections]
 *     security:
 *      - ApiKeyAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The election ID
 *       - in: path
 *         name: session_id
 *         schema:
 *           type: string
 *         required: true
 *         description: The Stripe Checkout Session ID, from the success URL
 *     responses:
 *       200:
 *         description: The transaction's status afterwards
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   enum: [pending, complete, expired]
 *       401:
 *         description: Not signed in, or can't edit this election
 *       404:
 *         description: No checkout with this session ID for this election */
electionsRouter.post('/Election/:id/CheckoutSession/:session_id/confirm', asyncHandler(confirmCheckoutSession))

/** 
 * @swagger
 * /Election/{id}/setPublicResults:
 *   post:
 *     summary: Set public results for an election
 *     tags: [Elections]
 *     security:
 *      - ApiKeyAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The election ID
 *     requestBody:
 *      content:
 *        application/json:
 *          schema:
 *            type: object
 *            properties:
 *                public_results:
 *                  type: boolean
 *                audit_note:
 *                  type: string
 *                  description: Optional explanation shown in the public audit log (max 1000 characters)
 *     responses:
 *       200:
 *         description: Public results set
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 election:
 *                   type: object
 *                   $ref: '#/components/schemas/Election'
 *       404:
 *         description: Election not found */
electionsRouter.post('/Election/:id/setPublicResults',asyncHandler(setPublicResults))

 /** 
 * @swagger
 * /Election/{id}/archive:
 *   post:
 *     summary: Archive an election
 *     security:
 *      - ApiKeyAuth: []
 *     tags: [Elections]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The election ID
 *     requestBody:
 *      content:
 *        application/json:
 *          schema:
 *            type: object
 *            properties:
 *                expected_update_date:
 *                  type: string
 *                audit_note:
 *                  type: string
 *                  description: Optional explanation shown in the public audit log (max 1000 characters)
 *     responses:
 *       200:
 *         description: Election archived
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 election:
 *                   type: object
 *                   $ref: '#/components/schemas/Election'
 *       404:
 *         description: Election not found 
*/
electionsRouter.post('/Election/:id/archive', asyncHandler(archiveElection))

 /** 
 * @swagger
 * /Election/{id}/setOpenState:
 *   post:
 *     summary: Change an election's state from open to closed, or from closed to open
 *     security:
 *      - ApiKeyAuth: []
 *     tags: [Elections]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The election ID
 *     requestBody:
 *      content:
 *        application/json:
 *          schema:
 *           type: object
 *           properties:
 *            open:
 *             type: boolean
 *             description: True if reopening a closed election; false if closing an open election
 *             required: true
 *            audit_note:
 *             type: string
 *             description: Optional explanation shown in the public audit log (max 1000 characters)
 *     responses:
 *       200:
 *         description: Election state changed
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 election:
 *                   type: object
 *                   $ref: '#/components/schemas/Election'
 *       404:
 *         description: Election not found 
*/
electionsRouter.post('/Election/:id/setOpenState', asyncHandler(setOpenState))

/** 
 * @swagger
 * /Election/{id}/sendEmails:
 *   post:
 *     summary: Send invitations for an election
 *     tags: [Elections]
 *     security:
 *      - ApiKeyAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The election ID
 *     responses:
 *       200:
 *         description: Invitations sent
 *       401:
 *         description: Not signed in, or no permission to send emails for this election
 *       403:
 *         description: Signed in, but the account's email is not verified
 *       404:
 *         description: Election not found */
electionsRouter.post('/Election/:id/sendEmails', asyncHandler(sendEmailsController))

 /** 
 * @swagger
 * /Sandbox:
 *   post:
 *     summary: Get sandbox results
 *     tags: [Elections]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               cvr:
 *                 type: array
 *                 items:
 *                   type: array
 *                   items: 
 *                     type: "number"
 *               candidates:
 *                 type: array
 *                 items: 
 *                   type: string
 *               num_winners:
 *                 type: number
 *               votingMethod:
 *                 type: object
 *                 $ref: '#/components/schemas/VotingMethod'
 *                 
 *     responses:
 *       200:
 *         description: Sandbox results
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 results:
 *                   type: object
 *                   $ref: '#/components/schemas/ElectionResults'
 *                 nWinners:
 *                   type: number
 *                   description: Number of winners
 *                 candidates:
 *                   type: array
 *                   items: 
 *                      type: string 
 * 
 */
 electionsRouter.post('/Sandbox',asyncHandler(getSandboxResults))

/** 
 * @swagger
 * /images:
 *   post:
 *     summary: Upload an image
 *     tags: [Elections]
 *     requestBody:
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *     responses:
 *       200:
 *         description: Image uploaded
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 photo_filename:
 *                   oneOf: 
 *                     - string
 *                     - null
 */
electionsRouter.post('/images',upload.single("file"), asyncHandler(uploadImageController))

/**
 * @swagger
 * /Election/{id}/setWriteInResults:
 *   post:
 *     summary: Set write-in candidate approvals for a race
 *     tags: [Elections]
 *     security:
 *      - ApiKeyAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The election ID
 *     requestBody:
 *       required: true
 *       content:
 *        application/json:
 *          schema:
 *           type: object
 *           properties:
 *            write_in_results:
 *              type: object
 *              properties:
 *                race_id:
 *                  type: string
 *                write_in_candidates:
 *                  type: array
 *                  maxItems: 100
 *                  items:
 *                    type: object
 *                    properties:
 *                      candidate_name:
 *                        type: string
 *                        maxLength: 100
 *                      approved:
 *                        type: boolean
 *                      aliases:
 *                        type: array
 *                        maxItems: 20
 *                        items:
 *                          type: string
 *                          maxLength: 100
 *     responses:
 *       200:
 *         description: Updated election
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 election:
 *                   type: object
 *                   $ref: '#/components/schemas/Election'
 *       400:
 *         description: Invalid input
 *       404:
 *         description: Election not found */
electionsRouter.post('/Election/:id/setWriteInResults',asyncHandler(setWriteInResults))


electionsRouter.param('id', asyncHandler(getElectionByID))
electionsRouter.param('id', asyncHandler(electionSpecificAuth))
electionsRouter.param('id', asyncHandler(electionPostAuthMiddleware))

export {electionsRouter};
