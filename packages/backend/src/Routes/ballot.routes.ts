import {    
    getBallotsByElectionID,
    deleteAllBallotsForElectionID,
    getBallotByBallotID,
    castVoteController,
    getAnonymizedBallotsByElectionID,
    uploadBallotsController,
    getWriteInNamesController,
} from '../Controllers/Ballot';
import {
    getElectionByID,
    electionSpecificAuth,
    electionPostAuthMiddleware,
    returnElection,
} from '../Controllers/Election';

import { Router } from 'express';
import asyncHandler  from 'express-async-handler';
export const ballotRouter = Router();

/** 
 * @swagger
 * /Election/{id}/ballots:
 *   get:
 *     summary: Get ballots by election ID
 *     tags: [Ballots]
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
 *         description: List of ballots
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 election:
 *                   type: object
 *                   $ref: '#/components/schemas/Election'
 *                 ballots:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Ballot'
 *       404:
 *         description: Election not found
*/
ballotRouter.get('/Election/:id/ballots', asyncHandler(getBallotsByElectionID))

/**
 * @swagger
 * /Election/{id}/anonymizedBallots:
 *  get:
 *    summary: Get anonymized ballots by election ID
 *    tags: [Ballots]
 *    parameters:
 *     - in: path
 *       name: id
 *       schema:
 *         type: string
 *       required: true
 *       description: The election ID
 *    responses:
 *      200:
 *       description: List of anonymized ballots
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               ballots:
 *                type: array
 *                items:
 *                 $ref: '#/components/schemas/AnonymizedBallot'
 * 
 * 
 */
ballotRouter.get('/Election/:id/anonymizedBallots', asyncHandler(getAnonymizedBallotsByElectionID))

/** 
 * @swagger
 * /Election/{id}/ballots:
 *   delete:
 *     summary: Delete all ballots for an election
 *     tags: [Ballots]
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
 *     responses:
 *       200:
 *         description: All ballots deleted
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   description: If the deletion was successful
 *       404:
 *         description: Election not found */
ballotRouter.delete('/Election/:id/ballots', asyncHandler(deleteAllBallotsForElectionID))

/** 
 * @swagger
 * /Election/{id}/ballot/{ballot_id}:
 *   get:
 *     summary: Get ballot by ballot ID
 *     tags: [Ballots]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The election ID
 *       - in: path
 *         name: ballot_id
 *         schema:
 *           type: string
 *         required: true
 *         description: The ballot ID
 *     responses:
 *       200:
 *         description: Ballot details
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 ballot:
 *                   type: object
 *                   $ref: '#/components/schemas/Ballot'
 *                 
 *       404:
 *        description: Ballot not found 
*/
ballotRouter.get('/Election/:id/ballot/:ballot_id', asyncHandler(getBallotByBallotID))

/** 
 * @swagger
 * /Election/{id}/vote:
 *   post:
 *     summary: Cast a vote in an election
 *     tags: [Ballots]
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
 *            ballot:
 *              type: object
 *              $ref: '#/components/schemas/NewBallot'
 *     description: >
 *       A receipt is emailed to the address on the voter's roll entry (closed elections)
 *       or to the verified email of the signed-in account. The caller cannot choose the address.
 *     responses:
 *       200:
 *         description: Vote cast
 *         content: 
 *          application/json:
 *           schema:
 *             type: object
 *             properties:
 *               ballot:
 *                 type: object
 *                 $ref: '#/components/schemas/Ballot'
 *       404:
 *         description: Election not found */
ballotRouter.post('/Election/:id/vote', asyncHandler(castVoteController))

/** 
 * @swagger
 * /Election/{id}/uploadBallots:
 *   post:
 *     summary: Upload ballots for an election
 *     tags: [Ballots]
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
 *            type: object
 *            properties: 
 *               race_order:
 *                  type: array
 *                  items:
 *                     type: object
 *                     $ref: '#/components/schemas/RaceCandidateOrder'
 *               ballots:
 *                  type: array
 *                  items:
 *                     type: object
 *                     $ref: '#/components/schemas/NewBallotWithVoterID'
 *               audit_note:
 *                  type: string
 *                  description: Optional explanation shown next to this upload in the public audit log (max 1000 characters)
 *     responses:
 *       200:
 *         description: All Ballots Processed
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties: 
 *                  responses:
 *                     type: array
 *                     items:                
 *                        type: object
 *                        $ref: '#/components/schemas/BallotSubmitStatus'
 *       404:
 *         description: Election not found */
ballotRouter.post('/Election/:id/uploadBallots', asyncHandler(uploadBallotsController))

/**
 * @swagger
 * /Election/{id}/getWriteIns:
 *   get:
 *     summary: Get write-in candidate names and counts for an election
 *     tags: [Ballots]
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
 *         description: Write-in data per race
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 write_in_data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       race_id:
 *                         type: string
 *                       names:
 *                         type: object
 *                         additionalProperties:
 *                           type: integer
 *       400:
 *         description: Ballots not found
 *       404:
 *         description: Election not found */
ballotRouter.get('/Election/:id/getWriteIns', asyncHandler(getWriteInNamesController))

//I don't really understand what the point of this is, but it's in the test suite so I'm including it
ballotRouter.post('/Election/:id/ballot', asyncHandler(returnElection))

ballotRouter.param('id', asyncHandler(getElectionByID))
ballotRouter.param('id', asyncHandler(electionSpecificAuth))
ballotRouter.param('id', asyncHandler(electionPostAuthMiddleware))
