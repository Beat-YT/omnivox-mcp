import * as express from 'express';
import { omnivox } from 'src/omnivox-api/puppet';
import { OmnivoxSessionExpiredError } from 'src/omnivox-api/OmnivoxSessionExpiredError';
import { ValidateAccessKey } from 'src/security/accessKey';

const router = express.Router();

router.all('/Mobl/{*path}', ValidateAccessKey, express.raw({ type: '*/*', limit: '10mb' }), async (req, res) => {
    const target = `${req.originalUrl}`;

    try {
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

export default router;
