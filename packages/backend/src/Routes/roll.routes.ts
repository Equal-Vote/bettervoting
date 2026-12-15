import { Router } from 'express';
import {
    addElectionRoll,
    registerVoter,
    getRollsByElectionID,
    getByVoterID,
    lookupVoter,
    approveElectionRoll,
    flagElectionRoll,
    invalidateElectionRoll,
    uninvalidateElectionRoll,
    revealVoterIdByEmail,
    clearElectionRoll,
    reportMissingVoterId
} from '../Controllers/Roll';
import {
    getElectionByID,
    electionSpecificAuth,
    electionPostAuthMiddleware
} from '../Controllers/Election';

import asyncHandler  from 'express-async-handler';
export const rollRouter = Router();


/** 
 * @swagger
 * /Election/{id}/register:
 *   post:
 *     summary: Register a voter for an election
 *     tags: [Rolls]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The election ID
 *     responses:
 *       200:
 *         description: Voter registered
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 election:
 *                   type: object
 *                   $ref: '#/components/schemas/Election'
 *                 NewElectionRoll:
 *                   type: object
 *                   $ref: '#/components/schemas/ElectionRoll'
 *       404:
 *         description: Election not found
 */
rollRouter.post('/Election/:id/register',asyncHandler(registerVoter))

/** 
 * @swagger
 * /Election/{id}/rolls:
 *   get:
 *     summary: Get rolls by election ID
 *     tags: [Rolls]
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
 *         description: List of rolls
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 electionRollEntry:
 *                   type: object
 *                   $ref: '#/components/schemas/ElectionRoll'
 *       404:
 *         description: Election not found 
*/
rollRouter.get('/Election/:id/rolls', asyncHandler(getRollsByElectionID))

/** 
 * @swagger
 * /Election/{id}/rolls/{voter_id}:
 *   get:
 *     summary: Get roll by voter ID
 *     tags: [Rolls]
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
 *         name: voter_id
 *         schema:
 *           type: string
 *         required: true
 *         description: The voter ID
 *     responses:
 *       200:
 *         description: Roll details
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 electionRollEntry:
 *                   type: object
 *                   $ref: '#/components/schemas/ElectionRoll'
 *       404:
 *         description: Roll not found 
*/
rollRouter.get('/Election/:id/rolls/:voter_id', asyncHandler(getByVoterID))

/**
 * @swagger
 * /Election/{id}/rolls/lookup:
 *   post:
 *     summary: Everything about one voter, by voter_id or email
 *     description: >
 *       Returns the sanitized roll entry (history, invite marker) plus the voter's
 *       email delivery events. Accepts either voter_id or email: email-invitation
 *       elections redact voter_id from the voter list, so callers there only hold
 *       the email. Email matching is case-insensitive. The voter list itself does
 *       not carry per-voter email events (too large on big elections); use this.
 *     tags: [Rolls]
 *     security:
 *       - ApiKeyAuth: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               voter_id:
 *                 type: string
 *               email:
 *                 type: string
 *     responses:
 *       200:
 *         description: The voter's roll entry with email_events attached
 *       400:
 *         description: Neither identifier supplied, or voter not found
 */
rollRouter.post('/Election/:id/rolls/lookup', asyncHandler(lookupVoter))

/** 
 * @swagger
 * /Election/{id}/rolls:
 *   post:
 *     summary: Add a list of rolls to an election
 *     tags: [Rolls]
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
 *      required: true
 *      content:
 *       application/json:
 *         schema:
 *          type: object
 *          properties:
 *           electionRoll: 
 *             type: array
 *             items:
 *                 type: object
 *                 $ref: '#/components/schemas/ElectionRoll'
 *     responses:
 *       200:
 *         description: Rolls added
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 election:
 *                   type: object
 *                   $ref: '#/components/schemas/Election'
 *                 NewElectionRoll:
 *                   type: object
 *                   $ref: '#/components/schemas/ElectionRoll'
 *       404:
 *         description: Election not found
 */
rollRouter.post('/Election/:id/rolls/', asyncHandler(addElectionRoll))

/**
 * @swagger
 * /Election/{id}/rolls:
 *   delete:
 *     summary: Clear the entire election roll (draft elections only)
 *     description: Archives every voter on the roll (marks them as non-head) rather than deleting the rows, so the roll reads as empty and the voter auth settings unlock again. Only permitted while the election is in draft.
 *     tags: [Rolls]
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
 *         description: Roll cleared
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 election:
 *                   type: object
 *                   $ref: '#/components/schemas/Election'
 *                 cleared:
 *                   type: number
 *                   description: Number of voters removed from the roll
 *       400:
 *         description: Election is not in draft
 *       404:
 *         description: Election not found
 */
