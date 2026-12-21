import { GetDocMessageCollegeModel } from "@api/DocMessageCollege";
import { formatBytes, toDisplayDate } from "@common/transformHelpers";
import { DocumentCollege } from "@typings/DocMessageCollege";
import { mcpServer } from "src/mcp/server";
import { z } from "zod";

const input = z.object({});

mcpServer.registerTool('get-college-documents',
    {
        title: 'Get College Documents',
        description: [
            'Lists the official documents the college has sent to the student (admission letters, enrollment confirmations, notices, acknowledgments), with the title, description, dates, and whether each one is unread or mandatory.',
            'Listing does not open anything and is always safe.',
            'Use for: checking whether the college sent something new, finding a letter, and identifying the document behind a mandatory college document block.',
            'Do not use for: the content of a document (use download-college-document), course documents (use get-course-documents), college news (use get-college-news), or forms to fill in (use get-online-forms).',
        ].join(' '),
        inputSchema: input,
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
        },
    },
    async () => {
        const model = await GetDocMessageCollegeModel();
        const documents = model.ListeDocumentsMessages?.ListeDocuments ?? [];

        const blocking = documents.filter(d => d.EstObligatoire && !d.EstConsulte);
        const unviewed = documents.filter(d => !d.EstConsulte).length;

        const lines = [
            `# College documents (${documents.length})`,
            `${documents.length} document(s)${unviewed ? `, ${unviewed} unread` : ''}${blocking.length ? `, ${blocking.length} mandatory unread` : ''}`,
        ];

        if (model.NombreMessages || model.NombreContrats) {
            lines.push(`${model.NombreMessages} message(s) and ${model.NombreContrats} contract(s) are also listed in Omnivox but are not shown here.`);
        }

        lines.push('');

        if (blocking.length) {
            lines.push(
                'Omnivox blocks Lea until these are opened:',
                ...blocking.map(d => `- ${d.Titre.trim()}`),
                '',
            );
        }

        if (documents.length === 0) {
            lines.push('No college documents.');
        }

        lines.push(...documents.map(formatDocument));

        return {
            content: [
                { type: 'text', text: lines.join('\n') },
                {
                    type: 'text',
                    text: 'Opening an unread college document is recorded on the student\'s file and can count as an acknowledgment. Open one only with the student\'s approval, never to clear a Lea block.',
                    annotations: { audience: ['assistant'] },
                } as any,
            ],
        };
    }
);

function formatDocument(doc: DocumentCollege) {
    const tags = [
        doc.EstConsulte ? '' : ' *new*',
        doc.EstObligatoire ? (doc.EstConsulte ? ' [MANDATORY]' : ' [MANDATORY, BLOCKS LEA]') : '',
    ].join('');

    const description = doc.Description?.trim();
    const expires = toDisplayDate(doc.DateFin);
    const opened = doc.EstConsulte ? toDisplayDate(doc.DateConsultation) : undefined;

    const details = [
        `- Published: ${toDisplayDate(doc.DateCreation) ?? '?'}`,
        expires && `- Expires: ${expires}`,
        opened && `- Opened: ${opened}`,
        description && `- Description: ${description}`,
        doc.Extention && `- File: ${doc.Extention}${doc.TailleOctet ? `, ${formatBytes(doc.TailleOctet)}` : ''}`,
        `- ID: ${doc.IDDocument}`,
    ].filter(Boolean);

    return [`## ${doc.Titre.trim()}${tags}`, ...details, ''].join('\n');
}
