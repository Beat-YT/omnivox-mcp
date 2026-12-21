import * as express from 'express';
import { ValidateAccessKey } from 'src/security/accessKey';
import { omnivox } from 'src/omnivox-api/puppet';
import { SessionInstallInProgressError } from 'src/omnivox-api/puppet/OmnivoxClient';

const router = express.Router();

// Installs a session sent by the auth app. Same result as placing session.json in the data folder
// and restarting the server, without the file copy or the restart.
router.post('/session', ValidateAccessKey, express.json({ limit: '1mb' }), async (req, res) => {
    const problem = checkSession(req.body);
    if (problem) {
        res.status(400).json({ error: `This is not a session from the auth app: ${problem}` });
        return;
    }

    try {
        const health = await omnivox.installSession(req.body);
        if (!health.omnivox) {
            res.status(409).json({ error: 'The session was installed but Omnivox did not accept it. Log in again with the auth app.' });
            return;
        }

        res.json({ ok: true });
    } catch (err: any) {
        if (err instanceof SessionInstallInProgressError) {
            res.status(409).json({ error: err.message });
            return;
        }

        console.error('[Session]', err);
        res.status(500).json({ error: `The browser could not start on the new session: ${err.message}` });
    }
});

/** What is wrong with a session.json body, or null when it has what the server reads from it */
function checkSession(body: any): string | null {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return 'the body must be the session.json object';
    if (typeof body.configuration?.DefaultPage !== 'string' || !body.configuration.DefaultPage) return 'configuration.DefaultPage is missing';
    if (!Array.isArray(body.cookies) || body.cookies.length === 0) return 'cookies is missing or empty';
    return null;
}

export default router;
