import { GetContenuDocument, GetDocMessageCollegeModel } from "@api/DocMessageCollege";
import { saveDownload } from "@common/downloads";
import { getServerUrl, isLinksEnabled } from "@common/transportMode";
import { mcpServer } from "src/mcp/server";
import { createWebToken } from "src/security/omniWebToken";
import { z } from "zod";

const SECURE_DOCUMENT = 2;

const input = z.object({
    document_id: z.string().describe('Document ID from get-college-documents'),
    student_approved: z.boolean().default(false).describe('Set to true only after the student agreed to open this specific document. Required when the document is unread.'),
});

mcpServer.registerTool('download-college-document',
    {
        title: 'Download College Document',
        description: [
            'Downloads an official document the college sent to the student (admission letter, enrollment confirmation, notice, acknowledgment), from its ID in get-college-documents.',
            "Opening an unread document is recorded on the student's file as read by them, with the date, and can count as an acknowledgment. It cannot be undone.",
            'A document the student already opened can be downloaded again freely.',
            'These documents often carry deadlines with real consequences (enrollment cancelled, late fees, a failing grade), so raise an unread one with the student promptly. Name it with its publication date, since titles repeat every term, tell them that opening it is recorded, and wait for their answer. Approval covers that one document only.',
            'After opening it, read it and tell the student what it says: what the college decided or asks, deadlines, amounts, and any action required.',
            'Dates are often in tables that plain text extraction can misalign: check the page as an image before relying on one. When several documents share a title, use the one for the current term.',
            'Use for: reading what the college wrote to the student, getting an official letter they need again, and opening a mandatory document that blocks Lea once the student has agreed.',
            'Do not use for: clearing a Lea block without asking, opening unread documents in bulk or to check for news, course files (use get-document-link), MIO attachments (use get-mio-attachment-link), or final grades and R score (use download-grades-transcript).',
        ].join(' '),
        inputSchema: input,
        annotations: {
            readOnlyHint: false,
            destructiveHint: true,
        },
    },
    async (args) => {
        const model = await GetDocMessageCollegeModel();
        const documents = model.ListeDocumentsMessages?.ListeDocuments ?? [];
        const doc = documents.find(d => d.IDDocument.toLowerCase() === args.document_id.toLowerCase());

        if (!doc) {
            return refuse('No college document has this ID. Use an ID from get-college-documents.');
        }

        const title = doc.Titre.trim();

        if (doc.TypeDocument === SECURE_DOCUMENT) {
            return refuse(`"${title}" is a secured document that this tool cannot open. The student must open it in Omnivox (Mes documents).`);
        }

        if (!doc.EstConsulte && !args.student_approved) {
            return refuse(`"${title}" is unread and was not opened. Opening it is recorded on the student's file. Ask the student if they want it opened, then call again with student_approved set to true.`);
        }

        if (isLinksEnabled()) {
            const token = createWebToken({
                type: 'college-document',
                documentId: doc.IDDocument,
                extension: doc.Extention,
                fileName: doc.NomDocument,
                documentType: doc.TypeDocument,
            });
            const url = `${getServerUrl()}/download/college-document?token=${token}`;

            return {
                content: [{ type: 'text', text: `Download link (expires in 15 minutes): ${url}` }],
            };
        }

        const file = await GetContenuDocument(doc.IDDocument, doc.Extention, doc.NomDocument, doc.TypeDocument);
        const filePath = await saveDownload(file, doc.NomDocument);

        return {
            content: [{ type: 'text', text: `File saved to: ${filePath}` }],
        };
    }
);

function refuse(text: string) {
    return {
        isError: true,
        content: [{ type: 'text' as const, text }],
    };
}
