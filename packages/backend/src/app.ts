import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {electionsRouter, ballotRouter, rollRouter, followUpRouter} from './Routes';
 
// var debugRouter = require('./Routes/debug.routes')
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import Logger from './Services/Logging/Logger';
import {iRequestMiddleware} from './IRequest';
import { loggerMiddleware } from './Services/Logging/LoggerMiddleware';
import { errorCatch } from './errorCatchMiddleware'
import registerEvents from './Routes/registerEvents';
import { isFollowUpUrl } from './followUpUrl';
import { getMetaTags } from './Util';
import swaggerUi from 'swagger-ui-express';
import swagger from './OpenApi/swagger.json';

import { getUserToken, getUser } from './Controllers/User';
import { sendGridWebhookController } from './Controllers/sendGridWebhookController';
import { stripeWebhookController } from './Controllers/stripeWebhookController';
import asyncHandler from 'express-async-handler';
import './socketHandler';

export default function makeApp() {
    const app = express();
    const appInitContext = Logger.createContext("appInit");

    // CORS (Cross-origin resource sharing), allows for the backend to receive calls from the front end, even though they have different urls/origins
    //      (at least that's my understanding)
    const prodEndpoints: string | string[] = process.env.ALLOWED_URLS?.split(',') || 'https://bettervoting.com/';
    app.use(cors({
        origin: prodEndpoints,
        credentials: true, // allow the backend to receive cookies from the frontend
    }))

    // Compress responses (brotli when the client supports it, otherwise gzip).
    // Large-election JSON endpoints like anonymizedBallots were previously sent uncompressed.
    // Only responses of at least 1MB are compressed; smaller ones aren't worth the CPU cost.
    app.use(compression({ threshold: '1mb' }))

    // Set to trust proxy so we can resolve client IP address
    // We trust internal network IPs (like the internal Azure infrastructure) as proxies.
    // This tracks the real client IP regardless of the number of internal routing hops, while stripping spoofed headers.
    app.set('trust proxy', ['loopback', 'linklocal', 'uniquelocal'])

    app.use(iRequestMiddleware);
    app.use(loggerMiddleware);

    app.use(cookieParser())

    const frontendPath = '../../../../packages/frontend/build/';

    // Webhooks must be registered before express.json() to preserve the raw body for signature verification
    app.post('/API/SendGridWebhook', express.raw({ type: 'application/json' }), sendGridWebhookController);
    app.post('/API/StripeWebhook', express.raw({ type: 'application/json' }), asyncHandler(stripeWebhookController));

    // 500kb (up from the 100kb default) so bulk uploads of voters/ballots fit in a reasonably sized batch
    app.use(express.json({ limit: '500kb' }));
    //Routes
    // Before getUser: the token in the link is all it takes, and whoever is signed in makes no difference
    app.use('/API', followUpRouter)
    app.use('/API', getUser, electionsRouter)
    app.use('/API', getUser, ballotRouter)
    app.use('/API', getUser, rollRouter)
    // app.use('/debug',debugRouter)
    app.use('/API/Docs', swaggerUi.serve, swaggerUi.setup(swagger));
    app.post('/API/Token', asyncHandler(getUserToken));

    // The query tool page is disabled until it can sit behind sysadmin auth.
    // https://github.com/Equal-Vote/bettervoting/issues/976
    app.get(/^\/query[-_]?tool\/?$/i, (_req, res) => res.status(404).end());

    // NOTE: I've removed express.static because it doesn't allow me to inject meta tags
    // https://stackoverflow.com/questions/51120214/how-to-modify-static-file-content-with-express-static
    app.get('*', (req, res) => {
        // Keeps a follow-up link's token from the sites its page links to, and from the next page's analytics
        if (isFollowUpUrl(req.url)) res.set('Referrer-Policy', 'no-referrer');

        fs.readFile(path.join(__dirname, frontendPath, req.url.split('?')[0]), 'utf8', (err) => {
            if(err){
                // if the request wants a webpage, then return index.html and inject meta tags

                // https://blog.logrocket.com/adding-dynamic-meta-tags-react-app-without-ssr/
                fs.readFile(path.join(__dirname, frontendPath, 'index.html'), 'utf8', async (err, htmlData) => {
                    if(err){
                        console.error('Error during file reading', err);
                        return res.status(404).end();
                    }

                    // inject tags
                    const tags = await getMetaTags(req);

                    Object.entries(tags).forEach(([key, value]) => {
                        htmlData = htmlData.replaceAll(key, value);
                    });

                    return res.send(htmlData)
                })
            }else{
                // if a specific asset is being requested (an image, complied javascript, etc), then return the raw file

                res.sendFile(path.join(__dirname, frontendPath, req.url))
            }
        })
    })

    app.use(errorCatch);

    registerEvents();

    Logger.debug(appInitContext, "app Init complete");

    return app;
}
