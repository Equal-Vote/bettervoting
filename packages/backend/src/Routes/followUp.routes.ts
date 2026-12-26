import { Router } from 'express';
import asyncHandler from 'express-async-handler';
import { getFollowUpController, saveFollowUpController } from '../Controllers/FollowUp';

export const followUpRouter = Router();

/**
 * @swagger
 * /FollowUp/{token}:
 *   get:
 *     summary: Get the answers behind a private follow-up link
 *     tags: [FollowUp]
 *     parameters:
 *       - in: path
 *         name: token
 *         schema:
 *           type: string
 *         required: true
 *         description: The secret token from the link. No login is needed.
 *     responses:
 *       200:
 *         description: The saved answers
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/FollowUpForm'
 *       404:
 *         description: Link not found
 *       410:
 *         description: The election was deleted
 */
followUpRouter.get('/FollowUp/:token', asyncHandler(getFollowUpController));

/**
 * @swagger
 * /FollowUp/{token}:
 *   post:
 *     summary: Save the answers behind a private follow-up link
 *     tags: [FollowUp]
 *     parameters:
 *       - in: path
 *         name: token
 *         schema:
 *           type: string
 *         required: true
 *         description: The secret token from the link. No login is needed.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/SaveFollowUpRequest'
 *     responses:
 *       200:
 *         description: The answers as saved, with the version to send with the next save
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/FollowUpForm'
 *       400:
 *         description: Invalid answers
 *       404:
 *         description: Link not found
 *       409:
 *         description: Someone else saved changes after these answers were read
 *       410:
 *         description: The election was deleted
 */
followUpRouter.post('/FollowUp/:token', asyncHandler(saveFollowUpController));
