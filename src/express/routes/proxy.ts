import * as express from 'express';
import { pipeline } from 'stream/promises';
import { omnivox } from 'src/omnivox-api/puppet';
import { OmnivoxSessionExpiredError } from 'src/omnivox-api/OmnivoxSessionExpiredError';
import { ValidateAccessKey } from 'src/security/accessKey';

const router = express.Router();

router.all('/Mobl/{*path}', ValidateAccessKey, express.raw({ type: '*/*', limit: '10mb' }), async (req, res) => {
    const target = `${req.originalUrl}`;

    try {
        const directHeader = req.get('X-Mcp-Direct-Request');
        if (directHeader === 'true' || directHeader === '1') {
            await forwardWithoutChallenge(req, res, target);
            return;
        }

        const body = Buffer.isBuffer(req.body) && req.body.length > 0
            ? req.body.toString('utf-8')
            : undefined;

        const result = await omnivox.request(target, {
            method: req.method,
            body,
            contentType: body ? (req.headers['content-type'] as string) : undefined,
        });

        res.status(result.status);
        res.set('Content-Type', result.contentType);
        res.send(Buffer.from(result.body, 'base64'));
    } catch (err: any) {
        if (err instanceof OmnivoxSessionExpiredError) {
            return res.status(409).json({ error: err.message });
        }

        if ('name' in err && err.name === 'XMLHttpRequest') {
            // error is from omnivox js, cant know the status. the object is just generic Error. not an actual XMLHttpRequest object. so just send 502.
            return res.status(400).json({ 
                error: "Received an http error from Omnivox. Please check your request content and path.",
                details: err.message || 'Unknown error',
            });
        }

        console.error('[Proxy]', err);
        res.status(502).json({ error: err.message || 'Proxy error' });
    }
});

/** Sends the request from Node, without the challenge, and streams the answer byte for byte. */
async function forwardWithoutChallenge(req: express.Request, res: express.Response, target: string) {
    const result = await omnivox.requestWithoutChallenge(target, {
        method: req.method,
        body: Buffer.isBuffer(req.body) && req.body.length > 0 ? req.body : undefined,
        contentType: req.get('Content-Type'),
    });

    res.status(result.status);
    res.set('Content-Type', result.contentType);
    if (result.contentDisposition) res.set('Content-Disposition', result.contentDisposition);
    if (result.contentLength !== undefined) res.set('Content-Length', String(result.contentLength));

    try {
        await pipeline(result.body, res);
    } catch (err: any) {
        console.warn('[Proxy] Transfer aborted:', err?.message);
    }
}

export default router;