rollRouter.delete('/Election/:id/rolls/', asyncHandler(clearElectionRoll))

 /** 
 * @swagger
 * /Election/{id}/rolls/approve:
 *   post:
 *     summary: Approve an election roll
 *     tags: [Rolls]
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
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 electionRollEntry:
 *                   type: object
 *                   $ref: '#/components/schemas/ElectionRoll'
 *     responses:
 *       200:
 *         description: Roll approved
 *       404:
 *         description: Election not found */
 rollRouter.post('/Election/:id/rolls/approve', asyncHandler(approveElectionRoll))

 /** 
 * @swagger
 * /Election/{id}/rolls/flag:
 *   post:
 *     summary: Flag an election roll
 *     tags: [Rolls]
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
 *               electionRollEntry:
 *                 type: object
 *                 $ref: '#/components/schemas/ElectionRoll' 
 *     responses:
 *       200:
 *         description: Roll flagged
 *       404:
 *         description: Election not found */
 rollRouter.post('/Election/:id/rolls/flag', asyncHandler(flagElectionRoll))

 /** @swagger
 * /Election/{id}/rolls/invalidate:
 *   post:
 *     summary: Invalidate an election roll
 *     tags: [Rolls]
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
 *               electionRollEntry:
 *                 type: object
 *                 $ref: '#/components/schemas/ElectionRoll'
 *     responses:
 *       200:
 *         description: Roll invalidated
 *       404:
 *         description: Election not found */
 rollRouter.post('/Election/:id/rolls/invalidate', asyncHandler(invalidateElectionRoll))
/** 
 * 
 * @swagger
 * /Election/{id}/rolls/unflag:
 *   post:
 *     summary: Unflag an election roll
 *     tags: [Rolls]
 *     security:
 *      - ApiKeyAuth: []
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
 *               electionRollEntry:
 *                 type: object
 *                 $ref: '#/components/schemas/ElectionRoll'
 *     responses:
 *       200:
 *         description: Roll unflagged
 *       404:
 *         description: Election not found */
rollRouter.post('/Election/:id/rolls/unflag', asyncHandler(uninvalidateElectionRoll))

/**
 * @swagger
 * /Election/{id}/rolls/revealVoterId:
 *   post:
 *     summary: 🚨 EMERGENCY BREAK GLASS - Reveal voter ID by email address
 *     description: This endpoint should only be used in emergency situations. It reveals the voter_id for a given email and creates a prominent audit log entry.
 *     tags: [Rolls]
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
 *               email:
 *                 type: string
 *                 description: Email address of the voter
 *               audit_note:
 *                 type: string
 *                 description: Optional explanation shown next to the reveal in the public audit log (max 1000 characters)
 *             required:
 *               - email
 *     responses:
 *       200:
 *         description: Voter ID revealed (action logged)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 voter_id:
 *                   type: string
 *                 email:
 *                   type: string
 *                 warning:
 *                   type: string
 *       404:
 *         description: Voter not found
 */
rollRouter.post('/Election/:id/rolls/revealVoterId', asyncHandler(revealVoterIdByEmail))

/**
 * @swagger
 * /Election/{id}/voterIdReport:
 *   post:
 *     summary: Report that the ballot page had no voter ID to show a ballot for
 *     description: |
 *       Called by the ballot page when it refuses to show a ballot. Writes one
 *       log line and stores nothing. Carries no identifiers: only whether the
 *       page could see a voter ID cookie, whether cookies are enabled, and how
 *       long ago a voting link was last opened in this browser.
 *     tags: [Rolls]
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
 *            required: [cookie, cookies_enabled, minutes_since_link, link_was_this_election]
 *            properties:
 *                cookie:
 *                  type: string
 *                  enum: [absent, empty, present]
 *                cookies_enabled:
 *                  type: boolean
 *                minutes_since_link:
 *                  type: integer
 *                  nullable: true
 *                link_was_this_election:
 *                  type: boolean
 *                  nullable: true
 *     responses:
 *       204:
 *         description: Logged
 *       400:
 *         description: A field was missing or not one of the allowed values
 */
rollRouter.post('/Election/:id/voterIdReport', asyncHandler(reportMissingVoterId))

rollRouter.param('id', asyncHandler(getElectionByID))
rollRouter.param('id', asyncHandler(electionSpecificAuth))
rollRouter.param('id', asyncHandler(electionPostAuthMiddleware))
