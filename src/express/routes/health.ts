import * as express from 'express';
import { omnivox } from 'src/omnivox-api/puppet';

const router = express.Router();

router.get('/health', async (req, res) => {
    const health = await omnivox.health();
    res.status(health.ok ? 200 : 503).json(health);
});

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];
// ::ffff:127.0.0.1 is how a dual-stack socket reports an IPv4 loopback client
const LOCAL_IPS = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

const localOnly: express.RequestHandler = (req, res, next) => {
    const local = LOCAL_HOSTS.includes(req.hostname) && LOCAL_IPS.includes(req.socket.remoteAddress ?? '');
    if (!local) {
        res.status(403).json({ error: 'The eval endpoint is only available from localhost' });
        return;
    }
    next();
};

if (process.env.ENABLE_EVAL === 'true') {
    router.post('/eval', localOnly, express.json(), async (req, res) => {
        try {
            const page = await omnivox.page();
            const result = await page.evaluate(req.body.code);
            res.json({ result });
        } catch (err: any) {
            res.status(500).json({ error: err.message });
        }
    });
}

export default router;
