import { Router } from 'express';
import asyncHandler from 'express-async-handler';
import { checkFollowUpAccess, deleteFollowUpQuoteController, getFollowUpController, readImage, saveFollowUpController, uploadFollowUpImageController } from '../Controllers/FollowUp';
import { tokenRateLimit } from '../tokenRateLimit';

export const followUpRouter = Router();

// Covers every route under the token, so it has to stay above them. Someone filling in the form makes one request to
// open it, one per save and one per image, which is nowhere near this.
followUpRouter.use('/FollowUp/:token', tokenRateLimit({ limit: 60, windowMinutes: 10, maxTokens: 10_000 }));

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
 *       429:
 *         description: Too many requests with this token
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
 *       429:
 *         description: Too many requests with this token
 */
followUpRouter.post('/FollowUp/:token', asyncHandler(saveFollowUpController));

/**
 * @swagger
 * /FollowUp/{token}/images:
 *   post:
 *     summary: Upload an image to use in the answers behind a private follow-up link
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
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *                 description: A PNG or JPEG file, up to 5 MB
 *     responses:
 *       200:
 *         description: The image is stored. Save its address with the answers to use it.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 url:
 *                   type: string
 *       400:
 *         description: Not a PNG or JPEG file, or too large
 *       404:
 *         description: Link not found
 *       410:
 *         description: The election was deleted
 *       429:
 *         description: Too many requests with this token
 */
followUpRouter.post('/FollowUp/:token/images', asyncHandler(checkFollowUpAccess), readImage, asyncHandler(uploadFollowUpImageController));

/**
 * @swagger
 * /FollowUp/{token}/quotes/delete:
 *   post:
 *     summary: Delete a quote that was given through a private follow-up link
 *     description: Applies right away, even if someone else saved changes after the page was opened.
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
 *             $ref: '#/components/schemas/DeleteFollowUpQuoteRequest'
 *     responses:
 *       200:
 *         description: The quote is deleted. Send the version with the page's next save.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/DeleteFollowUpQuoteResponse'
 *       400:
 *         description: Invalid request
 *       404:
 *         description: Link not found, or it has no such quote
 *       409:
 *         description: Someone else changed the quote at the same moment. Try again.
 *       410:
 *         description: The election was deleted
 *       429:
 *         description: Too many requests with this token
 */
followUpRouter.post('/FollowUp/:token/quotes/delete', asyncHandler(deleteFollowUpQuoteController));
