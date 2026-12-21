import * as express from 'express';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { pipeline } from 'stream/promises';
import { ValidateAccessKey } from 'src/security/accessKey';
import { MioAttachmentError, uploadAttachment } from '@common/mioAttachments';
import { OmnivoxMoblError } from 'src/omnivox-api/OmnivoxMoblError';
import { OmnivoxSessionExpiredError } from 'src/omnivox-api/OmnivoxSessionExpiredError';

const router = express.Router();

// Uploads the request body to MIO as a file. The returned attachment_id goes in the
// `attachment_ids` of send-mio-message or reply-mio-message.
router.post('/mio/attachments', ValidateAccessKey, async (req, res) => {
    if (req.is('multipart/*')) {
        res.status(400).json({ error: 'Multipart form data is not supported. Send the file as the raw request body, with ?filename=<name>. Example: curl --data-binary @report.pdf "<server>/mio/attachments?filename=report.pdf"' });
        return;
    }

    const filename = typeof req.query.filename === 'string' ? path.basename(req.query.filename) : '';
    if (!filename) {
        res.status(400).json({ error: 'Missing filename query parameter' });
        return;
    }

    // Chrome uploads from disk and takes the content type from the extension
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnivox-mio-'));
    const filePath = path.join(dir, `upload${path.extname(filename).replace(/[^.\w]/g, '')}`);

    try {
        await pipeline(req, fs.createWriteStream(filePath));
        if (fs.statSync(filePath).size === 0) {
            res.status(400).json({ error: 'The request body is empty, send the file as the raw body' });
            return;
        }

        const attachment = await uploadAttachment(filePath, filename);
        res.json({ attachment_id: attachment.IDFichierAttachement, name: attachment.NomFichier, size: attachment.TailleOctet });
    } catch (err: any) {
        if (err instanceof MioAttachmentError || err instanceof OmnivoxMoblError || err instanceof OmnivoxSessionExpiredError) {
            res.status(409).json({ error: err.message });
            return;
        }

        console.error('[MioAttachment]', err);
        res.status(500).json({ error: err.message || 'Upload failed' });
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

export default router;
