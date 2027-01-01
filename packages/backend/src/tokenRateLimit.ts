import { createHash } from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { TooManyRequests } from '@curveball/http-errors';

interface Options {
    // Requests allowed per token in each window
    limit: number;
    windowMinutes: number;
    // How many tokens to remember. The oldest is forgotten first, so made-up tokens can't use up the memory.
    maxTokens: number;
}

/**
 * Limits the requests for each `:token` in the path. Mount it with router.use('/Path/:token', ...) before the
 * routes, so it covers everything under that path.
 *
 * The counts are in memory. Each server process has its own, and they start over when it restarts.
 */
export function tokenRateLimit({ limit, windowMinutes, maxTokens }: Options) {
    const windowMs = windowMinutes * 60_000;
    // In order of when each window started. Hashed, because someone can send a very long token.
    const windows = new Map<string, { start: number; requests: number }>();

    return (req: Request, res: Response, next: NextFunction): void => {
        const key = createHash('sha256').update(req.params.token).digest('base64');
        const now = Date.now();
        let window = windows.get(key);
        if (!window || now - window.start >= windowMs) {
            windows.delete(key);
            if (windows.size >= maxTokens) windows.delete(windows.keys().next().value!);
            window = { start: now, requests: 0 };
            windows.set(key, window);
        }
        window.requests++;
        if (window.requests <= limit) return next();

        res.set('Retry-After', String(Math.ceil((window.start + windowMs - now) / 1000)));
        next(new TooManyRequests(`This link has been used too many times. Please try again in ${windowMinutes} minutes`));
    };
}
