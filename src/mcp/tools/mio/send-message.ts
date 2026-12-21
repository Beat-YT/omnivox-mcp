import { SendMessage } from "@api/Mio";
import { sendWithAttachments } from "@common/mioAttachments";
import { mioAttachmentIdsSchema, recipientIdSchema } from "@common/validation";
import { mcpServer } from "src/mcp/server";
import { z } from "zod";

const input = z.object({
    recipient_id: z.union([recipientIdSchema, z.array(recipientIdSchema)]).describe('Recipient ID(s) from get-teachers, get-course-people or search-people. Pass a single ID or an array of IDs to send to multiple people.'),
    subject: z.string().describe('Message subject line'),
    message: z.string().describe('Message body. Line breaks are kept, and HTML formatting is accepted.'),
    attachment_ids: mioAttachmentIdsSchema,
    hide_recipients: z.boolean().optional().default(false).describe('Hide recipients from each other (like BCC)'),
});

mcpServer.registerTool('send-mio-message',
    {
        title: 'Send MIO Message',
        description: "Send a new MIO message to a real person. To attach a file, upload it with upload-mio-attachment and pass the attachment_id it returns. Never call it without the user's approval: show them the recipient, subject, body and attached files first.",
        inputSchema: input,
        annotations: {
            readOnlyHint: false,
            destructiveHint: true,
        },
    },
    async (args) => {
        const to = Array.isArray(args.recipient_id) ? args.recipient_id.join(',') : args.recipient_id;

        const sanitizedBody = args.message.replace(/\r?\n/g, '<br>');
        const result = await sendWithAttachments(args.attachment_ids, (files) => SendMessage(to, args.subject, sanitizedBody, files, args.hide_recipients));
        if (result.error) {
            return { content: [{ type: 'text', text: `${result.error} The message was not sent.` }], isError: true };
        }

        const attached = result.attachments.length ? ` Attached: ${result.attachments.map(a => a.NomFichier).join(', ')}.` : '';
        return {
            content: [
                { type: 'text', text: result.sent ? `Message sent successfully.${attached}` : 'Failed to send message.' },
            ],
        };
    }
);
