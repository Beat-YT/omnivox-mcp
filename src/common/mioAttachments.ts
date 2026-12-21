import * as fs from 'fs';
import * as path from 'path';
import { UploadAttachement } from '@api/Mio';
import { MioModel } from '@typings/Mio/Messages';
import { dataDir } from './dataDir';

/** Drop folder: the only place upload-mio-attachment reads files from. */
export const uploadsDir = path.join(dataDir, 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

// Uploaded files waiting for a message. The key is the lowercased ID, for lookup only:
// the attachment keeps its ID exactly as Omnivox returned it.
const staged = new Map<string, MioModel.Attachement>();

// Etat values Omnivox answers instead of 0 when it refuses a file
const refusals: Record<number, string> = {
    2: 'it is larger than MIO allows',
    3: 'the attachments of the message are larger than MIO allows',
    4: 'Omnivox detected a virus in it',
    6: 'MIO does not accept this file format',
    7: 'Omnivox considers the file invalid',
    8: 'the MIO mailbox is full',
};

/** A file that cannot be attached. The message is written for the model to relay. */
export class MioAttachmentError extends Error { }

/** Uploads a file to MIO and keeps the attachment so a send tool can take it by ID. */
export async function uploadAttachment(filePath: string, fileName: string) {
    // The app strips these characters and refuses a name without an extension
    const name = fileName.replace(/[/?<>\\:*|,"]/g, '');
    if (!/\..+/.test(name)) {
        throw new MioAttachmentError(`"${fileName}" cannot be attached: MIO only takes files with an extension.`);
    }

    const response = await UploadAttachement(filePath, name);
    const attachment = response?.Attachements?.[0];
    if (!attachment) throw new Error('Omnivox did not return the uploaded attachment');

    if (attachment.Etat !== 0) {
        throw new MioAttachmentError(`MIO refused "${name}": ${refusals[attachment.Etat] ?? `upload state ${attachment.Etat}`}.`);
    }

    // The response returns the name with its accents mangled. The app sends its own name in SendMessage, and so do we.
    attachment.NomFichier = name;

    staged.set(attachment.IDFichierAttachement.toLowerCase(), attachment);
    return attachment;
}

/** Path of a file in the drop folder, from its name alone. */
export function dropFolderPath(name: string) {
    const folder = path.resolve(uploadsDir);
    const filePath = path.resolve(folder, name);

    // A bare name: no separator or drive prefix of either platform (win32 rules cover both),
    // and it resolves to a direct child of the folder under that same name
    const isBareName = path.win32.basename(name) === name && path.dirname(filePath) === folder && path.basename(filePath) === name;
    if (isBareName) {
        let isFile = false;

        try {
            isFile = fs.statSync(filePath).isFile();
        } catch { }

        if (isFile) return filePath;
    }

    throw new MioAttachmentError(`No file named "${name}" in the uploads folder (${uploadsDir}). The file has to be placed there before it can be uploaded.`);
}

/**
 * Runs a send with the uploaded files behind the IDs a send tool was given.
 * An ID that is not an uploaded file comes back as `error` and nothing is sent.
 */
export async function sendWithAttachments(ids: string[], send: (attachments: MioModel.Attachement[]) => Promise<boolean>) {
    const attachments: MioModel.Attachement[] = [];

    for (const id of new Set(ids)) {
        const attachment = staged.get(id.toLowerCase());
        if (!attachment) {
            return { sent: false, attachments, error: `No uploaded file has the attachment_id "${id}". Upload the file with upload-mio-attachment and pass the attachment_id it returns.` };
        }
        if (!attachments.includes(attachment)) attachments.push(attachment);
    }

    const sent = await send(attachments);
    if (sent) attachments.forEach(a => staged.delete(a.IDFichierAttachement.toLowerCase()));

    return { sent, attachments };
}
