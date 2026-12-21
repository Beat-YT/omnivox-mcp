import { SendMessage } from "@api/Mio";
import { recipientIdSchema } from "@common/validation";
import { mcpServer } from "src/mcp/server";
import { z } from "zod";

const input = z.object({
    recipient_id: z.union([recipientIdSchema, z.array(recipientIdSchema)]).describe('Recipient ID(s) from get-teachers, get-course-people or search-people. Pass a single ID or an array of IDs to send to multiple people.'),
    subject: z.string().describe('Message subject line'),
    message: z.string().describe('Message body. Line breaks are kept, and HTML formatting is accepted.'),
    hide_recipients: z.boolean().optional().default(false).describe('Hide recipients from each other (like BCC)'),
});

mcpServer.registerTool('send-mio-message',
    {
        title: 'Send MIO Message',
        description: "Send a new MIO message to a real person. There is no way to attach a file. Never call it without the user's approval: show them the recipient, subject and body first.",
        inputSchema: input,
        annotations: {
            readOnlyHint: false,
            destructiveHint: true,
        },
    },
    async (args) => {
        const to = Array.isArray(args.recipient_id) ? args.recipient_id.join(',') : args.recipient_id;

        const sanitizedBody = args.message.replace(/\r?\n/g, '<br>');
        const success = await SendMessage(to, args.subject, sanitizedBody, args.hide_recipients);

        return {
            content: [
                { type: 'text', text: success ? 'Message sent successfully.' : 'Failed to send message.' },
            ],
        };
    }
);
